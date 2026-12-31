// node acceptance.mjs http://127.0.0.1:8799/
import assert from 'node:assert/strict';
import {
  Cdp, capture, dispatchKey, evaluate, launchChromium, pause, waitFor,
} from './browser-harness.mjs';

const start = new URL(process.argv[2] || 'http://127.0.0.1:8799/');
assert(['http:', 'https:'].includes(start.protocol) && start.pathname === '/' &&
  !start.username && !start.password && !start.search && !start.hash, 'Supply a root URL');
const areas = {
  digcomp: {
    path: '/', id: 'fw-digcomp-22', modules: 5, courses: 14,
    title: 'Analoges und Digitales Internet', page: '6ae22a899986b02e23cb95ab',
    sco: 'sco-dd70dd47353140d58617410733d42aa3',
  },
  ailit: {
    path: '/ailit/', id: 'fw-ailit-2026', modules: 4, courses: 19,
    title: 'KI im Alltag erkennen', page: 'co-0001',
    sco: 'sco-4e75e4ecfcec4c3d84eb2cec8c25b007',
  },
};
const glossaryTarget = {
  title: 'Eine KI-Antwort anhand ihrer Quelle berichtigen', page: 'co-0002',
  sco: 'sco-edd062481a85419fb05cb868a673eca2',
};

