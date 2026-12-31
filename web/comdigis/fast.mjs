import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

// Keep each area's own player, while sharing the dashboard code and classic
// libraries. All input bytes are compared with the web root before activation.
export function compile({files, base, inputs, sha, catalog, markledge, assets}){
 const {buildSync}=createRequire(path.resolve(markledge,'package.json'))('esbuild');
 const esm={format:'esm',target:'es2022',platform:'browser',bundle:true,write:false,
   minify:true,legalComments:'inline',metafile:true};
 const runtimeFile=name=>{
   const full=[base,assets].filter(Boolean).map(root=>path.join(root,name)).find(p=>fs.existsSync(p));
   assert(full,'Missing runtime file: '+name);
   const data=fs.readFileSync(full);
   inputs[name]=sha(data);
   return data.toString('utf8');
 };
 const menus={};
 for(const [area,prefix] of [['digcomp',''],['ailit','ailit/']]){
   const sheets=['font-awesome','bootstrap.min','main','loading','multi-framework','boarding_main','boarding_basic'];
   const css=sheets.map(name=>runtimeFile(prefix+'css/'+name+'.css')).join('\n');
   files.set(area+'.css',css.replaceAll('url(../webfonts/','url(../'+prefix+'webfonts/'));
   const player=runtimeFile(prefix+'js/multiFramework.js');
   const dashboard=player.match(/from ['"](\.\/multiDashboard\.js[^'"]*)['"]/)[1];
   const content=[
     "export {safeRelativePath,validateCapabilities} from './multiContract.js';",
     "export {default as Player} from './multiFramework.js';",
     "export {buildDashboardModel} from "+JSON.stringify(dashboard)+";"
   ].join('\n');
   const bundled=buildSync({...esm,stdin:{contents:content,resolveDir:path.resolve(base,prefix,'js')}});
   for(const rel of Object.keys(bundled.metafile.inputs)){
     if(rel==='<stdin>')continue;
     const name=path.relative(path.resolve(base),path.resolve(rel.split('?')[0]));
     assert(name.startsWith(prefix+'js/') && name.endsWith('.js'),name);
     runtimeFile(name);
   }
   files.set(area+'.js',bundled.outputFiles[0].contents);
   const libs=['bootstrap.bundle.min','base64','rawinflate','rawdeflate','underscore',
     'lzma-min','lzma_worker-min','SCORMSuspendData','SCORM_API_wrapper'];
   const storage=libs.map(name=>runtimeFile(prefix+'libraries/'+name+'.js')).join('\n;\n');
   if(files.has('bridge.js'))assert.equal(sha(files.get('bridge.js')),sha(storage),'Different storage libraries');
   files.set('bridge.js',storage);
   const {scos}=JSON.parse(runtimeFile(prefix+'lxp-contract.json'));
   for(const course of catalog[area].flatMap(m=>m.courses)){
     assert.match(course.id,/^sco-[a-f0-9]{32}$/);
     const dir=prefix+'scos/'+course.id+'/';
     const lang=scos.find(sco=>sco.id===course.id).source.language;
     assert.match(lang,/^[a-z]{2}(?:-[A-Z]{2})?$/);
     const entries=JSON.parse(runtimeFile(dir+'course/'+lang+'/contentObjects.json'));
     const pics=entries.filter(e=>e._parentId==='course').map(e=>e._graphic?.src)
       .filter(src=>src && /^course\/[a-z]{2}\/images\/[\w.-]+\.(?:png|webp|jpe?g)$/i.test(src));
     if(pics.length)menus[course.id]=[...new Set(pics)].slice(0,4);
   }
 }
 const ui=buildSync({...esm,stdin:{resolveDir:path.resolve('source'),contents:
   "export {connect} from './mount.js'; export const assets="+JSON.stringify({
      layout:files.get('layout.html').toString(),style:files.get('layout.css').toString(),
      manifest:JSON.parse(files.get('manifest.json')),menus})+";"}});
 files.set('ui.js',ui.outputFiles[0].contents);
}

