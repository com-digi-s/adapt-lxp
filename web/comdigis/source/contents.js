// Keep Adapt's own router, progress and current lesson alive. Only the
// learning frame gets this disclosure; the original home link is the
// fallback for exports that run without the web dashboard.
export function attachContents(Adapt, doc, course) {
  const win = doc.defaultView;
  const panel = doc.createElement('div');
  panel.id = 'lxp-contents';
  panel.setAttribute('role','navigation');
  panel.setAttribute('aria-label','Inhaltsverzeichnis des Kurses');
  const native = typeof panel.showPopover === 'function';
  if (native) panel.setAttribute('popover','manual');
  else panel.hidden=true;
  let button;

  function build() {
    const current = doc.querySelector('#wrapper .page[data-adapt-id], #wrapper .menu[data-adapt-id]')?.dataset.adaptId;
    const link = (label,id) => {
      const row = doc.createElement('a');
      row.href = id ? '#/id/'+encodeURIComponent(id) : '#/';
      row.textContent = label;
      if (id) row.dataset.page = id;
      else row.dataset.overview = '';
      if (id ? id===current : !current || current==='course') row.setAttribute('aria-current','page');
      panel.append(row);
      return row;
    };
    panel.replaceChildren();
    link('Kursübersicht');
    const models=new Map(Adapt.contentObjects.models.map(model=>[model.get('_id'),model]));
    let group;
    // The exported pages are interleaved by source order. Follow their
    // parent menus while keeping the order of lessons within each menu.
    const order = new Map(course.menus.map((menu,i)=>[menu.id,i]));
    const pages = [...course.pages].sort((a,b)=>(order.get(a.parentId)??-1)-(order.get(b.parentId)??-1));
    for(const page of pages) {
      const model = models.get(page.id);
      if(!model || model.get('_isAvailable')===false || model.get('_isHidden')) continue;
      const parent = models.get(page.parentId);
      if (parent?.get('_isAvailable')===false || parent?.get('_isHidden')) continue;
      const domain=page.domain || parent?.get('title');
      if(domain && group!==domain){
        group=domain;
        const heading=doc.createElement('span');
        heading.dataset.learningDomain=domain;
        heading.textContent=domain;
        panel.append(heading);
      }
      const row=link(page.title,page.id);
      if (model.get('_isLocked') || parent?.get('_isLocked')) {
        row.removeAttribute('href');
        row.setAttribute('aria-disabled','true');
      }
    }
  }

  const isOpen = () => native ? panel.matches(':popover-open') : !panel.hidden;
  function place() {
    panel.style.setProperty('--toc-top',button.getBoundingClientRect().bottom+'px');
  }
  function close(focus=false){
    if (!isOpen()) return;
    if (native) panel.hidePopover();
    else panel.hidden=true;
    button.setAttribute('aria-expanded','false');
    if (focus) button.focus({preventScroll:true});
  }
  function toggle() {
    if(isOpen()) return close(true);
    build();
    place();
    if (native) panel.showPopover({source:button});
    else panel.hidden=false;
    button.setAttribute('aria-expanded','true');
    const active=panel.querySelector('[aria-current]');
    panel.scrollTop = 0;
    (active || panel.querySelector('a')).focus({preventScroll:true});
    if (active) panel.scrollTop=Math.max(0,active.offsetTop + active.offsetHeight - panel.clientHeight);
  }

  function mount(){
    const anchor=doc.querySelector('.nav__inner > .markledge-course-home');
    if (!anchor) return;
    if(button!==anchor) {
      button=doc.createElement('button');
      button.type='button';
      button.className=anchor.className;
      button.append(...anchor.childNodes);
      button.setAttribute('aria-expanded','false');
      button.setAttribute('aria-controls',panel.id);
      button.addEventListener('click',toggle);
      button.addEventListener('keydown',e=>{
        if(e.key==='ArrowDown'){e.preventDefault();if(!isOpen())toggle()}
      });
      anchor.replaceWith(button);
      doc.body.append(panel);
    }
    button.title='Inhaltsverzeichnis';
    button.setAttribute('aria-label','Inhaltsverzeichnis');
  }

  panel.addEventListener('click',e=>{
    const row=e.target.closest('a[href]');
    if (!row) return;
    if (row.hasAttribute('aria-current')) {
      e.preventDefault();
      close(true);
    } else close();
  });
  panel.addEventListener('keydown',e=>{
    const links=[...panel.querySelectorAll('a[href]')];
    const i=links.indexOf(doc.activeElement);
    const next={ArrowDown:(i+1)%links.length,ArrowUp:(i+links.length-1)%links.length,Home:0,End:links.length-1}[e.key];
    if (next==null || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    links[next].focus({preventScroll:true});
    links[next].scrollIntoView({block:'nearest'});
  });
  doc.addEventListener('keydown',e=>{
    if (isOpen() && e.key==='Escape') {
      e.preventDefault();e.stopPropagation();close(true);
    }
  },true);
  function dismiss(e) {
    if(isOpen() && !panel.contains(e.target) && !button.contains(e.target)) close();
  }
  doc.addEventListener('pointerdown',dismiss,true);
  doc.addEventListener('focusin',dismiss);
  win.addEventListener('blur',()=>close());
  win.addEventListener('resize',()=>{if(isOpen())place()});
  Adapt.on('router:location',()=>close());
  // Adapt's course design sets the old title on each new page or menu.
  Adapt.on('navigationView:postRender menuView:ready pageView:ready',()=>win.queueMicrotask(mount));
  mount();
}
