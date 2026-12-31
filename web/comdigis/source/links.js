// Cross-package URLs contain only published course IDs, never a search query or learner data.
export function bindOpen({app, framework, catalog, launch, tip}) {
    const other = new URL(window.CONF.WEB_FRAMEWORK_LINK.href, new URL('.',location.href));
    if (other.origin!==location.origin) throw new Error('Unbekannter Lernbereich.');
    function change(target,params={}) {
        if(target===framework) return;
        app.saveActive();
        const to=new URL(other);
        const data = new URLSearchParams(params);
        if(data.size)to.hash=data.toString();
        location.assign(to);
    }
    function consume(){
        const args=new URLSearchParams(location.hash.slice(1));
        if(!args.has('course') && !args.has('turn'))return;
        history.replaceState(null,'',location.pathname+location.search);
        if(args.has('turn'))return args.get('turn');
        for(const [m,mod] of catalog[framework].entries()){
            for(const [c,course] of mod.courses.entries()){
                if(course.id!==args.get('course'))continue;
                if(!args.has('lesson') && !args.has('suggest')){
                    launch(course.id,null);
                    return;
                }
                const p=course.pages.findIndex(page=>page.id===(args.get('lesson')||args.get('suggest')));
                if(p<0)return;
                if(args.has('suggest'))tip(m,c,p);
                else launch(course.id,course.pages[p].id,args.get('block'));
                return;
            }
        }
    }
    return {change,consume};
}
export async function navigateToBlock(app,ctx,pageId,blockId){
    if(!ctx||!blockId||!/^[a-z0-9_-]+$/i.test(blockId))return;
    const until=performance.now()+15000;
    while(performance.now()<until && app.activeContext===ctx){
        const doc=app.SCO_FRAME?.contentDocument;
        const page=doc?.querySelector('.page[data-adapt-id="'+CSS.escape(pageId)+'"]');
        const block=page?.querySelector('.block[data-adapt-id="'+CSS.escape(blockId)+'"]');
        if(block && page.dataset.markledgeSectionUnit && !doc.querySelector('.loading')?.offsetWidth){
            // A paged course initially hides every other article. Use its own
            // tab controller rather than scrolling to a hidden block.
            const unit=block.closest('[data-markledge-current]');
            const index=Array.from(page.querySelectorAll('[data-markledge-current]')).indexOf(unit);
            const tab=doc.querySelectorAll('.markledge-section-tab')[index];
            if(tab && block.getAttribute('data-adapt-id')===blockId){
                tab.click();
                await new Promise(resolve=>setTimeout(resolve,120));
                if(app.activeContext!==ctx)return;
                // Include the article title when the match is in its first block.
                const target=unit?.querySelector('.block')===block?unit:block;
                const top=doc.querySelector('.nav')?.getBoundingClientRect().bottom||0;
                const win=doc.defaultView;
                win.scrollTo({top:Math.max(0,win.scrollY+target.getBoundingClientRect().top-top-12),behavior:'instant'});
                return;
            }
        }
        await new Promise(resolve=>setTimeout(resolve,100));
    }
}
