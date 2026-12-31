// node performance-check.mjs http://127.0.0.1:8799/ 3
import assert from 'node:assert/strict';
import { launchChromium, Cdp, evaluate, waitFor } from './browser-harness.mjs';

const root = new URL(process.argv[2] || 'http://127.0.0.1:8799/');
assert(['http:', 'https:'].includes(root.protocol) && root.href === root.origin + '/');
const runs = Number(process.argv[3] || 3);
assert(Number.isInteger(runs) && runs >= 1 && runs <= 20);

// Stamp readiness in the page, not when the Node poll happens to see it.
// timeOrigin + now also measures across full document switches.
function install() {
  if (self !== top) return;
  const tasks = [];
  const observer = new PerformanceObserver(list => tasks.push(...list.getEntries()));
  observer.observe({type:'longtask', buffered:true});
  const now = () => performance.timeOrigin + performance.now();
  const visible = el => el?.offsetWidth && el.offsetHeight && !el.disabled &&
    el.checkVisibility({opacityProperty:true, visibilityProperty:true});
  const shadow = () => document.querySelector('#learning-home')?.shadowRoot;
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  async function measure(start, test) {
    do {
      await frame();
      if (!test()) continue;
      await frame(); // allow the first ready frame to paint
      if (!test()) continue;
      const end = now();
      tasks.push(...observer.takeRecords());
      const durations = tasks.filter(t => t.startTime + performance.timeOrigin >= start).map(t => t.duration);
      return {start, end, ms:Math.round(end-start), longTasks:durations.length,
        longTaskMs:durations.reduce((a,b) => a+b, 0)};
    } while (now() - start < 45000);
    throw new Error('Timed out waiting for visible result at ' + location.pathname);
  }
  const dashboard = measure(performance.timeOrigin, () => {
    const r = shadow();
    const ai = location.pathname === '/ailit/';
    return window.App && !App.activeContext && r?.querySelector('#areas')?.dataset.view === (ai?'ailit':'digcomp') &&
      r.querySelectorAll('[data-do=module]').length === (ai?4:5) &&
      visible(r.querySelector('[data-do=module]')) && visible(r.querySelector('#nextArea'));
  });
  window.lxpBench = {dashboard, measure, now, visible, shadow, frame};
}

