// Adapt paginates on desktop. In continuous mode, mirror the section at
// the reading position without activating a tab or touching completion.
export function followSections(Adapt, doc) {
  let active, stop;
  function clear(view) {
    if (view && view.el !== active) return;
    stop?.();
    active = stop = undefined;
  }
  function mount(page) {
    if (!page?.isConnected || page === active || doc.documentElement.hasAttribute('data-lxp-assessment')) return;
    clear();
    const sections = [...page.querySelectorAll('[data-markledge-current]')];
    const nav = doc.querySelector('.markledge-section-nav');
    const strip = nav?.querySelector('.markledge-section-tabs');
    const tabs = [...(strip?.querySelectorAll('.markledge-section-tab') || [])];
    if (sections.length < 2 || tabs.length !== sections.length) return;
    active = page;
    stop = track(doc, sections, tabs, strip, nav);
  }
  Adapt.on('pageView:ready', view => queueMicrotask(() => mount(view.el)));
  Adapt.on('pageView:remove', clear);
  Adapt.on('menuView:preRender remove', () => clear());
  mount(doc.querySelector('.page[data-markledge-section-unit]'));
}

function track(doc, sections, tabs, strip, nav) {
  const win = doc.defaultView;
  const root = doc.documentElement;
  const counter = nav.querySelector('.markledge-section-counter');
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = () => root.dataset.markledgeCourseMode === 'continuous';
  let index = -1, frame = 0, refresh = true;
  function position(next) {
    if (!refresh && index === next) return;
    const instant = refresh || reduced.matches;
    index = next;
    refresh = false;
    tabs.forEach((tab,i) => {
      tab.hidden = false;
      if (i === index) tab.setAttribute('aria-current','step');
      else tab.removeAttribute('aria-current');
      sections[i].dataset.markledgeCurrent = String(i === index);
    });
    const text = 'Abschnitt '+(index+1)+' von '+sections.length;
    nav.dataset.position = (index+1)+' / '+sections.length;
    if (counter && counter.textContent !== text) counter.textContent = text;
    const item = tabs[index].getBoundingClientRect();
    const rail = strip.getBoundingClientRect();
    strip.scrollTo({ left:strip.scrollLeft + item.left - rail.left, behavior:instant?'instant':'smooth' });
  }

  function draw() {
    frame = 0;
    if (!nav.isConnected) return;
    if (!mobile()) {
      if (index >= 0) {
        const last = index;
        index = -1;
        delete nav.dataset.position;
        root.classList.remove('reading-snap');
        sections.forEach(section => section.style.removeProperty('--reading-opacity'));
        strip.scrollLeft = 0;
        // Only transfer the last reading position when switching to the desktop pager.
        if (!tabs[last].hasAttribute('aria-current') || sections[last].inert) tabs[last].click();
      }
      return;
    }
    root.classList.add('reading-snap');
    const top = nav.closest('.nav').getBoundingClientRect().bottom;
    const bottom = win.innerHeight;
    if (bottom <= top) return;
    const coverage = sections.map(section => {
      const r = section.getBoundingClientRect();
      return Math.max(0, Math.min(r.bottom,bottom)-Math.max(r.top,top))/(bottom-top);
    });
    const largest = Math.max(...coverage);
    if (!largest) return;
    position(coverage.indexOf(largest));
    coverage.forEach((v,i) => {
      // A long section stays fully visible from its first to its last line.
      const level = v < .005 ? '0' : reduced.matches ? '1' : String(Math.min(1, v*1.35).toFixed(2));
      const style = sections[i].style;
      if (style.getPropertyValue('--reading-opacity') !== level) style.setProperty('--reading-opacity',level);
      sections[i].classList.toggle('reading-outside', level === '0');
    });
  }
  function schedule() {
    if (!frame) frame = win.requestAnimationFrame(draw);
  }
  function resize() {
    refresh = true;
    schedule();
  }
  const observer = new win.ResizeObserver(resize);
  // Make a tab target focusable before Adapt focuses its heading.
  function prepare(event) {
    if (!mobile()) return;
    const target = tabs.indexOf(event.target.closest('.markledge-section-tab'));
    if (target >= 0) sections[target].classList.remove('reading-outside');
  }
  // Adapt scrolls the focused heading to the top. Preserve the same top
  // padding as a swipe, even when a long section has room to scroll inside.
  function align(event) {
    if (!mobile()) return;
    const target = tabs.indexOf(event.target.closest('.markledge-section-tab'));
    if (target < 0) return;
    const offset = sections[target].getBoundingClientRect().top - nav.closest('.nav').getBoundingClientRect().bottom;
    win.scrollTo({top:win.scrollY+offset,behavior:'instant'});
  }
  strip.addEventListener('click', prepare, true);
  strip.addEventListener('click', align);
  for (const el of [...sections,strip]) observer.observe(el);
  win.addEventListener('scroll', schedule, {passive:true});
  doc.body.addEventListener('scroll', schedule, {passive:true});
  win.addEventListener('resize', resize);
  resize();
  return () => {
    observer.disconnect();
    strip.removeEventListener('click', prepare, true);
    strip.removeEventListener('click', align);
    delete nav.dataset.position;
    win.cancelAnimationFrame(frame);
    win.removeEventListener('scroll', schedule);
    doc.body.removeEventListener('scroll', schedule);
    win.removeEventListener('resize', resize);
    root.classList.remove('reading-snap');
    sections.forEach(section => {
      section.style.removeProperty('--reading-opacity');
      section.classList.remove('reading-outside');
    });
  };
}