async function exercise(cdp, width, height) {
  const mobile = width < 600;
  const label = mobile ? 'Mobil' : 'Desktop';
  const errors = [];
  const read = (fn, arg) => evaluate(cdp, fn, arg);
  const until = (fn, arg) => waitFor(cdp, fn, arg, 45_000);
  const shot = name => capture(cdp, process.cwd(), `QA-${label}-${name}.png`);
  const text = sel => read(s =>
    document.querySelector('#learning-home').shadowRoot.querySelector(s)?.innerText.trim(), sel);

  // Only the requested site and read-only HTTP requests. Never submit answers.
  cdp.on('Fetch.requestPaused', ({ requestId, request }) => {
    const url = new URL(request.url);
    const allowed = ['data:', 'blob:'].includes(url.protocol) ||
      (url.origin === start.origin && ['GET', 'HEAD'].includes(request.method));
    const command = allowed
      ? cdp.send('Fetch.continueRequest', { requestId })
      : cdp.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
    command.catch(error => console.warn(error.message));
    if (!allowed) console.warn('Blocked', request.method, url.origin, url.pathname);
  });
  cdp.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => {
    const msg = d.exception?.description || d.text;
    errors.push(msg);
    console.error(msg);
  });
  cdp.on('Network.responseReceived', ({ response }) => {
    if (response.status >= 400 && new URL(response.url).origin === start.origin) {
      errors.push(`HTTP ${response.status} ${new URL(response.url).pathname}`);
    }
  });
  for (const domain of ['Page', 'Runtime', 'Network', 'Fetch']) await cdp.send(domain + '.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, mobile, deviceScaleFactor: 1 });
  if (mobile) await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });

  // Use Chromium hit testing and actual pointer/touch events, including in dialogs.
  async function click(sel) {
    console.log(label, sel);
    await until(s => {
      const el = document.querySelector('#learning-home')?.shadowRoot?.querySelector(s);
      return el?.offsetWidth && el.offsetHeight && !el.disabled;
    }, sel);
    const { x, y, hit } = await read(async s => {
      const root = document.querySelector('#learning-home').shadowRoot;
      const el = root.querySelector(s);
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rect = el.getBoundingClientRect();
      const x = Math.round(rect.left + rect.width / 2);
      const y = Math.round(rect.top + rect.height / 2);
      return { x, y, hit: el.contains(root.elementFromPoint(x, y)) };
    }, sel);
    assert(hit, `${sel} obscured at (${x},${y})`);
    if (mobile) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      for (const type of ['mousePressed', 'mouseReleased']) {
        await cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
      }
    }
  }

  async function checkLayout(name) {
    await pause(330);
    await shot(name);
    const overflow = await read(w => {
      const root = document.querySelector('#learning-home').shadowRoot;
      const nodes = [document.documentElement, root.host, ...root.querySelectorAll(
        '#screen, #top, .bar, #modules, #hits, #matches, #dialog, #inner, #frameworkMenu')];
      const issues = [];
      if (Math.abs(innerWidth - w) > 1) issues.push(['innerWidth', innerWidth, w]);
      for (const el of nodes) {
        if (!el.clientWidth) continue;
        const { left, right } = el.getBoundingClientRect();
        if (el.scrollWidth > el.clientWidth + 1 || left < -1 || right > w + 1) {
          issues.push([el.id || el.className || el.tagName, el.scrollWidth, el.clientWidth, left, right]);
        }
      }
      return issues;
    }, width);
    assert.deepEqual(overflow, [], `${label} ${name}: horizontal overflow ${JSON.stringify(overflow)}`);
  }

  async function dashboard(area) {
    const { path, courses, modules } = areas[area];
    await until(path => {
      const root = document.querySelector('#learning-home')?.shadowRoot;
      return location.pathname === path && window.App && !window.App.activeContext &&
        root?.querySelector('#screen')?.offsetWidth && root.querySelector('[data-do=module]')?.offsetWidth;
    }, path);
    const state = await read(() => {
      const root = document.querySelector('#learning-home').shadowRoot;
      return {
        view: root.querySelector('#areas').dataset.view,
        modules: root.querySelectorAll('[data-do=module]').length,
        tests: Array.from(root.querySelectorAll('[data-do=test]'), el => el.dataset.test),
        oldNav: !!document.querySelector('#main-navbar')?.offsetWidth,
        oldHome: !!window.App.dashboardFrame?.offsetWidth,
        nav: !!root.querySelector('nav [data-do=home]')?.offsetWidth,
      };
    });
    assert.deepEqual(state, { view: area, modules, tests: ['entry', 'final'],
      oldNav: false, oldHome: false, nav: true });
    assert((await text('#areaSize')).includes(courses + ' Kurse'));
  }

  async function turn(sel, target) {
    const old = await read(() => performance.timeOrigin);
    await click(sel);
    await dashboard(target);
    assert.notEqual(await read(() => performance.timeOrigin), old, 'No document navigation');
  }

  async function launched(area, role, target = null) {
    const { path, id } = areas[area];
    await until(p => location.pathname === p && !!window.App?.activeContext, path);
    const ctx = await read(() => window.App.activeContext);
    assert.equal(ctx.role, role);
    assert.equal(ctx.frameworkId, id);
    if (target) assert.equal(ctx.scoId, target.sco);
    else assert(ctx.assessmentId && ctx.attemptId && !ctx.review);
    await until(() => {
      const app = window.App;
      const page = app.SCO_FRAME?.contentDocument?.querySelector('#wrapper .page');
      return app.launchHost?.offsetHeight && page?.offsetHeight &&
        page.innerText.trim().length > 50 && page.querySelector('.component') &&
        page.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    });
    const content = await read(() => {
      const doc = window.App.SCO_FRAME.contentDocument;
      const page = doc.querySelector('#wrapper .page');
      return {
        path: doc.location.pathname,
        id: page.dataset.adaptId,
        hasTerm: /halluzination/i.test(page.textContent),
        controls: page.querySelectorAll('button, input, [role=button]').length,
      };
    });
    assert.equal(content.path, path + 'scos/' + ctx.scoId + '/index_lms.html');
    if (target) assert.equal(content.id, target.page, target.title);
    else assert(content.controls > 0, 'No test controls');
    await until(() => !!window.App.SCO_FRAME.contentDocument.querySelector('link[data-learning-skin]')?.sheet);
    const styles = await read(() => {
      const doc = window.App.SCO_FRAME.contentDocument;
      const title = [...doc.querySelectorAll('.page :is(.block__title, .component__title, .article__title, .page__title)')].find(t => t.offsetHeight && t.textContent.trim());
      if (!title) return null;
      const css = doc.defaultView.getComputedStyle(title);
      return {color:css.color, size:css.fontSize};
    });
    if(styles){
      console.log('Heading:', area, role, styles);
      assert.equal(styles.color, 'rgb(0, 128, 0)');
      if(!target) assert(parseFloat(styles.size) <= 17.61);
    }
    if (target === glossaryTarget) {
      assert(content.hasTerm, 'No Halluzination in loaded page');
      await until(() => {
        const doc = window.App.SCO_FRAME.contentDocument;
        const block = [...doc.querySelectorAll('.block[data-adapt-id]')].find(el=>el.textContent.includes('Bei einem falschen DOI'));
        const box = block?.getBoundingClientRect();
        return /Halluzination/i.test(block?.innerText) && box.top < doc.defaultView.innerHeight &&
          box.bottom > 0 && block.checkVisibility({ opacityProperty: true, visibilityProperty: true });
      });
    }
    // The question mark within a lesson or test must not leave the current session.
    if(target!==glossaryTarget){
      const inMenu=await read(()=>!document.querySelector('#learning-home').shadowRoot.querySelector('.nHelp').offsetWidth);
      if(inMenu) await click('#more');
      await click(inMenu?'#moreMenu [data-do=help]':'.nHelp');
      await until(()=>document.querySelector('#learning-home').shadowRoot.querySelector('#tour').open);
      const steps=Number((await text('#tourCount')).match(/\d+$/)[0]);
      assert(steps>=4 && steps<=7);
      const labels=[];
      for(let i=0;i<steps;i++){
        labels.push(await text('#tourTitle'));
        await click('#tourNext');
      }
      assert(labels.includes('Suche und Glossar') && labels.includes('Erfahrungspunkte und Speicherung'));
      assert(!labels.includes('Einen Kurs starten'));
      assert(labels.includes(role === 'learning' ? 'Im Kurs navigieren' : 'Selbsttest wechseln'));
      const after=await read(()=>{
        const doc=window.App.SCO_FRAME.contentDocument;
        return [App.activeContext.launchId,App.activeContext.scoId,doc.querySelector('#wrapper .page').dataset.adaptId,document.querySelector('#learning-home').shadowRoot.querySelector('#tour').open];
      });
      assert.deepEqual(after,[ctx.launchId,ctx.scoId,content.id,false]);
    }
    console.log(label, path, role, ctx.scoId, content.id);
    await checkLayout(area + '-' + (target === glossaryTarget ? 'Suchziel' : role));
    await click('[data-do=home]');
    await dashboard(area);
  }

  async function courseMenu(area) {
    const target=areas[area];
    await until(sco => window.App?.activeContext?.scoId===sco && !!window.App.SCO_FRAME.contentDocument?.querySelector('.menu-item__button, .boxmenu-item__button')?.offsetWidth,target.sco);
    await pause(900);
    const state=await read(()=>{
      const doc=window.App.SCO_FRAME.contentDocument;
      const root=document.querySelector('#learning-home').shadowRoot;
      return {popup:!!root.querySelector('dialog[open]')||!!doc.querySelector('.is-bookmarking, .notify__popup')?.offsetWidth, path:location.pathname, hash:location.hash,
        course:doc.location.pathname, text:doc.body.innerText};
    });
    assert.equal(state.popup,false);
    assert.equal(state.path,target.path);
    assert.equal(state.hash,'');
    assert.equal(state.course,target.path+'scos/'+target.sco+'/index_lms.html');
    assert(state.text.includes(target.title),state.text.slice(0,200));
    await checkLayout(area+'-Kurs');
    console.log(label, area,'direct course OK');
  }

  async function tryCourses(area) {
    if (!process.argv.includes('--courses')) for (const role of ['entry', 'final']) {
      await click(`[data-do=test][data-test=${role}]`);
      await launched(area, role);
    }
    const module = '[data-do=module]';
    const expanded = await read(s => document.querySelector('#learning-home').shadowRoot
      .querySelector(s).getAttribute('aria-expanded'), module);
    if (expanded === 'true') await click(module);
    await click(module);
    await checkLayout(area + '-Module');
    await click('#modules [data-do=course]');
    await courseMenu(area);
    await read(() => window.App.SCO_FRAME.contentDocument.querySelector('.menu-item__button, .boxmenu-item__button').click());
    await launched(area, 'learning', areas[area]);
    if(process.argv.includes('--courses')){
      await click('#resume');
      await launched(area,'learning',areas[area]);
    }
  }

  async function search() {
    await click(mobile ? '#openFinder' : '#quickQuery');
    await until(() => document.querySelector('#learning-home').shadowRoot.activeElement?.id === 'quickQuery');
    await cdp.send('Input.insertText', { text: 'Halluzination' });
    await until(() => document.querySelector('#learning-home').shadowRoot
      .querySelector('#matches .find strong')?.innerText.trim() === 'Halluzination');
    await checkLayout('Suche');
    await dispatchKey(cdp, 'Enter');
    await until(() => document.querySelector('#learning-home').shadowRoot
      .querySelector('dialog[open] .definition')?.offsetWidth);
    assert.equal(await text('#dialogTitle'), 'Halluzination');
    assert.match(await text('.origin'), /OECD/);
    assert((await text('.definition')).length > 30);
    await checkLayout('Definition');
    await click('[data-do=fromGlossary]');
    await until(() => document.querySelector('#learning-home').shadowRoot
      .querySelector('.passage mark')?.offsetWidth);
    assert.match(await text('.passage mark'), /Halluzination/i);
    assert.equal(await text('#dialogTitle'), glossaryTarget.title);
    assert.equal(await read(() => location.pathname), '/');
    await checkLayout('Fundstelle');
    await click('[data-do=openSection]');
    await launched('ailit', 'learning', glossaryTarget);
  }

  try {
    const { errorText } = await cdp.send('Page.navigate', { url: start.href });
    assert(!errorText, errorText);
    await dashboard('digcomp');
    await checkLayout('Start');
    await turn('#nextArea', 'ailit');
    await checkLayout('KI');
    await tryCourses('ailit');
    await turn('#prevArea', 'digcomp');
    await tryCourses('digcomp');
    await click('#changeFrame');
    await checkLayout('Navigation');
    await turn('[data-select-frame=ailit]', 'ailit');
    await click('#changeFrame');
    await turn('[data-select-frame=digcomp]', 'digcomp');
    await search();
    await click(mobile ? '#openFinder' : '#quickQuery');
    await until(() => document.querySelector('#learning-home').shadowRoot.activeElement?.id === 'quickQuery');
    await cdp.send('Input.insertText', {text:'Browsen, Suchen und Filtern von Informationen'});
    await until(() => document.querySelector('#learning-home').shadowRoot.querySelector('#option0 .where')?.innerText.startsWith('Kurs ·'));
    await click('#option0');
    await courseMenu('digcomp');
    await click('[data-do=home]');
    await dashboard('digcomp');
    assert.deepEqual(errors, [], 'Browser errors: ' + errors.join('; '));
    console.log(`${label}: OK (${width} × ${height})`);
  } catch (error) {
    await shot('Fehler').catch(() => {});
    console.error(await read(() => ({
      path: location.pathname,
      role: window.App?.activeContext?.role,
      frame: window.App?.SCO_FRAME?.contentWindow?.location.href,
      page: window.App?.SCO_FRAME?.contentDocument?.querySelector('.page')?.dataset.adaptId,
      dialog: document.querySelector('#learning-home')?.shadowRoot?.querySelector('dialog[open] h2')?.innerText,
    })).catch(() => null), errors);
    throw error;
  }
}

for (const [width, height] of [[1440, 960], [390, 844]].filter(([w])=>!process.env.LXP_TEST_WIDTH||w===Number(process.env.LXP_TEST_WIDTH))) {
  const browser = await launchChromium();
  let cdp;
  try {
    cdp = await Cdp.connect(browser.pageWebSocketUrl);
    await exercise(cdp, width, height);
  } finally {
    cdp?.close();
    await browser.close();
  }
}
