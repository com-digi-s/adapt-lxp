import {createTour} from './tour.js';
import {createBreadcrumbs} from './breadcrumbs.js';
import {createSearch} from './search.js';
import {bindOpen, navigateToBlock} from './links.js';

export function createView({app, model, root, framework, catalog, quotes, loadIndex, lessonPaths=[]}){
const $=s=>root.querySelector(s);
const $$=s=>Array.from(root.querySelectorAll(s));
const el=s=>root.getElementById(s);
const esc=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const drawings={
  dots:'M4 12h.2M12 12h.2M20 12h.2',
  search:'M17 17l4 4 M18 10.5A7.5 7.5 0 1 1 3 10.5a7.5 7.5 0 1 1 15 0Z',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 5 2.2Q12 12 12 14 M12 17v.2',
  note:'M6 3H18Q20 3 20 5V19Q20 21 18 21H6Q4 21 4 19V5Q4 3 6 3Z M2 8H6M2 12H6M2 16H6M10 8H16M10 12H14',
  zap:'M13.5 2 4 13h7l-1 9L20 10h-8Z',
  globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Z M2 12h20 M12 2C6 6 6 18 12 22C18 18 18 6 12 2Z',
  ai:'M10 4Q11 12 18 13Q11 14 10 22Q9 14 2 13Q9 12 10 4Z M19 2V8M16 5H22 M20 17v4M18 19h4',
  book:'M12 6Q8 3 2 4V19Q8 18 12 21Q16 18 22 19V4Q16 3 12 6V21',
  forward:'M4 12H20 M13 5 20 12 13 19',
  back:'M20 12H4 M11 5 4 12 11 19',
  right:'M9 5 16 12 9 19',down:'M5 9 12 16 19 9', close:'M6 6 18 18M6 18 18 6',
  double:'M7 8 12 3 17 8M7 16 12 21 17 16', collapse:'M7 4 12 9 17 4M7 20 12 15 17 20',
  chat:'M4 4H15Q17 4 17 6V12Q17 14 15 14H8L3 18V6Q3 4 4 4Z M10 17Q10 19 12 19H17L21 22V10Q21 8 20 8',
  pen:'M4 15 16 3Q17 2 18 3L21 6Q22 7 21 8L9 20L3 21Z M14 5L19 10 M4 15L9 20 M14 20H21',
  shield:'M12 2Q16 5 21 6Q21 18 12 22Q3 18 3 6Q8 5 12 2Z M8.3 12 11 14.7 16 9.4',
  bulb:'M9 17C9 14 5 13 5 9A7 7 0 1 1 19 9C19 13 15 14 15 17ZM10 21h4 M12 17V12L10 10M12 12L14 10',
  route:'M8 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM21 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM8 6H17A3 3 0 0 1 17 12H7A3 3 0 0 0 7 18H16',
  check:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Z M7.5 12.5l3 3 6-7',
  selected:'M3.75 12.25 9.25 17.75 20.25 6.75',
  circle:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z',
  partial:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z M12 6V12L16 14',
  first:'M8 5H6Q4 5 4 7V20Q4 22 6 22H18Q20 22 20 20V7Q20 5 18 5H16 M8 3H16V7H8Z M8 12H16M8 16H13',
  last:'M5 22V3Q10 0 14 3Q17 5 21 3V15Q17 17 14 15Q10 13 5 15',
  save:'M12 3V16M7 11 12 16 17 11M4 16V21H20V16',
  arrowOut:'M5 19 19 5M6 5H19V18',
  chart:'M4 20V13 M12 20V4 M20 20V9',
  tune:'M3 7H8M12 7H21M3 17H12M16 17H21M12 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM16 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z'
};
const svg=name=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.85"><path d="'+drawings[name]+'"/></svg>';
const icon=(name,cl='')=>'<i aria-hidden="true" class="'+cl+'">'+svg(name)+'</i>';
$$('[data-icon]').forEach(n=>n.innerHTML=svg(n.dataset.icon));
const aliases={digcomp:'DigComp 2.2',ailit:'AILit 2026'};
const topics={digcomp:'Digitale Kompetenzen',ailit:'Grundlagen KI-Kompetenz'};
const html=(id,s)=>{el(id).innerHTML=s};
const meter=(a,b)=>`<span class="meter" aria-hidden="true"><b style="width:${a/b*100}%"></b></span>`;
const row=(m,c,p)=>`data-m="${m}" data-c="${c}"`+(p==null?'':` data-p="${p}"`);
const testName=k=>k==='entry'?'Einstiegstest':'Abschlusstest';
function status(a,b){return a===b?icon('check','done'):a?icon('partial','done'):icon('circle','open')}
const dialog=el('dialog');
function pop(title,body,kicker=topics[framework],domain){
 closePanels();
 html('inner',`<button class="round exit" aria-label="Schließen" data-do="close">${icon('close')}</button><div class="eyebrow">${esc(kicker)}${domain?' · <b data-learning-domain="'+esc(domain)+'">'+esc(domain)+'</b>':''}</div><h2 id="dialogTitle" tabindex="-1">${esc(title)}</h2>${body}`);
 if(!dialog.open)dialog.showModal();
 (el('query')||el('dialogTitle')).focus({preventScroll:true});
 dialog.scrollTop=0;
}
let snapshot, byCourse, paths;
let expanded = new Set();
const screen = el('screen');
const info=()=>catalog[framework];
const percent=v=>v==null?'—':Math.round(v*100)+' %';
const tour=createTour(root, syncExpanded);
const close=()=>{tour.close();closePanels();if(dialog.open)dialog.close()};
const courseState = id => byCourse.get(id);
const completion=m=>snapshot.modules[m].progress===null?null:Math.round(snapshot.modules[m].progress*100);
const courseRow=(m,c)=>{
 const course=info()[m].courses[c],state=courseState(course.id);
 return '<button class="row" data-do="course" '+row(m,c)+'>'+status(state.progress,1)+'<span>'+esc(course.title)+'</span><small>'+percent(state.progress)+'</small>'+icon('right')+'</button>';
};
const nav=$('.bar'), q=el('quickQuery'), box=el('hits');
const crumbs=createBreadcrumbs({root, app, catalog:info(), closePanels, launch, openModule, icon});
const panels=[['changeFrame','frameworkMenu'],['more','moreMenu']];
let active=-1;
const placeholderSize=new ResizeObserver(([entry])=>{
 const width=entry.contentRect.width;
 if(width)q.placeholder=width<15*parseFloat(getComputedStyle(q).fontSize)?'Lerninhalte suchen':'Lerninhalte und Glossar suchen';
});
placeholderSize.observe(q);
// Constrain the centered field by the wider of the two navigation groups.
function sizeFinder(){
 if(!el('lookup').offsetWidth || !$('.frameSwitcher').offsetWidth)return;
 const bar=nav.getBoundingClientRect();
 const side=Math.max($('.frameSwitcher').getBoundingClientRect().right-bar.left,
    $('.nlinks').getBoundingClientRect().width);
 const gap=parseFloat(getComputedStyle(nav).columnGap);
 const space=bar.width-2*(side+gap);
 nav.style.setProperty('--finder-space',Math.max(0,space)+'px');
 nav.classList.toggle('balanced',space>=11.5*parseFloat(getComputedStyle(document.documentElement).fontSize));
}
const sizing=new ResizeObserver(sizeFinder);
[nav,$('.brand'),$('.frameSwitcher'),$('.nlinks'),el('trail')].forEach(node=>sizing.observe(node));
function updateNavigation(){
 const name=topics[framework];
 el('currentName').textContent=name;
 el('changeFrame').setAttribute('aria-label','Lernbereich wechseln: '+name);
 el('mobilePoints').textContent=(snapshot.xp??'—')+' XP · Speicherung';
 $$('[data-select-frame]').forEach(x=>x.setAttribute('aria-current',String(x.dataset.selectFrame===framework)));
}
function closePanels(keep){
 if(keep!=='crumbs')crumbs.close();
 for(const [id,panel] of panels)if(keep!==id){
  el(id).setAttribute('aria-expanded','false');
  el(panel).hidden=true;
 }
 if(keep!=='lookup'){
  box.hidden=true;nav.classList.remove('searching');
  q.setAttribute('aria-expanded','false');q.removeAttribute('aria-activedescendant');
  el('openFinder').setAttribute('aria-expanded','false');
  active=-1;
 }
}
for(const [id,panel] of panels){
 const trigger=el(id), area=el(panel);
 function toggle(open){
  closePanels();area.hidden=!open;trigger.setAttribute('aria-expanded',String(open));
 }
 trigger.addEventListener('click',()=>toggle(area.hidden));
 trigger.addEventListener('keydown',e=>{
  if(['ArrowDown','ArrowUp'].includes(e.key)){
   e.preventDefault();toggle(true);
   const actions=Array.from(area.querySelectorAll('button')).filter(x=>x.offsetWidth);
   actions.at(e.key==='ArrowUp'?-1:0)?.focus();
  }
 });
 area.addEventListener('keydown',e=>{
  const actions=Array.from(area.querySelectorAll('button')).filter(x=>x.offsetWidth);
  const index=actions.indexOf(root.activeElement);
  if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){
   e.preventDefault();
   const target=e.key==='Home'?0:e.key==='End'?actions.length-1:(index+(e.key==='ArrowUp'?-1:1)+actions.length)%actions.length;
   actions[target].focus();
  }
 });
 area.addEventListener('click',e=>{
  const button=e.target.closest('button');if(!button)return;
  closePanels();trigger.focus({preventScroll:true});
  if(button.dataset.selectFrame)newFrame(button.dataset.selectFrame);
 });
}
const finder=createSearch({catalog, loadIndex, esc, aliases, topics, icon, html, el, $$, q, framework, pop, closePanels, dialog, openCourse, search, openLesson, setActive:v=>active=v});
const canWarm=()=>!navigator.connection?.saveData&&!['2g','slow-2g'].includes(navigator.connection?.effectiveType);
for(const control of [q,el('openFinder')])control.addEventListener('pointerenter',()=>{if(canWarm())finder.warmup()},{once:true});
function search(){
 closePanels('lookup');nav.classList.add('searching');sizeFinder();
 el('openFinder').setAttribute('aria-expanded','true');
 q.setAttribute('aria-expanded','true');
 box.hidden=false;
 if(root.activeElement!==q)q.focus({preventScroll:true});
 finder.displayMatches();
}
function finishSearch(){
 q.value='';finder.reset();
 q.focus({preventScroll:true});closePanels();
 if(el('openFinder').offsetWidth)el('openFinder').focus({preventScroll:true});
}
el('openFinder').addEventListener('click',search);
el('stopFinder').addEventListener('click',finishSearch);
$('.field').addEventListener('click',e=>{if(!e.target.closest('button')&&box.hidden)search()});
q.addEventListener('focus',()=>{if(box.hidden)search()});
q.addEventListener('input',()=>box.hidden?search():finder.displayMatches());
q.addEventListener('keydown',e=>{
 if(!['ArrowDown','ArrowUp','Enter'].includes(e.key))return;
 e.preventDefault();if(box.hidden)search();
 const matches=$$('#matches [role=option]');
 if(!matches.length){
  if(e.key==='Enter')finder.whenReady();
  return;
 }
 if(e.key==='Enter'){matches[Math.max(active,0)].click();return}
 matches[active]?.setAttribute('aria-selected','false');
 active=active===-1?(e.key==='ArrowDown'?0:matches.length-1):(active+(e.key==='ArrowDown'?1:-1)+matches.length)%matches.length;
 const next=matches[active];
 next.setAttribute('aria-selected','true');q.setAttribute('aria-activedescendant',next.id);
 next.scrollIntoView({block:'nearest'});
});
el('searchFilters').addEventListener('click',e=>{
 const button=e.target.closest('[data-scope]');if(!button)return;
 finder.filter(button.dataset.scope);
 finder.displayMatches();
 if(root.activeElement!==q)q.focus({preventScroll:true});
});
function sizeSearch(){
 box.style.setProperty('--visible-height',(window.visualViewport?.height||innerHeight)+'px');
}
window.visualViewport?.addEventListener('resize',sizeSearch);
sizeSearch();
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape'||dialog.open)return;
 if(!box.hidden){e.preventDefault();finishSearch();return}
 for(const [id,panel] of panels)if(!el(panel).hidden){
  e.preventDefault();closePanels();el(id).focus({preventScroll:true});return;
 }
});
function dismiss(e){
 if(crumbs.owns(e.target)){closePanels('crumbs');return}
 if(!nav.contains(e.target)){closePanels();return}
 for(const [id,panel] of panels){
  if(el(panel).contains(e.target)||el(id).contains(e.target)){closePanels(id);return}
 }
 if(!el('lookup').contains(e.target)&&!el('openFinder').contains(e.target))closePanels();
}
root.addEventListener('pointerdown',dismiss);
root.addEventListener('focusin',dismiss);
window.addEventListener('blur',()=>closePanels());
window.addEventListener('resize',()=>{if(!el('more').offsetWidth&&!el('moreMenu').hidden)closePanels()});
document.addEventListener('keydown',e=>{
 if(e.key==='/'&&!el('tour').open&&root.activeElement!==q&&!dialog.open&&!e.metaKey&&!e.ctrlKey&&!e.altKey){e.preventDefault();search()}
});
dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
dialog.addEventListener('close',()=>{if(!dialog.open)html('inner','')});


