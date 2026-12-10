type Resolved={url:string;typesUrl?:string;declarations?:string};
const known=new Map<string,Resolved>();
export function moduleInfo(url:string){return known.get(url);}
export async function resolveNpm(urls:string[],signal:AbortSignal):Promise<Resolved[]>{
  const pending=urls.filter(url=>!known.has(url));
  if(pending.length)await new Promise<void>((resolve,reject)=>{
    signal.throwIfAborted();
    const frame=document.createElement('iframe'),runId=crypto.randomUUID(),channel=new MessageChannel();
    frame.hidden=true;frame.setAttribute('sandbox','allow-scripts');frame.setAttribute('credentialless','');frame.title='Resolve npm package';
    frame.referrerPolicy='no-referrer';frame.src='/preview.html';
    const finish=(failure?:Error)=>{
      clearTimeout(timer);channel.port1.close();frame.remove();signal.removeEventListener('abort',abort);
      if(failure)reject(failure);else resolve();
    };
    const abort=()=>finish(Error('Cancelled.'));
    const timer=setTimeout(()=>finish(Error('Package resolution timed out.')),15000);
    signal.addEventListener('abort',abort,{once:true});
    channel.port1.onmessage=({data})=>{
      if(data?.id!==runId)return;
      if(data.type==='connected'){channel.port1.postMessage({id:runId,type:'resolve-npm',urls:pending});return;}
      if(data.type!=='resolution')return;
      if(data.error){finish(Error(String(data.error).slice(0,400)));return;}
      if(!Array.isArray(data.results)||data.results.length!==pending.length){finish(Error('Incomplete package resolution.'));return;}
      for(const entry of data.results){
        if(!pending.includes(entry?.url)) {finish(Error('Unexpected package resolution.'));return;}
        const info:Resolved={url:entry.url};
        if(typeof entry.typesUrl==='string' && new URL(entry.typesUrl).origin==='https://esm.sh') info.typesUrl=entry.typesUrl;
        if(typeof entry.declarations==='string'&&entry.declarations.length<=262144)info.declarations=entry.declarations;
        known.set(entry.url,info);
      }
      finish();
    };
    frame.onload=()=>frame.contentWindow?.postMessage({type:'connect',id:runId},'*',[channel.port2]);document.body.append(frame);
  });
  return urls.map(url=>known.get(url)!);
}
