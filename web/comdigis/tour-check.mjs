// node tour-check.mjs [http://127.0.0.1:8799/ | https://lxp.crealabs.org/]
import assert from 'node:assert/strict';
import { Cdp, capture, dispatchKey, evaluate, launchChromium, waitFor } from './browser-harness.mjs';

const start = new URL(process.argv[2] || 'http://127.0.0.1:8799/');
assert(['http://127.0.0.1:8799/', 'https://lxp.crealabs.org/'].includes(start.href));
const sizes = [[1440,900], [390,844], [320,568], [844,390]];

async function exercise(area) {
  const browser = await launchChromium();
  let cdp;
  try {
    cdp = await Cdp.connect(browser.pageWebSocketUrl);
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
    await cdp.send('Network.setBypassServiceWorker', { bypass:true });
    const path = area === 'ailit' ? '/ailit/' : '/';
    const { errorText } = await cdp.send('Page.navigate', { url:new URL(path, start).href });
    assert(!errorText, errorText);
    await waitFor(cdp, p => location.pathname === p && window.App?.home && !App.activeContext &&
      !!document.querySelector('#learning-home')?.shadowRoot?.querySelector('#list [data-do=module]')?.offsetWidth,
      path, 45000);
    for (const [width, height] of sizes) {
      const label = ['tour', start.hostname === '127.0.0.1' ? 'local' : 'public', area, width].join('-');
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width, height, mobile:width < 900, deviceScaleFactor:1
      });
      try {
        await checkTour(cdp, label, area, width);
        assert.deepEqual(errors, []);
      } catch (e) {
        await capture(cdp, process.cwd(), label + '-error.png').catch(() => {});
        throw new Error(label + ': ' + e.message, { cause:e });
      }
    }
  } finally { cdp?.close(); await browser.close(); }
}

// Use the visible button, including the menu on narrow screens. A DOM click()
// alone would still succeed on an obscured or offscreen control.
async function click(cdp, selector) {
  const point = await evaluate(cdp, sel => {
    const root = document.querySelector('#learning-home').shadowRoot;
    const button = root.querySelector(sel);
    if (!button || button.disabled) return null;
    const rect = button.getBoundingClientRect();
    const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
    return button.contains(root.elementFromPoint(x, y)) ? { x, y } : null;
  }, selector);
  assert(point, 'Cannot click ' + selector);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await cdp.send('Input.dispatchMouseEvent', { type, ...point, button:'left', clickCount:1 });
  }
}

async function key(cdp, key) {
  if (key === 'Enter') return dispatchKey(cdp, key);
  const code = { Escape:27, ArrowLeft:37, ArrowRight:39 }[key];
  for (const type of ['keyDown', 'keyUp']) {
    await cdp.send('Input.dispatchKeyEvent', {
      type, key, code:key, windowsVirtualKeyCode:code, nativeVirtualKeyCode:code
    });
  }
}

