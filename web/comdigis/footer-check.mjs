// node footer-check.mjs http://127.0.0.1:8799/
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { Cdp, capture, evaluate, launchChromium, waitFor } from './browser-harness.mjs';

const start = new URL(process.argv[2] || 'http://127.0.0.1:8799/');
assert(['http://127.0.0.1:8799/', 'https://lxp.crealabs.org/'].includes(start.href));

async function exercise(cdp, area, width) {
  const path = area === 'ailit' ? '/ailit/' : '/';
  const mobile = width < 600, height = mobile ? 844 : 960;
  const name = `footer-${area}-${width}`;
  const read = (fn, arg) => evaluate(cdp, fn, arg);
  const until = (fn, arg) => waitFor(cdp, fn, arg, 45000);
  const errors = [];
  cdp.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => errors.push(d.exception?.description || d.text));
  cdp.on('Fetch.requestPaused', ({ requestId, request }) => {
    const url = new URL(request.url);
    const allowed = ['GET', 'HEAD'].includes(request.method) &&
      (url.origin === start.origin || ['data:', 'blob:'].includes(url.protocol));
    const action = allowed ? cdp.send('Fetch.continueRequest', { requestId }) :
      cdp.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
    action.catch(e => console.warn(e.message));
    if (!allowed) errors.push('Blocked ' + request.method + ' ' + url.pathname);
  });
  for (const domain of ['Page', 'Runtime', 'Network', 'Fetch']) await cdp.send(domain + '.enable');
  await cdp.send('Network.setBypassServiceWorker', { bypass: true });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, mobile, deviceScaleFactor: 1 });
  if (mobile) await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });

  try {
    const { errorText } = await cdp.send('Page.navigate', { url: new URL(path, start).href });
    assert(!errorText, errorText);
    await until(p => location.pathname === p && window.App && !App.activeContext &&
      !!document.querySelector('#learning-home')?.shadowRoot?.querySelector('#screen footer')?.offsetWidth, path);
    const state = await read(async () => {
      const root = document.querySelector('#learning-home').shadowRoot;
      const screen = root.querySelector('#screen'), footer = screen.querySelector('footer');
      const images = [...footer.querySelectorAll('.partners img')];
      await Promise.all([document.fonts.ready, ...images.map(img => img.decode())]);
      screen.scrollTop = screen.scrollHeight;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const box = el => {
        const { x, y, width, height, bottom } = el.getBoundingClientRect();
        return { x, y, width, height, bottom, cx: x + width / 2, cy: y + height / 2 };
      };
      const rect = box(footer), top = Math.floor(rect.y);
      return {
        clip: { x: 0, y: top, width: innerWidth, height: Math.ceil(rect.bottom) - top, scale: 1 },
        fits: top >= Math.floor(box(screen).y) && rect.bottom <= innerHeight + 1 &&
          footer.scrollWidth <= footer.clientWidth + 1 && screen.scrollWidth <= screen.clientWidth + 1,
        center: box(screen).x + screen.clientWidth / 2,
        buttons: footer.querySelectorAll('button,[role=button],[data-do]').length,
        text: footer.innerText.replace(/\s+/gu, ' '),
        links: [...footer.querySelectorAll('.credits a')].map(a => [a.innerText.trim(), a.href]),
        paragraphs: [...footer.querySelectorAll('p')].map(p => ({
          ...box(p), align: getComputedStyle(p).textAlign
        })),
        logos: images.map(img => ({ ...box(img), alt: img.alt, column: box(img.closest('a')) }))
      };
    });
    assert(state.fits, JSON.stringify(state));
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'png', fromSurface: true, captureBeyondViewport: false, clip: state.clip
    });
    writeFileSync(name + '.png', Buffer.from(data, 'base64'));
    assert.equal(state.buttons, 0);
    for (const pattern of [/ComDigiS\*.*DigiTaKS\*/, /© 2024.*InfAI.*WeTeK/, /GNU GPL v3.*CC BY 4\.0/,
      /speichert Lernstand, Testergebnisse und Notizen in diesem Browser/]) assert.match(state.text, pattern);
    assert.deepEqual(state.links.map(([label]) => label), ['GNU GPL v3', 'CC BY 4.0']);
    assert.match(state.links[0][1], /\/LICENSE$/);
    assert.equal(state.links[1][1], 'https://creativecommons.org/licenses/by/4.0/deed.de');

    const { logos, center } = state;
    const near = (a, b) => assert(Math.abs(a - b) <= 1, `${a} not centered at ${b}: ${name}`);
    assert.deepEqual(logos.map(img => img.alt), ['InfAI', 'WeTeK Berlin', 'dtec.bw']);
    for (const [i, img] of logos.entries()) {
      assert(img.width > 0 && img.height > 0);
      near(img.cx, img.column.cx);
      near(img.column.width, logos[0].column.width);
      if (mobile) {
        near(img.cx, center);
        if (i) assert(img.y > logos[i - 1].bottom);
      } else {
        near(img.cy, logos[0].cy);
        if (i) assert(img.x > logos[i - 1].x + logos[i - 1].width);
      }
    }
    near(logos[1].cx, center);
    near((logos[0].cx + logos[2].cx) / 2, center);
    assert(state.paragraphs.length > 0);
    for (const p of state.paragraphs) {
      assert.equal(p.align, 'center');
      near(p.cx, center);
      assert(p.height > 0 && p.y > logos[2].bottom);
    }

    // At 360px the XP button moves into the overflow menu.
    const xp = await read(() => {
      const root = document.querySelector('#learning-home').shadowRoot;
      if (!root.querySelector('.nXp').offsetWidth) root.querySelector('#more').click();
      const button = [...root.querySelectorAll('header [data-do=storage]')].find(el => el.offsetWidth);
      button?.click();
      return button?.textContent;
    });
    assert.match(xp, /XP/);
    await until(() => !!document.querySelector('#learning-home').shadowRoot.querySelector('dialog[open] #storageNotice'));
    const dialog = await read(() => document.querySelector('#learning-home').shadowRoot.querySelector('dialog').innerText);
    assert.match(dialog, /speichert Lernstand, Testergebnisse und Notizen in diesem Browser/);
    assert.match(dialog, /Lernstand sichern/);
    assert.deepEqual(errors, []);
    console.log(name, 'OK: centered logos, credits, storage text and XP dialog');
  } catch (error) {
    await capture(cdp, process.cwd(), name + '-failure.png').catch(() => {});
    console.error(name, errors);
    throw error;
  }
}

for (const area of ['digcomp', 'ailit']) {
  for (const width of [1440, 360]) {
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
}
