// End-to-end using disposable local browser profiles and ONLY the loopback preview.
import assert from 'node:assert/strict';
import { Cdp, capture, evaluate, launchChromium, waitFor, pause } from './browser-harness.mjs';
const origin='http://127.0.0.1:' + Number(process.env.LXP_PREVIEW_PORT || 8799);
const b=await launchChromium();
const c=await Cdp.connect(b.pageWebSocketUrl);
const errors=[];
const read=(fn,arg)=>evaluate(c,fn,arg);
const wait=(fn,arg)=>waitFor(c,fn,arg,12000);
const shot=label=>capture(c,process.cwd(),'local-'+label+'.png');
c.on('Fetch.requestPaused',({requestId,request})=>{
 const u=new URL(request.url);
 const safe=['data:','blob:'].includes(u.protocol) || u.origin===origin&&request.method==='GET';
 if(safe)c.send('Fetch.continueRequest',{requestId});
 else c.send('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'});
});
c.on('Runtime.exceptionThrown', ({exceptionDetails:d})=>{errors.push(d.exception?.description||d.text);console.log(errors.at(-1))});
try{
 for(const domain of ['Page','Runtime','Network','Fetch'])await c.send(domain+'.enable');
 await c.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,mobile:false,deviceScaleFactor:1});
 const dashboard=()=>wait(()=>!!document.querySelector('#learning-home')?.shadowRoot?.querySelector('#screen')?.offsetWidth);
 const home=()=>read(()=>document.querySelector('#learning-home').shadowRoot.querySelector('[data-do=home]').click());
 const open=async role=>{
   await dashboard();
   await read(r=>document.querySelector('#learning-home').shadowRoot.querySelector('[data-do=test][data-test='+r+']').click(),role);
   await ready();
 };
 const ready=async()=>{
   await wait(()=>!!App.SCO_FRAME?.contentDocument?.querySelector('[data-test-slider]')?.offsetWidth);
   await pause(450);
 };
 const click=sel=>read(s=>{
   const d=App.SCO_FRAME.contentDocument, target=d.querySelector(s);
   if(!target||target.disabled)throw Error('Missing '+s);
   target.click();
 },sel);
 const progress=()=>read(()=>App.SCO_FRAME.contentDocument.querySelector('[data-test-progress]').value);
 const at=i=>click('[data-test-index="'+i+'"]');
 const fill=async(i)=>{
    const rows=await read(()=>App.SCO_FRAME.contentDocument.querySelectorAll('.block:not([data-test-inactive]) .js-dropdown-btn').length);
    if(!rows)await click('.block:not([data-test-inactive]) .mcq-item__label');
    else for(let j=0;j<rows;j++){
      await read(n=>App.SCO_FRAME.contentDocument.querySelectorAll('.block:not([data-test-inactive]) .js-dropdown-btn')[n].click(),j);
      await pause(80);
      await read(n=>{
        const list=App.SCO_FRAME.contentDocument.querySelectorAll('.block:not([data-test-inactive]) .js-dropdown-list')[n];
        const entries=[...list.querySelectorAll('.js-dropdown-list-item')];
        if(!entries.length)throw Error('no options');
        entries[entries.length-1].click();
      },j);
      await pause(70);
      if(j<rows-1)assert.equal(await progress(),i,'partial matching counted');
    }
    await pause(62);
    if(await progress()!==i+1)throw Error('Question '+(i+1)+', matching rows '+rows+', progress '+await progress());
 };
 for(const [area,path,counts] of [['ailit','/ailit/',[12,12]],['digcomp','/',[24,39]]]){
   await c.send('Page.navigate',{url:origin+path});
   await wait(p=>location.pathname===p && !!document.querySelector('#learning-home')?.shadowRoot?.querySelector('#screen')?.offsetWidth,path);
   for(const [k,role] of ['entry','final'].entries()){
     const count=counts[k],name=area+'-'+role;
     await open(role);
     console.log(name,'started');
     await at(count-1);
     assert(await read(()=>!App.SCO_FRAME.contentDocument.querySelector('.submit-all').offsetHeight));
     await click('.test-revisit');
     assert.equal(await read(()=>App.SCO_FRAME.contentDocument.querySelector('[aria-current=step]').dataset.testIndex),'0');
     await shot(name+'-start');
     await fill(0);
     await at(1);
     await at(0);
     assert(await read(()=>!!App.SCO_FRAME.contentDocument.querySelector('.mcq-item__label.is-selected,.dropdown__btn')?.offsetWidth));
     await pause(200);
     const id=await read(()=>App.activeContext.attemptId);
     await home();
     await open(role);
     assert.equal(id,await read(()=>App.activeContext.attemptId));
     assert.equal(await progress(),1,'restored answer missing');
     console.log(name,'resumed');
     for(let i=1;i<count;i++){
       if(i===count-1){
         await click('.test-revisit');
         assert.equal(await read(()=>App.SCO_FRAME.contentDocument.querySelector('[aria-current=step]').dataset.testIndex),String(count-2));
       } else await at(i===count-2?count-1:i);
       await fill(i);
     }
     await pause(220);
     await shot(name+'-all');
     const button='.submit-all .js-btn-action';
     assert(await read(sel=>{
       const b=App.SCO_FRAME.contentDocument.querySelector(sel);
       return b.offsetHeight>0 && b.getAttribute('aria-disabled')!=='true';
     },button));
     await click(button);
     await wait(()=>!!App.content.querySelector('#mf-report-title')?.offsetHeight);
     await wait(()=>!!window.jspdf?.jsPDF);
     const result=await read(r=>{
        const attempt=Object.values(App.state.assessmentAttempts[App.preferredFramework()]).flatMap(Object.values).find(t=>t.phase===r);
        return [attempt.completed,Object.keys(attempt.questions).length,attempt.maxScore,attempt.score];
     },role);
     console.log(name,'report',result);
     assert.equal(result[0],true);
     assert.equal(result[1],count);
     assert(result[2]>=result[3] && result[2]>0);
     await read(()=>[...App.content.querySelectorAll('button')].find(b=>/Antworten ansehen/.test(b.textContent)).click());
     await ready();
     assert.equal(await read(()=>App.activeContext.review),true);
     await at(count-1);
     assert.equal(await progress(),count);
     assert(await read(()=>App.SCO_FRAME.contentDocument.querySelector('.submit-all').hidden));
     await home();
     await dashboard();
     console.log(name,'review OK');
   }
 }
 assert.deepEqual(errors,[]);
} catch(e){
 console.log(await read(()=>[App.activeContext,App.SCO_FRAME?.contentDocument?.body.innerText?.slice(-250),App.content?.innerText?.slice(0,120),App.feedback?.innerText?.slice(0,120)]).catch(()=>null));
 await shot('failure');
 throw e;
}finally{c.close();await b.close()}
