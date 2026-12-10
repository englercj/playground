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
