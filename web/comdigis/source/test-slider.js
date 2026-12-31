// Display only. Adapt owns each answer, draft restoration and SubmitAll.
// Keep the original questions in their original article; never copy or grade them.
const hooked = new WeakSet();

export function attachTestSlider(Adapt, win, contract, ctx) {
  if (hooked.has(Adapt)) return;
  const assessment = contract.assessments.find(item =>
    item.id === ctx.assessmentId && item.scoId === ctx.scoId && item.frameworkId === ctx.frameworkId);
  if (!assessment) return;
  const questions = new Map(contract.questions.map(q => [q.id, q]));
  const ids = assessment.banks.flatMap(bank => bank.questionIds).map(id => {
    const question = questions.get(id);
    return question?.runtimeQuestionId || question?.sourceComponentId;
  });
  const expected = new Set(ids);
  if (ids.length < 2 || expected.has(undefined) || expected.size !== ids.length) return;
  hooked.add(Adapt);
  const doc = win.document;
  let detach;
  const clean = () => {detach?.(); detach = undefined};
  function mount(view) {
    const page = view?.el || doc.querySelector('#wrapper .page');
    if (!page?.isConnected || page.hasAttribute('data-test-slider')) return;
    const submits = page.querySelectorAll('.submit-all');
    const submit = submits[0];
    const action = submit?.querySelector('.js-btn-action');
    if (submits.length !== 1 || !action || page.querySelector('.abs__btn-tab-container')) return;
    const models = new Map(Adapt.components.models.map(model => [model.get('_id'),model]));
    const items = Array.from(page.querySelectorAll('.component.is-question'), component => {
      const id = component.dataset.adaptId;
      return {id, block:component.closest('.block'), model:models.get(id)};
    });
    // If an export changes to grouped questions, keep the full native form.
    if (items.length !== expected.size || new Set(items.map(item=>item.block)).size !== items.length ||
        new Set(items.map(item=>item.id)).size !== items.length ||
        items.some(({id,block,model})=>!expected.has(id) || !block || typeof model?.canSubmit !== 'function')) return;
    clean();
    detach = pager(win,page,items,submit,action,Boolean(ctx.review));
  }
  Adapt.on('remove',clean);
  Adapt.on('pageView:ready',mount);
  if (doc.querySelector('#wrapper .page .submit-all')) mount();
}

