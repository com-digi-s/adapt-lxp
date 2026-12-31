export function createSearch({catalog, loadIndex, esc, aliases, topics, icon, html, el, $$, q, framework, pop, closePanels, dialog, openCourse, search, openLesson, setActive}) {
let data, loading, terms, textPages;
async function load(){
  const index=await loadIndex();
  await initialize(index);
  data=index;
}
function warmup(){
  // One request and one render even if the user types while the index loads.
  return loading ??= load().then(()=>{
    if(q.getAttribute('aria-expanded')==='true')display();
  },()=>{
    loading=null;
    if(q.getAttribute('aria-expanded')==='true')html('matches','<div class="noHits">Die Suche konnte nicht geladen werden. Bitte versuchen Sie es erneut.</div>');
  });
}
function displayMatches(){
  if(data) return display();
  html('matches','<div class="noHits">Lerninhalte werden geladen …</div>');
  warmup();
}
const wordRE=/[\p{L}\p{N}]+/gu;
const fold=s=>s.toLocaleLowerCase('de').replaceAll('ß','ss').replaceAll('ä','ae').replaceAll('ö','oe').replaceAll('ü','ue').normalize('NFD').replace(/\p{M}/gu,'');
const norm=s=>fold(s).match(wordRE)?.join(' ')||'';
const has=(s,w)=>w.length>2?s.includes(w):s===w||s.startsWith(w+' ')||s.endsWith(' '+w)||s.includes(' '+w+' ');
const fits=(s,words)=>words.every(w=>has(s,w));
const termsOf=s=>[...new Set(norm(s).split(' ').filter(Boolean))];
function paint(s,words){
 if(!words.length)return esc(s);
 const out=[];
 let pos=0;
 for(const hit of s.matchAll(wordRE)){
   const token=fold(hit[0]);
   if(!words.some(w=>has(token,w)))continue;
   out.push(esc(s.slice(pos,hit.index)),'<mark>',esc(hit[0]),'</mark>');
   pos=hit.index+hit[0].length;
 }
 return out.join('')+esc(s.slice(pos));
}
function snippet(str,words){
 const hits=str.matchAll(wordRE);
 let center=0;
 if(words.length)for(const hit of hits){
   const token=fold(hit[0]);
   if(words.some(w=>has(token,w))){center=hit.index;break}
 }
 let start=Math.max(0,center-30);
 if(start>0)start=str.lastIndexOf(' ',start)+1;
 const end=start+136;
 return (start?'… ':'')+paint(str.slice(start,end).trim(),words)+(end<str.length?'…':'');
}
const lessonCourse=l=>catalog[l.f][l.m].courses[l.c];
const pageOf=l=>lessonCourse(l).pages[l.p];
const titleOf=l=>pageOf(l).title;
const domainTag=l=>{
 const name=esc(pageOf(l).domain);
 return '<b data-learning-domain="'+name+'">'+name+'</b>';
};
async function initialize(data){
 terms=data.gloss.map((g,n)=>({...g,n,name:norm(g.term),desc:norm(g.definition)}));
 textPages=[];
 let start=performance.now();
 for(const [n,l] of data.lessons.entries()){
   const title=titleOf(l);
   textPages.push({...l,n,title,name:norm(title),headings:l.sections.map(s=>norm(s[0])),text:l.sections.map(s=>norm(s.slice(1).join(' ')))});
   if(performance.now()-start>6){
     await (globalThis.scheduler?.yield?.() ?? new Promise(resolve=>setTimeout(resolve,0)));
     start=performance.now();
   }
 }
}
const courses=Object.entries(catalog).flatMap(([f,mods])=>mods.flatMap((mod,m)=>mod.courses.map((course,c)=>({
 f,m,c,title:course.title,mod:mod.title,name:norm(course.title),category:norm(mod.title),alias:norm(aliases[f])
}))));
function relevance(s,words){
 if(!fits(s,words))return 0;
 const name=words.join(' ');
 if(s===name)return 110;
 if(s.startsWith(name+' '))return 94;
 if(s.startsWith(name))return 87;
 if(s.includes(name))return 78;
 return 65;
}
function findInPage(l,words){
 const titleMatch=relevance(l.name,words);
 const missing=words.filter(w=>!has(l.name,w));
 const parts=[];
 l.headings.forEach((head,i)=>{
   const txt=l.text[i];
   if(!missing.every(w=>has(head,w)||has(txt,w)))return;
   const hitHead=words.filter(w=>has(head,w)).length, hitBody=words.filter(w=>has(txt,w)).length;
   if(!hitBody&&!hitHead)return;
   const phrase=txt.includes(words.join(' '));
   const score=hitHead*5+hitBody+(phrase?6:0);
   parts.push({i,score});
 });
 if(!titleMatch&&!parts.length)return;
 parts.sort((a,b)=>b.score-a.score||a.i-b.i);
 return {type:'lesson',l,parts,title:l.title,f:l.f,score:titleMatch||Math.min(62,23+parts[0].score*2)};
}
function order(a,b){
 return b.score-a.score||Number(b.f===framework)-Number(a.f===framework)||a.title.localeCompare(b.title,'de');
}
let scope='all',found=[],lastQuery='',selectedIndex=0,searchScroll=0;
let cachedKey, renderedScope, cache={}, observer;
function searchTerms(words){
 const glossary=[],definitions=[];
 for(const term of terms){
   const priority=relevance(term.name,words);
   if(priority)glossary.push({type:'term',term,title:term.term,f:term.f,score:priority});
   else if(words.every(w=>has(term.desc,w)||has(term.name,w)))definitions.push({type:'term',term,title:term.term,f:term.f,score:term.desc.includes(words.join(' '))?2:1});
 }
 return [{title:'Glossarbegriffe',rows:glossary.sort(order)},{title:'In Definitionen',rows:definitions.sort(order)}];
}
function searchCourses(words){
 const body=[];
 for(const course of courses){
   const score=relevance(course.name,words)||relevance(course.category,words)*.68||relevance(course.alias,words)*.6;
   if(score)body.push({type:'course',course,title:course.title,f:course.f,score});
 }
 for(const lesson of textPages){
   const hit=findInPage(lesson,words);if(hit)body.push(hit);
 }
 return {title:'Kurse und Lerneinheiten',rows:body.sort(order)};
}
function listResults(words){
 const [glossary,definitions]=scope==='courses'?[]:(cache.terms??=searchTerms(words));
 const body=scope==='terms'?null:(cache.courses??=searchCourses(words));
 return [glossary,body,definitions].filter(Boolean);
}
function browse(){
 const allTerms=terms.map(term=>({type:'term',term,title:term.term,f:term.f}));
 const allCourses=courses.map(course=>({type:'course',course,title:course.title,f:course.f}));
 if(scope==='terms')return [{title:'Glossar',rows:allTerms.sort((a,b)=>a.title.localeCompare(b.title,'de'))}];
 if(scope==='courses')return [framework,...Object.keys(topics).filter(f=>f!==framework)].map(f=>({title:topics[f],rows:allCourses.filter(t=>t.f===f)}));
 const examples=framework==='ailit'?['Halluzination','Filterblase','KI-Agent']:['Phishing','Cookies','Datenschutz'];
 return [{title:'Im Glossar nachschlagen',rows:allTerms.filter(t=>examples.includes(t.title)&&t.f===framework)},
   {title:'Einstiegskurse',rows:allCourses.filter(t=>t.f===framework&&t.course.c===0)}];
}
function bestLine(section,words){
 const [head,...body]=section;
 let top=-1,best=body[0]||head;
 for(const line of body){
   const s=norm(line);
   const v=words.filter(w=>has(s,w)).length+(words.length&&s.includes(words.join(' '))?2:0);
   if(v>top){top=v;best=line}
   if(v>=words.length+2)break;
 }
 return top<=0&&words.some(w=>has(norm(head),w))?head:best;
}
function resultContent(hit,words){
 let sub='',kind='',symbol='book';
 if(hit.type==='term'){
   sub=snippet(hit.term.definition,words);
   kind=hit.term.f==='ailit'?'Rahmenglossar · S. '+hit.term.druckseite:'Kursglossar';
 }else if(hit.type==='course'){
   kind='Kurs · '+hit.course.mod;
 }else{
   symbol='note';
   const section=hit.l.sections[hit.parts[0]?.i??0];
   kind=lessonCourse(hit.l).title;
   sub=snippet(bestLine(section,words),words);
 }
 return icon(symbol)+'<span class="stack"><strong>'+paint(hit.title,words)+'</strong>'+(sub?'<small>'+sub+'</small>':'')+'<small class="where">'+esc(kind)+(hit.l?' · '+domainTag(hit.l):'')+'</small></span>'+icon('right');
}
function resultHTML(hit,i,words){
 const lazy=i>=12&&typeof IntersectionObserver!=='undefined';
 const content=lazy?' data-pending style="min-height:6.5rem">'+esc(hit.title):'>'+resultContent(hit,words);
 return '<button type="button" class="row find" role="option" aria-selected="false" tabindex="-1" id="option'+i+'" data-do="found" data-index="'+i+'"'+content+'</button>';
}
function previewRows(list,words){
 // Keep every option in DOM for keyboard navigation. Build excerpts only near the viewport.
 const pending=list.querySelectorAll('[data-pending]');
 if(!pending.length)return;
 observer=new IntersectionObserver((entries,self)=>{
   if(self!==observer)return;
   for(const {target,isIntersecting} of entries){
     if(!isIntersecting)continue;
     self.unobserve(target);
     target.innerHTML=resultContent(found[target.dataset.index],words);
     target.removeAttribute('data-pending');
     target.style.minHeight='';
   }
 },{root:list,rootMargin:'500px 0px'});
 pending.forEach(row=>observer.observe(row));
}
function display(){
 lastQuery=q.value.trim();
 const words=termsOf(lastQuery);
 const key=words.join(' ')||(lastQuery?null:'');
 const list=el('matches');
 setActive(-1);q.removeAttribute('aria-activedescendant');
 if(key===cachedKey&&scope===renderedScope){
   list.querySelector('[aria-selected="true"]')?.setAttribute('aria-selected','false');
   list.scrollTop=0;
   return;
 }
 observer?.disconnect();
 observer=null;
 if(key!==cachedKey)cache={};
 cachedKey=key;
 renderedScope=scope;
 const groups=(words.length?listResults(words):lastQuery?[]:browse()).filter(g=>g.rows.length);
 found=groups.flatMap(g=>g.rows);
 $$('[data-scope]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.scope===scope)));
 const count=found.length+' Treffer';
 const empty='Keine Treffer. '+(scope!=='all'?'Versuchen Sie es unter „Alle“.':'Versuchen Sie einen anderen Suchbegriff.');
 el('resultCount').textContent=found.length?count:empty;
 let i=0;
 html('matches',!found.length?'<div class="noHits">'+empty+'</div>':groups.map(g=>'<div role="group" aria-label="'+esc(g.title)+'"><strong class="menuHead" aria-hidden="true">'+esc(g.title)+(lastQuery||scope!=='all'?' · '+g.rows.length:'')+'</strong>'+g.rows.map(h=>resultHTML(h,i++,words)).join('')+'</div>').join(''));
 list.scrollTop=0;
 previewRows(list,words);
}
let backToTerm=null,reader=null;
function termMatches(g,l){
 const names=[g.term.split(' (')[0],...(g.term.match(/\((.+)\)/)?.[1]?.split(', ')||[])].flatMap(s=>s.split('/'));
 for(const name of names){
   const words=termsOf(name);
   if(!words.length)continue;
   const hit=findInPage(l,words);
   if(hit?.parts.length)return {words,parts:hit.parts};
 }
 return null;
}
function backButton(){
 return '<button class="link searchBack" data-do="backResults">'+icon('back')+'Zurück zu den Treffern</button>';
}
function termView(hit){
 const g=hit.term;
 backToTerm=hit;
 const words=termsOf(lastQuery),source=data.source;
 const isAI=g.f==='ailit';
 const origin=isAI?'<details class="origin"><summary>Quelle: OECD / Europäische Union (2026), S. '+g.druckseite+'</summary><p><a href="'+esc(source.url)+'#page='+g.pdfSeite+'" target="_blank" rel="noopener">'+esc(source.titel)+'</a> · <a href="'+esc(source.rights.lizenzUrl)+'" target="_blank" rel="noopener">CC BY 4.0</a></p><p>'+esc(g.quellenwortlaut)+'</p><p>'+esc(source.rights.bearbeitungshinweis)+'</p></details>':'<p class="origin">Kursglossar · Digitale Kompetenzen · ComDigiS*</p>';
 const linked=g.refs.map(n=>textPages[n]);
 const withHits=[...new Set([...linked,...textPages.filter(l=>l.f===g.f)])].filter(l=>termMatches(g,l));
 const further=linked.filter(l=>!withHits.includes(l));
 const group=(title,rows)=>rows.length?'<h3 class="related">'+title+'</h3><div class="items">'+rows.map(l=>'<button class="row" data-do="fromGlossary" data-n="'+l.n+'"><span>'+esc(l.title)+'</span><small>'+domainTag(l)+'</small>'+icon('right')+'</button>').join('')+'</div>':'';
 const relevant=group('Fundstellen im Lerntext',withHits)+group('Thematisch zugeordnet',further);
 pop(g.term,backButton()+'<p class="definition">'+paint(g.definition,words)+'</p>'+origin+relevant,'Glossar · '+topics[g.f]);
}
function showReading(pos=0){
 reader.pos=pos;
 const {l,ids,words}=reader;
 const [heading,...lines]=l.sections[ids[pos]];
 const matches=lines.map((s,i)=>[i,words.filter(w=>has(norm(s),w)).length]).sort((a,b)=>b[1]-a[1]);
 const start=matches[0]?.[1]?matches[0][0]:0;
 const paras=arr=>arr.map(x=>'<p>'+paint(x,words)+'</p>').join('');
 const details=(title,lines)=>lines.length?'<details class="context"><summary>'+title+'</summary>'+paras(lines)+'</details>':'';
 const stop=heading==='Lernziele'?lines.length:start+2;
 const portion=details('Vorheriger Text',lines.slice(0,start))+paras(lines.slice(start,stop))+details('Weiterlesen',lines.slice(stop));
 const browser=ids.length<=1?'':'<div class="partNav"><button class="link" data-do="part" data-pos="'+(pos-1)+'" aria-label="Vorige Fundstelle" '+(pos===0?'disabled':'')+'>'+icon('back')+'</button><span>Abschnitt '+(pos+1)+' von '+ids.length+'</span><button class="link" data-do="part" data-pos="'+(pos+1)+'" aria-label="Nächste Fundstelle" '+(pos===ids.length-1?'disabled':'')+'>'+icon('forward')+'</button></div>';
 const startOver=backToTerm?'<button data-do="backTerm" class="link searchBack">'+icon('back')+'Zur Definition</button>':backButton();
 pop(l.title,startOver+'<div class="passage">'+browser+(heading===l.title?'':'<h3>'+paint(heading,words)+'</h3>')+portion+'</div><div class="actions"><button class="btn" data-do="openSection">In der Lerneinheit öffnen '+icon('right')+'</button></div>',topics[l.f]+' · '+lessonCourse(l).title,pageOf(l).domain);
}
function openReading(l,words,parts){

 const ids=parts?.length?parts.map(t=>t.i):l.sections.map((_,i)=>i);
 reader={l,words,ids};
 showReading();
}
function chooseHit(index){
 const hit=found[index];if(!hit)return;
 selectedIndex=index;searchScroll=el('matches').scrollTop;
 closePanels();q.blur();
 backToTerm=null;
 if(hit.type==='term'){termView(hit);return}
 if(hit.type==='course'){openCourse(hit.course.m,hit.course.c,hit.f);return}
 openReading(hit.l,termsOf(lastQuery),hit.parts);
}
function returnToList(){
 dialog.close();
 q.value=lastQuery;
 search();
 const active=found.length?Math.min(selectedIndex,found.length-1):-1;
 setActive(active);
 const button=el('option'+active);
 if(button){
   button.setAttribute('aria-selected','true');q.setAttribute('aria-activedescendant',button.id);
   el('matches').scrollTop=searchScroll;
   button.scrollIntoView({block:'nearest'});
 }
}

return {displayMatches, warmup, whenReady(){
  if(loading&&!data)loading.then(()=>{
   if(q.getRootNode().activeElement===q && q.getAttribute('aria-expanded')==='true')el('option0')?.click();
  },()=>{});
 },reset(){scope='all'}, filter(name){scope=name}, action(d){
 switch(d.do){
  case 'found':chooseHit(Number(d.index));break;
  case 'part':showReading(Number(d.pos));break;
  case 'backResults':returnToList();break;
  case 'backTerm':termView(backToTerm);break;
  case 'fromGlossary':{
   const lesson=textPages[Number(d.n)];
   const match=termMatches(backToTerm.term,lesson);
   openReading(lesson,match?.words||[],match?.parts);
   break;
  }
  case 'openSection': {
    const {l,ids,pos}=reader;
    openLesson(l.f,l.m,l.c,l.p,l.blocks[ids[pos]]);
    break;
  }
 }
}};
}
