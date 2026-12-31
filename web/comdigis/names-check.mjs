// node names-check.mjs [http://127.0.0.1:8799/ | https://lxp.crealabs.org/]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lessonPaths } from './lesson-paths.mjs';
import { Cdp, capture, evaluate, launchChromium, waitFor } from './browser-harness.mjs';

const start = new URL(process.argv[2] || 'http://127.0.0.1:8799/');
assert(['http://127.0.0.1:8799/', 'http://127.0.0.1:18766/', 'https://lxp.crealabs.org/'].includes(start.href));
const json = file => JSON.parse(readFileSync(new URL(file, import.meta.url)));
const { catalog } = json('./search.json');

// Only change in-memory component records for the synchronous render. Never
// save the fixture or touch a user's browser profile.
function showProgress(scores) {
  const root = document.querySelector('#learning-home').shadowRoot;
  const radar = root.querySelector('#radar');
  const empty = radar.textContent;
  const original = App.state.scoStates;
  try {
    const first = Object.keys(scores)[0];
    App.state.scoStates = { [first]: { native: { format: 1, components: { a: { state: {} } } } } };
    App.home.show();
    const unknown = radar.textContent;
    App.state.scoStates = {};
    for (const [id,score] of Object.entries(scores)) {
      const components = [0,25,50,75].map(n => ({ state: { _isComplete: n < score } }));
      App.state.scoStates[id] = { native: { format: 1, components } };
    }
    const date = new Date().toLocaleDateString('sv-SE');
    App.state.scoStates[first].activityMs = { [date]: 720000 };
    App.home.show();
    return { empty, unknown };
  } finally { App.state.scoStates = original; }
}

async function measure() {
  await document.fonts.ready;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const root = document.querySelector('#learning-home').shadowRoot;
  const screen = root.querySelector('#screen');
  const errors = [];
  const path = root.querySelector('#paths');
  const courses = [...path.querySelectorAll('.steps button')];
  const modules = [...root.querySelectorAll('#radar button[data-do=jump]')];
  const drawing = root.querySelector('#radar svg');
  if (screen.scrollWidth > screen.clientWidth + 1) errors.push('horizontal overflow');
  if (!drawing || root.querySelector('#radar .legend')) errors.push('radar missing or repeated legend');
  for (const group of [courses, [...modules,drawing].filter(Boolean)]) {
    const boxes = [];
    for (const item of group) {
      const r = item.getBoundingClientRect();
      const box = item.closest('.box').getBoundingClientRect();
      const label = item.textContent || 'radar graphic';
      if (!r.width || !r.height || r.left < box.left-1 || r.right > box.right+1 ||
          r.top < box.top-1 || r.bottom > box.bottom+1 || r.right > innerWidth+1 || r.left < -1)
        errors.push('clipped: ' + label);
      for (const [other,o] of boxes) {
        if (r.left < o.right-1 && r.right > o.left+1 && r.top < o.bottom-1 && r.bottom > o.top+1)
          errors.push('overlap: ' + label + ' / ' + other);
      }
      boxes.push([label,r]);
      for (const el of item.querySelectorAll('span,strong,i')) {
        const t = el.getBoundingClientRect();
        if (t.x < r.x-1 || t.right > r.right+1 || t.y < r.y-1 || t.bottom > r.bottom+1 ||
            el.scrollWidth > el.clientWidth+1 || el.scrollHeight > el.clientHeight+1)
          errors.push('content overflow: ' + label);
      }
    }
  }
  return {
    errors, hidden: path.hidden,
    courses: courses.map(c => [c.querySelector('span').textContent, c.getAttribute('aria-label'), c.querySelector('i').className]),
    modules: modules.map(b => [b.querySelector('span').textContent, b.querySelector('strong').textContent]),
    pulse: !!root.querySelector('#pulse svg')
  };
}

