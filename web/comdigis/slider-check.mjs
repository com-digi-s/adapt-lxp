// node slider-check.mjs http://127.0.0.1:8799/
import assert from 'node:assert/strict';
import { Cdp, capture, evaluate, launchChromium, waitFor } from './browser-harness.mjs';

const start = new URL(process.argv[2] || 'http://127.0.0.1:8799/');
assert(['http:', 'https:'].includes(start.protocol) && start.href === start.origin + '/');

async function exercise(cdp, width, height) {
  const mobile = width < 600, errors = [];
  const read = (fn, arg) => evaluate(cdp, fn, arg);
  const until = (fn, arg) => waitFor(cdp, fn, arg, 45000);
  const shot = name => capture(cdp, process.cwd(), 'slider-' + width + '-' + name + '.png');
  cdp.on('Fetch.requestPaused', ({ requestId, request }) => {
    const url = new URL(request.url);
    const ok = ['data:', 'blob:'].includes(url.protocol) ||
      (url.origin === start.origin && ['GET', 'HEAD'].includes(request.method));
    const action = ok ? cdp.send('Fetch.continueRequest', { requestId }) :
      cdp.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
    action.catch(e => console.warn(e.message));
    if (!ok) console.warn('Blocked', request.method, url.pathname);
  });
  cdp.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => errors.push(d.exception?.description || d.text));
  cdp.on('Network.responseReceived', ({ response: r }) => {
    if (r.status >= 400 && new URL(r.url).origin === start.origin) errors.push([r.status, r.url]);
  });
  for (const domain of ['Page', 'Runtime', 'Network', 'Fetch']) await cdp.send(domain + '.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, mobile, deviceScaleFactor: 1 });
  if (mobile) await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });

  // Only dashboard and slider controls, never a question or answer button.
  const click = selector => read(s => {
    const root = s.startsWith('[data-test-') ? App.SCO_FRAME.contentDocument :
      document.querySelector('#learning-home').shadowRoot;
    const button = root.querySelector(s);
    if (!button?.offsetWidth || button.disabled || button.closest('.component.is-question')) {
      throw new Error('Unavailable control: ' + s);
    }
    button.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    button.click();
  }, selector);

  for (const [area, path, totals] of [['digcomp', '/', [24, 39]], ['ailit', '/ailit/', [12, 12]]]) {
    const { errorText } = await cdp.send('Page.navigate', { url: new URL(path, start).href });
    assert(!errorText, errorText);
    for (const [i, role] of ['entry', 'final'].entries()) {
      const count = totals[i], name = area + '-' + role;
      await until(([p, a]) => {
        const root = document.querySelector('#learning-home')?.shadowRoot;
        return location.pathname === p && window.App && !App.activeContext &&
          root?.querySelector('#areas')?.dataset.view === a && !!root.querySelector('[data-do=test]')?.offsetWidth;
      }, [path, area]);
      await click('[data-do=test][data-test=' + role + ']');
      await until(r => {
        const doc = window.App?.SCO_FRAME?.contentDocument;
        return App.activeContext?.role === r && doc?.querySelector('link[data-learning-skin]')?.sheet &&
          doc.querySelector('[data-test-slider]')?.offsetWidth &&
          doc.querySelector('.page')?.checkVisibility({ opacityProperty: true, visibilityProperty: true });
      }, role);
      const attempt = await read(() => App.activeContext.attemptId);
      assert(attempt);

      for (const [index, control] of [[0], [1, '[data-test-next]'], [0, '[data-test-prev]'],
        [count - 1, '[data-test-index="' + (count - 1) + '"]'], [0, '[data-test-index="0"]']]) {
        if (control) await click(control);
        const state = await read(async () => {
          const doc = App.SCO_FRAME.contentDocument, page = doc.querySelector('#wrapper .page');
          await doc.fonts.ready;
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const blocks = [...page.querySelectorAll('.block:has(.component.is-question)')];
          const buttons = [...page.querySelectorAll('button[data-test-index]')];
          const progress = page.querySelector('progress[data-test-progress]');
          const visible = el => el.offsetHeight && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
          const nodes = [document.documentElement, doc.documentElement, doc.body, page,
            doc.querySelector('[data-test-slider]'), ...blocks.filter(visible)];
          return {
            attempt: App.activeContext.attemptId, role: App.activeContext.role,
            count: blocks.length, shown: blocks.filter(visible).map(b => blocks.indexOf(b)),
            indexes: buttons.map(b => Number(b.dataset.testIndex)),
            active: buttons.filter(b => b.getAttribute('aria-current') === 'step').map(b => Number(b.dataset.testIndex)),
            progress: progress && [progress.value, progress.max, progress.hasAttribute('value')],
            overflow: nodes.filter(n => n.scrollWidth > n.clientWidth + 1).map(n => [n.className, n.scrollWidth, n.clientWidth])
          };
        });
        if (!control || index === count - 1) await shot(name + '-' + (index + 1));
        assert.deepEqual(state, { attempt, role, count, shown: [index],
          indexes: Array.from({ length: count }, (_, n) => n), active: [index],
          progress: [0, count, true], overflow: [] }, name + ' at ' + index + ': ' + JSON.stringify(state));
      }
      await click('[data-do=home]');
      await until(() => !App.activeContext && !!document.querySelector('#learning-home').shadowRoot.querySelector('#screen')?.offsetWidth);
      console.log(width, name, count, 'OK');
    }
  }
  assert.deepEqual(errors, []);
}

for (const [width, height] of [[1440, 960], [390, 844]]) {
  if (process.env.LXP_TEST_WIDTH && Number(process.env.LXP_TEST_WIDTH) !== width) continue;
  const browser = await launchChromium();
  let cdp;
  try {
    cdp = await Cdp.connect(browser.pageWebSocketUrl);
    await exercise(cdp, width, height);
  } catch (error) {
    if (cdp) await capture(cdp, process.cwd(), 'slider-' + width + '-failure.png').catch(() => {});
    throw error;
  } finally {
    cdp?.close();
    await browser.close();
  }
}
