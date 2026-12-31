import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

// DigComp's archived illustrations include very large originals. Serve small
// static menu renditions only, without modifying, cropping or upscaling them.
export function courseCards({catalog,base,assets,files,inputs,sha}){
  const copy=JSON.parse(fs.readFileSync('beschreibungen.json','utf8'));
  const directory='preview-cache';
  fs.mkdirSync(directory,{recursive:true});
  function summary(source,entry) {
    assert.equal(source?.title, entry.title, 'Review description: '+entry.title);
    assert(source.description?.trim() && !/[<>{}]/.test(source.description));
    entry.menuSummary=source.description;
  }
  for(const course of catalog.digcomp.flatMap(m=>m.courses)){
    const info=copy[course.id];
    summary(info,course);
    const dir='scos/'+course.id+'/';
    const items=JSON.parse(fs.readFileSync(path.join(base,dir,'course/en/contentObjects.json'),'utf8'));
    for(const page of course.pages){
      summary(info.pages[page.id],page);
      const graphic=items.find(obj=>obj._id===page.id)?._graphic;
      if(!graphic?.src) continue;
      assert.match(graphic.src,/^course\/en\/assets\/[\w.-]+\.(?:png|jpe?g|gif|webp)$/i);
      const name=dir+graphic.src;
      const src=[base,assets].map(root=>path.join(root,name)).find(p=>fs.existsSync(p));
      assert(src,'Missing cover '+name);
      const digest=inputs[name]=sha(fs.readFileSync(src));
      const key='cover-'+digest.slice(0,20)+'.webp';
      const cached=path.join(directory,key);
      if(!fs.existsSync(cached)){
        const webp=execFileSync('ffmpeg',['-v','error','-i',src,'-frames:v','1','-vf',
          "scale='min(iw,768)':'min(ih,420)':force_original_aspect_ratio=decrease",
          '-c:v','libwebp','-quality','86','-f','webp','pipe:1']);
        fs.writeFileSync(cached,webp);
      }
      files.set(key,fs.readFileSync(cached));
      page.preview=key;
    }
  }
}
