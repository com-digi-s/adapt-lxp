import assert from 'node:assert/strict';
import fs from 'node:fs';
const base='http://127.0.0.1:45487/session';
async function request(path='',data={},method='POST'){
 const res=await fetch(base+path,{method,headers:{'Content-Type':'application/json'},body:method!=='POST'?undefined:JSON.stringify(data)});
 const {value}=await res.json(); if(!res.ok)throw Error(value.message);return value
}
const {sessionId}=await request('',{capabilities:{alwaysMatch:{browserName:'firefox','moz:firefoxOptions':{binary:process.env.FIREFOX_BINARY || undefined,args:['-headless'],prefs:{'browser.shell.checkDefaultBrowser':false}}}}});
const cmd=(p,v,m)=>request('/'+sessionId+p,v,m);
try{
 await cmd('/window/rect',{width:1200,height:1350});
 const baseUrl=process.argv[2] || 'http://127.0.0.1:8799/';
 assert(['http://127.0.0.1:8799/', 'https://lxp.crealabs.org/'].includes(baseUrl));
 const all=baseUrl.includes('127.0.0.1');
 const catalog=JSON.parse(fs.readFileSync('search.json')).catalog;
 const read=script=>cmd('/execute/sync',{script,args:[]});
 for(const area of ['ailit','digcomp']){
  const courses=catalog[area].flatMap(m=>m.courses);
  for(const [i,course] of courses.entries()){
   if(!all && !(area==='ailit'?[9,10]:[0]).includes(i))continue;
   await cmd('/url',{url:'about:blank'});
   await cmd('/url',{url:baseUrl+(area==='ailit'?'ailit/':'')+'#course='+course.id});
   let dims;
   for(let tries=0; tries<45; tries++){
     await new Promise(r=>setTimeout(r,190));
     dims=await read(`const d=window.App?.SCO_FRAME?.contentDocument;
       const box=d?.querySelector('.boxmenu__item-container-inner');
       if(!box||!box.offsetHeight||d.fonts.status!=='loaded'||!d.querySelector('link[data-learning-skin]')?.sheet)return;
       const cards=[...box.querySelectorAll('.boxmenu-item__inner')];
       if(!cards.length||!cards[0].checkVisibility({opacityProperty:true})||[...box.querySelectorAll('img')].some(im=>!im.naturalWidth))return;
       const r=e=>e?.getBoundingClientRect();
       return cards.map(c=>{
         const sel=s=>r(c.querySelector(s)),tag=sel('.domain-badge'),title=sel('.menu-item__title'),button=sel('.menu-item__button'),progress=sel('.menu-item__progress');
         const image=sel('.boxmenu-item__image'),label=c.querySelector('.boxmenu-item__details-inner > .aria-label');
         return {top: title.top,gap:tag?title.top-tag.bottom:0,buttonGap:button.top-progress.bottom,row:r(c).top,end:r(c).bottom-button.bottom,height:r(box).height,
           coverGap:image?.height && tag ? tag.top-image.bottom : null,
           alt:!!label?.textContent.trim() && label.checkVisibility({visibilityProperty:true}),
           caption:!!c.querySelector('.boxmenu-item__attribution')?.getClientRects().length};
       });`);
     if(dims)break;
   }
   assert(dims && dims.length===course.pages.length,course.title);
   if(area==='ailit')assert(dims.every(r=>r.alt && !r.caption && r.coverGap!==null && r.coverGap>=-1 && r.coverGap<32),course.title+' covers '+JSON.stringify(dims));
   if(area==='ailit' && [9,10].includes(i))fs.writeFileSync('ff-'+i+'.png',Buffer.from(await cmd('/screenshot',{},'GET'),'base64'));
   assert(dims.every(r=>Math.abs(r.top-dims.find(p=>p.row===r.row).top)<1 && r.gap<18 && r.buttonGap<32 && r.end<44 && r.coverGap!==null && r.coverGap>=-1 && r.coverGap<32),course.title+' '+JSON.stringify(dims));
   console.log(area,i,dims[0].height);
  }
 }
}finally{await cmd('',{},'DELETE')}
