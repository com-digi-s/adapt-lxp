// node domain-check.mjs http://127.0.0.1:8799/
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Cdp, capture, evaluate, launchChromium, waitFor, pause } from './browser-harness.mjs';

const start = new URL(process.argv[2] || 'http://127.0.0.1:8799/');
assert(['http://127.0.0.1:8799/', 'https://lxp.crealabs.org/'].includes(start.href));
const { catalog } = JSON.parse(readFileSync(new URL('./search.json', import.meta.url)));
const expected = ['Verstehen', 'Anwenden', 'Bewerten'];
const cards = '.menu-item__inner .domain-badge, .boxmenu-item__inner .domain-badge';
const active = '#trail [data-level=lesson]';
const choices = '#siblings button[data-node]';

async function exercise(cdp, area, width) {
  const mobile = width < 600, ailit = area === 'ailit';
  const course = catalog[area][0].courses[0], [first, second] = course.pages;
  const path = ailit ? '/ailit/' : '/';
  const read = (fn, arg) => evaluate(cdp, fn, arg);
  const until = (fn, arg) => waitFor(cdp, fn, arg, 45000);
  const shot = name => capture(cdp, process.cwd(), `domain-${area}-${width}-${name}.png`);
  const errors = [];
  cdp.on('Fetch.requestPaused', ({ requestId, request }) => {
    const url = new URL(request.url);
    const allowed = ['GET', 'HEAD'].includes(request.method) &&
      (url.origin === start.origin || ['data:', 'blob:'].includes(url.protocol));
    const action = allowed ? cdp.send('Fetch.continueRequest', { requestId }) :
      cdp.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
    action.catch(e => console.warn(e.message));
    if (!allowed) errors.push('Blocked ' + request.method + ' ' + url.pathname);
  });
  cdp.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => errors.push(d.exception?.description || d.text));
  for (const domain of ['Page', 'Runtime', 'Network', 'Fetch']) await cdp.send(domain + '.enable');
  await cdp.send('Network.setBypassServiceWorker', { bypass: true });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height: mobile ? 844 : 960, mobile, deviceScaleFactor: 1 });
  if (mobile) await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });

  async function checkColors(selector, child, domains) {
    const colors = {
      Verstehen: ['rgb(230, 240, 250)', 'rgb(24, 50, 74)'],
      Anwenden: ['rgb(237, 245, 223)', 'rgb(36, 53, 31)'],
      Bewerten: ['rgb(242, 231, 245)', 'rgb(59, 40, 63)']
    };
    const seen = await read(([sel, child]) => {
      const area = child ? App.SCO_FRAME.contentDocument : document.querySelector('#learning-home').shadowRoot;
      return [...area.querySelectorAll(sel)].filter(el => el.offsetWidth).map(el=>{
        const css = el.ownerDocument.defaultView.getComputedStyle(el);
        return [el.dataset.learningDomain,css.backgroundColor,css.color];
      });
    }, [selector, child]);
    assert.deepEqual(seen,domains.map(d=>[d,...colors[d]]),selector);
  }

  async function checkLesson(page) {
    await until(({ sco, id, title, active }) => {
      const doc = window.App?.SCO_FRAME?.contentDocument;
      const view = doc?.querySelector('#wrapper .page');
      const button = document.querySelector('#learning-home').shadowRoot.querySelector(active);
      return App.activeContext?.scoId === sco && view?.dataset.adaptId === id &&
        !!view.querySelector('.component')?.offsetHeight && view.checkVisibility({ opacityProperty: true }) &&
        button?.getAttribute('aria-current') === 'page' && button.textContent.includes(title);
    }, { sco: course.id, id: page.id, title: page.title, active });
    await shot(page.id);
    await checkColors('#trail [data-learning-domain]',false,[page.domain]);
    const state = await read(sel => {
      const root = document.querySelector('#learning-home').shadowRoot;
      const button = root.querySelector(sel);
      const badges = [...button.querySelectorAll('.domain-badge')].filter(el =>
        el.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
      const readable = badges.every(el => {
        const bounds = el.getBoundingClientRect(), parent = button.getBoundingClientRect();
        const text = document.createRange();
        text.selectNodeContents(el);
        const box = text.getBoundingClientRect();
        return box.width > 0 && box.height > 0 &&
          box.left >= Math.max(0, bounds.left, parent.left) - 1 &&
          box.right <= Math.min(innerWidth, bounds.right, parent.right) + 1 &&
          box.top >= Math.max(0, parent.top) - 1 && box.bottom <= Math.min(innerHeight, parent.bottom) + 1 &&
          [box.left + 1, box.right - 1].every(x => button.contains(root.elementFromPoint(x, box.top + box.height / 2)));
      });
      return { readable, badges: badges.map(el => el.innerText.trim()),
        trail: root.querySelector('#trail').innerText,
        menu: root.querySelector('#trail [data-level=menu]')?.innerText };
    }, active);
    if (ailit) {
      assert.deepEqual(state.badges, [page.domain], state.trail);
      assert(state.readable, 'Clipped or obscured badge: ' + JSON.stringify(state));
    } else {
      assert.match(state.menu, /A\s*[-–]\s*Verstehen/);
      assert.equal(state.trail.match(/\bVerstehen\b/g)?.length, 1, state.trail);
      assert.deepEqual(state.badges, [], state.trail);
    }
  }

  try {
    const { errorText } = await cdp.send('Page.navigate', { url: new URL(path, start).href });
    assert(!errorText, errorText);
    await until(p => location.pathname === p && window.App && !App.activeContext &&
      !!document.querySelector('#learning-home')?.shadowRoot?.querySelector('#screen')?.offsetWidth, path);
    await read(([sco, id]) => { App.launchSCO(sco, id); }, [course.id, ailit ? null : first.id]);
    if (ailit) {
      assert.deepEqual(course.pages.map(p => p.domain), expected);
      await until(sel => {
        const doc = window.App.SCO_FRAME?.contentDocument;
        const badges = [...(doc?.querySelectorAll(sel) || [])];
        return badges.length >= 3 && badges.every(el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
      }, cards);
      await pause(450);await shot('menu');
      await checkColors(cards,true,expected);
      assert.deepEqual(await read(sel => [...App.SCO_FRAME.contentDocument.querySelectorAll(sel)]
        .map(el => el.innerText.trim()), cards), expected);
      await read(() => App.SCO_FRAME.contentDocument.querySelector('.menu-item__button, .boxmenu-item__button').click());
    }
    await checkLesson(first);
    await read(()=>document.querySelector('#learning-home').shadowRoot.querySelector('#openFinder').click());
    await until(()=>!!document.querySelector('#learning-home').shadowRoot.querySelector('#option0')?.offsetWidth);
    await read(()=>document.querySelector('#learning-home').shadowRoot.querySelector('#stopFinder').click());
    await until(()=>!document.querySelector('#learning-home').shadowRoot.querySelector('#hits')?.offsetWidth);
    await checkLesson(first);
    if (ailit) {
      await read(sel => document.querySelector('#learning-home').shadowRoot.querySelector(sel).click(), active);
      await until(sel => !!document.querySelector('#learning-home').shadowRoot.querySelector(sel)?.offsetWidth, choices);
      await shot('siblings');
      await checkColors('#siblings [data-learning-domain]',false,expected);
      const rows = await read(sel => [...document.querySelector('#learning-home').shadowRoot.querySelectorAll(sel)]
        .map(button => [button.dataset.node, ...[...button.querySelectorAll('.domain-badge')]
          .filter(el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
          .map(el => el.innerText.trim())]), choices);
      assert.deepEqual(rows, course.pages.map(page => [page.id, page.domain]));
      await read(sel => document.querySelector('#learning-home').shadowRoot.querySelector(sel).click(),
        choices + '[data-node="' + second.id + '"]');
      await checkLesson(second);
    }
    assert.deepEqual(errors, []);
    console.log(area, width, 'domain badges OK');
  } catch (error) {
    await shot('failure').catch(() => {});
    console.error(area, width, errors);
    throw error;
  }
}

for (const [area, width] of [['ailit', 1826], ['digcomp', 1826], ['ailit', 390]]) {
  const browser = await launchChromium();
  let cdp;
  try {
    cdp = await Cdp.connect(browser.pageWebSocketUrl);
    await exercise(cdp, area, width);
  } finally {
    cdp?.close();
    await browser.close();
  }
}
