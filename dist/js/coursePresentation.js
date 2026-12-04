// Optional styles in the active course document. Adapt still owns the
// document, navigation and persistence; these helpers need none of its state.
const tableStyleId = 'lxp-course-tables-styles';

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
