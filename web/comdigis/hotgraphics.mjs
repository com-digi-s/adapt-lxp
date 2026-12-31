import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Adapt's notify layer marks a pin visited even if the native dialog never
// opens. Older AAT exports disable the popup manager via the master switch.
export function enableHotgraphicDialogs(config) {
  const accessibility = config._accessibility;
  const options = accessibility?._options;
  if (accessibility?._isEnabled !== false && options?._isPopupManagementEnabled !== false) {
    return false;
  }
  accessibility._isEnabled = true;
  if (options?._isPopupManagementEnabled === false) options._isPopupManagementEnabled = true;
  return true;
}

export function hotgraphicConfigs({contract, base, output, inputs, sha}) {
  const framework = contract.frameworks.find(f => f.prefix === 'DigComp');
  assert(framework);
  const changed = [];
  function read(name) {
    const bytes = fs.readFileSync(path.join(base, name));
    inputs[name] = sha(bytes);
    return JSON.parse(bytes);
  }
  for (const sco of contract.scos) {
    if (sco.frameworkId !== framework.id || sco.role !== 'learning') continue;
    assert.match(sco.id, /^sco-[a-f0-9]{32}$/);
    const language = sco.source.language;
    assert.match(language, /^[a-z]{2}(?:-[A-Z]{2})?$/);
    const dir = 'scos/' + sco.id + '/course/';
    const components = read(dir + language + '/components.json');
    if (!components.some(c => c._component === 'hotgraphic')) continue;
    const name = dir + 'config.json';
    const config = read(name);
    if (!enableHotgraphicDialogs(config)) continue;
    const target = path.join(output, name);
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.writeFileSync(target, JSON.stringify(config, null, 2) + '\n');
    changed.push(name);
  }
  return changed;
}
