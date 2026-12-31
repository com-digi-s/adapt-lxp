import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {enableHotgraphicDialogs, hotgraphicConfigs} from '../web/comdigis/hotgraphics.mjs';

test('preserves working Adapt defaults, restores an explicitly disabled popup manager', () => {
  const config = {_accessibility: {_isEnabled: true, _options: {_isPopupManagementEnabled: false, other: 1}}};
  assert.equal(enableHotgraphicDialogs(config), true);
  assert.deepEqual(config._accessibility._options, {_isPopupManagementEnabled: true, other: 1});
  assert.equal(enableHotgraphicDialogs(config), false);
  assert.equal(enableHotgraphicDialogs({}), false);
});

test('patches only the exported DigComp learning SCO with a hotgraphic', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'adapt-dialog-test-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const base = path.join(root,'live');
  const output = path.join(root,'output');
  const contract = {frameworks:[{id:'d',prefix:'DigComp'}],scos:[]};
  const source = {_accessibility:{_isEnabled:false, _isTextProcessorEnabled:false},_courseId:'test'};
  function course(letter,type,frameworkId='d',role='learning') {
    const id = 'sco-'+letter.repeat(32);
    const dir = 'scos/'+id+'/course/';
    fs.mkdirSync(path.join(base,dir,'de'),{recursive:true});
    fs.writeFileSync(path.join(base,dir,'config.json'),JSON.stringify(source));
    fs.writeFileSync(path.join(base,dir,'de/components.json'),JSON.stringify([{_component:type}]));
    contract.scos.push({id,frameworkId,role,source:{language:'de'}});
    return dir+'config.json';
  }
  const name = course('a','hotgraphic');
  course('b','graphic');
  course('c','hotgraphic','other');
  course('d','hotgraphic','d','assessment');
  const inputs = {};
  assert.deepEqual(hotgraphicConfigs({contract,base,output,inputs,sha:String}),[name]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(base,name))),source);
  assert.equal(inputs[name],JSON.stringify(source));
  const result=JSON.parse(fs.readFileSync(path.join(output,name)));
  assert.deepEqual(result,{...source,_accessibility:{...source._accessibility,_isEnabled:true}});
});
