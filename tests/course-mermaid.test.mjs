import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { loadModule } from './multi-fixture.mjs';
import { mermaidAssets } from '../scripts/mermaid-assets.mjs';

for (const root of ['../js', '../dist/js']) {
    const { installCourseMermaidModule } = await loadModule('coursePresentation', root);
    const { MultiFrameworkApp } = await loadModule('multiFramework', root);
    const wrapperURL = 'https://lxp.example.invalid/package/index.html';
    test(root + ': the default wrapper installs one adapter and preserves course-owned scripts', async () => {
        const scripts = [];
        const child = {
            document: {
                head: { appendChild: script => scripts.push(script) },
                createElement: tag => ({ localName: tag }),
                getElementById: id => scripts.find(script => script.id === id)
            }
        };
        assert.equal(installCourseMermaidModule(child, wrapperURL, false), false);
        assert.deepEqual(scripts, []);
        const index = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
        const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
        Object.defineProperty(globalThis, 'document', { configurable: true, value: {
            documentElement: { hasAttribute: key => index.match(/<html [^>]+>/u)[0].includes(key) }
        } });
        try {
            const previousLocation = Object.getOwnPropertyDescriptor(globalThis, 'location');
            Object.defineProperty(globalThis, 'location', { configurable: true, value: new URL(wrapperURL) });
            try {
                for (const role of ['assessment', 'learning']) {
                    const context = { role, launchId: 'launch' };
                    const frame = { contentWindow: { document: child.document, addEventListener() {} } };
                    const app = {
                        activeContext: context, SCO_FRAME: frame,
                        contexts: new WeakMap(), controllers: new Map([['launch', {}]]), bindLearningLinks() {},
                        warn: message => { throw new Error(message); }
                    };
                    MultiFrameworkApp.prototype.bindChild.call(app, frame, context);
                    if (role === 'assessment') assert.deepEqual(scripts, []);
                    else assert.equal(scripts.filter(node => node.localName === 'script').length, 1);
                }
            } finally {
                if (previousLocation) Object.defineProperty(globalThis, 'location', previousLocation);
                else delete globalThis.location;
            }
        } finally {
            if (previous) Object.defineProperty(globalThis, 'document', previous);
            else delete globalThis.document;
        }
        assert.equal(installCourseMermaidModule(child, wrapperURL, true), true);
        assert.equal(installCourseMermaidModule(child, 'https://lxp.example.invalid/skin/', true), false);
        assert.deepEqual(scripts.filter(node => node.localName === 'script'), [{
            localName: 'script', id: 'lxp-course-mermaid-module', type: 'module',
            src: 'https://lxp.example.invalid/package/js/course-mermaid.js'
        }]);
        const authored = { id: 'lxp-course-mermaid-module', src: 'custom.js', type: 'module' };
        scripts.splice(0, scripts.length, authored);
        assert.equal(installCourseMermaidModule(child, wrapperURL, true), false);
        assert.deepEqual(scripts, [authored]);
    });
}

test('ordinary wrapper includes the isolated offline renderer, pinned assets and license', async () => {
    const read = path => readFile(new URL(path, import.meta.url), 'utf8');
    const adapter = await read('../dist/js/course-mermaid.js');
    assert.equal(adapter, await read('../js/course-mermaid.js'));
    assert.match(adapter, /\.page pre > code\.language-mermaid/u);
    assert.match(adapter, /getClientRects\(\)\.length > 0/u);
    const cap = JSON.parse(await read('../dist/adapt-multi-framework-capabilities.json'));
    assert.equal(cap.implementationFiles['js/course-mermaid.js'], createHash('sha256').update(adapter).digest('hex'));
    assert.match(await read('../dist/index.html'), /<html [^>]*data-lxp-mermaid-preview/u);
    const pin = JSON.parse(await read('../scripts/markledge-mermaid-pin.json'));
    assert.match(pin.markledgeCommit, /^[0-9a-f]{40}$/u);
    assert.deepEqual(Object.keys(pin.sha256), ['projection.js', 'frame.html', 'render.js', 'mermaid.min.js', 'LICENSE']);
    assert.ok(Object.values(pin.sha256).every(hash => /^[0-9a-f]{64}$/u.test(hash)));
    const webAssets = await mermaidAssets();
    assert.equal(webAssets.size, Object.keys(pin.sha256).length);
    for (const [file, hash] of Object.entries(pin.sha256)) {
        const path = 'mermaid-preview/' + file;
        assert.equal(createHash('sha256').update(webAssets.get(path)).digest('hex'), hash);
        assert.equal(cap.implementationFiles[path], hash);
        for (const dir of ['../', '../dist/']) {
            const bytes = await readFile(new URL(dir + path, import.meta.url));
            assert.equal(createHash('sha256').update(bytes).digest('hex'), hash, dir + path);
        }
    }
});
