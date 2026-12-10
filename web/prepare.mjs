import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
import {access,copyFile,cp,mkdir,readFile} from 'node:fs/promises';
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
for(const [source,dest,digest] of [['pixi.min.mjs','pixi.mjs',pixiPack.digest],['pixi.js.d.ts','pixi.d.ts',pixiPack.typesDigest]]) {
  const bytes=await readFile(join(pkgDir,'dist',source));
  if(createHash('sha256').update(bytes).digest('hex')!==digest) throw Error('Pack integrity mismatch: '+source);
  await copyFile(join(pkgDir,'dist',source),join(pack,dest));
}
await copyFile(join(pkgDir,'LICENSE'),join(pack,'LICENSE'));
await copyFile(new URL('../docs/planning/brand/pixel-bunny.png',import.meta.url),join(root,'pixel-bunny.png'));
await cp(new URL('../runner/dist',import.meta.url),root,{recursive:true});
