import {courseCards} from './course-cards.mjs';
import {lessonPaths} from './lesson-paths.mjs';
import {hotgraphicConfigs} from './hotgraphics.mjs';
import {compile,entry} from './fast.mjs';
import {mermaidAssets} from '../../scripts/mermaid-assets.mjs';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
const [base,output] = process.argv.slice(2);
assert(base && output && path.resolve(base)!==path.resolve(output));
const read = file=>fs.readFileSync(file,'utf8');
const sha = data=>createHash('sha256').update(data).digest('hex');
const {catalog, quotes, ...search}=JSON.parse(read('search.json'));
const files=new Map(fs.readdirSync('source').sort().map(f=>[f,fs.readFileSync('source/'+f)]));
// Both documents use the same domain palette, without another stylesheet fetch.
for (const name of ['layout.css','lesson.css']) {
  files.set(name,Buffer.concat([files.get('domains.css'),Buffer.from('\n'),files.get(name)]));
}
files.delete('domains.css');
// Shared by both Adapt exports, delivered in the existing versioned skin.
files.set('lesson.css',Buffer.concat([files.get('lesson.css'),Buffer.from('\n'),files.get('reading.css')]));
files.delete('reading.css');
// Existing web exports may predate Mermaid. Keep one versioned copy for
// both frameworks, preserving module-relative URLs inside the renderer.
files.set('js/course-mermaid.js',fs.readFileSync(new URL('../../js/course-mermaid.js', import.meta.url)));
for(const [name,bytes] of await mermaidAssets())files.set(name,bytes);
// Use the very same table rules as packaged courses, including in the skin hash.
const courseTables = fs.readFileSync(new URL('../../css/course-tables.css', import.meta.url));
files.set('lesson.css', Buffer.concat([files.get('lesson.css'), Buffer.from('\n'), courseTables]));
// A DigComp section already names its domain. Style it without repeating the label.
for (const mod of catalog.digcomp) for (const course of mod.courses) {
  for (const menu of course.menus) {
    const domains = new Set(course.pages.filter(p=>p.parentId===menu.id).map(p=>p.domain));
    if (domains.size===1) menu.sectionDomain=[...domains][0];
  }
}
// Both web entries use a single bootstrap. It runs only in the web export.
const startup=read('startup.js').trim();
const packages={};
const inputs={};
const dependencies=[];
for(const [area,prefix] of [['digcomp',''],['ailit','ailit/']]){
 const contract=JSON.parse(read(base+'/'+prefix+'lxp-contract.json'));
 const frameworkId=contract.frameworks.find(x=>x.prefix===(area==='ailit'?'AILit':'DigComp')).id;
 packages[area]={id:contract.package.id,revision:contract.package.revision,frameworkId};
 if(area==='digcomp')dependencies.push(...hotgraphicConfigs({contract,base,output,inputs,sha}));
 // Touch Punch dereferences $.ui.mouse on touch devices. Declare the actual AMD dependency.
 for(const a of contract.assessments.filter(a=>a.frameworkId===frameworkId)){
  assert.match(a.scoId,/^sco-[a-f0-9]{32}$/);
  const filename=prefix+'scos/'+a.scoId+'/libraries/jquery.ui.touch-punch.js';
  const file=path.join(base,filename);
  if(!fs.existsSync(file))continue;
  const before=read(file);
  if(before.includes('"libraries/jquery-ui.min"'))continue;
  assert.equal(sha(before),'ee7a5a9e3637c2a07ee92000c850fe8240bb18235de296574286e716c59e5db4');
  const fixed=before.replace('define([ "jquery" ], factory );','define([ "jquery", "libraries/jquery-ui.min" ], factory );');
  assert.notEqual(fixed,before);
  inputs[filename]=sha(before);
  fs.mkdirSync(path.dirname(path.join(output,filename)),{recursive:true});
  fs.writeFileSync(path.join(output,filename),fixed);
  dependencies.push(filename);
 }
 for(const file of ['index.html','lxp-contract.json','js/multiFramework.js','js/multiDashboard.js','config.json']){
  inputs[prefix+file]=sha(fs.readFileSync(base+'/'+prefix+file));
 }
}
assert(quotes?.length>1,'Regenerate the dashboard index including quotes');
courseCards({catalog,base,assets:process.argv[5]||base,files,inputs,sha});
files.set('manifest.json',JSON.stringify({packages,catalog,quotes,lessonPaths:lessonPaths(catalog)}));
files.set('search.json',JSON.stringify(search));
compile({files, base, inputs, sha, catalog, markledge:process.argv[4]||'.', assets:process.argv[5]});
const version = 'lernansicht-'+sha(read('fast.mjs')+'|'+startup+'|'+[...files].map(([n,b])=>n+sha(b)).join('|')).slice(0,14);
const out=path.join(output,version);
fs.mkdirSync(out,{recursive:true});
for(const [name,bytes] of files){
 const target=path.join(out,name);
 fs.mkdirSync(path.dirname(target),{recursive:true});
 fs.writeFileSync(target,bytes);
}
for(const prefix of ['','ailit/']){
 const file=prefix+'index.html', current=read(path.join(base,file));
 fs.mkdirSync(path.join(output,prefix),{recursive:true});
 fs.writeFileSync(path.join(output,file),entry(current,prefix,version,startup));
}
const paths=[...dependencies,'index.html','ailit/index.html',...[...files.keys()].map(f=>version+'/'+f)];
const outputs=Object.fromEntries(paths.map(f=>[f,sha(fs.readFileSync(path.join(output,f)))]));
fs.writeFileSync('release.json',JSON.stringify({version,inputs,outputs},null,2));
console.log(version,packages);