// Start fresh metadata reads while the browser parses the page. Only known,
// public, relative paths are requested ahead of validation.
function prepare(config){
 const asResult = promise=>promise.then(value=>({value}),error=>({error}));
 const get=path=>asResult(fetch(path,{cache:'no-cache'}));
 const capabilities=get('adapt-multi-framework-capabilities.json');
 const catalogue=get('lxp-contract.json');
 const scripts=new Map();
 function library(name){
   if(!scripts.has(name))scripts.set(name,new Promise((resolve,reject)=>{
     const script=document.createElement('script');
     script.src='libraries/'+name+'.js';
     script.onload=resolve;
     script.onerror=()=>{scripts.delete(name);reject(new Error(name+' konnte nicht geladen werden.'))};
     document.head.append(script);
   }));
   return scripts.get(name);
 }
 const unpack=async promise=>{const r=await promise;if(r.error)throw r.error;return r.value};
 const settings=asResult(config);
 return {
   config:()=>unpack(settings),library,
   capabilities:()=>unpack(capabilities),
   contract:path=>path==='lxp-contract.json'?unpack(catalogue):fetch(path,{cache:'no-cache'}),
   async fallback(){
     await Promise.all(['chart.min','handlebars.min','react.min','jspdf.umd.min'].map(library));
     await library('react-dom.min');
   }
 };
}
export function entry(current, prefix, version, startup) {
 const base=(prefix?'../':'./')+version+'/';
 const player=base+(prefix?'ailit':'digcomp')+'.js';
 const ui=base+'ui.js';
 const boot=[
   '<!-- LXP-fast:start -->','<style>html.lxp-starting body>header{display:none!important}html.lxp-starting body{background:white}html.lxp-starting body::before{content:"";position:fixed;inset:3.5rem 0 auto;height:.16rem;background:#177047;z-index:1020}</style>',
   '<script>',"document.documentElement.classList.add('lxp-starting');",startup,
   'window.lxpReady=('+prepare.toString()+')(readLearningConfig());','</script>',
   '<link rel="modulepreload" href="'+player+'">',
   '<link rel="modulepreload" href="'+ui+'">',
   '<script defer src="'+base+'bridge.js"></script>',
   '<link rel="preload" as="image" href="'+base+(prefix?'ki.webp':'digital.webp')+'">',
   '<link rel="preload" as="image" fetchpriority="low" href="'+base+'wald.jpeg">',
   '<link rel="stylesheet" href="'+base+(prefix?'ailit':'digcomp')+'.css">',
   '<!-- LXP-fast:end -->'
 ].join('\n');
 const init=[
   '/* Lernansicht:start */',
   'const runtime=await import("'+player+'");',
   'const path=runtime.safeRelativePath(data.MULTI_FRAMEWORK_CONTRACT);',
   'const capabilityResponse=await lxpReady.capabilities();',
   'if(!capabilityResponse.ok)throw new Error("Geprüfte Multi-Framework-Wrapperfähigkeit fehlt.");',
   'runtime.validateCapabilities(await capabilityResponse.json());',
   'const response=await lxpReady.contract(path);',
   'if(!response.ok)throw new Error("Multi-Framework-Produktvertrag konnte nicht geladen werden. Kein Legacy-Fallback.");',
   'const contract=await response.json();',
   'let Player=runtime.Player;',
   'if(data.WEB_FRAMEWORK_LINK){',
   '  try {const {connect,assets}=await import("'+ui+'");Player=await connect(Player,contract,runtime,assets)}',
   '  catch(error){console.error("Standardansicht wird verwendet:",error)}',
   '}',
   'if(Player===runtime.Player)await lxpReady.fallback();',
   'window.App=new Player(contract);',
   '/* Lernansicht:end */'
 ].join('\n\t\t\t\t\t');
 const source=current
   .replace(/<!-- LXP-fast:start -->[\s\S]*?<!-- LXP-fast:end -->\s*/,'')
   .replace(/<!-- External styles -->[\s\S]*?(?=<\/head>)/,()=>boot+'\n\t<!-- External styles -->\n')

   .replace(/\/\* LXP-config:start \*\/[\s\S]*?\/\* LXP-config:end \*\//,"window.fetch('config.json')")
   .replace(/window\.fetch\('config\.json(?:\?[^']*)?'(?:, *\{cache: 'no-cache'\})?\)/,'/* LXP-config:start */window.lxpReady.config()/* LXP-config:end */')
   .replace(/(?:const \{ safeRelativePath, validateCapabilities \} =|\/\* Lernansicht:start \*\/)[\s\S]*?(?=\s+window\.App\.init\(\);)/,()=>init)
   .replace(/(document.body.style.overflow = 'auto';\s*\}\))(?:\.finally\(\(\)=>document.documentElement.classList.remove\('lxp-starting'\)\))?;/,"$1.finally(()=>document.documentElement.classList.remove('lxp-starting'));")
   .replace(/(?:await lxpReady\.fallback\(\);\s*)?const \{ default: App \}/,'await lxpReady.fallback();\n\t\t\t\tconst { default: App }');
 for(const key of ['/* LXP-config:start */','/* Lernansicht:start */','<!-- LXP-fast:start -->','window.App=new Player(contract);','const { default: App }'])assert.equal(source.split(key).length,2,key);
 assert(!source.includes('libraries/SCORM_API_wrapper.js') && source.includes("remove('lxp-starting')"));
 return source;
}
