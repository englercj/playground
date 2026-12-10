import {build} from 'esbuild';
import {mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const root=new URL('./dist/',import.meta.url);
await mkdir(new URL('runner/',root),{recursive:true});
const result=await build({entryPoints:[new URL('./src/bootstrap.ts',import.meta.url).pathname.replace(/^\/([A-Z]:)/i,'$1')],bundle:true,format:'iife',minify:true,write:false,target:'es2022',legalComments:'inline'});
const bytes=result.outputFiles[0].contents;
const filename='bootstrap-'+createHash('sha256').update(bytes).digest('hex').slice(0,20)+'.js';
await writeFile(new URL('runner/'+filename,root),bytes);
await writeFile(new URL('preview.html',root),'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pixi preview</title><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}canvas{display:block}</style></head><body><script src="/runner/'+filename+'"></script></body></html>');
