import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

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

async function verifyCdn() {
  const {default:cdn}=await import('../legacy-cdn.json',{with:{type:'json'}});
  const {default:changes}=await import('../legacy-changes.json',{with:{type:'json'}});
  const {isPixiCdnScript}=await import('@pixi-playground/shared');
  const paths=Object.entries(cdn);
  await parallel(paths,async ([original,path])=>{
    const url='https://cdn.jsdelivr.net/npm/pixi.js@'+path;
    if(!isPixiCdnScript(url))throw Error('Unexpected Pixi path '+path);
    const res=await fetch(url,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(30000)});
    if(!res.ok)throw Error(path+' returned '+res.status);
    if(hash(Buffer.from(await res.arrayBuffer()))!==(changes[original]?.sha256??original))throw Error('Digest mismatch for '+path);
  });
  console.log('Verified '+paths.length+' historical jsDelivr browser builds.');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [op,input,output]=process.argv.slice(2);
  if(op==='capture' && input && output) await capture(input,output);
  else if(op==='verify') await verifyCdn();
  else throw Error('Expected verify or capture <inventory.json> <cache>');
}
