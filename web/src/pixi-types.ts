import {pixiPack,supportedPixiVersion,type ProjectDocument} from '@pixi-playground/shared';
import {packBytes} from './preview';

type FileInfo={name:string;size:number;hash:string};
type Declarations=Map<string,string>;
const cdn='https://cdn.jsdelivr.net/';
const decoder=new TextDecoder('utf-8',{fatal:true});
const index='pixi.js/index.d.ts';
const bundled=(text:string):Declarations=>new Map([[index,text]]);
const options=(signal:AbortSignal)=>({credentials:'omit',referrerPolicy:'no-referrer',signal} as const);

async function parallel<T>(items:T[],work:(item:T)=>Promise<void>){
    const queue=items.values();
    await Promise.all(Array.from({length:Math.min(6,items.length)},async()=>{
        for(const item of queue)await work(item);
    }));
}

async function filesFor(pin:string,signal:AbortSignal):Promise<FileInfo[]>{
    const res=await fetch('https://data.jsdelivr.com/v1/package/npm/'+pin+'/flat',options(signal));
    if(!res.ok)throw Error('Missing type metadata for '+pin);
    const {files}=await res.json() as {files:FileInfo[]};
    return files.filter(f=>/^\/(?:[\w.-]+\/)*[\w.-]+\.d\.ts$/.test(f.name)&&!f.name.includes('..'));
}
function digest(file:FileInfo){
    return Array.from(atob(file.hash),c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
}

// Some releases ship hundreds of interdependent declaration files. Preserve their
// paths for TypeScript, batching the reads and verifying each file individually.
async function readPackage(name:string,version:string,files:FileInfo[],signal:AbortSignal){
    const pin='npm/'+name+'@'+version;
    const results:Declarations=new Map();
    const groups:FileInfo[][]=[];
    for(const file of files){
        if(!groups.length||groups.at(-1)!.length===12)groups.push([]);
        groups.at(-1)!.push(file);
    }
    const load=async(group:FileInfo[])=>{
        signal.throwIfAborted();
        const single=async(file:FileInfo)=>{
            const bytes=await packBytes(cdn+pin+file.name,digest(file));
            results.set(name+file.name,decoder.decode(bytes));
        };
        if(group.length===1){await single(group[0]);return;}
        try{
            const url=cdn+'combine/'+group.map(file=>pin+file.name).join(',');
            const res=await fetch(url,options(signal));
            if(!res.ok)throw Error('Batch unavailable');
            const bytes=await res.arrayBuffer();
            let offset=0;
            for(const file of group){
                const part=bytes.slice(offset,offset+file.size);
                const hash=await crypto.subtle.digest('SHA-256',part);
                if(btoa(String.fromCharCode(...new Uint8Array(hash)))!==file.hash)throw Error('Batch mismatch');
                results.set(name+file.name,decoder.decode(part));
                offset+=file.size+2; // jsDelivr separates files with two line feeds.
            }
        }catch{
            signal.throwIfAborted();
            for(const file of group)if(!results.has(name+file.name))await single(file);
        }
    };
    if(name==='pixi.js')await parallel(groups,load);
    else for(const group of groups)await load(group);
    if(!results.has(name+'/index.d.ts')&&results.has(name+'/lib/index.d.ts')){
        results.set(name+'/index.d.ts',"export * from './lib/index';");
    }
    return results;
}

async function releaseTypes(version:string,signal:AbortSignal):Promise<Declarations>{
    if(version===pixiPack.version){
        return bundled(decoder.decode(await packBytes(cdn+'npm/pixi.js@'+version+'/dist/pixi.js.d.ts',pixiPack.typesDigest)));
    }
    // v4 has no npm declarations of its own. Use the final v4 DefinitelyTyped definitions.
    const name=version.startsWith('4.')?'@types/pixi.js@4.8.9':'pixi.js@'+version;
    const files=await filesFor(name,signal);
    const single=files.find(f=>f.name==='/dist/pixi.js.d.ts'||f.name==='/pixi.js.d.ts'||
        (version.startsWith('4.')&&f.name==='/index.d.ts'));
    if(single)return bundled(decoder.decode(await packBytes(cdn+'npm/'+name+single.name,digest(single))));
    const types=await readPackage('pixi.js',version,files,signal);
    if(!types.has(index))throw Error('No declarations published for '+version);
    // v6 and v7 re-export separately published @pixi packages at the same version.
    if(/^[67]\./.test(version)){
        const seen=new Set<string>();
        let sources=types;
        while(sources.size){
            // @pixi/colord is a separately versioned third-party dependency.
            const names=new Set<string>();
            for(const text of sources.values()){
                for(const [,dep] of text.matchAll(/['"](@pixi\/[a-z0-9-]+)['"]/g)){
                    if(dep!=='@pixi/colord'&&!seen.has(dep)){names.add(dep);seen.add(dep);}
                }
            }
            if(seen.size>80)throw Error('Unexpected PixiJS dependency count');
            sources=new Map();
            await parallel([...names],async dep=>{
                const manifest=await filesFor(dep+'@'+version,signal);
                for(const [path,text] of await readPackage(dep,version,manifest,signal)){
                    sources.set(path,text);types.set(path,text);
                }
            });
        }
    }
    return types;
}

export async function pixiTypes(runtime:ProjectDocument['runtime'],signal:AbortSignal):Promise<Declarations>{
    if(runtime.kind!=='classic')return releaseTypes(runtime.version,signal);
    const legacy=runtime.declarations;
    if(legacy&&legacy.url==='/legacy/pixi/'+legacy.sha256+'.d.ts'){
        return bundled(decoder.decode(await packBytes(legacy.url,legacy.sha256)));
    }
    const tagged=runtime.artifact&&typeof runtime.resolvedFrom==='string'?runtime.resolvedFrom.match(/\/v([^/]+)\/pixi(?:\.min)?\.js$/)?.[1]:null;
    const version=tagged??runtime.selector.replace(/^v/,'');
    if(supportedPixiVersion(version))return releaseTypes(version,signal);
    return new Map();
}
