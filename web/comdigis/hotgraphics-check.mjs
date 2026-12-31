import fs from 'node:fs';
import assert from 'node:assert/strict';
import {Cdp, capture, dispatchKey, evaluate, launchChromium, waitFor, pause} from './browser-harness.mjs';

const origin = process.argv[2] || 'http://127.0.0.1:8799/';
assert(['http://127.0.0.1:8799/', 'https://lxp.crealabs.org/'].includes(origin));
const input = file => JSON.parse(fs.readFileSync('live/' + file));
const contract = input('lxp-contract.json');
const cases = [];
for (const sco of contract.scos) {
  if (sco.frameworkId !== 'fw-digcomp-22' || sco.role !== 'learning') continue;
  const dir = sco.launch.root + '/course/' + sco.source.language + '/';
  const byId = file => new Map(input(dir + file).map(row => [row._id, row._parentId]));
  const blocks = byId('blocks.json');
  const articles = byId('articles.json');
  for (const component of input(dir + 'components.json')) {
    if (component._component !== 'hotgraphic') continue;
    const block = component._parentId;
    const lesson = articles.get(blocks.get(block));
    assert(lesson && component._items.length);
    cases.push({url:origin + '#' + new URLSearchParams({course:sco.id, lesson, block}),
      sel:'.component[data-adapt-id="' + component._id + '"]', component});
  }
}
assert(cases.length, 'No DigComp hotgraphics in input');
const browser = await launchChromium();
const c = await Cdp.connect(browser.pageWebSocketUrl);
const errors = [];
c.on('Fetch.requestPaused', ({requestId,request}) => {
  const u = new URL(request.url);
  const local = ['data:','blob:'].includes(u.protocol) ||
    (u.origin === new URL(origin).origin && ['GET','HEAD'].includes(request.method));
  const result = local ? c.send('Fetch.continueRequest',{requestId})
    : c.send('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'});
  result.catch(e => errors.push(e.message));
});
c.on('Runtime.exceptionThrown', ({exceptionDetails:d}) => errors.push(d.exception?.description || d.text));
const read = (fn,arg) => evaluate(c,fn,arg);
const wait = (fn,arg) => waitFor(c,fn,arg,15000);
const size = (width,height) => c.send('Emulation.setDeviceMetricsOverride',
  {width, height, mobile:width<600, deviceScaleFactor:1});
