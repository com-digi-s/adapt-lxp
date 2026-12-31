// Keep the browser driver in Markledge. No private browser profiles are needed.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.env.MARKLEDGE_ROOT;
if (!root) throw new Error('Set MARKLEDGE_ROOT to your Markledge checkout.');
const harness = await import(pathToFileURL(resolve(root, 'tests/acceptance/adapt/harness-support.mjs')));
export const { Cdp, capture, dispatchKey, evaluate, waitFor, pause } = harness;

export function launchChromium() {
  return harness.launchChromium(process.env.MARKLEDGE_CHROMIUM || 'chromium');
}
