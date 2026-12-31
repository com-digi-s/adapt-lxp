import { markProse } from './reading.js';
import { followSections } from './mobile-sections.js';
import { attachTestSlider } from './test-slider.js';
import { createView } from './view.js';
import { installCourseMermaidModule } from '../../../js/coursePresentation.js';

export async function connect(Base, contract, dashboard, assets) {
    const base = new URL('.', import.meta.url);
    const {layout,style,manifest,menus} = assets;
    async function read(name) {
        const response = await fetch(new URL(name, base));
        if (!response.ok) throw new Error('Dashboard: ' + name + ' fehlt.');
        return response.text();
    }
    const framework = window.CONF.WEB_FRAMEWORK_LINK.prefix === 'DigComp' ? 'ailit' : 'digcomp';
    const current = manifest.packages[framework];
    if (contract.package.id !== current.id || contract.package.revision !== current.revision) {
        throw new Error('Dashboard und Kurskatalog haben verschiedene Versionen.');
    }
    const host = document.createElement('div');
    host.id = 'learning-home';
    const root = host.attachShadow({mode:'open'});
    const sheet = document.createElement('style');
    sheet.textContent = style.replaceAll("url('./", "url('" + base.href);
    root.innerHTML = layout.replaceAll('src="./', 'src="'+base.href);
    root.prepend(sheet);


    function skin(doc, file){
        if(!doc?.head || doc.head.querySelector('link[data-learning-skin]'))return;
        const link=doc.createElement('link');
        link.dataset.learningSkin=file;
        link.rel='stylesheet';
        link.href=new URL(file,base);
        doc.head.append(link);
    }
    const courses = new Map(manifest.catalog[framework].flatMap(m => m.courses).map(c => [c.id,c]));
    const decorated = new WeakSet();
    function attachDomains(Adapt, doc, course) {
        if (!course || decorated.has(Adapt)) return;
        decorated.add(Adapt);
        followSections(Adapt, doc);
        Adapt.on('pageView:ready', view => markProse(view?.el || doc));
        markProse(doc);
        const pages = new Map(course.pages.map(page => [page.id, page]));
        const sections = new Map(course.menus.map(menu=>[menu.id,menu.sectionDomain]));
        // Use the player's own grouped BoxMenu, rather than flattening the
        // course tree. This retains progress, prerequisites and deep links.
        function presentCourse() {
            if (!course.menuSummary || !Adapt.course) return;
            const models=new Map(Adapt.contentObjects.models.map(m=>[m.get('_id'),m]));
            if(!course.pages.every(p=>models.has(p.id)) || !course.menus.every(m=>models.has(m.id)))return;
            const root=Adapt.course;
            if(!root.get('body')?.trim())root.set('body',course.menuSummary);
            if(root.get('displayTitle')?.replace(/^\d+\.\d+\.?\s+/,'').trim()===course.title)
                root.set('displayTitle',course.title);
            for(const section of course.menus){
                const m=models.get(section.id);
                m.set('_boxMenu',{...m.get('_boxMenu'),_renderAsGroup:true});
            }
            for(const page of course.pages){
                const model=models.get(page.id);
                if(!model.get('displayTitle')?.trim())model.set('displayTitle',model.get('title'));
                if(page.preview) model.set('_graphic',{...model.get('_graphic'),src:new URL(page.preview,base).href});
                if(model.get('linkText')==='Ansicht')model.set('linkText','Öffnen');
            }
        }
        if(Adapt.course && Adapt.contentObjects?.models?.length)presentCourse();
        else Adapt.once('app:dataReady',presentCourse);
        function addBadge(card, id) {
            const domain = pages.get(id)?.domain;
            const title = card?.querySelector('.menu-item__title');
            if (title && sections.get(id)) title.dataset.learningDomain=sections.get(id);
            if (!domain || !title || card.querySelector('.domain-badge')) return;
            // Add card descriptions only in the overview. Adapt reuses a
            // page's body field in its lesson header, where it would repeat.
            const summary=pages.get(id)?.menuSummary;
            if(summary && !card.querySelector('.menu-item__body')){
                const body=doc.createElement('div'), inner=doc.createElement('div');
                body.className='menu-item__body boxmenu-item__body';
                inner.className='menu-item__body-inner boxmenu-item__body-inner';
                inner.textContent=summary;
                body.append(inner);
                title.after(body);
            }
            const badge = doc.createElement('span');
            badge.className = 'domain-badge';
            badge.dataset.learningDomain = domain;
            badge.textContent = domain;
            badge.title = 'Lerndomäne: '+domain;
            title.before(badge);
        }
        function decorateMenu(){
            // Older courses store the generic label in Adapt. Newer exports
            // insert it through the Markledge menu plugin. Keep authored subtitles.
            for(const subtitle of doc.querySelectorAll('.menu__subtitle, .markledge-course-subtitle')){
                if (subtitle.textContent.trim() === 'Inhalte des Kurses') subtitle.remove();
            }
            const list=doc.querySelector('.boxmenu__item-container-inner');
            if(course.menuSummary && list){
                list.classList.add('lxp-lessons');
                list.dataset.count=list.querySelectorAll('.boxmenu-item').length;
            }
            const heading=doc.querySelector('.menu__title');
            const domain=sections.get(heading?.closest('[data-adapt-id]')?.dataset.adaptId);
            if(heading && domain)heading.dataset.learningDomain=domain;
            for(const title of doc.querySelectorAll('.menu-item__title')){
                const card = title.closest('[data-adapt-id]');
                if(card) addBadge(card, card.dataset.adaptId);
            }
        }
        Adapt.on('menuItemView:postRender',view=>addBadge(view.el,view.model.get('_id')));
        Adapt.on('menuView:ready',()=>queueMicrotask(decorateMenu));
        decorateMenu();
    }
    // Keep the deployed player, local state, assessment handling and SCORM bridge authoritative.
    return class LearningApp extends Base {
        init() {
            this.startingHome = !this.loadBlocked && !this.webArchive && !this.transport.api;
            try { super.init(); } finally { this.startingHome=false; }
            if (!this.deferredHome) return this;
            try {
                const model = () => dashboard.buildDashboardModel(this, this.preferredFramework());
                const view = createView({app:this, model, root, framework, catalog:manifest.catalog, quotes:manifest.quotes,
                    lessonPaths:manifest.lessonPaths[framework],
                    loadIndex: () => read('search.json').then(JSON.parse)});
                document.body.prepend(host);
                this.home = view;
                skin(this.content.ownerDocument,'report.css');
                this.header.hidden = true;
                this.header.style.display='none';
                this.hideOldHome();
                this.updateLayout();
                view.start();
            } catch (error) {
                this.home = null;
                host.remove();
                this.header.hidden = false;
                this.header.style.display = '';
                this.dashboardFrame.hidden = false;
                super.showFramework(this.deferredHome);
                this.updateLayout();
                console.error('Lernübersicht:',error);
            }
            return this;
        }
        launchSCO(id, page, options) {
            const ctx=super.launchSCO(id,page,options);
            if(!ctx || !this.home)return ctx;
            const loading=root.getElementById('loadingCourse');
            loading.hidden=false;
            root.getElementById('live').textContent=ctx.assessmentId?'Test wird geladen …':'Kurs wird geladen …';
            this.loadLimit=setTimeout(()=>this.finishLaunch(ctx),15000);
            if(!page && menus[id] && !navigator.connection?.saveData) {
                this.menuImages=menus[id].map(path=>{
                    const image=new Image();
                    image.fetchPriority='low';
                    image.src=new URL('scos/'+id+'/'+path,document.baseURI);
                    return image;
                });
            }
            return ctx;
        }
        finishLaunch(ctx){
            if (ctx && ctx!==this.activeContext)return;
            clearTimeout(this.loadLimit);
            this.menuImages=null;
            root.getElementById('loadingCourse').hidden=true;
        }
        showResult(attempt){
            super.showResult(attempt);
            const button=this.content.querySelector('[data-action="download-report"]');
            if(!button || window.jspdf?.jsPDF)return;
            const status=this.content.querySelector('[data-report-feedback]');
            button.disabled=true;
            const load=()=>window.lxpReady.library('jspdf.umd.min');
            load().catch(()=>{
                if(status)status.textContent='PDF-Export konnte nicht geladen werden. Versuchen Sie es erneut.';
                const retry=async event=>{
                    event.stopImmediatePropagation();
                    button.disabled=true;
                    try{
                        await load();
                        button.removeEventListener('click',retry,true);
                        button.disabled=false;
                        button.click();
                    }catch{button.disabled=false}
                };
                button.addEventListener('click',retry,true);
            }).finally(()=>{button.disabled=false});
        }
        async downloadReport(attempt){
            if(!window.jspdf?.jsPDF)await window.lxpReady.library('jspdf.umd.min');
            return super.downloadReport(attempt);
        }
        attachAdaptPersistence(Adapt, childWindow) {
            const ctx=this.activeContext;
            if(ctx && this.SCO_FRAME?.contentWindow===childWindow){
                const done=()=>this.finishLaunch(ctx);
                Adapt.once('menuView:ready pageView:ready',done);
                if(childWindow.document.querySelector('.menu-item__button,.page.is-ready'))done();
            }
            const controller=super.attachAdaptPersistence(Adapt, childWindow);
            if(controller && ctx?.assessmentId && ctx===this.activeContext && this.home &&
                this.SCO_FRAME?.contentWindow===childWindow){
                attachTestSlider(Adapt,childWindow,contract,ctx);
            }
            if (controller && this.home && this.activeContext?.role==='learning') {
                attachDomains(Adapt, childWindow.document, courses.get(this.activeContext.scoId));
                // In the web dashboard, the user explicitly chooses between the
                // course menu and "Weiterlernen". Keep recording bookmarks but
                // don't offer a second, competing choice after opening a course.
                const useDashboardChoice=()=>{
                    const settings=Adapt.course?.get('_bookmarking');
                    if(settings?._isEnabled)settings._autoRestore=false;
                };
                if(Adapt.course)useDashboardChoice();
                else Adapt.once('app:dataReady',useDashboardChoice);
            }
            return controller;
        }
        bindChild(frame, context) {
            super.bindChild(frame, context);
            if(!this.closed && this.home && context===this.activeContext && frame===this.SCO_FRAME && frame.isConnected!==false){
                const doc=frame.contentDocument;
                if(!doc?.documentElement)return;
                if(context.role==='learning')installCourseMermaidModule(frame.contentWindow,base,true);
                doc.documentElement.dataset.lxpFramework=framework;
                if(context.assessmentId)doc.documentElement.dataset.lxpAssessment='true';
                skin(doc,'lesson.css');
            }
        }
        hideOldHome() {
            this.dashboardView?.destroy?.();
            this.dashboardView = null;
            this.dashboardFrame.hidden = true;
        }
        showFramework(id) {
            // The native dashboard builds charts in a hidden frame. Only build
            // it if the web view cannot mount, or for a real LMS session.
            if(this.startingHome && id===current.frameworkId) {
                this.deferredHome=id;
                this.state.activeFrameworkId=id;
                this.save();
                this.updateNavigation();
                return;
            }
            if (!this.home) return super.showFramework(id);
            if (id !== current.frameworkId) return this.home.switchArea();
            this.closeCourse();
            this.resetContent();
            this.state.activeFrameworkId = id;
            this.save();
            this.updateNavigation();
            this.hideOldHome();
            this.home.show();
        }
        resetContent() {
            this.finishLaunch();
            this.home?.hide();
            super.resetContent();
            if(this.home) this.dashboardFrame.hidden=false;
        }
        renderCoursePath() {
            super.renderCoursePath();
            this.home?.trail(this.coursePath);
        }
        updateLessonBreadcrumb(context, child, id) {
            super.updateLessonBreadcrumb(context, child, id);
            // Adapt also routes to menus, for which the standard path has no lesson.
            if (this.home && this.activeContext===context && child===this.SCO_FRAME?.contentWindow
                && this.coursePath?.sco?.id===context.scoId) this.home.trail(this.coursePath,id);
        }
        updateExperience() {
            super.updateExperience();
            this.home?.points(this.header.querySelector('#template_xp').textContent);
        }
        updateLayout() {
            super.updateLayout();
            if (this.home) document.documentElement.style.setProperty('--lxp-nav-height','3.5rem');
        }
    };
}