function launch(id, page, block) {
 close();
 const ctx=app.launchSCO(id,page);
 if(ctx&&block)navigateToBlock(app,ctx,page,block).catch(e=>console.warn('Abschnitt:',e));
}
function tip(m,c,p){
 if(screen.hidden)home();
 el('tip')?.remove();
 el('modules').querySelector('.cap').insertAdjacentHTML('afterend','<button id="tip" class="resume" data-do="lesson" '+row(m,c,p)+'>'+icon('book')+'<span>Passend zu Ihrem Vorhaben: <strong>'+esc(info()[m].courses[c].pages[p].title)+'</strong></span>'+icon('forward')+'</button>');
 el('tip').focus({preventScroll:true});
 el('tip').scrollIntoView({block:'nearest'});
}
const links=bindOpen({app, framework, catalog, launch, tip});
function newFrame(f,direction=0){
 if(f===framework)home();
 else if(direction && !screen.hidden){
  if(screen.hasAttribute('aria-busy'))return;
  showArea(direction,f);
  screen.setAttribute('aria-busy','true');
  el('live').textContent=topics[f]+' wird geladen …';
  const restore=()=>{
   screen.removeAttribute('aria-busy');
   showArea(0);
   el('live').textContent=topics[framework];
  };
  const cancel=setTimeout(restore,12000);
  window.addEventListener('pageshow',()=>{clearTimeout(cancel);restore()},{once:true});
  try{links.change(f,{turn:direction})}catch(e){clearTimeout(cancel);restore();throw e}
 }else links.change(f);
}
function openLesson(f,m,c,p,block){
 const course=catalog[f][m].courses[c],page=course.pages[p];
 if(f===framework) launch(course.id,page.id,block);
 else links.change(f,{course:course.id,lesson:page.id,...(block?{block}:{})});
}
function openCourse(m,c,f=framework){
 const course=catalog[f][m].courses[c];
 if(f===framework)launch(course.id,null);
 else links.change(f,{course:course.id});
}
function home(){
 close();
 if(screen.hidden)app.showFramework(app.preferredFramework());
 screen.scrollTop=0;
}
function openModule(m){
 home();
 expanded.clear();
 expanded.add(m);
 syncExpanded();
 const button=el('group'+m)?.previousElementSibling;
 button?.focus({preventScroll:true});
 button?.scrollIntoView({block:'start'});
}
function points(label){
 el('xp').textContent=label;
 el('mobilePoints').textContent=label+' · Speicherung';
 $('.nXp').toggleAttribute('data-error',app.storageStatus?.kind==='error');
}
function progress(){
 snapshot=model();
 pop('Mein Lernstand','<p>Abgeschlossene Kurse nach Modul</p><div class="items">'+snapshot.modules.map((mod,m)=>
 '<button class="row" data-do="jump" data-m="'+m+'"><span>'+esc(mod.label)+'</span><small>'+mod.completed+' / '+mod.courses.length+'</small>'+icon('right')+'</button>').join('')+'</div><div class="hint"><strong>Testergebnisse</strong><p>Die Selbsttests zählen nicht zum Kursfortschritt.</p></div>'+['entry','final'].map(k=>'<div class="actions"><button class="link" data-do="test" data-test="'+k+'">'+testName(k)+' '+icon('forward')+'</button>'+reports(k)+'</div>').join(''));
}
function reports(k){
 return snapshot.diagnostics[k].attempts.map((t,i)=>'<button class="link" data-do="report" data-test="'+k+'" data-index="'+i+'">Ergebnisbericht · '+esc(t.score)+' / '+esc(t.maxScore)+' Punkte</button>').join('');
}
function drawTest(k){
 const test=snapshot.diagnostics[k];
 const button='<button class="btn" data-do="test" data-test="'+k+'" aria-label="Zum '+testName(k)+'">Zum Test '+icon('forward')+'</button>';
 const restart=test.attempts.length?'<button class="link" data-do="restart" data-test="'+k+'">Neuen Versuch beginnen</button>':'';
 const actions=test.status==='provided'&&test.scoId?restart+button:'Kein Test verfügbar';
 html(k,'<div class="diagnose"><div class="titleLine"><h2>'+testName(k)+'</h2><button class="info" data-do="aboutTest" data-test="'+k+'" aria-label="Informationen zum '+testName(k)+'">i</button></div><p>'+(k==='entry'?'Wie fit sind Sie in diesen Themen?':'Was haben Sie dazugelernt?')+'</p><div class="results">'+reports(k)+'</div></div><div class="test-actions">'+actions+'</div>');
}


