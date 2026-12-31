import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Cdp, capture, evaluate, launchChromium, waitFor } from './browser-harness.mjs';
const base = new URL(process.argv[2]||'http://127.0.0.1:8799/');
assert(['http://127.0.0.1:8799/','https://lxp.crealabs.org/'].includes(base.href));
const {quotes}=JSON.parse(readFileSync('search.json'));
assert.equal(quotes.length,13);
const browser=await launchChromium();
const c=await Cdp.connect(browser.pageWebSocketUrl);
const until=(fn,arg)=>waitFor(c,fn,arg,45000);
const read=(fn,arg)=>evaluate(c,fn,arg);
const click=sel=>read(s=>document.querySelector('#learning-home').shadowRoot.querySelector(s).click(),sel);
let last=-1;
async function check(path,change=true){
 await until(p=>location.pathname===p&&!!document.querySelector('#learning-home')?.shadowRoot?.querySelector('#screen')?.offsetWidth,path);
 const [text,by,ok]=await read(()=>{
  const panel=document.querySelector('#learning-home').shadowRoot.querySelector('.wald');
  const elements=['blockquote','figcaption'].map(sel=>panel.querySelector(sel));
  return [...elements.map(e=>e.innerText),elements.every(e=>e.offsetHeight>0&&e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().right<=innerWidth)];
 });
 const i=quotes.findIndex(([t,a])=>a===by&&text==='„'+t+(/[.!?…]$/u.test(t)?'':'.')+'“');
 assert(ok&&i!==-1,JSON.stringify([text,by,ok]));
 if(change)assert.notEqual(i,last);else assert.equal(i,last);
 console.log(path,change?'New':'Stable',i,by);
 last=i;
}
try{
 await c.send('Page.enable');await c.send('Runtime.enable');
 await c.send('Emulation.setDeviceMetricsOverride',{width:1440,height:940,deviceScaleFactor:1,mobile:false});
 await c.send('Page.navigate',{url:base.href});
 await check('/');
 await click('[data-do=module]');await check('/',false);
 await click('#nextArea');await check('/ailit/');
 await click('[data-do=module]');await click('#modules [data-do=course]');
 await until(()=>!!App.SCO_FRAME?.contentDocument?.querySelector('.menu-item__inner .domain-badge')?.offsetWidth);
 await click('.brand');await check('/ailit/');
 await c.send('Emulation.setDeviceMetricsOverride',{width:360,height:800,deviceScaleFactor:1,mobile:true});
 for(let i=0;i<3;i++){
  const before=await read(()=>performance.timeOrigin);
  await c.send('Page.reload',{ignoreCache:false});
  await until(t=>performance.timeOrigin!==t&&!!document.querySelector('#learning-home')?.shadowRoot?.querySelector('.wald')?.offsetWidth,before);
  await check('/ailit/');
 }
 await click('#prevArea');await check('/');
 await capture(c,process.cwd(),'quote-mobile.png');
 console.log('Quote rotation OK');
}finally{c.close();await browser.close()}
