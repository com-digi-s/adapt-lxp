// node contents-check.mjs [http://127.0.0.1:8799/ | https://lxp.crealabs.org/]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Cdp, capture, evaluate, launchChromium, waitFor } from './browser-harness.mjs';

const start = new URL(process.argv[2] || 'http://127.0.0.1:8799/');
assert(['http://127.0.0.1:8799/', 'https://lxp.crealabs.org/'].includes(start.href));
const { catalog } = JSON.parse(readFileSync(new URL('./search.json', import.meta.url)));
const trigger = 'button.markledge-course-home';

async function prepare(cdp, errors) {
  cdp.on('Fetch.requestPaused', ({ requestId, request }) => {
    const url = new URL(request.url);
    const allowed = request.method === 'GET' &&
      (url.origin === start.origin || ['data:', 'blob:'].includes(url.protocol));
    const action = allowed ? cdp.send('Fetch.continueRequest', { requestId }) :
      cdp.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
    action.catch(e => console.warn(e.message));
    if (!allowed && request.method === 'GET') console.warn('Off-site GET blocked:', url.hostname, url.pathname);
    else if (!allowed) errors.push('Blocked ' + request.method + ' ' + url.pathname);
  });
  cdp.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => errors.push(d.exception?.description || d.text));
  for (const domain of ['Page', 'Runtime', 'Network', 'Fetch']) await cdp.send(domain + '.enable');
  await cdp.send('Network.setBypassServiceWorker', { bypass:true });
}

