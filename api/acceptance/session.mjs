import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {staging} from './provider.mjs';

// Reuse the shipped auth client's token handling inside the attended page. Only selected app responses cross into Node.
export async function signedRequests(page) {
  if(new URL(page.url()).origin!==staging.app) throw Error('Expected the staging app in the attended page');
  const result=await build({entryPoints:[fileURLToPath(new URL('../../web/src/client.ts',import.meta.url))],
    bundle:true,platform:'browser',write:false,format:'iife',globalName:'pixiAcceptanceClient'});
  const client=await page.evaluateHandle(result.outputFiles[0].text+'\npixiAcceptanceClient');
  return async(method,path,body)=>{
    const data=await client.evaluate(async(sdk,{method,path,body})=>{
      if(location.origin!=='https://staging.pixiplayground.com' || !path.startsWith('/') || path.startsWith('//'))throw Error('Invalid acceptance route');
      let payload=body;
      if(body?.testBytes) {
        const bytes=Uint8Array.from(atob(body.testBytes),x=>x.charCodeAt(0));
        payload=new Blob([bytes],{type:'application/octet-stream'});
      }
      try {
        const result=await sdk.api(path,method,payload,method==='GET');
        if(path==='/me/playgrounds')return {ok:true,data:{account:{id:result.account.id},usage:result.usage,limits:result.limits,
          total:result.total,returned:result.items.length}};
        return {ok:true,data:result};
      } catch(error){return {ok:false,status:error.status??0,code:error.code};}
    },{method,path,body});
    return data;
  };
}
