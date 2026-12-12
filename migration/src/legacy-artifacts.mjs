import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import cdn from '../legacy-cdn.json' with {type:'json'};

const version = /^v?\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/;
const origin='https://d157l7jdn8e5sf.cloudfront.net';
const limit=25*1024*1024;
const hash = value => createHash('sha256').update(value).digest('hex');

export function officialUrl(selector) {
  if (selector==='release' || version.test(selector)) return origin+'/'+selector+'/pixi.js';
  if (typeof selector !== 'string' || !/^https:\/\/(?:pixijs\.download|d157l7jdn8e5sf\.cloudfront\.net)\/(?:release|v?\d+\.\d+\.\d+(?:[-+][\w.+-]+)?)\/pixi(?:\.min)?\.js$/.test(selector)) return null;
  return selector;
}
async function bytesFromOfficial(url) {
  if (officialUrl(url)!==url) throw Error('Unsupported artifact URL');
  const r=await fetch(url,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(30_000)});
  if (!r.ok) throw Error('upstream HTTP '+r.status);
  const chunks=[]; let size=0;
  for await (const part of r.body) {
    size+=part.byteLength;
    if(size>limit) throw Error('exceeds 25 MiB');
    chunks.push(part);
  }
  const bytes=Buffer.concat(chunks);
  if (!/\bPixi(?:JS|\.js)\b/i.test(bytes.subarray(0,1800).toString()) ||
      !/MIT License/i.test(bytes.subarray(0,1800).toString())) throw Error('missing expected Pixi MIT header');
  return bytes;
}

async function parallel(items,work) {
  const todo=[...items];
  await Promise.all(Array.from({length:6},async()=>{
    while(todo.length) await work(todo.shift());
  }));
}
async function capture(inventory,output) {
  const archive=JSON.parse(await readFile(inventory,'utf8'));
  // Only official public library URLs cross the network. Project contents and custom URLs stay local.
  const urls=[...new Set(archive.selectors.map(({selector})=>officialUrl(selector)).filter(Boolean))].sort();
  const entries=[], failures=[];
  await mkdir(output,{recursive:true});
  let previous=[];
  try { previous=JSON.parse(await readFile(join(output,'pins.json'),'utf8')); }
  catch(error) { if(error.code!=='ENOENT') throw error; }
  await parallel(urls,async url=>{
    try {
      const cached=previous.find(p=>p.url===url && p.url===p.pinned);
      if(cached && /^[0-9a-f]{64}$/.test(cached.sha256)) {
        const bytes=await readFile(join(output,cached.sha256+'.js')).catch(()=>null);
        if(bytes && bytes.length===cached.bytes && hash(bytes)===cached.sha256) {entries.push(cached);return;}
      }
      const bytes=await bytesFromOfficial(url);
      const sha256=hash(bytes);
      let pinned=url;
      if(url.includes('/release/')) {
        const v=bytes.subarray(0,1800).toString().match(/\b(v\d+\.\d+\.\d+(?:[-+][\w.+-]+)?)/)?.[1];
        if(!v) throw Error('floating release version unresolved');
        pinned=url.replace('/release/','/'+v+'/');
        if(hash(await bytesFromOfficial(pinned))!==sha256) throw Error('floating release differs from tagged bytes');
      }
      await writeFile(join(output,sha256+'.js'),bytes);
      entries.push({url,pinned,sha256,bytes:bytes.length});
    } catch(error) { failures.push({url,reason:error.message}); }
  });
  entries.sort((a,b)=>a.url.localeCompare(b.url,'en'));
  failures.sort((a,b)=>a.url.localeCompare(b.url,'en'));
  const unique=[...new Map(entries.map(e=>[e.sha256,e])).values()];
  await writeFile(join(output,'pins.json'),JSON.stringify(entries,null,2)+'\n');
  await writeFile(join(output,'unavailable.json'),JSON.stringify(failures,null,2)+'\n');
  console.log(JSON.stringify({requested:urls.length,resolved:entries.length,unavailable:failures.length,
    unique:unique.length,bytes:unique.reduce((sum,e)=>sum+e.bytes,0),largest:Math.max(...unique.map(e=>e.bytes))}));
}

export async function provision(output,cache) {
  const pins=JSON.parse(await readFile(new URL('../legacy-pins.json',import.meta.url),'utf8'));
  const declarations=JSON.parse(await readFile(new URL('../legacy-types.json',import.meta.url),'utf8'));
  await mkdir(output,{recursive:true});
  const unique=[...new Map(pins.map(p=>[p.sha256,p])).values()];
  const mirrors=unique.filter(p=>!Object.hasOwn(cdn,p.sha256));
  await parallel([...mirrors,...declarations],async pin=>{
    const file=pin.sha256+(pin.path?'.d.ts':'.js');
    if(!/^[a-f0-9]{64}$/.test(pin.sha256) || (pin.path ?
      !/^client\/definitions\/v(?:4\.\d+\.\d+|5\.0\.[0-4])\/pixi(?:\.js)?\.d\.ts$/.test(pin.path) :
      officialUrl(pin.pinned)!==pin.pinned)) throw Error('Invalid release pin');
    for (const dir of [output,cache].filter(Boolean)) {
      try {
        const bytes=await readFile(join(dir,file));
        if(bytes.length!==pin.bytes || hash(bytes)!==pin.sha256) throw Error('Cached runtime digest mismatch');
        if(dir!==output) await copyFile(join(dir,file),join(output,file));
        return;
      } catch (error) { if(error.code!=='ENOENT') throw error; }
    }
    let bytes;
    if(pin.path) {
      const url='https://raw.githubusercontent.com/englercj/playground/fda63c9a6c9441d8fe8f1b405b1f39814c769d38/'+pin.path;
      const res=await fetch(url,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(30_000)});
      if(!res.ok) throw Error('Cannot read pinned historical declarations');
      bytes=Buffer.from(await res.arrayBuffer());
    } else bytes=await bytesFromOfficial(pin.pinned);
    if(bytes.length!==pin.bytes || hash(bytes)!==pin.sha256) throw Error('Upstream runtime differs from pin '+pin.pinned);
    await writeFile(join(output,file),bytes);
  });
  await copyFile(new URL('../DefinitelyTyped-LICENSE.txt',import.meta.url),join(output,'DefinitelyTyped-LICENSE.txt'));
  await copyFile(new URL('../../LICENSE',import.meta.url),join(output,'Playground-LICENSE.txt'));
  await copyFile(new URL('../PixiJS-LICENSE.txt',import.meta.url),join(output,'PixiJS-LICENSE.txt'));
  console.log('Verified '+mirrors.length+' historical runtime mirrors and '+declarations.length+' declaration files.');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [op,input,output]=process.argv.slice(2);
  if(op==='capture' && input && output) await capture(input,output);
  else if(op==='provision' && input) await provision(input,output);
  else throw Error('Expected capture <inventory.json> <cache> or provision <assets-folder> [cache]');
}
