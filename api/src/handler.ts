import {randomUUID} from 'node:crypto';
import {HttpError,forbidden,missing} from './accounting.js';
import {identity,type Verifier} from './auth.js';
import {account,mutate,renameAccount,type Action,type Context} from './mutations.js';
import {getSnapshot,library,lineage,listPublic} from './queries.js';

function json(body:unknown,status=200,extra:Record<string,string>={}) {
  const bytes=Buffer.from(JSON.stringify(body));
  return new Response(bytes,{status,headers:{'cache-control':'no-store','content-type':'application/json',
    'content-length':String(bytes.byteLength),'x-content-type-options':'nosniff',...extra}});
}
const actions:Record<string,Action>={
  'POST /':'create','PUT /slug':'replace','DELETE /slug':'delete','PATCH /slug/title':'title','PATCH /slug/visibility':'visibility',
  'POST /slug/forks':'fork','POST /slug/claim':'claim','POST /slug/attachments':'upload','DELETE /slug/attachments/id':'detach'
};
function segments(input:string) {
  try {
    const parts=input.split('/').slice(1).map(decodeURIComponent);
    if (parts.some(p=>!p || /[\\/\u0000-\u001F]/.test(p) || p==='.' || p==='..' || p.length>512)) missing();
    return parts;
  } catch { return missing(); }
}
export function handler(ctx:Context,verify:Verifier,log?:(fields:Record<string,unknown>)=>void) {
  function checkWriteWindow(subject:string) {
    if (ctx.appOrigin==='https://www.pixiplayground.com' && !ctx.publicWritesEnabled && subject!==ctx.approvedSmokeSubject)
      throw new HttpError(503,'read_only','Cloud writes are paused for the release');
  }
  return async(request:Request)=>{
    const started=performance.now(),requestId=randomUUID();
    const url=new URL(request.url);
    let operation='route';
    let pendingMedia=0;
    let publication:Record<string,unknown>|undefined;
    const route=async()=>{
      if (request.method==='GET' && url.pathname==='/health') return json({ok:true});
      if (!/^\/(?:api\/)?v2\//.test(url.pathname)) missing();
      const [group,slug,sub,subId,...rest]=segments(url.pathname.replace(/^\/(?:api\/)?v2/,''));
      if (rest.length) missing();
      if (request.method==='GET') {
        if (group==='playgrounds' && !slug && url.search) {
          operation='search';
          return json(await listPublic(ctx.pool,Object.fromEntries(['cursor','q','tag'].map(k=>[k,url.searchParams.get(k)??undefined]))));
        }
        if (group==='creators' && slug && sub==='playgrounds' && !subId) {
          operation='creator';
          return json(await listPublic(ctx.pool,{creatorId:slug,cursor:url.searchParams.get('cursor')??undefined}));
        }
        if (group==='playgrounds' && slug && sub==='lineage' && !subId) {
          operation='lineage'; return json(await lineage(ctx.pool,slug));
        }
        if (group==='me' && slug==='playgrounds' && !subId) {
          operation=sub?'ownerRead':'library';
          const verified=await identity(request,verify);
          checkWriteWindow(verified.subject); // Account lookup creates the initial application profile.
          const user=await account(ctx.pool,verified);
          if (sub) {
            const snapshot=await getSnapshot(ctx.pool,sub);
            if (!snapshot) missing();
            if (snapshot.owner?.id!==user.id) forbidden();
            return json(snapshot);
          }
          const client=await ctx.pool.connect();
          try {
            await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            const list=await library(client,user.id);
            await client.query('COMMIT');
            return json({...list,account:user,limits:ctx.limits});
          } catch(error) { await client.query('ROLLBACK'); throw error; }
          finally { client.release(); }
        }
        // Exact-slug shared reads are storage-only and belong to the edge.
        missing();
      }
      const profile=group==='me'&&slug==='profile'&&!sub&&request.method==='PATCH';
      if (group!=='playgrounds'&&!profile) missing();
      const action=actions[request.method+' '+(!slug?'/':'/slug'+(sub?'/'+sub:'')+(subId?'/id':''))];
      if (!action&&!profile) missing();
      operation=profile?'renameAccount':action;
      const origin=request.headers.get('origin');
      if (origin && origin!==ctx.appOrigin) throw new HttpError(403,'origin','Origin is not allowed');
      const user=await identity(request,verify);
      checkWriteWindow(user.subject);
      if(profile)return json(await renameAccount(ctx,user,request));
      const result=await mutate(ctx,user,request,action,slug,subId,count=>{pendingMedia=count;});
      if (!result.published || !result.feedPublished)
        publication={published:result.published,feedPublished:result.feedPublished,snapshotCleanup:result.snapshotCleanup,feedCleanup:result.feedCleanup};
      return json(result,action==='create'||action==='fork'?201:200);
    };
    let response:Response;
    try { response=await route(); }
    catch(error) {
      if (error instanceof HttpError) response=json({code:error.code,error:error.message},error.status,error.retryAfter?{'retry-after':String(error.retryAfter)}:{});
      else if ((error as {code?:string})?.code==='22P05') response=json({code:'invalid',error:'Unsupported Unicode text'},422);
      else response=json({code:'unavailable',error:'Request could not be confirmed. Check My playgrounds and try again.'},503);
    }
    response.headers.set('x-request-id',requestId);
    log?.({operation,requestId,status:response.status,elapsedMs:Math.round(performance.now()-started),
      responseBytes:Number(response.headers.get('content-length')??0),releaseId:process.env.RELEASE_ID??'local',
      ...(pendingMedia?{pendingMedia}:{}),...(publication?{publication}:{})});
    return response;
  };
}
