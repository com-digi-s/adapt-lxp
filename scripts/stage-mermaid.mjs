import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [markledge, destination, ...extra] = process.argv.slice(2);
if (!markledge || !destination || extra.length) {
    throw new Error('Usage: npm run stage:mermaid -- <built-Markledge-root> <new-wrapper-directory>');
}
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const out = resolve(destination);
const fromDist = relative(dist, out);
if (!isAbsolute(fromDist) && fromDist !== '..' && !fromDist.startsWith('../')) {
    throw new Error('Stage Mermaid into a new directory outside the tracked dist.');
}
const pin = JSON.parse(await readFile(new URL('./markledge-mermaid-pin.json', import.meta.url), 'utf8'));
const files = {
    'projection.js': 'app/src/capsules/document/presentation/document-preview/mermaid-preview.js',
    'frame.html': 'dist/mermaid-preview/frame.html',
    'render.js': 'dist/mermaid-preview/render.js',
    'mermaid.min.js': 'dist/mermaid-preview/mermaid.min.js',
    'LICENSE': 'dist/mermaid-preview/LICENSE'
};
const sha = value => createHash('sha256').update(value).digest('hex');
const assets = new Map();
for (const [file, source] of Object.entries(files)) {
    const bytes = await readFile(resolve(markledge, source));
    if (sha(bytes) !== pin.sha256[file]) throw new Error(`Markledge Mermaid pin did not match: ${file}`);
    assets.set('mermaid-preview/' + file, bytes);
}

const manifestName = 'adapt-multi-framework-capabilities.json';
const manifest = JSON.parse(await readFile(join(dist, manifestName), 'utf8'));
const buildFiles = manifest.implementationFiles;
if (!buildFiles['js/course-mermaid.js'] || !buildFiles['js/coursePresentation.js']
    || sha(JSON.stringify(buildFiles)) !== manifest.implementationSha256) {
    throw new Error('Run npm run build:multi before staging Mermaid.');
}
for (const [file, digest] of Object.entries(buildFiles)) {
    if (!/^[\w.-]+(?:\/[\w.-]+)*$/u.test(file) || file.split('/').some(part => part === '.' || part === '..')
        || sha(await readFile(join(dist, file))) !== digest) {
        throw new Error('Base wrapper does not match its capability manifest: ' + file);
    }
}
const index = await readFile(join(dist, 'index.html'), 'utf8');
const root = '<html lang="de">';
if (index.includes('data-lxp-mermaid-preview') || index.split(root).length !== 2) {
    throw new Error('Base wrapper HTML does not match the unstaged entry point.');
}
const stagedIndex = index.replace(root, '<html lang="de" data-lxp-mermaid-preview>');
const hashes = { ...buildFiles, 'index.html': sha(stagedIndex) };
for (const [file, bytes] of assets) hashes[file] = sha(bytes);
manifest.implementationFiles = Object.fromEntries(Object.entries(hashes).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0));
manifest.implementationSha256 = sha(JSON.stringify(manifest.implementationFiles));

// Do not edit the existing build or overwrite a previous release directory.
await mkdir(out);
for (const name of await readdir(dist)) {
    await cp(join(dist, name), join(out, name), { recursive: true, force: false, errorOnExist: true });
}
await mkdir(join(out, 'mermaid-preview'));
for (const [file, bytes] of assets) await writeFile(join(out, file), bytes, { flag: 'wx' });
await writeFile(join(out, 'index.html'), stagedIndex);
await writeFile(join(out, manifestName), JSON.stringify(manifest, null, 2) + '\n');
console.log(`Staged an offline wrapper for Markledge ${pin.markledgeCommit}; capability ${manifest.implementationSha256}`);
