// A breadcrumb describes a node and its siblings, not the complete course list.
const names={module:'Modul',course:'Kurs',menu:'Abschnitt',lesson:'Lerneinheit',test:'Selbsttest'};
const lists={module:'Module',course:'Kurse',menu:'Abschnitte',lesson:'Lerneinheiten',test:'Selbsttests'};
function pathFor(catalog,path,location,app){
    const {module,sco}=path;
    if(sco && sco.role!=='learning'){
        const tests=app.contract.scos.filter(s=>s.frameworkId===sco.frameworkId && ['entry','final'].includes(s.role))
            .map(s=>({id:s.id,title:s.role==='entry'?'Einstiegstest':'Abschlusstest'}));
        const active=tests.find(t=>t.id===sco.id);
        return active?[{kind:'test',active,options:tests}]:[];
    }
    const group=catalog.find(m=>m.id===module?.id);
    if(!group)return [];
    const levels=[{kind:'module',active:group,options:catalog}];
    const course=group.courses.find(c=>c.id===sco?.id);
    if(!course)return levels;
    levels.push({kind:'course',active:course,options:group.courses});
    const nodes=[...course.menus,...course.pages];
    const branch=[];
    let active=nodes.find(x=>x.id===location);
    while(active){
        const kind=course.menus.includes(active)?'menu':'lesson';
        const parent=active.parentId;
        branch.unshift({kind,active,options:nodes.filter(node=>node.parentId===parent)});
        active=course.menus.find(menu=>menu.id===parent);
    }
    return levels.concat(branch);
}

