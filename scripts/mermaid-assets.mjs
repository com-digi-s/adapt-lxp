import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const pin = JSON.parse(await readFile(new URL('./markledge-mermaid-pin.json', import.meta.url), 'utf8'));
const root = fileURLToPath(new URL('../', import.meta.url));

// Both delivery formats must use the reviewed renderer, including its isolated
// frame and license. Never fetch dependencies at build time or from the course.
export async function mermaidAssets(directory = root) {
    const assets = new Map();
    for (const [name, expected] of Object.entries(pin.sha256)) {
        const path = 'mermaid-preview/' + name;
        const bytes = await readFile(join(directory, path));
        if (createHash('sha256').update(bytes).digest('hex') !== expected) {
            throw new Error('Markledge Mermaid pin did not match: ' + path);
        }
        assets.set(path, bytes);
    }
    return assets;
}
