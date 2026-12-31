// node images-check.mjs http://127.0.0.1:8799/
import assert from 'node:assert/strict';

import { Cdp, capture, evaluate, launchChromium, waitFor, pause } from './browser-harness.mjs';

const start = new URL(process.argv[2] || 'http://127.0.0.1:8799/');
assert(['http://127.0.0.1:8799/', 'https://lxp.crealabs.org/'].includes(start.href));


async function test(area) {
  const browser = await launchChromium();
  let cdp;
  try {
    cdp = await Cdp.connect(browser.pageWebSocketUrl);

    const path = area==='ailit'?'/ailit/':'/';
    const errors = [];
    const size = width => cdp.send('Emulation.setDeviceMetricsOverride', {width,height:960,mobile:width<600,deviceScaleFactor:1});
  const read = (fn, arg) => evaluate(cdp, fn, arg);
  const until = (fn, arg) => waitFor(cdp, fn, arg, 45000);
  cdp.on('Fetch.requestPaused', ({ requestId, request }) => {
    const url = new URL(request.url);
    const allowed = ['GET', 'HEAD'].includes(request.method) &&
      (url.origin === start.origin || ['data:', 'blob:'].includes(url.protocol));
    const action = allowed ? cdp.send('Fetch.continueRequest', { requestId }) :
      cdp.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
    action.catch(e => console.warn(e.message));
    if (!allowed && request.method==='GET' && url.origin!==start.origin) console.warn('Off-site dependency not loaded:',url.hostname,url.pathname);
    else if (!allowed) errors.push('Blocked ' + request.method + ' ' + url.pathname);
  });
  cdp.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => errors.push(d.exception?.description || d.text));
  for (const domain of ['Page', 'Runtime', 'Network', 'Fetch']) await cdp.send(domain + '.enable');
  await cdp.send('Network.setBypassServiceWorker', { bypass: true });


    const cases=area==='ailit'?[
      ['portrait','sco-95324d4ba25b424a85cd110f7ab19504','co-0003','b-0065'],
      ['diagram','sco-d1ba32c527624a48bc1a03a5f938d725','co-0002','b-0033'],
      ['split','sco-4e75e4ecfcec4c3d84eb2cec8c25b007','co-0001','b-0003'],
      ['svg','sco-95324d4ba25b424a85cd110f7ab19504','co-0003','b-0070']
    ]:[
      ['gema','sco-9fea6ebbfeb144bb80a092952805027b','6ae2309f9986b02a06cb9c41','6ae230a09986b02290cb9c76'],
      ['large','sco-dd70dd47353140d58617410733d42aa3','6ae22a899986b01d77cb95b5','6ae22a899986b051eecb95d9'],
      ['small','sco-dd70dd47353140d58617410733d42aa3','6ae22a899986b01d77cb95b5','6ae22a8a9986b04d18cb95ef'],
      ['narrative','sco-dd70dd47353140d58617410733d42aa3','6ae22a899986b0395fcb95af','6ae22a8a9986b048b3cb95e6']
    ];
    for(const [name,course,lesson,block] of cases){
      const params=new URLSearchParams({course,lesson,block});
      const sel='.block[data-adapt-id="'+block+'"] '+(name==='narrative'?'img.narrative__slider-image':name==='portrait'?'[data-adapt-id="c-0079"] img.graphic__image':'img.graphic__image');
      await size(1440);
      await cdp.send('Page.navigate',{url:'about:blank'});
      await until(()=>location.href==='about:blank');
      await cdp.send('Page.navigate',{url:new URL(path+'#'+params,start).href});
      console.log('Opening',name);
      await until(s=>{const el=window.App?.SCO_FRAME?.contentDocument?.querySelector(s);return el?.complete && el.offsetWidth && el.checkVisibility({opacityProperty:true,visibilityProperty:true})},sel);
      await pause(250);

      for (const width of [1440,390]) {
        await size(width);
        await pause(350);
        const info=await read(sel=>{
          const doc=App.SCO_FRAME.contentDocument;
          const el=doc.querySelector(sel);
          if(!el?.offsetWidth)return null;
          const rec=el.getBoundingClientRect();
          const cap=el.parentElement.querySelector('.graphic__attribution');
          return {width:rec.width,height:rec.height,w:el.naturalWidth,h:el.naturalHeight,
            fits:rec.x>=-1&&rec.right<=doc.documentElement.clientWidth+1,
            credit:cap?.checkVisibility({opacityProperty:true,visibilityProperty:true}) ? cap.innerText.trim() : null,
            link:!!el.closest('a[href]'),caption:!cap||cap.getBoundingClientRect().top>=rec.bottom-1};
        },sel);
        console.log(name,width,info);
        await capture(cdp,process.cwd(),'img-'+name+'-'+width+'.png');
        if(!info&&name==='narrative'&&width===390)continue;
        assert(info && info.w>0 && info.h>0 && info.fits && info.caption,name+' bounds');
        assert(info.width<=info.w+1 && info.height<=info.h+1,name+' upscaled');
        assert(Math.abs(info.height-info.width*info.h/info.w)<2,name+' ratio');
        if(name==='gema')assert(info.link && (width<500||info.width===490));
        if(name==='gema')assert.equal(info.credit,'iRights.info');
        if(name==='small')assert.equal(info.credit,'youronlinechoices.com');
      }
    }
    assert.deepEqual(errors,[]);
  } finally {cdp?.close();await browser.close()}
}
for(const area of ['ailit','digcomp']) await test(area);
