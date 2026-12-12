import {digest} from './accounting.js';
import {getSnapshot,listPublic,type Db} from './queries.js';
import {discard,type Store} from './storage.js';

async function discardPublication(store:Store,key:string,url:string) {
  return {published:false,etag:null,cleanup:await discard(store,'snapshots',key,url)};
}

async function publish(store:Store,key:string,url:string,value:unknown) {
  try {
    let etag=null;
    if (value===null) await store.delete('snapshots',key);
    else {
      const bytes=Buffer.from(JSON.stringify(value));
      etag='"'+digest(bytes)+'"';
      await store.put('snapshots',key,bytes,'application/json');
    }
    await store.purge(url);
    return {published:true,etag,cleanup:null};
  } catch {
    return discardPublication(store,key,url);
  }
}
export async function publishFeed(db:Db,store:Store,origin:string) {
  const key='feeds/v1/discover.json', url=origin+'/api/v2/playgrounds';
  try { return await publish(store,key,url,await listPublic(db)); }
  catch {
    return discardPublication(store,key,url);
  }
}
export async function publishChange(db:Db,store:Store,origin:string,slug:string,gallery:boolean) {
  const encoded=encodeURIComponent(slug), key='snapshots/v1/'+encoded+'.json', url=origin+'/api/v2/playgrounds/'+encoded;
  let snapshot=null, snapshotResult;
  try {
    snapshot=await getSnapshot(db,slug);
    snapshotResult=await publish(store,key,url,snapshot);
  } catch {
    snapshotResult=await discardPublication(store,key,url);
  }
  const feed=gallery ? await publishFeed(db,store,origin) : null;
  return {slug,snapshot,published:snapshotResult.published,etag:snapshotResult.etag,feedPublished:feed?.published??true,
    snapshotCleanup:snapshotResult.cleanup,feedCleanup:feed?.cleanup??null};
}

// A byline change updates cached copies without reordering the gallery or editing the documents.
export async function publishBylines(db:Db,store:Store,origin:string,accountId:string) {
  const {rows}=await db.query<{slug:string,visibility:string}>(`SELECT slug,visibility FROM playground
    WHERE owner_id=$1 AND deleted_at IS NULL AND moderation_state='active'`,[accountId]);
  let published=true;
  for(let i=0;i<rows.length;i+=20){
    const urls:string[]=[];
    const batch=rows.slice(i,i+20);
    for(let j=0;j<batch.length;j+=4){
      await Promise.all(batch.slice(j,j+4).map(async({slug})=>{
        const encoded=encodeURIComponent(slug);
        try {
          const snapshot=await getSnapshot(db,slug);
          if(!snapshot)return;
          await store.put('snapshots','snapshots/v1/'+encoded+'.json',Buffer.from(JSON.stringify(snapshot)),'application/json');
          urls.push(origin+'/api/v2/playgrounds/'+encoded);
        } catch { published=false; }
      }));
    }
    if(!urls.length)continue;
    try {
      if(store.purgeMany)await store.purgeMany(urls);
      else await Promise.all(urls.map(url=>store.purge(url)));
    } catch { published=false; }
  }
  const feedPublished=!rows.some(row=>row.visibility==='public')||(await publishFeed(db,store,origin)).published;
  return {published,feedPublished};
}