const noteKey='comdigis:notes:'+app.contract.package.id;
function notes(){
 // Only the toolbar icon is visible; Adapt still owns the course notes.
 const doc=app.activeContext?.role==='learning' && app.SCO_FRAME?.contentDocument;
 const native=doc && doc.querySelector('.markledge-course-answers__open:not(:disabled)');
 if(native){
  native.click();
  const diary=doc.querySelector('dialog.markledge-course-answers[open]');
  if(diary){
   diary.addEventListener('close',()=>$('.nNotes').focus({preventScroll:true}),{once:true});
   return;
  }
 }
 let note='';
 try{note=localStorage.getItem(noteKey)||''}catch{}
 pop('Meine Notizen','<label for="pad">Persönliche Notiz zum Lernbereich</label><textarea id="pad" placeholder="Was möchten Sie festhalten?">'+esc(note)+'</textarea><p class="small" role="status" id="noteStatus">Diese Notiz bleibt in diesem Browser. Antworten auf Reflexionsfragen finden Sie im jeweiligen Kurs.</p><div class="actions"><button class="btn" id="download" data-do="download" '+(note.trim()?'':'disabled')+'>Markdown herunterladen '+icon('save')+'</button></div>');
 el('pad').oninput=e=>{
  el('download').disabled=!e.target.value.trim();
  try{localStorage.setItem(noteKey,e.target.value);el('noteStatus').textContent='In diesem Browser gespeichert.'}
  catch{el('noteStatus').textContent='Speichern nicht möglich. Bitte laden Sie die Notiz vor dem Schließen herunter.'}
 };
 el('pad').focus();
}
function official(){
 return framework==='digcomp'?'<a class="btn secondary" href="./views/dashboard/static/2024_07_16_%20Final_Lehrplan_ComDigiS.pdf" download>DigComp-Lehrplan (PDF)</a>':'';
}
root.addEventListener('click',e=>{
 const button=e.target.closest('[data-do]');if(!button)return;
 const d=button.dataset,m=Number(d.m),c=Number(d.c),p=Number(d.p),k=d.test;
 try{
 switch(d.do){
  case 'home':home();break;
  case 'aboutTest':{
   const count=snapshot.diagnostics[k].assessment?.banks.flatMap(b=>b.questionIds).length;
   pop(testName(k),'<p>'+(k==='entry'?'Mit dem Einstiegstest schätzen Sie Ihr Vorwissen ein und finden passende Kurse.':'Mit dem Abschlusstest überprüfen Sie Ihre Kenntnisse. Den Ergebnisbericht können Sie anschließend herunterladen.')+'</p>'+(count?'<p>Der Test umfasst '+count+' Fragen.</p>':''));
   break;
  }
    case 'aboutModule':pop('Module','<p>Öffnen Sie ein Modul, um seine Kurse zu sehen. Der Balken zeigt, wie weit Sie die Kurse im Mittel bearbeitet haben. Die Ergebnisse der Selbsttests zählen hier nicht mit.</p><div class="actions">'+official()+'</div>');break;
  case 'pulse':pop('Lernpuls','<p>Die Kurve zeigt, wie viele Minuten Sie an den einzelnen Tagen in diesem Lernbereich gelernt haben.</p>');break;
  case 'radar':pop('Lernradar','<p>Jede Achse steht für ein Modul. Je weiter der Punkt vom Mittelpunkt entfernt ist, desto mehr haben Sie bereits bearbeitet. Das Diagramm zeigt keinen Kompetenztest.</p>');break;
  case 'compare':compare();break;
  case 'choose':{
   const [mi,ci,pi]=goals[Number(el('aim').value)][d.target==='digcomp'?1:2][0];
   const course=catalog[d.target][mi].courses[ci];
   close();
   if(d.target!==framework)links.change(d.target,{course:course.id,suggest:course.pages[pi].id});
   else tip(mi,ci,pi);
   break;
  }
  case 'module':
   expanded.has(m)?expanded.delete(m):expanded.add(m);syncExpanded();break;
  case 'expand':
   expanded=expanded.size===info().length?new Set():new Set(info().map((_,i)=>i));syncExpanded();break;
  case 'close':dialog.close();break;
  case 'search':search();break;
  case 'jump':
   if(dialog.open)dialog.close();
   if(screen.hidden)home();
   if(d.m!=null){expanded.add(m);syncExpanded()}
   el('modules').scrollIntoView();el('modules').focus({preventScroll:true});
   if(d.m!=null){const b=$(`[data-do=module][data-m="${m}"]`);b.focus();b.scrollIntoView({block:'start'})}
   break;
  
  case 'course':openCourse(m,c);break;
  case 'lesson':openLesson(d.f||framework,m,c,p);break;
  case 'resume':launch(snapshot.bookmark.scoId,snapshot.bookmark.contentId);break;
  case 'path':{
   const path=paths[d.index];
   const items=path.lessons ? lessonSteps(path,true) : path.courses.map(course=>courseRow(...coords(course.id))).join('');
   pop(path.label,'<div class="items">'+items+'</div>','Lernpfad');
   break;
  }
  case 'progress':progress();break;
  case 'report':close();app.showResult(snapshot.diagnostics[k].attempts[d.index]);break;
  case 'test':close();app.launchSCO(snapshot.diagnostics[k].scoId);break;
  case 'restart':close();app.launchSCO(snapshot.diagnostics[k].scoId,null,{newAttempt:true});break;
  case 'notes':notes();break;
  case 'download':{
   const a=document.createElement('a');a.download='Meine-Notizen.md';a.href=URL.createObjectURL(new Blob([el('pad').value+'\n'],{type:'text/markdown;charset=utf-8'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);break;
  }
  case 'storage':pop('Was wird in diesem Browser gespeichert?', '<p>'+esc($('footer .storage-info').textContent)+' Wenn Sie die Websitedaten löschen oder den Browser wechseln, kann der Lernstand verloren gehen.</p><p id="storageNotice">'+esc(app.statusText.textContent)+'</p><div class="actions"><button class="btn secondary" data-do="backup">Lernstand sichern</button><button class="link" data-do="tools">Technische Werkzeuge</button></div><p class="small">Laden Sie persönliche Notizen separat als Markdown herunter.</p>');break;
  case 'backup':app.downloadBackup();break;
  case 'tools':close();app.showDiagnostics();break;
  case 'about':pop('ComDigiS*',$('footer .credits').innerHTML);break;
  case 'help':closePanels();tour.start();break;
  default:finder.action(d);
 }
 }catch(error){console.error(error);app.warn('Die gewünschte Ansicht konnte nicht geöffnet werden.')}
});

function syncExpanded(){
 for(const button of $$('#list [data-do=module]')){
  const open=expanded.has(Number(button.dataset.m));
  if(button.getAttribute('aria-expanded')===String(open))continue;
  button.setAttribute('aria-expanded',String(open));
  button.nextElementSibling.hidden=!open;
 }
 expansionLabel();
}
function expansionLabel(){
 const all=expanded.size===info().length;
 html('expand',(all?'Alle schließen':'Alle öffnen')+icon(all?'collapse':'double'));
}
function drawList(){
 expansionLabel();
 html('list',info().map(({title,courses},m)=>{
  const open=expanded.has(m),v=completion(m);
  return `<div class="mod"><button data-do="module" data-m="${m}" aria-expanded="${open}" aria-controls="group${m}"><span class="modtitle">${esc(title)}</span><span class="amount">${courses.length} Kurse</span>${meter(v,100)}<span class="percent">${v===null?"—":v+" %"}</span>${icon('down','chev')}</button><div class="modcourses" id="group${m}" ${open?'':'hidden'}>${courses.map((_,c)=>courseRow(m,c)).join('')}</div></div>`;
 }).join(''));
}

function coords(id){
 const m=info().findIndex(mod=>mod.courses.some(course=>course.id===id));
 return [m,info()[m].courses.findIndex(course=>course.id===id)];
}
function lessonSteps(path,detail=false){
 return path.lessons.map(({id,page},i)=>{
  const [m,c]=coords(id), course=info()[m].courses[c];
  const p=course.pages.findIndex(item=>item.id===page);
  const title=esc(course.pages[p].title);
  // The LMS reports progress per course, not per lesson. Show order here.
  return `<button ${detail?'class="row" ':''}data-do="lesson" ${row(m,c,p)} aria-label="${i+1} von ${path.lessons.length}: ${title}"><i class="station" aria-hidden="true">${i+1}</i><span>${title}${detail?'<small>'+esc(course.title)+'</small>':''}</span>${detail?icon('right'):''}</button>`;
 }).join('');
}
// Rotate on a dashboard visit, never while the learner is reading.
const quoteKey='comdigis:last-dashboard-quote';
let previousQuote=-1;
function showQuote(){
 try{
  const saved=sessionStorage.getItem(quoteKey);
  if(saved!==null)previousQuote=Number(saved);
 }catch{} // Storage may be disabled. Retain the in-memory choice.
 const options=quotes.map((_,i)=>i).filter(i=>i!==previousQuote);
 previousQuote=options[Math.floor(Math.random()*options.length)];
 const [text,author]=quotes[previousQuote];
 $('.wald blockquote').textContent='„'+text+(/[.!?…]$/u.test(text)?'':'.')+'“';
 $('.wald figcaption').textContent=author;
 try{sessionStorage.setItem(quoteKey,String(previousQuote))}catch{}
}
window.addEventListener('pageshow',e=>{if(e.persisted&&!screen.hidden)showQuote()});
function render(direction=0){
 showQuote();
 snapshot=model();
 byCourse=new Map(snapshot.modules.flatMap(m=>m.courses.map(course=>[course.id,course])));
 updateNavigation();showArea(direction);
 points((snapshot.xp??'—')+' XP');
 for(const k of ['entry','final'])drawTest(k);
 drawList();
 paths=[...snapshot.pathways,...lessonPaths];
 el('paths').hidden=!paths.length;
 html('paths','<div class="cap"><h2>Lernpfade</h2></div>'+paths.map((path,i)=>
 '<div class="track"><button class="trackname" data-do="path" data-index="'+i+'">'+esc(path.label)+' '+icon('right')+'</button><div class="steps">'+(path.lessons?lessonSteps(path):path.courses.map(course=>{
  const [m,c]=coords(course.id);
  const title=esc(course.label);
  return `<button data-do="course" ${row(m,c)} aria-label="${title}, ${percent(course.progress)}">${status(course.progress,1)}<span>${title}</span></button>`;
 }).join(''))+'</div></div>').join(''));
 el('resume')?.remove();
 const bookmark=snapshot.bookmark,course=info().flatMap(m=>m.courses).find(c=>c.id===bookmark?.scoId);
 if(course){
  const title=course.pages.find(p=>p.id===bookmark.contentId)?.title || course.title;
  el('modules').querySelector('.cap').insertAdjacentHTML('afterend','<button class="resume" id="resume" data-do="resume">'+icon('book')+' <span>Weiterlernen: <strong>'+esc(title)+'</strong></span>'+icon('forward')+'</button>');
 }
 charts();
 el('live').textContent=topics[framework]+': '+el('areaSize').textContent;
}
const story=el('areas'), pages=$$('#areas [data-area]'), areaIds=pages.map(x=>x.dataset.area);
function showArea(direction,target=framework){
 story.dataset.view=target;
 story.style.setProperty('--from',direction<0?'-1.85rem':'1.85rem');
 story.classList.toggle('turning',direction!==0);
 pages.forEach(page=>page.inert=page.dataset.area!==target);
 $$('[data-go-area]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.goArea===target)));
 const courses=catalog[target].reduce((n,mod)=>n+mod.courses.length,0);
 html('areaSize','<span class="numModules">'+catalog[target].length+' Module · </span>'+courses+' Kurse');
}
function nextArea(step){
 return areaIds[(areaIds.indexOf(framework)+step+areaIds.length)%areaIds.length];
}
function turn(step){newFrame(nextArea(step),step)}
el('prevArea').addEventListener('click',()=>turn(-1));
el('nextArea').addEventListener('click',()=>turn(1));
$$('[data-go-area]').forEach((b,i)=>b.addEventListener('click',()=>newFrame(b.dataset.goArea,i-areaIds.indexOf(framework))));
story.addEventListener('keydown',e=>{
 if(e.altKey||e.ctrlKey||e.metaKey||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
 e.preventDefault();
 if(e.key==='Home')newFrame(areaIds[0],-1);
 else if(e.key==='End')newFrame(areaIds.at(-1),1);
 else turn(e.key==='ArrowRight'?1:-1);
});
let gesture=null;
story.addEventListener('pointerdown',e=>{
 gesture=e.isPrimary && e.pointerType!=='mouse' && !e.target.closest('button')?e:null;
});
story.addEventListener('pointercancel',()=>gesture=null);
story.addEventListener('pointerup',e=>{
 if(e.pointerId!==gesture?.pointerId)return;
 const dx=e.clientX-gesture.clientX,dy=e.clientY-gesture.clientY;
 gesture=null;
 if(Math.abs(dx)>Math.max(38,Math.abs(dy)*1.6))turn(dx<0?1:-1);
});
function charts(){
 const values=info().map((_,m)=>completion(m));
 const dates=Array.from({length:7},(_,i)=>{const date=new Date();date.setDate(date.getDate()+i-6);return date});
 const minutes=dates.map(date=>Math.round(snapshot.activity.find(row=>row.date===date.toLocaleDateString('sv-SE'))?.minutes||0));
 const step=Math.max(1,Math.ceil(Math.max(...minutes)/3));
 const scale=44/step;
 const d=dates.map(date=>date.toLocaleDateString('de',{weekday:'short'}));
 const pos=i=>`${42+i*56},${161-minutes[i]*scale}`;
 const frame=(label,content)=>`<svg role="img" aria-label="${esc(label)}" viewBox="0 0 414 206">${content}</svg>`;
 const days=minutes.map((x,i)=>`${d[i]} ${x} Min.`).join(', ');
 html('pulse',!minutes.some(Boolean)?'<p>Noch keine Lernzeiten erfasst.</p>':frame(days,[0,step,step*2,step*3].map(n=>`<path d="M37 ${161-n*scale}H390"/><text x="20" y="${166-n*scale}">${n}</text>`).join('')+`<polyline class="curve" points="${minutes.map((_,i)=>pos(i)).join(' ')}"/>`+minutes.map((v,i)=>`<circle cx="${42+i*56}" cy="${161-v*scale}" r="4"><title>${d[i]}: ${v} Min.</title></circle><text x="${42+i*56}" y="187">${d[i]}</text>`).join(''))+'<small>Lernzeit in Minuten · letzte sieben Tage</small>');
 if(values.includes(null))return html('radar','<p>Für die Darstellung fehlen Fortschrittsdaten.</p>');
 if(!values.some(Boolean))return html('radar','<p>Hier sehen Sie Ihren Fortschritt, sobald Sie einen Kurs beginnen.</p>');
 // HTML labels can wrap independently of the graphic. Keep tab order clockwise.
 const pentagon=values.length===5;
 const places=pentagon?['north','east','se','sw','west']:['north','east','south','west'];
 const axis=(i,r)=>[Math.sin(i*2*Math.PI/values.length)*r,-Math.cos(i*2*Math.PI/values.length)*r];
 const poly=vs=>vs.map((v,i)=>axis(i,v).join(',')).join(' ');
 const rings=[25,50,75,100].map(n=>`<polygon points="${poly(values.map(()=>n))}"/>`).join('');
 const axes=values.map((_,i)=>`<path d="M0 0L${axis(i,100).join(' ')}"/>`).join('');
 const dots=values.map((v,i)=>{
  const [x,y]=axis(i,v);
  return v?`<circle cx="${x}" cy="${y}" r="4"/>`:'';
 }).join('');
 const labels=info().map((mod,i)=>`<button class="${places[i]}" data-do="jump" data-m="${i}"><span>${esc(mod.title)}</span> <strong>${values[i]} %</strong></button>`).join('');
 html('radar',`<div class="radar-grid${pentagon?' pentagon':''}"><svg aria-hidden="true" viewBox="-105 -105 210 ${pentagon?191:210}">${rings}${axes}<polygon points="${poly(values)}" class="net"/>${dots}</svg>${labels}</div>`);
}
const goals=[
 ['Eine Aussage prüfen',
  [[0,1,1],'Woran erkenne ich, ob eine Website vertrauenswürdig ist?'],
  [[0,2,2],'Stützt die Quelle wirklich, was die KI behauptet?']],
 ['Mich in ein Thema einlesen',
  [[0,0,6],'Mit welchen Suchbegriffen finde ich die passenden Texte?'],
  [[2,0,0],'Wann hilft mir eine KI-Zusammenfassung und wann sollte ich selbst suchen?']],
 ['Beim digitalen Arbeiten Strom sparen',
  [[3,2,1],'Wie nutze ich Geräte und digitale Dienste sparsamer?'],
  [[0,4,1],'Wie komme ich mit weniger KI-Anfragen zu einem brauchbaren Ergebnis?']]
];
function compare(){
 pop('Welcher Lernbereich passt zu mir?',`<label class="goal">Mein Vorhaben<select id="aim">${goals.map(([title],i)=>`<option value="${i}">${esc(title)}</option>`).join('')}</select></label><div id="examples" aria-live="polite"></div><p class="small">Sie können den Lernbereich jederzeit wechseln. Ihr Lernstand bleibt für beide getrennt erhalten.</p>`,'Lernbereiche vergleichen');
 const show=()=>{
  const answers=goals[Number(el('aim').value)];
  html('examples',['digcomp','ailit'].map((f,i)=>{
   const [[m,c,p],question]=answers[i+1];
   const title=catalog[f][m].courses[c].pages[p].title;
   const name=topics[f];
   return `<button class="example" data-do="choose" data-target="${f}"><strong>${esc(question)}</strong><small>Lerneinheit: „${esc(title)}“</small><span class="link">${name} ${framework===f?'beibehalten':'wählen'} ${icon('forward')}</span></button>`
  }).join(''));
 };
 el('aim').addEventListener('change',show);show();
}
function show(){
 screen.hidden=false;
 $('.skip').hidden=false;
 render();
}
function hide(){
 close();
 screen.hidden=true;
 $('.skip').hidden=true;
}
function start(){
 const turn=links.consume();
 if(canWarm())setTimeout(()=>{
   const prepare=()=>{if(!document.hidden&&!screen.hidden)finder.warmup()};
   if(window.requestIdleCallback)requestIdleCallback(prepare);
   else prepare();
 },1350);
 if(turn==='1'||turn==='-1'){
  // The card already changed on click. Do not animate it twice.
  el(turn==='1'?'nextArea':'prevArea').focus({preventScroll:true});
 }
}
render();
return {show,hide,start,trail:crumbs.update,points,switchArea:()=>newFrame(nextArea(1))};
}
