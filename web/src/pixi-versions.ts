import {cdnRuntimeUrl,supportedPixiVersion,type CdnRuntime} from '@pixi-playground/shared';
import {packBytes} from './preview';

const metadata='https://data.jsdelivr.com/v1/package/npm/pixi.js';
async function read(url:string,signal:AbortSignal){
    const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if(!response.ok)throw Error('PixiJS release metadata unavailable ('+response.status+').');
    return response.json();
}
export async function pixiVersions(signal:AbortSignal):Promise<string[]>{
    const {versions}=await read(metadata,signal);
    return versions.filter((v:unknown)=>typeof v==='string'&&supportedPixiVersion(v));
}
export async function pinPixi(version:string,mode:'classic'|'module',signal:AbortSignal):Promise<CdnRuntime>{
    if(!supportedPixiVersion(version))throw Error('Choose a published PixiJS version.');
    const {files}=await read(metadata+'@'+version+'/flat',signal) as {files:{name:string;hash:string}[]};
    for(const ext of mode==='module'?['mjs','js']:['js']){
        for(const dir of ['dist','dist/browser','bin']){
            for(const basename of ['pixi.min','pixi']){
                const file=files.find(f=>f.name==='/'+dir+'/'+basename+'.'+ext);
                if(!file)continue;
                const digest=Array.from(atob(file.hash),c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
                if(!/^[a-f0-9]{64}$/.test(digest))throw Error('Invalid PixiJS release digest.');
                const runtime:CdnRuntime={kind:'cdn',version,file:file.name,digest};
                await packBytes(cdnRuntimeUrl(runtime),digest);
                return runtime;
            }
        }
    }
    throw Error('This release does not publish a standalone browser build.');
}
