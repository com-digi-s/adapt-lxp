// node cards-check.mjs http://127.0.0.1:8799/
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Cdp, capture, evaluate, launchChromium, waitFor, pause } from './browser-harness.mjs';

const start = new URL(process.argv[2] || 'http://127.0.0.1:8799/');
assert(['http://127.0.0.1:8799/', 'https://lxp.crealabs.org/'].includes(start.href));
const { catalog } = JSON.parse(readFileSync(new URL('./search.json', import.meta.url)));

async function test(area) {
  const browser = await launchChromium();
  let cdp;
  try {
    cdp = await Cdp.connect(browser.pageWebSocketUrl);
    const courses = catalog[area].flatMap(m => m.courses);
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

    const sample= area==='ailit'?8:0;
    const all=process.argv.includes('--all') && start.hostname==='127.0.0.1';
    for (const [i,course] of courses.entries()) {
      const feedback=area==='ailit' && i===9;
      if(!all && !feedback && !(area==="digcomp" && i===9) && i!==sample)continue;
      const expected=course.pages.length;
      await size(1440);
      await cdp.send('Page.navigate',{url:new URL(path,start).href});
      await until(p=>location.pathname===p && window.App && !App.activeContext &&
          !!document.querySelector('#learning-home')?.shadowRoot?.querySelector('#screen')?.offsetWidth,path);
      await read(id=>{ App.launchSCO(id,null); },course.id);
      await until(([id,n])=>{
        const doc=window.App?.SCO_FRAME?.contentDocument;
        const boxes=[...(doc?.querySelectorAll('.boxmenu-item__inner')||[])];
        return App.activeContext?.scoId===id && boxes.length===n && doc.querySelector('link[data-learning-skin]')?.sheet &&
          boxes.every(b=>b.querySelector('.menu-item__button')?.offsetWidth && b.checkVisibility({opacityProperty:true,visibilityProperty:true}) && [...b.querySelectorAll('img')].every(im=>im.complete));
      },[course.id,expected]);
      await read(async()=>{await App.SCO_FRAME.contentDocument.fonts.ready});
      await pause(150);
      const header=await read(()=>{
        const doc=App.SCO_FRAME.contentDocument;
        return {title:doc.querySelector('.menu__title')?.innerText.trim(),body:doc.querySelector('.menu__body')?.innerText.trim(),generic:doc.body.innerText.includes('Inhalte des Kurses')};
      });
      assert(header.title?.endsWith(course.title) && !!header.body && !header.generic,course.title+' '+JSON.stringify(header).slice(0,200));
      if(area==='ailit' && i===8)assert(header.body.includes('Visualisierungen und Prototypen entwickeln'));
      const contents=await read(()=>{
        const doc=App.SCO_FRAME.contentDocument, trigger=doc.querySelector('.markledge-course-home');
        const panel=doc.querySelector('#lxp-contents');
        if(!panel || !trigger?.offsetWidth) return {missing:true,trigger:trigger?.outerHTML};
        trigger.click();
        const data={
          opened:!!panel.offsetWidth,
          pages:[...panel.querySelectorAll('a[href][data-page]')].map(a=>[a.dataset.page,a.textContent]),
          labels:[...panel.querySelectorAll('[data-learning-domain]')].map(el=>el.textContent),
        };
        trigger.click();
        return {...data,closed:!panel.offsetWidth};
      });
      const order=new Map(course.menus.map((menu,n)=>[menu.id,n]));
      const list=[...course.pages].sort((a,b)=>(order.get(a.parentId)??-1)-(order.get(b.parentId)??-1));
      assert.deepEqual(contents,{opened:true,pages:list.map(p=>[p.id,p.title]),labels:[...new Set(list.map(p=>p.domain))],closed:true},course.title+' '+JSON.stringify(contents));
      for(const width of [1440,840,390]) {
        await size(width);
        await pause(140);
        const info=await read(()=>{
          const doc=App.SCO_FRAME.contentDocument;
          const cards=[...doc.querySelectorAll('.boxmenu-item__inner')];
          const sel=['.boxmenu-item__image','.domain-badge','.boxmenu-item__title','.boxmenu-item__body','.boxmenu-item__progress','.boxmenu-item__button'];
          // Adapt puts the cover alt text in a separate screen-reader label.
          const covers=cards.map(card=>{
            const image=card.querySelector('.boxmenu-item__image');
            const label=card.querySelector('.boxmenu-item__details-inner > .aria-label');
            return {
              loaded:!!image?.naturalWidth && image.offsetHeight>0,
              alt:!!label?.textContent.trim() && label.checkVisibility({visibilityProperty:true}),
              caption:!!card.querySelector('.boxmenu-item__attribution')?.getClientRects().length
            };
          });
          const rows=cards.map(b=>[b,...sel.map(s=>b.querySelector(s))].map(e=>{
            if(!e) return null;
            const r=e.getBoundingClientRect();
            return [r.top,r.bottom,r.x,r.right,e.scrollWidth-e.clientWidth];
          }));
          return {rows,covers,viewport:doc.documentElement.clientWidth,
            units:cards.map(b=>[b.closest('[data-adapt-id]').dataset.adaptId,b.querySelector('.domain-badge')?.textContent,
                b.querySelector('.boxmenu-item__body')?.innerText.trim().length>0,b.querySelector('button')?.innerText.trim()])};
        });
        assert.deepEqual(info.units,list.map(p=>[p.id,p.domain,true,'Öffnen']),course.title+' NOT MATCHED '+JSON.stringify(info.units));
        for(const [j,cover] of info.covers.entries()){
          assert(cover.loaded && (area!=="ailit" || cover.alt) && !cover.caption,course.title+' '+width+' cover '+j+' '+JSON.stringify(cover));
        }
        if(width>=800){
          const counts=new Map();
          for(const [box] of info.rows)counts.set(box[0],(counts.get(box[0])||0)+1);
          assert.deepEqual([...counts.values()],expected===7?[3,2,2]:expected===4?[2,2]:[expected],course.title+' grid');
          // Bound the gaps even if every card in the row is equally stretched.
          for(const row of info.rows){
            const [,image,badge,title,,progress,action]=row;
            assert(badge[0]-image[1]<32,'Image to badge on '+course.title);
            assert(title[0]-badge[1] < 18 && action[0]-progress[1] < 32, 'Grid stretched on '+course.title);
            assert(row[0][1]-action[1]<36, 'Excess space after button');
          }
        }
        if(i===sample || feedback || area==='digcomp' && [2,3,5,9,10,12].includes(i))await capture(cdp,process.cwd(),'cards-'+area+'-'+i+'-'+width+'.png');
        for(const [j,row] of info.rows.entries()){
          const label=area+' '+i+' '+width+' '+j;
          const rect=row[0];
          assert(rect[2]>=-1 && rect[3]<=info.viewport+1 && rect[4]<=1,label+' card overflow');
          let bottom=rect[0];
          for (const part of row.slice(1).filter(Boolean)){
            assert(part[0]>=bottom-1 && part[1]<=rect[1]+1 && part[4]<=1,label+' clipped or overlapping '+JSON.stringify(row));
            bottom=part[1];
          }
          if(!j)continue;
          if(width<600)assert(rect[0]>=info.rows[j-1][0][1],label+' stacked');
          else if(rect[0]!==info.rows[j-1][0][0]) {
            assert(rect[0]>=info.rows[j-1][0][1],label+' overlapping rows');
          } else {
            assert(rect[2]>=info.rows[j-1][0][3],label+' separate columns');
            row.forEach((v,k)=>{const a=info.rows[j-1][k];if(a&&v)assert(Math.abs(a[0]-v[0])<1,label+' misaligned '+k+' '+JSON.stringify(info.rows))});
          }
        }
      }
      console.log(area,i,expected,'OK');
    }
    assert.deepEqual(errors,[]);
  } finally {cdp?.close();await browser.close()}
}
for(const area of ['digcomp','ailit']) await test(area);