async function exercise(area) {
  const path = area === 'ailit' ? '/ailit/' : '/';
  const { pathways } = json('./live' + path + 'lxp-contract.json');
  const modules = catalog[area];
  const courses = modules.flatMap(m => m.courses);
  const steps = pathways.flatMap(p => p.courseIds).map(id => courses.find(c => c.id === id));
  const lessons = (lessonPaths(catalog)[area] || []).flatMap(p=>p.lessons);
  if(area==='ailit') assert.equal(lessons.length,5);
  for (const {id,page} of lessons) {
    const title = courses.find(c=>c.id===id).pages.find(p=>p.id===page).title;
    steps.push({id,page,title});
  }
  const scores = {};
  const expected = modules.map(({ title,courses },i) => {
    let total = 0;
    for (const [j,course] of courses.entries()) {
      const score = i === 0 && steps.length ? [100,0,50][j % 3] : [100,25,75,0,50][i];
      scores[course.id] = score;
      total += score;
    }
    return [title,Math.round(total / courses.length) + ' %'];
  });
  const browser = await launchChromium();
  let cdp;
  try {
    cdp = await Cdp.connect(browser.pageWebSocketUrl);
    const read = (fn,arg) => evaluate(cdp,fn,arg);
    const errors = [];
    cdp.on('Fetch.requestPaused', ({ requestId, request }) => {
      const url = new URL(request.url);
      const allowed = request.method === 'GET' &&
        (url.origin === start.origin || ['data:', 'blob:'].includes(url.protocol));
      const action = allowed ? cdp.send('Fetch.continueRequest', { requestId }) :
        cdp.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
      action.catch(e => console.warn(e.message));
      if (!allowed) errors.push('Blocked ' + request.method + ' ' + url.pathname);
    });
    cdp.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => errors.push(d.exception?.description || d.text));
    for (const domain of ['Page', 'Runtime', 'Network', 'Fetch']) await cdp.send(domain + '.enable');
    await cdp.send('Network.setBypassServiceWorker', { bypass: true });
    const { errorText } = await cdp.send('Page.navigate', { url: new URL(path,start).href });
    assert(!errorText,errorText);
    await waitFor(cdp,p => location.pathname === p && window.App?.home &&
      !!document.querySelector('#learning-home')?.shadowRoot?.querySelector('#radar p')?.offsetWidth,path,45000);
    const { empty, unknown } = await read(showProgress,scores);
    assert.match(empty,/sobald Sie einen Kurs beginnen/);
    assert.match(unknown,/fehlen Fortschrittsdaten/);
    for (const width of [1440,1024,840,833,769,768,600,390,360,320]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width, height: width < 600 ? 844 : 960, mobile: width < 600, deviceScaleFactor: 1
      });
      const state = await read(measure);
      const name = ['names',start.hostname === '127.0.0.1' ? 'local':'public',area,width].join('-');
      if (state.errors.length || [1440,833,769,390,320].includes(width)) {
        for (const selector of (steps.length && width <= 832 ? ['#paths','#radar'] : ['#radar'])) {
          await read(async sel => {
            const root = document.querySelector('#learning-home').shadowRoot;
            root.querySelector(sel).closest('.box').scrollIntoView({ block:'center', behavior:'instant' });
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          },selector);
          await capture(cdp,process.cwd(),name + '-' + selector.slice(1) + '.png');
        }
      }
      assert.deepEqual(state.errors,[],name + ': ' + state.errors.join(', '));
      assert.equal(state.hidden,!steps.length,name);
      assert.deepEqual(state.courses,steps.map(({title,id,page},i) => page ? [
        title,(i+1)+' von '+lessons.length+': '+title,'station'
      ] : [
        title,title + ', ' + scores[id] + ' %',scores[id] ? 'done':'open'
      ]),name);
      assert.deepEqual(state.modules,expected,name);
      assert(state.pulse,name);
      console.log(name,'OK');
    }

    const clicks = await read(() => {
      const root = document.querySelector('#learning-home').shadowRoot;
      const jumps = [...root.querySelectorAll('#radar button')].map(button => {
        button.click();
        return root.activeElement?.getAttribute('aria-expanded') === 'true'
          ? root.activeElement.querySelector('.modtitle')?.textContent : null;
      });
      // Check every launch target without opening courses or persisting test progress.
      const launches = [];
      const launch = App.launchSCO;
      try {
        App.launchSCO = (id,page) => { launches.push([id,page]); };
        for (const button of root.querySelectorAll('#paths .steps button')) button.click();
      } finally { App.launchSCO = launch; }
      return { jumps,launches };
    });
    assert.deepEqual(clicks.jumps,modules.map(m => m.title));
    assert.deepEqual(clicks.launches,steps.map(c => [c.id,c.page??null]));
    assert.deepEqual(errors,[]);
    console.log(area,'OK: empty, unknown, progress, labels, status, click targets');
  } finally { cdp?.close(); await browser.close(); }
}
await Promise.all(['digcomp','ailit'].map(exercise));
