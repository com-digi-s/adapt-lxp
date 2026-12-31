// Classify ordinary prose once during Adapt rendering. No changes to the
// course model, HTML order, progress or widget event handlers.
export function markProse(scope) {
    for (const body of scope.querySelectorAll('.text__body-inner')) {
        const paragraphs = [...body.children];
        for (const p of paragraphs) {
            if (p.tagName === 'P' && !p.children.length && !p.textContent.trim() && !p.id && !p.hasAttribute('role')) {
                p.classList.add('reading-space');
            }
        }
        const copy = paragraphs.filter(p=>!p.classList.contains('reading-space'));
        const length = body.textContent.trim().length;
        // Never flow lists, tables, media, embedded controls or long pieces
        // down a column that would require scrolling back to the top.
        const ordinary = copy.length >= 3 && copy.length <= 6 &&
            copy.every(p=>p.tagName==='P') && !body.querySelector('img,figure,iframe,audio,video,button,input,textarea,select,svg,code,br');
        body.classList.toggle('reading-columns',ordinary && length >= 500 && length <= 1750);
    }
}
