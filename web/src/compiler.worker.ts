import * as esbuild from 'esbuild-wasm';
import wasmURL from 'esbuild-wasm/esbuild.wasm?url';
import type {ProjectDocument} from '@pixi-playground/shared';
const ready=esbuild.initialize({wasmURL,worker:false});
let project:ProjectDocument, context:esbuild.BuildContext|undefined, key='';
let latest:{generation:number;document:ProjectDocument}|undefined;
let running=false;
function resolveFile(path:string) {
  const segments:string[]=[];
  for(const part of path.split('/')) {
    if(!part || part==='.') continue;
    if(part==='..') {if(!segments.length)return;segments.pop();} else segments.push(part);
  }
  const base=segments.join('/');
  return [base,...['.ts','.js','.json','.css','/index.ts','/index.js'].map(ext=>base+ext)].find(name=>Object.hasOwn(project.files,name));
}
async function build() {
  running=true;
  while(latest) {
    const next=latest;latest=undefined;
    project=next.document;
    try {
      await ready;
      const lock=JSON.stringify([project.entry,project.packages,project.runtime]);
      if(lock!==key || !context) {
        await context?.dispose();context=undefined;key=lock;
        const externals=new Set(['pixi.js',...project.packages.flatMap(dep=>'name' in dep?[dep.name]:[])]);
        context=await esbuild.context({
          entryPoints:[project.entry],bundle:true,write:false,format:'esm',target:'es2022',platform:'browser',
          outfile:'playground.js',sourcemap:'external',sourcesContent:false,logLevel:'silent',
          plugins:[{name:'project',setup(build){
            build.onResolve({filter:/.*/},args=>{
              if(externals.has(args.path)) return {path:args.path,external:true};
              const dir=args.importer.slice(0,args.importer.lastIndexOf('/')+1);
              const path=args.kind==='entry-point'?project.entry:args.path.startsWith('.')?resolveFile(dir+args.path):undefined;
              if(!path) return {errors:[{text:'Unresolved import '+JSON.stringify(args.path)}]};
              return {path,namespace:'project'};
            });
            build.onLoad({filter:/.*/,namespace:'project'},args=>({
              contents:project.files[args.path],loader:args.path.split('.').at(-1) as esbuild.Loader,resolveDir:'/'
            }));
          }}]
        });
      }
      const {outputFiles}=await context.rebuild();
      const find=(suffix:string)=>outputFiles?.find(file=>file.path.endsWith(suffix))?.text??'';
      self.postMessage({generation:next.generation,code:find('.js'),css:find('.css'),map:find('.js.map')});
    } catch(error) {
      const details=(error as esbuild.BuildFailure)?.errors?.[0];
      const where=details?.location??details?.notes.find(note=>note.location)?.location;
      self.postMessage({generation:next.generation,error:details?.text??String(error),file:where?.file?.replace(/^project:/,''),line:where?.line});
    }
  }
  running=false;
}
self.onmessage=event=>{latest=event.data;if(!running) void build();};