// Runs in the page. Wait for repositioning after each scroll, resize or step.
async function inspect(prepare) {
  const root = document.querySelector('#learning-home').shadowRoot;
  const get = selector => root.querySelector(selector);
  const screen = get('#screen');
  const modules = [...root.querySelectorAll('#list [data-do=module]')];
  if (prepare) {
    await document.fonts.ready;
    // Leave the first module closed and another expanded to test restoration.
    if (modules[1].getAttribute('aria-expanded') === 'false') modules[1].click();
    screen.scrollTop = Math.round((screen.scrollHeight - screen.clientHeight) * .63);
  }
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (App.activeContext || screen.hidden || get('#dialog').open || screen.hasAttribute('aria-busy'))
    throw new Error('Left the dashboard or opened another dialog');
  const dialog = get('dialog#tour[open]');
  if (!dialog) return {
    href:location.href, area:get('#areas').dataset.view, top:screen.scrollTop,
    modules:modules.map(b => [b.getAttribute('aria-expanded'), b.nextElementSibling.hidden]),
    menuClosed:get('#moreMenu').hidden,
    trigger:get('.nHelp').offsetWidth ? '.nHelp' : '#more',
    focused:!!root.activeElement?.matches('.nHelp,#more')
  };

  const [index, total] = (get('#tourCount').textContent.match(/\d+/g) || []).map(Number);
  const title = get('#tourTitle').textContent.trim();
  const issues = [];
  const card = get('#tourCard'), spot = get('#tourSpot');
  const s = spot.getBoundingClientRect(), c = card.getBoundingClientRect();
  const visible = node => node.checkVisibility({ opacityProperty:true, visibilityProperty:true });
  const fits = (r, parent) => r.width > 0 && r.height > 0 &&
    r.left >= parent.left - 1 && r.top >= parent.top - 1 &&
    r.right <= parent.right + 1 && r.bottom <= parent.bottom + 1;
  const viewport = { left:0, top:0, right:innerWidth, bottom:innerHeight };
  if (!dialog.matches(':modal') || !dialog.contains(root.activeElement)) issues.push('not modal/focused');
  if (!title || !get('#tourText').textContent.trim()) issues.push('missing text');
  if (!visible(spot) || !fits(s, viewport) || getComputedStyle(spot).boxShadow === 'none') issues.push('spotlight');
  if (!visible(card) || !fits(c, viewport) || card.scrollWidth > card.clientWidth + 1 ||
      card.scrollHeight > card.clientHeight + 1) issues.push('clipped card');
  if (s.left < c.right && c.left < s.right && s.top < c.bottom && c.top < s.bottom) issues.push('overlap');
  if (get('#tourPrev').disabled !== (index === 1)) issues.push('back button state');
  for (const node of card.querySelectorAll('#tourTitle,#tourText,#tourCount,button:enabled')) {
    if (!visible(node) || !fits(node.getBoundingClientRect(), c)) issues.push('clipped ' + node.id);
  }
  // Identify the highlighted feature by its actual position, independent of copy.
  const pointsAt = selector => {
    const r = get(selector).getBoundingClientRect();
    const x = s.x + s.width / 2, y = s.y + s.height / 2;
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  let feature;
  if (pointsAt('#lookup') || pointsAt('#openFinder')) feature = 'search';
  else if (s.top >= screen.getBoundingClientRect().top) {
    if (pointsAt('#list .mod > button')) feature = 'modules';
    if (pointsAt('#group0 .row')) feature = 'preview';
  }
  return { index, total, title, feature, issues, spot:s.toJSON(), card:c.toJSON() };
}

async function checkTour(cdp, label, area, width) {
  const before = await evaluate(cdp, inspect, true);
  assert.equal(before.area, area);
  assert(before.top > 0 && before.menuClosed);
  assert.deepEqual(before.modules[1], ['true', false]);
  const titles = new Map(), seen = new Set();
  let total, preview;
  const screenshots = area === 'digcomp' ? [1440,390] : [320,844];
  async function step(index) {
    const state = await evaluate(cdp, inspect);
    const details = 'step ' + index + ': ' + JSON.stringify(state);
    assert.equal(state.index, index, details);
    assert.deepEqual(state.issues, [], details);
    total ??= state.total;
    assert(total >= 2 && total <= 15 && state.total === total, details);
    if (titles.has(index)) assert.equal(state.title, titles.get(index), details);
    titles.set(index, state.title);
    if (state.feature && !seen.has(state.feature)) {
      seen.add(state.feature);
      if (state.feature === 'preview') preview = index;
      else if (screenshots.includes(width))
        await capture(cdp, process.cwd(), label + '-' + state.feature + '.png');
    }
  }
  async function open() {
    if (before.trigger === '#more') await click(cdp, '#more');
    await click(cdp, before.trigger === '#more' ? '#moreMenu [data-do=help]' : '.nHelp');
    await step(1);
  }
  async function restored(method) {
    const after = await evaluate(cdp, inspect);
    assert.deepEqual(after, { ...before, focused:true }, method + ': dashboard not restored');
  }

  await open();
  await key(cdp, 'Enter');
  await step(2);
  await click(cdp, '#tourPrev');
  await step(1);
  for (let i = 2; i <= total; ++i) {
    await click(cdp, '#tourNext');
    await step(i);
  }
  await click(cdp, '#tourNext');
  await restored('finish');
  assert.deepEqual(seen, new Set(['modules', 'search', 'preview']), 'Missing dashboard highlights');

  await open();
  await key(cdp, 'ArrowRight');
  await step(2);
  await key(cdp, 'ArrowLeft');
  await step(1);
  await key(cdp, 'Escape');
  await restored('Escape');

  await open();
  // Abort during the temporary expansion, before advancing would collapse it.
  for (let i = 2; i <= preview; ++i) await key(cdp, 'ArrowRight');
  await step(preview);
  await click(cdp, '#tourClose');
  await restored('X');
  console.log(label, 'OK:', total, 'steps, keyboard, finish, Escape, X, dashboard restored');
}

await Promise.all(['digcomp', 'ailit'].map(exercise));
