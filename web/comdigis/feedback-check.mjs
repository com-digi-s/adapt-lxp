// node feedback-check.mjs http://127.0.0.1:8799/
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


    const cases=[
      ['sco-4e75e4ecfcec4c3d84eb2cec8c25b007','co-0002','b-0033','c-0041','Was ist Ihnen zuerst aufgefallen'],
      ['sco-ba2a219edc574f7983a8fcb8a6f65d79','co-0003','b-0040','c-0055','Laut Lagebericht ließen die Grenzposten']
    ];
    for(const [course,lesson,block,id,answer] of cases){
      const params=new URLSearchParams({course,lesson,block});
      const sel='.block[data-adapt-id="'+block+'"] [data-adapt-id="'+id+'"]';
      await size(1440);
      await cdp.send('Page.navigate',{url:'about:blank'});
      await until(()=>location.href==='about:blank');
      await cdp.send('Page.navigate',{url:new URL(path+'#'+params,start).href});
      await until(s=>window.App?.SCO_FRAME?.contentDocument?.querySelector(s)?.offsetWidth,sel);
      await pause(350);
      const data=await read(([s,a])=>{
        const el=App.SCO_FRAME.contentDocument.querySelector(s);

        const before=el.innerText.includes(a);
        const input=el.querySelector('input,textarea');
        if(input){input.value="Meine Notiz";input.dispatchEvent(new input.ownerDocument.defaultView.Event('input',{bubbles:true}))}
        const buttons=[...el.querySelectorAll('button,summary,[role="button"]')];
        const b=buttons.find(b=>/Modellantwort|Rückmeldung|Beispiel|Lösung/i.test(b.innerText));
        if(b)b.click();
        return {before,revealed:el.innerText.includes(a),clicked:!!b,labels:buttons.map(b=>b.innerText),input:!!input}
      },[sel,answer]);
      console.log(block,data);
      assert(!data.before && data.input);
      await until(([s,a])=>App.SCO_FRAME.contentDocument.querySelector(s)?.innerText.includes(a),[sel,answer]);
      console.log(block,'OK');
    }
    assert.deepEqual(errors,[]);
  } finally {cdp?.close();await browser.close()}
}
await test('ailit');
