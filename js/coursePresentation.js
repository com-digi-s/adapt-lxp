// Optional styles in the active course document. Adapt still owns the
// document, navigation and persistence; these helpers need none of its state.
const tableStyleId = 'lxp-course-tables-styles';
const mermaidScriptId = 'lxp-course-mermaid-module';

export function installCourseTableStyles(childWindow, wrapperURL = globalThis.location?.href) {
    try {
        const doc = childWindow?.document;
        if (!doc?.head?.appendChild || !doc.createElement || !doc.getElementById || !wrapperURL) return false;
        const tableStyleURL = new URL('css/course-tables.css', wrapperURL).href;
        const existing = doc.getElementById(tableStyleId);
        if (existing) return existing.rel === 'stylesheet' && existing.href === tableStyleURL;
        const link = doc.createElement('link');
        link.id = tableStyleId;
        link.rel = 'stylesheet';
        link.href = tableStyleURL;
        doc.head.appendChild(link);
        return true;
    } catch (_) {
        // A missing head or inaccessible document must not interrupt launch.
        return false;
    }
}

export function installCourseMermaidModule(childWindow, wrapperURL = globalThis.location?.href,
    enabled = globalThis.document?.documentElement?.hasAttribute?.('data-lxp-mermaid-preview')) {
    if (!enabled) return false;
    try {
        const doc = childWindow?.document;
        if (!doc?.head?.appendChild || !doc.createElement || !doc.getElementById || !wrapperURL) return false;
        const moduleURL = new URL('js/course-mermaid.js', wrapperURL).href;
        const existing = doc.getElementById(mermaidScriptId);
        if (existing) return existing.type === 'module' && existing.src === moduleURL;
        const script = doc.createElement('script');
        script.id = mermaidScriptId;
        script.type = 'module';
        script.src = moduleURL;
        doc.head.appendChild(script);
        return true;
    } catch (_) {
        return false;
    }
}
