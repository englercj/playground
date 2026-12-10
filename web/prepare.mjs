import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
import {access,copyFile,cp,mkdir,readFile,readdir,unlink,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {packRoot,pixiPack} from '@pixi-playground/shared';

const require=createRequire(import.meta.url);
const root=fileURLToPath(new URL('public',import.meta.url));
let pkgDir=dirname(require.resolve('pixi.js'));
while(true) {
  try{await access(join(pkgDir,'dist','pixi.min.mjs'));break;} catch {
    const parent=dirname(pkgDir);if(parent===pkgDir) throw Error('Cannot locate Pixi distribution.');pkgDir=parent;
  }
}
const pack=join(root,packRoot.slice(1));
await mkdir(pack,{recursive:true});
const artifacts={};
for(const [source,dest,digest] of [['pixi.min.mjs','pixi.mjs',pixiPack.digest],['pixi.js.d.ts','pixi.d.ts',pixiPack.typesDigest]]) {
  const bytes=await readFile(join(pkgDir,'dist',source));
  if(createHash('sha256').update(bytes).digest('hex')!==digest) throw Error('Pack integrity mismatch: '+source);
  await copyFile(join(pkgDir,'dist',source),join(pack,dest));
  artifacts[dest]={sha256:digest,bytes:bytes.length,url:packRoot+dest};
}
await copyFile(join(pkgDir,'LICENSE'),join(pack,'LICENSE'));
const notices=new Map();
async function collectLicenses(directory){
  const manifest=JSON.parse(await readFile(join(directory,'package.json'),'utf8'));
  const name=manifest.name+'@'+manifest.version;
  if(notices.has(name))return;
  const files=(await readdir(directory)).filter(n=>/^(?:licen[sc]e|notice|copyright)(?:$|[. -])/i.test(n)).sort();
  const licenses=await Promise.all(files.map(n=>readFile(join(directory,n),'utf8')));
  notices.set(name,licenses.join('\n\n')||String(manifest.license??'See upstream license'));
  const localRequire=createRequire(join(directory,'package.json'));
  for(const dependency of Object.keys(manifest.dependencies??{})){
    const directories=localRequire.resolve.paths(dependency)??[];
    let found;
    for(const search of directories){
      const child=join(search,dependency);
      try{await access(join(child,'package.json'));found=child;break;}catch{}
    }
    if(!found)throw Error('Missing locked pack dependency: '+dependency);
    await collectLicenses(found);
  }
}
await collectLicenses(pkgDir);
await writeFile(join(pack,'NOTICES.txt'),[...notices].sort(([a],[b])=>a.localeCompare(b,'en')).map(([name,license])=>name+'\n\n'+license.trim()+'\n').join('\n'));
await writeFile(join(pack,'catalog.json'),JSON.stringify({name:pixiPack.name,version:pixiPack.version,artifacts},null,2)+'\n');
await mkdir(join(root,'runner'),{recursive:true});
for(const file of await readdir(join(root,'runner'))){
  if(/^bootstrap-[a-f0-9]{20}\.js$/.test(file))await unlink(join(root,'runner',file));
}
await cp(new URL('../runner/dist',import.meta.url),root,{recursive:true});
