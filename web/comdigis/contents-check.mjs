// node contents-check.mjs [http://127.0.0.1:8799/ | https://lxp.crealabs.org/]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Cdp, capture, evaluate, launchChromium, waitFor } from './browser-harness.mjs';

const start = new URL(process.argv[2] || 'http://127.0.0.1:8799/');
assert(['http://127.0.0.1:8799/', 'http://127.0.0.1:18766/', 'https://lxp.crealabs.org/'].includes(start.href));
const { catalog } = JSON.parse(readFileSync(new URL('./search.json', import.meta.url)));
async function prepare(cdp, errors) {
  cdp.on('Fetch.requestPaused', ({ requestId, request }) => {
    const url = new URL(request.url);
    const allowed = request.method === 'GET' &&
      (url.origin === start.origin || ['data:', 'blob:'].includes(url.protocol));
    const action = allowed ? cdp.send('Fetch.continueRequest', { requestId }) :
      cdp.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
    action.catch(e => console.warn(e.message));
    if (!allowed && request.method === 'GET') console.warn('Off-site GET blocked:', url.hostname, url.pathname);
    else if (!allowed) errors.push('Blocked ' + request.method + ' ' + url.pathname);
  });
  cdp.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => errors.push(d.exception?.description || d.text));
  for (const domain of ['Page', 'Runtime', 'Network', 'Fetch']) await cdp.send(domain + '.enable');
  await cdp.send('Network.setBypassServiceWorker', { bypass:true });
}

async function check(area, width) {
  const course=catalog[area][0].courses[0];
  const browser=await launchChromium();
  const cdp=await Cdp.connect(browser.pageWebSocketUrl);
  const errors=[];
  try {
    await prepare(cdp, errors);
    const mobile=width<600;
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:mobile?844:900,mobile,deviceScaleFactor:1});
    const url=new URL(area==='ailit'?'ailit/':'./',start);
    url.hash=new URLSearchParams({course:course.id,lesson:course.pages[0].id});
    await cdp.send('Page.navigate',{url:url.href});
    await waitFor(cdp,id=>{
      const d=window.App?.SCO_FRAME?.contentDocument;
      const root=document.querySelector('#learning-home')?.shadowRoot;
      return d?.querySelector('.page')?.dataset.adaptId===id && d?.querySelector('.markledge-section-tab')?.offsetWidth &&
        d.querySelector('link[data-learning-skin]')?.sheet && root?.querySelector('#trail [data-level=lesson]');
    },course.pages[0].id,35000);
    const info=await evaluate(cdp,()=>{
      const doc=App.SCO_FRAME.contentDocument;
      const root=document.querySelector('#learning-home').shadowRoot;
      const visible=el=>el?.offsetWidth>0 && el.offsetHeight>0;
      const items=Array.from(doc.querySelectorAll('.nav__inner > *')).filter(visible);
      const lesson=root.querySelector('#trail [data-level=lesson]');
      const crumb=visible(lesson)?lesson:root.querySelector('#trail [data-level=overflow]');
      crumb.click();
      const overview=root.querySelector('#siblings [data-overview]');
      return { onlyBlocks:items.length===1 && items[0].matches('.markledge-section-nav'),
        progress:visible(doc.querySelector('.markledge-section-progress')),
        notes:visible(root.querySelector('.nNotes')), overview:visible(overview)&&overview.innerText.trim() };
    });
    assert.deepEqual(info,{onlyBlocks:true, progress:true, notes:true, overview:'Kursübersicht'});
    await evaluate(cdp,()=>document.querySelector('#learning-home').shadowRoot.querySelector('#siblings [data-overview]').click());
    await waitFor(cdp,id=>{
      const doc=App.SCO_FRAME.contentDocument;
      const root=document.querySelector('#learning-home').shadowRoot;
      return App.activeContext.scoId===id && doc.querySelector('.boxmenu-item__button')?.offsetWidth &&
        !root.querySelector('#trail [data-level=lesson]') && root.querySelector('#siblings').hidden;
    },course.id,10000);
    assert(await evaluate(cdp,()=>{
      const doc=App.SCO_FRAME.contentDocument;
      return !doc.querySelector('.nav')?.offsetHeight &&
        doc.defaultView.getComputedStyle(doc.querySelector('#wrapper')).paddingTop==='0px';
    }), 'Empty navigation bar or offset above menu');
    assert.deepEqual(errors,[]);
    console.log(area,width,'OK');
  } catch (error) {
    await capture(cdp,process.cwd(),'course-nav-'+area+'-'+width+'.png');
    throw error;
  } finally {
    cdp.close();
    await browser.close();
  }
}
for(const area of ['digcomp','ailit'])for(const width of [1440,390])await check(area,width);
