import {execFileSync} from 'node:child_process';
import {mkdir,cp,writeFile,readdir} from 'node:fs/promises';
import {build} from 'esbuild';
import {fileDigests} from './digests.mjs';

const commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
if (execFileSync('git',['status','--porcelain','--untracked-files=normal'],{encoding:'utf8'}).trim()) throw new Error('Build from a clean checkout');
if ((await readdir('web/dist/legacy').catch(e=>{if(e.code==='ENOENT')return [];throw e;})).includes('pixi')) {
    throw Error('Historical Pixi files belong in the private comparison cache. Rebuild web before packaging.');
}
await mkdir('release'); // Never overlay an older candidate with stale files.
await cp('web/dist','release/web',{recursive:true});
await cp('api/dist','release/api/dist',{recursive:true});
await cp('migration/dist','release/migration/dist',{recursive:true});
await cp('migrations','release/migrations',{recursive:true});
await build({entryPoints:['api/dist/function.js'],outfile:'release/function/index.mjs',bundle:true,platform:'node',format:'esm',
    target:'node24',external:['pg-native'],banner:{js:"import { createRequire as _createRequire } from 'node:module'; const require = _createRequire(import.meta.url);"}});
await build({entryPoints:['edge/worker.mjs'],outfile:'release/edge/index.mjs',bundle:true,platform:'browser',format:'esm',target:'es2022'});
await build({entryPoints:['api/dist/fixtures.js'],outfile:'release/seed/fixtures.mjs',bundle:true,platform:'node',format:'esm',
    target:'node24',external:['pg-native'],banner:{js:"import { createRequire as _createRequire } from 'node:module'; const require = _createRequire(import.meta.url);"}});
const migrations=(await readdir('release/migrations')).filter(s=>s.endsWith('.sql')).sort();
const manifest={commit,migration:migrations.at(-1),sha256:await fileDigests('release')};
await writeFile('release/manifest.json',JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({commit,migration:manifest.migration,artifacts:Object.keys(manifest.sha256).length}));