async function trial(c) {
  const read = (fn,arg) => evaluate(c,fn,arg);
  const requests = [], errors = [], result = {};
  c.on('Fetch.requestPaused', ({requestId,request}) => {
    const u = new URL(request.url);
    const allow = ['data:','blob:'].includes(u.protocol) ||
      (u.origin === root.origin && ['GET','HEAD'].includes(request.method));
    const op = allow ? c.send('Fetch.continueRequest',{requestId})
      : c.send('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'});
    op.catch(e => console.warn(e.message));
    if (!allow) console.warn('Blocked',request.method,u.origin,u.pathname);
  });
  const resources=new Map();
  if(process.env.LXP_TRACE){
    c.on('Network.responseReceived',({requestId,response:r})=>{
      const entry=resources.get(requestId);
      if(entry){entry.cache=r.fromDiskCache||r.fromPrefetchCache;entry.status=r.status;}
    });
    c.on('Network.loadingFinished',({requestId,encodedDataLength, timestamp})=>{
      const e=resources.get(requestId);
      if(!e)return;
      console.log(e.path,Math.round((e.time-first)*1000),Math.round((timestamp-e.time)*1000),e.status,e.cache?'cache':encodedDataLength);
    });
  }
  let first;
  c.on('Network.requestWillBeSent', e => {
    if(process.env.LXP_TRACE){
      first??=e.timestamp;
      const path=new URL(e.request.url).pathname;
      if(path.startsWith('/'))resources.set(e.requestId,{time:e.timestamp,path:path.split('/').pop()||'index'});
    }
    if (new URL(e.request.url).origin === root.origin) requests.push(e.wallTime * 1000);
  });
  c.on('Network.responseReceived', ({response:r}) => {
    if (r.status >= 400) errors.push([r.status,new URL(r.url).pathname]);
  });
  c.on('Runtime.exceptionThrown', ({exceptionDetails:d}) => errors.push(d.exception?.description || d.text));
  for (const domain of ['Page','Runtime','Network','Fetch']) await c.send(domain + '.enable');
  await c.send('Emulation.setDeviceMetricsOverride',{width:1440,height:960,mobile:false,deviceScaleFactor:1});
  await c.send('Page.addScriptToEvaluateOnNewDocument',{source:'('+install.toString()+')()'});
  function record(label,{start,end,ms,longTasks,longTaskMs},clickTime) {
    const from = clickTime ?? start;
    result[label] = {ms:Math.round(end-from), requests:requests.filter(t=>t>=from-1 && t<=end).length,
      longTasks,longTaskMs};
  }
  async function dashboard(label,path,button) {
    let clickTime;
    if (button) {
      clickTime = await read(sel => {
        const el = lxpBench.shadow().querySelector(sel);
        const start = lxpBench.now();
        el.click();
        return start;
      },button);
    } else {
      const {errorText} = await c.send('Page.navigate',{url:root.href});
      assert(!errorText,errorText);
    }
    await waitFor(c,p => location.pathname === p && !!window.lxpBench,path,45000);
    record(label,await read(() => lxpBench.dashboard),clickTime);
  }
  await dashboard('coldDigComp','/');
  await dashboard('toAILit','/ailit/','#nextArea');
  await dashboard('backToDigComp','/','#prevArea');
  record('firstSearch',await read(() => {
    const {shadow,visible,now,measure} = lxpBench;
    const r = shadow(), q = r.querySelector('#quickQuery');
    const start = now();
    if (visible(q)) q.focus(); else r.querySelector('#openFinder').click();
    q.value = 'Filterblase';
    q.dispatchEvent(new InputEvent('input',{bubbles:true,data:q.value,inputType:'insertText'}));
    return measure(start,() => {
      const hit = r.querySelector('#matches .find strong');
      return visible(hit) && hit.textContent.includes('Filterblase') &&
        [...r.querySelectorAll('#matches .where')].some(el => visible(el) && /· (Verstehen|Anwenden|Bewerten)$/.test(el.textContent));
    });
  }));
  await read(() => document.querySelector('#learning-home').shadowRoot.querySelector('#stopFinder').click());
  // AILit presents actual lessons immediately; DigComp opens a category menu first.
  await dashboard('warmToAILit','/ailit/','#nextArea');
  record('courseToLessonTile',await read(async () => {
    const {shadow,visible,now,measure,frame} = lxpBench;
    const r = shadow(), mod = r.querySelector('[data-do=module]');
    if (mod.getAttribute('aria-expanded') !== 'true') mod.click();
    await frame();
    const course = r.querySelector('#modules [data-do=course]');
    if (!visible(course)) throw new Error('Course not visible');
    const start = now();
    course.click();
    return measure(start,() => {
      const doc = App.SCO_FRAME?.contentDocument;
      const tile = doc?.querySelector('.menu-item__button, .boxmenu-item__button');
      return App.activeContext?.role === 'learning' && visible(App.SCO_FRAME) && visible(tile) &&
        doc.body.innerText.includes('KI im Alltag erkennen') && !visible(doc.querySelector('.notify__popup'));
    });
  }));
  assert.deepEqual(errors,[]);
  return result;
}

const samples = [];
for (let run=1; run<=runs; run++) {
  const browser = await launchChromium();
  let c;
  try {
    c = await Cdp.connect(browser.pageWebSocketUrl);
    const sample = await trial(c);
    samples.push(sample);
    console.log(JSON.stringify({origin:root.origin,run,...sample}));
  } finally { c?.close(); await browser.close(); }
}
const medianMs = {};
for (const key of Object.keys(samples[0])) {
  const values = samples.map(s => s[key].ms).sort((a,b)=>a-b);
  medianMs[key]=(values[Math.floor((runs-1)/2)]+values[Math.floor(runs/2)])/2;
}
console.log(JSON.stringify({origin:root.origin,runs,medianMs}));