export function createBreadcrumbs({root,app,catalog,closePanels,launch,openModule,icon}){
    const trail=root.getElementById('trail'), panel=root.getElementById('siblings');
    const bar=trail.parentElement;
    let levels=[],trigger=null,signature='',index=-1;
    const owns=node=>trail.contains(node)||panel.contains(node);
    const buttons=element=>Array.from(element.querySelectorAll('button')).filter(x=>x.offsetWidth);
    const label=(title,tag='span')=>{
        const item=document.createElement(tag);
        item.textContent=title;
        return item;
    };
    function nodeLabel(node){
        const text=label(node.title);
        if(node.sectionDomain)text.dataset.learningDomain=node.sectionDomain;
        return text;
    }
    function domainLabel(domain){
        const badge=label(domain,'small');
        badge.className='domain-badge';
        badge.dataset.learningDomain=domain;
        badge.title='Lerndomäne: '+domain;
        return badge;
    }
    function close(restore=false){
        if(!trigger)return;
        const previous=trigger;
        trigger=null;
        previous.setAttribute('aria-expanded','false');
        panel.hidden=true;
        if(restore)previous.focus({preventScroll:true});
    }
    function update(path,location=path.lesson?.id){
        const next=pathFor(catalog,path,location,app);
        const key=JSON.stringify(next.map(level=>level.active.id));
        if(key===signature)return;
        close();
        signature=key;
        levels=next;
        trail.hidden=!levels.length;
        trail.replaceChildren();
        if(!levels.length)return;
        if(levels.length>1)crumb('overflow','…',-1,'Übergeordnete Ebenen');
        levels.forEach(({kind,active},i)=>crumb(kind,active.title,i,names[kind]+': '+active.title));
    }
    function crumb(kind,title,position,accessible){
        const li=document.createElement('li'),button=document.createElement('button');
        li.className=position<0?'crumb-overflow':'crumb';
        li.insertAdjacentHTML('beforeend',icon('right','divider'));
        button.type='button';
        button.dataset.level=kind;
        button.dataset.position=position;
        const domain=levels[position]?.active.domain;
        if(domain)accessible+=', Lerndomäne: '+domain;
        button.title=accessible;
        button.setAttribute('aria-label',accessible);
        button.setAttribute('aria-controls','siblings');
        button.setAttribute('aria-expanded','false');
        if(position===levels.length-1)button.setAttribute('aria-current','page');
        button.append(position<0?label(title):nodeLabel(levels[position].active));
        if(domain)button.append(domainLabel(domain));
        li.append(button);
        trail.append(li);
    }
    function show(anchor,position,focus=true){
        closePanels();
        trigger=anchor;
        index=position;
        anchor.setAttribute('aria-expanded','true');
        const folders=index<0,level=levels[index];
        const heading=folders?'Kurspfad':lists[level.kind];
        panel.replaceChildren(label(heading,'strong'));
        panel.setAttribute('aria-label',heading);
        if(levels.some(l=>l.kind==='lesson'||l.kind==='menu') &&
           (folders||level.kind!=='module')){
            const overview=document.createElement('button');
            overview.type='button';
            overview.dataset.overview='';
            overview.insertAdjacentHTML('beforeend',icon('book'));
            overview.append(label('Kursübersicht'));
            panel.prepend(overview);
        }
        const rows=folders?levels.map(x=>x.active):level.options;
        rows.forEach((node,i)=>{
            const button=document.createElement('button');
            button.type='button';
            button.dataset.choice=i;
            if(folders){
                button.dataset.level=levels[i].kind;
                button.append(label(names[levels[i].kind],'small'),nodeLabel(node));
                button.insertAdjacentHTML('beforeend',icon('right'));
            }else{
                button.dataset.node=node.id;
                if(level.active===node){
                    button.setAttribute('aria-current','true');
                    button.insertAdjacentHTML('beforeend',icon('check'));
                }else button.append(document.createElement('i'));
                button.append(nodeLabel(node));
                if(node.domain)button.append(domainLabel(node.domain));
            }
            panel.append(button);
        });
        panel.hidden=false;
        panel.scrollTop=0;
        const left=anchor.getBoundingClientRect().left-bar.getBoundingClientRect().left;
        panel.style.left=Math.max(0,Math.min(left,bar.clientWidth-panel.offsetWidth))+'px';
        if(focus){
            const selected=panel.querySelector('[aria-current]')||panel.querySelector('button');
            selected.focus({preventScroll:true});
            selected.scrollIntoView({block:'nearest'});
        }
    }
    function openInCourse(hash){
        const frame=app.SCO_FRAME;
        const course=levels.find(l=>l.kind==='course')?.active;
        if(course && frame?.contentWindow && app.activeContext?.scoId===course.id)
            frame.contentWindow.location.hash=hash;
    }
    function choose(i){
        if(index<0){show(trigger,i);return;}
        const level=levels[index], node=level.options[i];
        if(level.active===node && index===levels.length-1){close(true);return;}
        close(true);
        if(level.kind==='course' && level.active===node){openInCourse('#/');return;}
        if(level.kind==='module')openModule(catalog.indexOf(node));
        else if(level.kind==='course'||level.kind==='test')launch(node.id,null);
        else {
            // Stay inside the current Adapt session, including previously completed work.
            openInCourse('#/id/'+encodeURIComponent(node.id));
        }
    }
    trail.addEventListener('click',e=>{
        const b=e.target.closest('button');
        if(!b)return;
        if(b===trigger)close(true);
        else show(b,Number(b.dataset.position));
    });
    panel.addEventListener('click',e=>{
        const b=e.target.closest('button');
        if(b?.hasAttribute('data-overview')){
            close(true);
            openInCourse('#/');
            return;
        }
        if(b)choose(Number(b.dataset.choice));
    });
    function navigate(e){
        const b=e.target.closest('button');
        if(!b)return;
        const inPanel=panel.contains(b);
        const step=(nodes,from,delta)=>nodes[(nodes.indexOf(from)+delta+nodes.length)%nodes.length];
        if(e.key==='Escape'){close(true);}
        else if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
            const next=step(buttons(trail),trigger||b,e.key==='ArrowRight'?1:-1);
            if(inPanel)show(next,Number(next.dataset.position));
            else next.focus();
        }else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
            if(!inPanel && e.key.startsWith('Arrow'))show(b,Number(b.dataset.position));
            else{
                const items=buttons(inPanel?panel:trail);
                const dest=e.key==='Home'?items[0]:e.key==='End'?items.at(-1):step(items,b,e.key==='ArrowDown'?1:-1);
                dest.focus();
            }
        }else return;
        e.preventDefault();
        e.stopPropagation();
    }
    trail.addEventListener('keydown',navigate);
    panel.addEventListener('keydown',navigate);
    window.addEventListener('resize',()=>close());
    return {update,close,owns};
}
