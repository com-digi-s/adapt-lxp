import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { loadModule } from './multi-fixture.mjs';

function documentFixture(initial = []) {
    const links = [...initial];
    return {
        links,
        document: {
            head: { appendChild: link => links.push(link) },
            createElement: tag => ({ localName: tag }),
            getElementById: id => links.find(link => link.id === id)
        }
    };
}

for (const root of ['../js', '../dist/js']) {
    const { installCourseTableStyles } = await loadModule('coursePresentation', root);
    const { MultiFrameworkApp } = await loadModule('multiFramework', root);
    const wrapperURL = 'https://lxp.example.invalid/package/index.html';

    test(root + ': table styles load once from the wrapper rather than the course', () => {
        const child = documentFixture();
        assert.equal(installCourseTableStyles(child, wrapperURL), true);
        assert.equal(installCourseTableStyles(child, wrapperURL), true);
        assert.deepEqual(child.links, [{
            localName: 'link', id: 'lxp-course-tables-styles', rel: 'stylesheet',
            href: 'https://lxp.example.invalid/package/css/course-tables.css'
        }]);
        const earlyChild = { document: {} };
        assert.equal(installCourseTableStyles(earlyChild, wrapperURL), false);
        earlyChild.document = documentFixture().document;
        assert.equal(installCourseTableStyles(earlyChild, wrapperURL), true);
        assert.equal(installCourseTableStyles({ get document() { throw new Error('inaccessible course'); } }, wrapperURL), false);
    });

    test(root + ': preserve course-owned link if its ID conflicts', () => {
        const link = { id: 'lxp-course-tables-styles', href: 'course-owned.css', rel: 'stylesheet' };
        const child = documentFixture([link]);
        assert.equal(installCourseTableStyles(child, wrapperURL), false);
        assert.deepEqual(child.links, [link]);
    });

    test(root + ': active learning sessions opt in without restyling assessments', () => {
        const oldLocation = Object.getOwnPropertyDescriptor(globalThis, 'location');
        Object.defineProperty(globalThis, 'location', { configurable: true, value: new URL(wrapperURL) });
        try {
            for (const [role, count] of [['learning', 1], ['assessment', 0]]) {
                const child = documentFixture(), context = { role, launchId: 'launch' };
                const frame = { contentWindow: { document: child.document, addEventListener() {} } };
                const app = {
                    activeContext: context, SCO_FRAME: frame,
                    contexts: new WeakMap(), controllers: new Map([['launch', {}]]), bindLearningLinks() {},
                    warn: message => { throw new Error(message); }
                };
                MultiFrameworkApp.prototype.bindChild.call(app, frame, context);
                assert.equal(child.links.length, count);
                app.activeContext = null;
                child.links.length = 0;
                MultiFrameworkApp.prototype.bindChild.call(app, frame, context);
                assert.equal(child.links.length, 0, 'a stale course document is not updated');
            }
        } finally {
            if (oldLocation) Object.defineProperty(globalThis, 'location', oldLocation);
            else delete globalThis.location;
        }
    });
}

test('table styles apply to opted-in lesson tables and release assets are byte-bound', async () => {
    const read = path => readFile(new URL(path, import.meta.url), 'utf8');
    const css = await read('../css/course-tables.css');
    const selectors = [...css.replace(/\/\*[\s\S]*?\*\//gu, '').matchAll(/(?:^|\})\s*([^{}]+)\{/gu)];
    assert.ok(selectors.length > 0 && selectors.every(entry => entry[1].trim().startsWith('.page.markledge-reading-layout figure.table')));
    assert.match(css, /min-inline-size:\s*12ch/u);
    assert.match(css, /hyphens:\s*none/u);
    assert.match(css, /overflow-wrap:\s*normal/u);
    assert.match(css, /thead th\s*\{[^}]*background-color:/u);
    assert.doesNotMatch(css, /overflow(?:-x)?:|display:\s*block/u, 'Adapt owns its scroll and table semantics');
    const cap = JSON.parse(await read('../dist/adapt-multi-framework-capabilities.json'));
    for (const name of ['css/course-tables.css', 'js/coursePresentation.js']) {
        const built = await read('../dist/' + name);
        assert.equal(built, await read('../' + name));
        assert.equal(cap.implementationFiles[name], createHash('sha256').update(built).digest('hex'));
    }
});