async function open({url,sel},target) {
  await c.send('Page.navigate',{url:'about:blank'});
  await wait(()=>location.href==='about:blank');
  await c.send('Page.navigate',{url});
  await wait(s=>window.App?.SCO_FRAME?.contentDocument?.querySelector(s)?.offsetWidth,sel+' '+target);
  if(target==='.hotgraphic__pin') {
    await wait(s=>{
      const d=App.SCO_FRAME.contentDocument;
      const img=d.querySelector(s+' .hotgraphic__image');
      return img?.complete && img.naturalWidth && d.documentElement.classList.contains('is-loading-hidden');
    },sel);
  }
  await pause(450);
}
async function click(selector,keyboard=false) {
  await read(s=>App.SCO_FRAME.contentDocument.querySelector(s)
    .scrollIntoView({block:'center',behavior:'instant'}),selector);
  await pause(125);
  const locate=s=>{
    const d=App.SCO_FRAME.contentDocument;
    const el=d.querySelector(s);
    const r=el.getBoundingClientRect();
    let x=r.left+r.width/2,y=r.top+r.height/2;
    if(!el.contains(d.elementFromPoint(x,y)))return null;
    for(let w=d.defaultView;w!==top;w=w.parent){
      const frame=w.frameElement;
      const f=frame.getBoundingClientRect(); x+=f.left; y+=f.top;
      if (frame.ownerDocument.elementFromPoint(x,y)!==frame) return null;
    }
    return {x,y};
  };
  await waitFor(c,locate,selector,5000);
  const point=await read(locate,selector);
  assert(point,'Covered control: '+selector);
  if(keyboard) {
    await read(s=>App.SCO_FRAME.contentDocument.querySelector(s).focus(),selector);
    await dispatchKey(c,'Enter');
  } else {
    for(const type of ['mousePressed','mouseReleased']){
      await c.send('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});
    }
  }
}
async function checkDialog(index,title) {
  await wait(i=>{
    const d=App.SCO_FRAME.contentDocument;
    const dialog=d.querySelector('dialog.notify__popup[open]');
    const item=dialog?.querySelector('.hotgraphic-popup__item.is-active');
    return dialog?.matches(':modal') && dialog.offsetHeight>0 && item?.dataset.index===String(i)
      && item.offsetHeight && item.checkVisibility({opacityProperty:true,visibilityProperty:true})
      && item.querySelector('.hotgraphic-popup__item-body')?.innerText.trim()
      && [...item.querySelectorAll('img')].every(e=>e.naturalWidth>0);
  },index);
  const text=await read(()=>App.SCO_FRAME.contentDocument
    .querySelector('.hotgraphic-popup__item.is-active .hotgraphic-popup__item-title').innerText);
  assert.equal(text.trim(),title.trim());
}
async function closed(){
  await wait(()=>{
    const d=App.SCO_FRAME.contentDocument;
    return !d.querySelector('dialog.notify__popup,div.notify') && !d.documentElement.classList.contains('notify');
  });
}
try {
  for(const name of ['Page','Runtime','Network','Fetch']) await c.send(name+'.enable');
  await size(1440,900);
  let count=0;
  for(const row of cases) {
    const {sel,component}=row;
    await open(row,'.hotgraphic__pin');
    const pins=sel+' .hotgraphic__pin';
    const names=await read(s=>Array.from(App.SCO_FRAME.contentDocument.querySelectorAll(s),
      e=>e.getAttribute('aria-label')||e.textContent.trim()),pins);
    assert.equal(names.length,component._items.length);
    assert(names.every(Boolean));
    for(const [i,item] of component._items.entries()){
      const button=pins+'[data-index="'+i+'"]';
      await click(button,count===0);
      await checkDialog(i,item.title);
      if(count===0) {
        await click('.hotgraphic-popup__controls.next');
        await checkDialog(1,component._items[1].title);
        await pause(400);
        await capture(c,process.cwd(),'hotgraphic-'+new URL(origin).hostname+'.png');
        await click('.hotgraphic-popup__controls.back');
        await checkDialog(0,item.title);
      }
      await click('.hotgraphic-popup__close',count===0);
      await closed();
      count++;
      console.log(count,item.title);
    }
  }
  for (const [width,height] of [[390,844],[720,450]]) {
    await size(width,height);
    const row=cases[0];
    if(width===720) {
      await open(row,'.hotgraphic__pin');
      await click(row.sel+' .hotgraphic__pin');
      await checkDialog(0,row.component._items[0].title);
      await pause(650);
      await capture(c,process.cwd(),'hotgraphic-'+new URL(origin).hostname+'-'+width+'.png');
      await click('.hotgraphic-popup__close');
      await closed();
      console.log('Compact hotgraphic',width,'OK');
      continue;
    }
    const button='.narrative__strapline-btn';
    await open(row,button);
    await click(row.sel+' '+button);
    await wait(()=>App.SCO_FRAME.contentDocument.querySelector('dialog.notify__popup[open]')?.offsetHeight);
    const body=await read(()=>App.SCO_FRAME.contentDocument.querySelector('dialog.notify__popup[open]').innerText);
    assert(body.includes(row.component._items[0].title),body);
    await pause(650);
    await capture(c,process.cwd(),'hotgraphic-'+new URL(origin).hostname+'-'+width+'.png');
    await click('dialog.notify__popup .notify__close-btn');
    await closed();
    console.log('Narrative',width,'OK');
  }
  assert.deepEqual(errors,[]);
  console.log(cases.length,'Hotgraphics,',count,'pins OK');
} catch (error) {
  await capture(c,process.cwd(),'hotgraphic-error.png');
  throw error;
} finally { c.close(); await browser.close(); }
