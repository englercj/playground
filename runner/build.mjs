import {build} from 'esbuild';
import {mkdir,readdir,unlink,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root=new URL('./dist/',import.meta.url);
await mkdir(new URL('runner/',root),{recursive:true});
for(const file of await readdir(new URL('runner/',root))){
  if(/^bootstrap-[a-f0-9]{20}\.js$/.test(file))await unlink(new URL('runner/'+file,root));
}
const bundle=async(name,define={})=> (await build({entryPoints:[fileURLToPath(new URL('./src/'+name+'.ts',import.meta.url))],bundle:true,format:'iife',minify:true,write:false,target:'es2022',legalComments:'inline',define})).outputFiles[0].text;
const bootstrap=await bundle('bootstrap');
const html=(script)=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pixi preview</title><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}canvas{display:block}</style></head><body>'+script+'</body></html>';
const offline=await bundle('offline',{OFFLINE_DOCUMENT:JSON.stringify(html('<script>'+bootstrap.replaceAll('</script','<\\/script')+'</script>'))});
const bytes=Buffer.from(bootstrap+'\n'+offline);
const filename='bootstrap-'+createHash('sha256').update(bytes).digest('hex').slice(0,20)+'.js';
await writeFile(new URL('runner/'+filename,root),bytes);
await writeFile(new URL('preview.html',root),html('<script src="/runner/'+filename+'"></script>'));