// Hit-test in both documents: an Adapt overlay or a host overlay can intercept the click.
async function click(cdp, selector, mobile) {
  const { x, y, hit } = await evaluate(cdp, async sel => {
    const frame = App.SCO_FRAME, doc = frame.contentDocument;
    const target = doc.querySelector(sel);
    if (target.closest('#lxp-contents'))
      target.scrollIntoView({ block:'nearest', inline:'nearest', behavior:'instant' });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const box = target.getBoundingClientRect(), outer = frame.getBoundingClientRect();
    const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    const host = App.launchHost.getBoundingClientRect();
    const x = Math.round(host.left + App.launchHost.clientLeft + outer.left + frame.clientLeft + cx);
    const y = Math.round(host.top + App.launchHost.clientTop + outer.top + frame.clientTop + cy);
    return { x, y, hit:target.contains(doc.elementFromPoint(cx, cy)) && document.elementFromPoint(x, y) === App.launchHost };
  }, selector);
  assert(hit, selector + ' obscured at ' + [x, y]);
  if (mobile) {
    await cdp.send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{ x, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
  } else {
    for (const type of ['mousePressed', 'mouseReleased'])
      await cdp.send('Input.dispatchMouseEvent', { type, x, y, button:'left', clickCount:1 });
  }
}

// Run in the browser. Bring each row into view; scrolling must be confined to
// the panel and even the last title must fit without horizontal scrolling.
function measure() {
  const frame = App.SCO_FRAME, doc = frame.contentDocument, win = doc.defaultView;
  const panel = doc.querySelector('#lxp-contents'), rect = panel.getBoundingClientRect();
  const outer = frame.getBoundingClientRect();
  const host=App.launchHost.getBoundingClientRect();
  const dx = host.left + App.launchHost.clientLeft+outer.left + frame.clientLeft, dy = host.top + App.launchHost.clientTop+outer.top + frame.clientTop;
  const issues = [];
  const fits = (r, parent) => r.width > 0 && r.height > 0 &&
    r.left >= parent.left - 1 && r.top >= parent.top - 1 &&
    r.right <= parent.right + 1 && r.bottom <= parent.bottom + 1;
  if (!fits(rect, { left:Math.max(-dx, 0), top:Math.max(-dy, 0),
      right:Math.min(innerWidth - dx, win.innerWidth), bottom:Math.min(innerHeight - dy, win.innerHeight) }) ||
      panel.scrollWidth > panel.clientWidth + 1) issues.push('panel outside viewport or too wide');
  const scroll = [scrollX, scrollY, win.scrollX, win.scrollY];
  const scrollers = [panel, ...panel.querySelectorAll('*')].filter(el =>
    el.scrollHeight > el.clientHeight + 1 && /^(auto|scroll)$/.test(win.getComputedStyle(el).overflowY));
  const initial = scrollers.map(el => el.scrollTop);
  let travel = 0;
  const rows = [...panel.querySelectorAll('a[data-page],a[data-overview]')].map(link => {
    link.scrollIntoView({ block:'nearest', inline:'nearest', behavior:'instant' });
    scrollers.forEach((el, i) => { travel = Math.max(travel, Math.abs(el.scrollTop - initial[i])); });
    const box = link.getBoundingClientRect();
    const x = box.left + box.width / 2, y = box.top + box.height / 2;
    if (!fits(box, rect) || !link.contains(doc.elementFromPoint(x, y)) ||
        document.elementFromPoint(dx + x, dy + y) !== App.launchHost ||
        !link.checkVisibility({ opacityProperty:true, visibilityProperty:true }) ||
        link.scrollWidth > link.clientWidth + 1 || link.scrollHeight > link.clientHeight + 1)
      issues.push('clipped or obscured: ' + link.innerText);
    return { id:link.dataset.page ?? null, title:link.innerText.replace(/\s+/g,' ').trim(),
      current:link.getAttribute('aria-current') === 'page' };
  });
  scrollers.forEach((el, i) => el.scrollTo({ top:initial[i], behavior:'instant' }));
  if (scroll.some((pos, i) => pos !== [scrollX, scrollY, win.scrollX, win.scrollY][i]))
    issues.push('scrolled outside panel');
  return { rows, issues, travel, rect:rect.toJSON(), viewport:[innerWidth, innerHeight] };
}

async function exercise(area) {
  const course = catalog[area][0].courses[0];
  const [first, second] = course.pages;
  const path = area === 'ailit' ? '/ailit/' : '/';
  const browser = await launchChromium();
  const errors = [];
  let cdp, label = 'contents-' + (start.hostname === '127.0.0.1' ? 'local-' : 'public-') + area;
  const read = (fn, arg) => evaluate(cdp, fn, arg);
  const shot = name => capture(cdp, process.cwd(), label + '-' + name + '.png');
  const until = (fn, arg, timeout = 4000) => waitFor(cdp, fn, arg, timeout);
  const ready = (page = null) => until(({ sco, id, trigger }) => {
    const app = window.App, doc = app?.SCO_FRAME?.contentDocument;
    if (app?.activeContext?.scoId !== sco || app.activeContext.role !== 'learning' ||
        !doc?.querySelector(trigger)?.offsetWidth || !doc.querySelector('link[data-learning-skin]')?.sheet ||
        document.querySelector('#learning-home')?.shadowRoot?.querySelector('#loadingCourse')?.offsetWidth) return false;
    const box = doc.querySelector(trigger).getBoundingClientRect();
    const hit = doc.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    if (!doc.querySelector(trigger).contains(hit)) return false;
    const view = id ? doc.querySelector('#wrapper .page') : doc.querySelector('.menu-item__button,.boxmenu-item__button');
    return !!view?.offsetHeight && view.checkVisibility({ opacityProperty:true, visibilityProperty:true }) &&
      (!id || (view.dataset.adaptId === id && !!view.querySelector('.component')?.offsetHeight));
  }, { sco:course.id, id:page?.id, trigger }, 45000);
  const resize = async (width, height) => {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, mobile:width < 600, deviceScaleFactor:1 });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled:width < 600 });
    await read(async () => { await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
  };
  const panelState = open => until(({ open, trigger }) => {
    const doc = App.SCO_FRAME.contentDocument;
    const button = doc.querySelector(trigger), panel = doc.querySelector('#lxp-contents');
    return button?.getAttribute('aria-expanded') === String(open) &&
      !!panel?.checkVisibility({ opacityProperty:true, visibilityProperty:true }) === open;
  }, { open, trigger });
  try {
    cdp = await Cdp.connect(browser.pageWebSocketUrl);
    await prepare(cdp, errors);
    await resize(1440, 960);
    const { errorText } = await cdp.send('Page.navigate', { url:new URL(path + '#course=' + course.id, start).href });
    assert(!errorText, errorText);
    await ready();
    // Keep an actual reference: reusing the iframe id or URL is not sufficient.
    const { result:{ objectId } } = await cdp.send('Runtime.evaluate', { expression:'App.SCO_FRAME' });
    const state = async () => {
      const { result } = await cdp.send('Runtime.callFunctionOn', {
        objectId, functionDeclaration:'function () { return this === App.SCO_FRAME; }'
      });
      assert.equal(result.value, true, 'iframe replaced');
      return read(() => {
        const doc = App.SCO_FRAME.contentDocument;
        return { launch:App.activeContext.launchId, host:location.href, frame:doc.location.href,
          origin:doc.defaultView.performance.timeOrigin, page:doc.querySelector('#wrapper .page')?.dataset.adaptId };
      });
    };
    const initial = await state();
    assert(initial.launch, 'missing launchId');
    const titles = () => read(() => [...App.SCO_FRAME.contentDocument.querySelectorAll('.menu-item__title,.boxmenu-item__title')]
      .map(t => t.innerText.trim()));
    const overview = await titles();
    assert(overview.length, 'empty course overview');
    for (const [width, height] of [[1440,960], [390,844]]) {
      if (width === 390) await resize(width, height);
      const press = selector => click(cdp, selector, width < 600);
      const close = async (before, escape) => {
        if (escape) {
          for (const type of ['keyDown','keyUp']) await cdp.send('Input.dispatchKeyEvent', {
            type, key:'Escape', code:'Escape', windowsVirtualKeyCode:27, nativeVirtualKeyCode:27
          });
        } else await press(trigger);
        await panelState(false);
        assert.deepEqual(await state(), before, 'closing the panel navigated');
      };
      async function open(current = null, screenshot = '', h = height) {
        const before = await state();
        assert.equal(await read(sel=>App.SCO_FRAME.contentDocument.querySelector(sel).getAttribute('aria-label'),trigger),'Inhaltsverzeichnis');
        assert.equal(before.launch, initial.launch, 'course relaunched');
        assert.equal(before.origin, initial.origin, 'iframe reloaded');
        assert.equal(before.page, current?.id);
        await press(trigger);
        await panelState(true);
        await read(async () => { await App.SCO_FRAME.contentDocument.fonts.ready; });
        if (screenshot) await shot(width + '-' + screenshot);
        const info = await read(measure);
        const { rows, issues, travel, rect, viewport } = info;
        assert.deepEqual(viewport, [width,h]);
        assert.deepEqual(issues, [], JSON.stringify(info));
        assert.deepEqual(rows.map(r => r.id).sort(), [null, ...course.pages.map(p => p.id)].sort());
        assert(rows.find(row => row.id === null).title, 'missing course overview label');
        for (const page of course.pages) {
          const row = rows.find(row => row.id === page.id);
          assert(row.title.includes(page.title), 'missing title: ' + page.title + ' in ' + row.title);
          assert.equal(row.current, page.id === current?.id, 'aria-current: ' + row.title);
        }
        if (current) assert.equal(rows.filter(row => row.current).length, 1, 'multiple current links');
        assert.deepEqual(await state(), before, 'opening or scrolling the panel navigated');
        if (screenshot || h !== height)
          console.log(label, width + 'x' + h, screenshot || 'scroll', course.pages.length, 'lessons',
            'panel', Math.round(rect.width), Math.round(rect.height), 'scroll', travel);
        if (h !== height) assert(travel > 0, 'short viewport did not exercise menu scrolling');
        return before;
      }

      await panelState(false);
      await close(await open(null, 'overview'), false);
      await close(await open(), true);
      if (area === 'digcomp' && width === 390) {
        await resize(width, 390);
        await close(await open(null, '', 390), true);
        await resize(width, height);
      }
      await open();
      for (const page of [first, second]) {
        await press('#lxp-contents a[data-page="' + page.id + '"]');
        await ready(page);
        await panelState(false);
        if (page === second) {
          const tab = await read(() => {
            const doc=App.SCO_FRAME.contentDocument;
            const tabs=[...doc.querySelectorAll('.markledge-section-tab')].filter(el=>el.offsetWidth);
            if(tabs.length>1)tabs[1].click();
            return doc.querySelector('.markledge-section-tab[aria-current]')?.textContent || '';
          });
          const before=await open(page);
          await press('#lxp-contents a[aria-current]');
          await panelState(false);
          assert.deepEqual(await state(),before,'selected page has reloaded');
          assert.equal(await read(()=>App.SCO_FRAME.contentDocument.querySelector('.markledge-section-tab[aria-current]')?.textContent || ''),tab,'lost current section');
        }
        await open(page, page === second ? 'lesson' : '');
      }
      await press('#lxp-contents a[data-overview]');
      await ready();
      await panelState(false);
      const back = await state();
      assert.equal(back.launch, initial.launch);
      assert.equal(back.origin, initial.origin);
      assert.equal(back.page, undefined);
      assert.deepEqual(await titles(), overview, 'did not return to top-level course menu');
      assert.deepEqual(errors, []);
      console.log(label, width, 'OK: toggle, Escape, two lessons, overview, same launch and iframe');
    }
  } catch (e) {
    if (cdp) await shot('error').catch(() => {});
    console.error(label, errors);
    throw e;
  } finally { cdp?.close(); await browser.close(); }
}

await Promise.all(['ailit', 'digcomp'].map(exercise));
