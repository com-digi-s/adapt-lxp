import {launchChromium, Cdp, waitFor, evaluate, pause} from './browser-harness.mjs';
import assert from 'node:assert/strict';
import {createInterface} from 'node:readline';
const start = new URL(process.argv[2] || 'http://127.0.0.1:8799/');
assert(['http://127.0.0.1:8799/', 'https://lxp.crealabs.org/'].includes(start.href));
const { origin } = start;
const browser=await launchChromium();
const c=await Cdp.connect(browser.pageWebSocketUrl);
const lines=createInterface({input:process.stdin});
const ready=()=>new Promise(resolve=>lines.once('line', resolve));
const read=(fn,arg)=>evaluate(c,fn,arg);
const wait=(fn,arg)=>waitFor(c,fn,arg,50000);
const current={};
const observed=[];
c.on('Network.responseReceived',({response:r})=>{
 const u=new URL(r.url); if(u.origin!==origin) return;
 if(/\/$|config.json|lxp-contract|mount.js|cache-wechsel|aktuell/.test(u.pathname)){
   console.log(r.status,u.pathname,r.fromDiskCache?'disk':'',r.headers['cache-control']||'');
 }
 observed.push(u.pathname);
});
c.on('Runtime.exceptionThrown',({exceptionDetails:d})=>console.log('Error',d.exception?.description||d.text));
for(const domain of ['Page','Runtime','Network'])await c.send(domain+'.enable');
async function enter(path,query=''){
 await c.send('Page.navigate',{url:'about:blank'});
 await wait(()=>location.href==='about:blank');
 await c.send('Page.navigate',{url:origin+path+query});
 await wait(()=>!!document.querySelector('#learning-home')?.shadowRoot?.querySelector('[data-do=module]')?.offsetWidth);
 return read(()=>{
  const key='comdigis:notes:'+App.contract.package.id;
  return {version:[...document.scripts].find(s=>s.text.includes('Lernansicht:start'))?.text.match(/lernansicht-[a-z0-9]+/)?.[0],
    key, note:localStorage.getItem(key),bookmark:App.state.frameworkBookmarks[App.preferredFramework()]?.scoId,
    revision:App.contract.package.revision, courses:document.querySelector('#learning-home').shadowRoot.querySelector('#areaSize').textContent};
 });
}
async function prime(path){
 const first=await enter(path);
 await read(key=>{
   localStorage.setItem(key,'Besuch vor der Umstellung');
   const root=document.querySelector('#learning-home').shadowRoot;
   const mod=root.querySelector('[data-do=module]');
   if(mod.getAttribute('aria-expanded')!=='true')mod.click();
   root.querySelector('#modules [data-do=course]').click();
 },first.key);
 await wait(()=>!!window.App?.SCO_FRAME?.contentDocument?.querySelector('.menu-item__button, .boxmenu-item__button')?.offsetWidth);
 await read(()=>window.App.SCO_FRAME.contentDocument.querySelector('.menu-item__button, .boxmenu-item__button').click());
 await wait(()=>window.App?.SCO_FRAME?.contentDocument?.querySelector('.page .component')?.offsetHeight);
 await pause(1200);
 await read(()=>document.querySelector('#learning-home').shadowRoot.querySelector('[data-do=home]').click());
 await pause(450);
 current[path]=await enter(path);
 assert.equal(current[path].note,'Besuch vor der Umstellung');
 console.log('PREPARED',path,current[path]);
}
async function check(path,query='',mustChange=true){
 const a=await enter(path,query),b=current[path];
 console.log('AFTER',path,a);
 assert.equal(a.note,b.note);
 assert.equal(a.courses,b.courses);
 assert.equal(a.revision,b.revision);
 assert.equal(a.bookmark,b.bookmark);
 if(mustChange)assert.notEqual(a.version,b.version);
 return a.version;
}
try{
 for (const path of ['/ailit/','/']) await prime(path);
 console.log('PROFILE READY');
 for (;;) {
   const mode=await ready();
   if(mode==='close')break;
   try{
    observed.length=0;
    for(const p of ['/ailit/','/']) await check(p,mode.startsWith('?')?mode:'',mode!=='before');
    console.log('VERIFIED',mode);
   }catch(e){console.error(e.message)}
 }
}finally{lines.close();c.close();await browser.close()}
