import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {cp,mkdir,readdir,unlink} from 'node:fs/promises';

const root=fileURLToPath(new URL('public',import.meta.url));
// Retire only the files emitted by previous builds on existing checkouts.
for(const file of ['pixi.mjs','pixi.d.ts','LICENSE','NOTICES.txt','catalog.json']){
  await unlink(join(root,'packs/pixi.js/8.23.0',file)).catch(error=>{if(error.code!=='ENOENT')throw error;});
}
await mkdir(join(root,'runner'),{recursive:true});
for(const file of await readdir(join(root,'runner'))){
  if(/^bootstrap-[a-f0-9]{20}\.js$/.test(file))await unlink(join(root,'runner',file));
}
await cp(new URL('../runner/dist',import.meta.url),root,{recursive:true});
