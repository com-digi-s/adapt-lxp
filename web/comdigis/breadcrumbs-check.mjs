// node breadcrumbs-check.mjs http://127.0.0.1:8799/
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Cdp, evaluate, launchChromium, waitFor } from './browser-harness.mjs';

const start = new URL(process.argv[2] || 'http://127.0.0.1:8799/');
assert(['http://127.0.0.1:8799/', 'https://lxp.crealabs.org/'].includes(start.href));
const { catalog } = JSON.parse(readFileSync(new URL('./search.json', import.meta.url)));
const menuIds = ['6ae22a899986b05616cb95a8', '6ae22a899986b0349ccb95a9', '6ae22a899986b09a2dcb95aa'];
const choices = '#siblings button[data-node]';

async function exercise(cdp, area, mobile = false) {
  const modules = catalog[area], courses = modules[0].courses;
  const [first, second] = courses;
  // Only these three of the seven pages in the first DigComp course belong to A.
  const lessons = area === 'ailit' ? first.pages : [0, 4, 6].map(i => first.pages[i]);
  assert.deepEqual([modules.length, courses.length, lessons.length],
    area === 'ailit' ? [4, 7, 3] : [5, 3, 3]);
  const path = area === 'ailit' ? '/ailit/' : '/';
  const width = mobile ? 390 : 1826;
  const read = (fn, arg) => evaluate(cdp, fn, arg);
  const until = (fn, arg, timeout = 5000) => waitFor(cdp, fn, arg, timeout);
  const errors = [];
  cdp.on('Fetch.requestPaused', ({ requestId, request }) => {
    const url = new URL(request.url);
    const ok = ['GET', 'HEAD'].includes(request.method) &&
      (url.origin === start.origin || ['data:', 'blob:'].includes(url.protocol));
    const action = ok ? cdp.send('Fetch.continueRequest', { requestId }) :
      cdp.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
    action.catch(e => console.warn(e.message));
    // The existing second DigComp course includes this CDN request in course.json.
    // Keep it blocked; navigation must function without loading third-party code.
    if (!ok && area==='digcomp' && request.method==='GET' && url.href==='https://code.jquery.com/ui/1.12.1/jquery-ui.min.js')
      console.warn('Blocked legacy DigComp script:',url.href);
    else if (!ok) errors.push('Blocked ' + request.method + ' ' + url.pathname);
  });
  cdp.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => errors.push(d.exception?.description || d.text));
  for (const domain of ['Page', 'Runtime', 'Network', 'Fetch']) await cdp.send(domain + '.enable');
  await cdp.send('Network.setBypassServiceWorker', { bypass: true });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height: mobile ? 844 : 960, mobile, deviceScaleFactor: 1 });
  if (mobile) await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });

  async function click(sel) {
    console.log(area, width, sel);
    await until(s => {
      const el = document.querySelector('#learning-home')?.shadowRoot?.querySelector(s);
      return el?.offsetWidth && el.offsetHeight && !el.disabled;
    }, sel);
    const { x, y, hit } = await read(async s => {
      const root = document.querySelector('#learning-home').shadowRoot;
      const el = root.querySelector(s);
      el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rect = el.getBoundingClientRect();
      const x = Math.round(rect.left + rect.width / 2), y = Math.round(rect.top + rect.height / 2);
      return { x, y, hit: el.contains(root.elementFromPoint(x, y)) };
    }, sel);
    assert(hit, sel + ' is obscured');
    if (mobile) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      for (const type of ['mousePressed', 'mouseReleased']) {
        await cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
      }
    }
  }

  async function level(name, expected, current = 0) {
    if (mobile) await click('#trail [data-level=overflow]');
    await click((mobile ? '#siblings' : '#trail') + ' button[data-level=' + name + ']');
    await until(s => document.querySelector('#learning-home').shadowRoot.querySelector(s)?.offsetWidth, choices);
    const rows = await read(s => [...document.querySelector('#learning-home').shadowRoot.querySelectorAll(s)]
      .map(el => ({ id: el.dataset.node, current: el.getAttribute('aria-current') === 'true',
        title: el.innerText.trim(), visible: !!el.offsetHeight })), choices);
    assert.equal(rows.length, expected.length, name + ': ' + JSON.stringify(rows));
    assert(rows.every(r => r.visible && r.id));
    assert.equal(new Set(rows.map(r => r.id)).size, rows.length);
    if (name === 'module') {
      rows.forEach((r, i) => assert(r.title.includes(expected[i].title), r.title));
    } else {
      assert.deepEqual(rows.map(r => r.id), expected.map(e => e.id ?? e));
    }
    assert.deepEqual(rows.filter(r => r.current), [rows[current]], name + ' current item');
    return rows;
  }

  const closed = () => until(() => !document.querySelector('#learning-home').shadowRoot.querySelector('#siblings')?.offsetWidth);
  async function escape() {
    for (const type of ['keyDown', 'keyUp']) {
      await cdp.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    }
    await closed();
  }
  async function select(row) {
    await click(choices + '[data-node="' + row.id + '"]');
    await closed();
  }

  async function lesson(page) {
    await until(({ sco, id }) => {
      const doc = window.App?.SCO_FRAME?.contentDocument;
      const view = doc?.querySelector('#wrapper .page');
      return App.activeContext?.scoId === sco && App.activeContext.role === 'learning' &&
        view?.dataset.adaptId === id && !!view.querySelector('.component')?.offsetHeight &&
        view.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    }, { sco: first.id, id: page.id }, 45000);
    if (!mobile) await until(title => document.querySelector('#learning-home').shadowRoot
      .querySelector('#trail [data-level=lesson]')?.innerText.includes(title), page.title);
  }

  try {
    const { errorText } = await cdp.send('Page.navigate', { url: new URL(path, start).href });
    assert(!errorText, errorText);
    await until(p => location.pathname === p && window.App && !App.activeContext &&
      !!document.querySelector('#learning-home')?.shadowRoot?.querySelector('#screen')?.offsetWidth, path, 45000);
    await read(([sco, page]) => { App.launchSCO(sco, page); }, [first.id, lessons[0].id]);
    await lesson(lessons[0]);
    if (!mobile) {
      const key=async key=>{
        for(const type of ['keyDown','keyUp'])await cdp.send('Input.dispatchKeyEvent',{type,key,code:key});
      };
      await level('module', modules);
      await key('ArrowRight');
      await until(() => document.querySelector('#learning-home').shadowRoot.querySelector('#siblings strong')?.innerText==='Kurse');
      await key('ArrowDown');
      assert.equal(await read(()=>document.querySelector('#learning-home').shadowRoot.activeElement?.dataset.node),second.id);
      await key('ArrowUp');
      assert.equal(await read(()=>document.querySelector('#learning-home').shadowRoot.activeElement?.dataset.node),first.id);
      await escape();
      await level('course', courses);
      await escape();
      if (area === 'digcomp') {
        const menus = await level('menu', menuIds);
        assert.match(menus[0].title, /A\s*[-–]\s*Verstehen/);
        await escape();
      }
      const pages = await level('lesson', lessons);
      await select(pages[1]);
      await lesson(lessons[1]);
      await level('lesson', lessons, 1);
      await escape();
    }
    const siblingCourses = await level('course', courses);
    await select(siblingCourses[1]);
    await until(({ id, path }) => {
      const doc = App.SCO_FRAME?.contentDocument;
      return App.activeContext?.scoId === id && App.activeContext.role === 'learning' &&
        doc?.location.pathname === path + 'scos/' + id + '/index_lms.html' &&
        !!doc.querySelector('.menu-item__button, .boxmenu-item__button')?.offsetWidth &&
        !document.querySelector('#learning-home').shadowRoot.querySelector('dialog[open]');
    }, { id: second.id, path }, 45000);
    if (!mobile) {
      const siblingModules = await level('module', modules);
      await select(siblingModules[1]);
      await until(() => {
        const root = document.querySelector('#learning-home').shadowRoot;
        return !App.activeContext && root.querySelector('#screen')?.offsetWidth &&
          root.querySelector('[data-do=module][data-m="1"]')?.getAttribute('aria-expanded') === 'true' &&
          !!root.querySelector('#modules [data-do=course][data-m="1"]')?.offsetWidth;
      });
    }
    assert.deepEqual(errors, []);
    console.log(area, width, 'OK');
  } catch (error) {
    console.error(await read(() => {
      const root = document.querySelector('#learning-home')?.shadowRoot;
      const doc = window.App?.SCO_FRAME?.contentDocument;
      return { path: location.pathname, frame: doc?.location.href,
        page: doc?.querySelector('.page')?.dataset.adaptId,
        trail: root?.querySelector('#trail')?.innerText, siblings: root?.querySelector('#siblings')?.innerText };
    }).catch(() => null), errors);
    throw error;
  }
}

for (const [area, mobile] of [['ailit', false], ['digcomp', false], ['ailit', true]]) {
  const browser = await launchChromium();
  let cdp;
  try {
    cdp = await Cdp.connect(browser.pageWebSocketUrl);
    await exercise(cdp, area, mobile);
  } finally {
    cdp?.close();
    await browser.close();
  }
}
