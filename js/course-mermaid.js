import { mountMermaidProjection } from '../mermaid-preview/projection.js';

// Run in the course document's realm. The opaque renderer frame only
// accepts requests from its immediate parent on the wrapper's origin.
function start() {
    mountMermaidProjection({
        window, document, root: document.body,
        frameUrl: new URL('../mermaid-preview/frame.html', import.meta.url),
        selector: '.page.markledge-reading-layout pre > code.language-mermaid',
        shouldRender: code => code.getClientRects().length > 0,
        watchVisibility: true,
        labels: {
            alt: 'Mermaid-Diagramm',
            show: 'Mermaid-Quelltext anzeigen',
            hide: 'Mermaid-Quelltext ausblenden',
            error: 'Das Diagramm konnte nicht angezeigt werden. Der Quelltext steht darunter.'
        }
    });
}

if (document.body) start();
else document.addEventListener('DOMContentLoaded', start, { once: true });
