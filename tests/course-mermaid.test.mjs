import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { loadModule } from './multi-fixture.mjs';

for (const root of ['../js', '../dist/js']) {
    const { installCourseMermaidModule } = await loadModule('coursePresentation', root);
    const wrapperURL = 'https://lxp.example.invalid/package/index.html';
    test(root + ': only a renderer-enabled wrapper installs into the course document', () => {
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
        assert.equal(installCourseMermaidModule(child, wrapperURL, true), true);
        assert.equal(installCourseMermaidModule(child, wrapperURL, true), true);
        assert.deepEqual(scripts, [{
            localName: 'script', id: 'lxp-course-mermaid-module', type: 'module',
            src: 'https://lxp.example.invalid/package/js/course-mermaid.js'
        }]);
        const authored = { id: 'lxp-course-mermaid-module', src: 'custom.js', type: 'module' };
        scripts[0] = authored;
        assert.equal(installCourseMermaidModule(child, wrapperURL, true), false);
        assert.deepEqual(scripts, [authored]);
    });
}

test('ordinary wrapper ships a byte-bound adapter without enabling offline Mermaid', async () => {
    const read = path => readFile(new URL(path, import.meta.url), 'utf8');
    const adapter = await read('../dist/js/course-mermaid.js');
    assert.equal(adapter, await read('../js/course-mermaid.js'));
    assert.match(adapter, /\.page\.markledge-reading-layout pre > code\.language-mermaid/u);
    assert.match(adapter, /getClientRects\(\)\.length > 0/u);
    const cap = JSON.parse(await read('../dist/adapt-multi-framework-capabilities.json'));
    assert.equal(cap.implementationFiles['js/course-mermaid.js'], createHash('sha256').update(adapter).digest('hex'));
    assert.doesNotMatch(await read('../dist/index.html'), /data-lxp-mermaid-preview/u);
    assert.ok(!Object.keys(cap.implementationFiles).some(file => file.startsWith('mermaid-preview/')));
    const pin = JSON.parse(await read('../scripts/markledge-mermaid-pin.json'));
    assert.match(pin.markledgeCommit, /^[0-9a-f]{40}$/u);
    assert.deepEqual(Object.keys(pin.sha256), ['projection.js', 'frame.html', 'render.js', 'mermaid.min.js', 'LICENSE']);
    assert.ok(Object.values(pin.sha256).every(hash => /^[0-9a-f]{64}$/u.test(hash)));
});
