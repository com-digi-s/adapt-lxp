import assert from 'node:assert/strict';
import {launchChromium,Cdp,waitFor,pause,evaluate} from './browser-harness.mjs';
import {writeFileSync} from 'node:fs';
const root=new URL(process.argv[2]||'http://127.0.0.1:8799/');
const browser=await launchChromium();
const c=await Cdp.connect(browser.pageWebSocketUrl);
const read=(fn,arg)=>evaluate(c,fn,arg);
const ready=fn=>waitFor(c,fn,undefined,45000);
const widths=[2465,1826,1440,1280,1153,1121,1025,1024,993,980,928,820,785,768,600,520,430,390,360,320];
const resize=async width=>{
  await c.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<600});
  await pause(125);
};
const shot=async (label,height=155)=>{
  const {data}=await c.send('Page.captureScreenshot',{format:'png',clip:{x:0,y:0,width:await read(()=>innerWidth),height,scale:1}});
  writeFileSync(label+'.png',Buffer.from(data,'base64'));
};
const violations=[];
async function clickSearch(){
 const {x,y}=await read(()=>{
  const rect=document.querySelector('#learning-home').shadowRoot.querySelector('#openFinder').getBoundingClientRect();
  return {x:rect.x+rect.width/2,y:rect.y+rect.height/2};
 });
 for(const type of ['mousePressed','mouseReleased'])await c.send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});
}
async function layout(name){
 for(const width of widths){
  await resize(width);
  const a=await read(()=>{
   const root=document.querySelector('#learning-home').shadowRoot;
   const box=sel=>root.querySelector(sel).getBoundingClientRect();
   const bar=box('.bar'),logo=box('.brand'),right=box('.nlinks'),trail=root.querySelector('#trail [aria-current=page] span');
   const finder=box('#lookup');
   const badge=root.querySelector('#trail .domain-badge');
   const button=badge?.closest('button').getBoundingClientRect();
   const readable=!badge||badge.offsetWidth>0&&badge.getBoundingClientRect().right<=button.right+1;
   const children=[...root.querySelector('.bar').children].filter(e=>e.offsetWidth).map(e=>e.getBoundingClientRect());
   return {readable,shift:finder.width?finder.x+finder.width/2-innerWidth/2:0,left:logo.x,right:innerWidth-right.right,height:bar.height,clipped:trail&&trail.scrollWidth>trail.clientWidth+1,
   overflow:children.some((b,i)=>b.x<0||b.right>innerWidth+1||(i&&b.x<children[i-1].right-1)),tools:box('.nlinks').x};
  });
  if(!a.readable||Math.abs(a.shift)>1||a.overflow||Math.abs(a.left-a.right)>2||a.left>22||a.height!==56||width>=1100&&a.clipped)violations.push([name,width,a]);
  if([2465,1826,1440,1153,1025,993,785,390,320].includes(width)){
   console.log(name,width,JSON.stringify(a));await shot('nav-'+name+'-'+width);
  }
  if(name==='kurs'){
   await clickSearch();
   await ready(()=>!!document.querySelector('#learning-home').shadowRoot.querySelector('#option0')?.offsetWidth);
   await pause(50);
   const check=await read(()=>{
    const root=document.querySelector('#learning-home').shadowRoot;
    const boxes=['#hits','#lookup','#quickQuery'].map(x=>root.querySelector(x).getBoundingClientRect());
    const tools=root.querySelector('.nlinks').getBoundingClientRect();
    const area=root.querySelector('.frameSwitcher').getBoundingClientRect();
    return boxes.slice(0,2).every(b=>Math.abs(b.x+b.width/2-innerWidth/2)<=1) &&
      (!tools.width||boxes[1].right<tools.x&&boxes[1].x>area.right)&&boxes.every(b=>b.x>=-1&&b.right<=innerWidth+1&&b.width>60)&&root.activeElement===root.querySelector('#quickQuery');
   });
   if(!check)violations.push(['search',width]);
   if(width===1826||width===390){
    await c.send('Input.insertText',{text:'Filterblase'});
    await ready(()=>document.querySelector('#learning-home').shadowRoot.querySelector('#matches strong:not(.menuHead)')?.textContent.includes('Filterblase'));
    await ready(()=>[...document.querySelector('#learning-home').shadowRoot.querySelectorAll('#matches .where')].some(item=>/· (Verstehen|Anwenden|Bewerten)$/.test(item.textContent)));
   }
   if([1826,1280,1025,785,390].includes(width))await shot('nav-suche-'+width,480);
   await read(()=>document.querySelector('#learning-home').shadowRoot.querySelector('#stopFinder').click());
  }
 }
}
try {
 await c.send('Page.enable');await c.send('Runtime.enable');
 await resize(1826);
 await c.send('Page.navigate',{url:new URL('ailit/',root).href});
 await ready(()=>!!document.querySelector('#learning-home')?.shadowRoot?.querySelector('#screen')?.offsetWidth);
 await layout('start');
 await resize(1826);
 await c.send('Page.navigate',{url:root.href});
 await ready(()=>location.pathname==='/'&&!!document.querySelector('#learning-home')?.shadowRoot?.querySelector('#screen')?.offsetWidth);
 await layout('digital');await resize(1826);
 await c.send('Page.navigate',{url:new URL('ailit/',root).href});
 await ready(()=>location.pathname==='/ailit/'&&!!document.querySelector('#learning-home')?.shadowRoot?.querySelector('#screen')?.offsetWidth);
 await resize(1826);
 await read(()=>App.launchSCO('sco-ba2a219edc574f7983a8fcb8a6f65d79','co-0001'));
 await ready(()=>document.querySelector('#learning-home').shadowRoot.querySelector('#trail [aria-current=page] span')?.innerText.includes('Warum ein richtiges Ergebnis täuschen kann')&&!!App.SCO_FRAME.contentDocument.querySelector('.page .component')?.offsetHeight);
 await pause(500);
 await layout('kurs');await resize(1826);
 await read(()=>document.querySelector('#learning-home').shadowRoot.querySelector('#trail [data-level=course]').click());
 await pause(125);await shot('nav-geschwister',540);assert.deepEqual(violations,[]);
 console.log('Navigation OK');
}finally{c.close();await browser.close()}
