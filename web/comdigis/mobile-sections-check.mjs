// Run against the staged site or the deployed wrapper, in an isolated profile.
import assert from 'node:assert/strict';
import {Cdp,evaluate,launchChromium,waitFor,pause} from './browser-harness.mjs';

const origin=new URL(process.argv[2]||'http://127.0.0.1:8799/');
assert(['http://127.0.0.1:8799/', 'http://127.0.0.1:18766/', 'https://lxp.crealabs.org/'].includes(origin.href));

async function check(path) {
  const b=await launchChromium();
  const c=await Cdp.connect(b.pageWebSocketUrl);
  const errors=[];
  try {
    c.on('Fetch.requestPaused',({requestId,request})=>{
      const u=new URL(request.url);
      const ok=['data:','blob:'].includes(u.protocol)|| u.origin===origin.origin && request.method==='GET';
      c.send(ok?'Fetch.continueRequest':'Fetch.failRequest',ok?{requestId}:{requestId,errorReason:'BlockedByClient'}).catch(()=>{});
    });
    c.on('Runtime.exceptionThrown',({exceptionDetails:d})=>errors.push(d.exception?.description||d.text));
    for (const k of ['Page','Runtime','Fetch']) await c.send(k+'.enable');
    const size=width=>c.send('Emulation.setDeviceMetricsOverride',{width,height:844,mobile:width<600,deviceScaleFactor:1});
    await size(390);
    await c.send('Emulation.setTouchEmulationEnabled',{enabled:true});
    const url=new URL(path,origin),params=new URLSearchParams(url.hash.slice(1));
    const area=path.startsWith('ailit')?'ailit':'digcomp';
    await c.send('Page.navigate',{url:url.href});
    await waitFor(c,id=>{
      const d=window.App?.SCO_FRAME?.contentDocument;
      const block=d?.querySelector('[data-adapt-id="'+id+'"]');
      return !!block?.closest('[data-markledge-current=true]') && d.querySelector('.markledge-section-nav[data-position]');
    },params.get('block'),45000);
    const read=()=>evaluate(c,()=>{
      const d=App.SCO_FRAME.contentDocument, w=d.defaultView;
      const nav=d.querySelector('.markledge-section-nav');
      const tabs=[...nav.querySelectorAll('.markledge-section-tab')];
      const sections=[...d.querySelectorAll('.page [data-markledge-current]')];
      const idx=tabs.findIndex(t=>t.hasAttribute('aria-current'));
      const r=tabs[idx].getBoundingClientRect(),rail=tabs[idx].parentElement.getBoundingClientRect();
      return {
        idx, pos:nav.dataset.position, total:tabs.length,
        state:sections.findIndex(el=>el.dataset.markledgeCurrent==='true'),
        visible:sections.map((s,i)=>w.getComputedStyle(s).visibility==='visible' && s.offsetHeight ? i:-1).filter(i=>i>=0),
        opacity:sections.slice(0,2).map(s=>Number(w.getComputedStyle(s).opacity)),
        tabVisible:r.left>=rail.left-1 && r.right<=rail.right+1,
        y:w.scrollY, align:Math.round(sections[idx].getBoundingClientRect().top-nav.closest('.nav').getBoundingClientRect().bottom),
        height:sections[idx].offsetHeight, viewport:w.innerHeight-nav.closest('.nav').offsetHeight,
        progress:nav.querySelector('[role=progressbar]').getAttribute('aria-valuenow')
      };
    });
    async function settled(i,atTop=true){
      await pause(730);
      const s=await read();
      assert.equal(s.idx,i,area+' position '+JSON.stringify(s));
      assert.equal(s.pos,(i+1)+' / '+s.total);
      assert.equal(s.state,i);
      assert.deepEqual(s.visible,[i]);
      assert(s.tabVisible,'tab offscreen: '+JSON.stringify(s));
      if(atTop) assert(Math.abs(s.align)<=2,'heading offset: '+JSON.stringify(s));
      return s;
    }
    const choose=i=>evaluate(c,i=>{App.SCO_FRAME.contentDocument.querySelectorAll('.markledge-section-tab')[i].click()},i);
    const send=(type,y)=>c.send('Input.dispatchTouchEvent',{type,touchPoints:y?[{x:170,y}]:[]});
    const swipe=async (start,end,fade=false)=>{
      await send('touchStart',start);
      for(let i=1;i<=16;i++) {
        await pause(20);
        await send('touchMove',start+(end-start)*i/16);
        if(i===11&&fade) {
          await pause(80);
          const {opacity}=await read();
          assert(opacity.every(v=>v>0&&v<1),'crossfade '+opacity);
        }
      }
      await pause(120);
      await send('touchEnd');
    };
    const deep=await settled(2,false);
    await choose(0);
    await settled(0);
    await swipe(720,220,true);
    await settled(1);
    await swipe(220,720);
    await settled(0);
    await choose(2);
    const tall=await settled(2);
    assert(tall.height>tall.viewport+230);
    await swipe(600,380);
    const inside=await settled(2,false);
    assert(inside.y>tall.y+80,'long content locked');
    await evaluate(c,()=>{
      const d=App.SCO_FRAME.contentDocument,w=d.defaultView;
      const rect=d.querySelector('.page [data-markledge-current=true]').getBoundingClientRect();
      w.scrollTo({top:w.scrollY+rect.bottom-w.innerHeight,behavior:'instant'});
    });
    const tail=await settled(2,false);
    assert(Math.abs(tail.height+tail.align-tail.viewport)<3, 'bottom unreachable '+JSON.stringify(tail));
    await swipe(720,220);
    await settled(3);
    await choose(deep.total-1);
    await settled(deep.total-1);
    await choose(0);
    await settled(0);
    await c.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await swipe(720,220);
    await settled(1);
    await size(1024);
    await pause(960);
    const desktop=await read();
    assert.equal(desktop.pos,undefined);
    assert.equal(desktop.idx,1);
    assert.deepEqual(desktop.visible,[1]);
    assert.deepEqual(errors,[]);
    console.log(area,'OK: deep link, swipe, fade, return, long block, last tab, reduced motion, desktop');
  } finally { c.close(); await b.close(); }
}

await Promise.all(["ailit/#course=sco-95324d4ba25b424a85cd110f7ab19504&lesson=co-0003&block=b-0064","#course=sco-273ff6be6c834267b3b95f71d32d0035&lesson=6ae230699986b0d3a4cb991c&block=6ae230699986b07c97cb9934"].map(check));