function pager(win,page,items,submit,action,review) {
  const doc = win.document;
  const size = items.length;
  const node = (tag, cls, text) => {
    const el = doc.createElement(tag);
    el.className = cls;
    if (text) el.textContent = text;
    if (tag==='button') el.type='button';
    return el;
  };
  const nav = node('nav','test-strip');
  nav.setAttribute('aria-label','Fragen im Selbsttest');
  const bar = node('progress','test-progress');
  bar.dataset.testProgress='';
  bar.setAttribute('aria-label','Beantwortete Fragen');
  bar.max=size;
  bar.value=0;
  const position=node('span','test-position');
  position.setAttribute('aria-live','polite');
  const answered=node('span','test-answered');
  const row=node('div','test-numbers');
  const prev=node('button','test-rail test-rail-prev','‹');
  const next=node('button','test-rail test-rail-next','›');
  prev.dataset.testPrev='';
  next.dataset.testNext='';
  prev.setAttribute('aria-label','Vorherige Frage');
  next.setAttribute('aria-label','Nächste Frage');
  nav.append(bar,prev,position,row,answered,next);
  const end=node('div','test-end');
  const missing=node('span','test-missing');
  const revisit=node('button','test-revisit','Zur ersten offenen Frage');
  end.append(missing,revisit);
  const pages=items.map((item,i)=>{
    const tab=node('button','test-number',String(i+1));
    tab.dataset.testIndex=String(i);
    tab.addEventListener('click',()=>go(i,true));
    row.append(tab);
    return tab;
  });
  const firstOpen=()=>items.findIndex(item=>!item.done);
  const complete=model=>model.get('_isSubmitted')===true || model.canSubmit()===true;
  let index=0, frame=0, locked=false;
  function refresh(){
    frame=0;
    let count=0;
    for(const [i,item] of items.entries()){
      const done=complete(item.model);
      if(done)count++;
      if(item.done===done)continue;
      item.done=done;
      pages[i].classList.toggle('has-answer',done);
      const label='Frage '+(i+1)+(done?' – beantwortet':' – offen');
      pages[i].setAttribute('aria-label',label);
      pages[i].title=label;
    }
    const label=count+' von '+size+' beantwortet';
    if (answered.textContent!==label) {
      answered.textContent=label;
      bar.value=count;
      bar.setAttribute('aria-valuetext',label);
    }
    const last=index===size-1;
    submit.hidden=review || count!==size;
    end.hidden=review || !last || count===size || (count===size-1 && !items[index].done);
    if(!end.hidden)missing.textContent=size-count===1?'Eine Frage ist noch offen.':(size-count)+' Fragen sind noch offen.';
  }
  function schedule(){
    if(!frame)frame=win.requestAnimationFrame(refresh);
  }
  function reveal(){
    const current=pages[index];
    const middle=current.offsetLeft+current.offsetWidth/2;
    row.scrollLeft=Math.round(middle-row.clientWidth/2);
  }
  function go(to,focusNumber=false){
    if(locked || to<0 || to>=size)return;
    const keepFocus=nav.contains(doc.activeElement);
    index=to;
    items.forEach(({block},i)=>{
      block.toggleAttribute('data-test-inactive',i!==index);
      if(i===index)pages[i].setAttribute('aria-current','step');
      else pages[i].removeAttribute('aria-current');
      pages[i].tabIndex=i===index?0:-1;
    });
    prev.disabled=index===0;
    next.disabled=index===size-1;
    position.textContent='Frage '+(index+1);
    refresh();
    reveal();
    if(focusNumber || (keepFocus && doc.activeElement?.disabled))pages[index].focus({preventScroll:true});
    win.scrollTo({top:0,behavior:'instant'});
  }
  prev.addEventListener('click',()=>go(index-1,index===1));
  next.addEventListener('click',()=>go(index+1,index===size-2));
  revisit.addEventListener('click',()=>go(firstOpen(),true));
  row.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
    const dest={Home:0,End:size-1,ArrowLeft:index-1,ArrowRight:index+1}[e.key];
    if(!Number.isInteger(dest))return;
    e.preventDefault();
    go(dest,true);
  });
  // SubmitAll uses a deferred readiness check. Guard its single real action
  // even when a keyboard event races that check. Never initiate submission here.
  function guard(event){
    if(locked || review || action.getAttribute('aria-disabled')==='true' ||
       action.classList.contains('is-disabled') || !items.every(({model})=>complete(model))){
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    locked=true;
  }
  const watched=items.map(({model})=>model.getChildren?.()).filter(c=>c?.on && c.off);
  for(const children of watched)children.on('change:_isActive',schedule);
  for(const ev of ['click','keyup','change','input'])page.addEventListener(ev,schedule,true);
  action.addEventListener('click',guard,true);
  const oldLabel=action.getAttribute('aria-label');
  const label=action.querySelector('.btn__text') || action;
  const oldText=label.textContent;
  if(!label.childElementCount)label.textContent='Test abgeben und auswerten';
  action.setAttribute('aria-label','Test abgeben und auswerten');
  page.dataset.testSlider='';
  page.prepend(nav);
  submit.before(end);
  win.addEventListener('resize',reveal);
  refresh();
  go(!review && firstOpen()>0?firstOpen():0);
  schedule();
  return ()=>{
    if(frame)win.cancelAnimationFrame(frame);
    win.removeEventListener('resize',reveal);
    for(const ev of ['click','keyup','change','input'])page.removeEventListener(ev,schedule,true);
    for(const children of watched)children.off('change:_isActive',schedule);
    action.removeEventListener('click',guard,true);
    if(!label.childElementCount)label.textContent=oldText;
    if(oldLabel===null)action.removeAttribute('aria-label');
    else action.setAttribute('aria-label',oldLabel);
    submit.hidden=false;
    for(const {block} of items)block.removeAttribute('data-test-inactive');
    nav.remove();
    end.remove();
    delete page.dataset.testSlider;
  };
}
