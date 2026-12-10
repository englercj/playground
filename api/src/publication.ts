import {digest} from './accounting.js';
import {getSnapshot,listPublic,type Db} from './queries.js';
import type {Store} from './storage.js';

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
    return {published:true,etag};
  } catch {
    await store.delete('snapshots',key).catch(()=>{});
    await store.purge(url).catch(()=>{});
    return {published:false,etag:null};
  }
}
export async function publishFeed(db:Db,store:Store,origin:string) {
  const key='feeds/v1/discover.json', url=origin+'/api/v2/playgrounds';
  try { return await publish(store,key,url,await listPublic(db)); }
  catch {
    await store.delete('snapshots',key).catch(()=>{});
    await store.purge(url).catch(()=>{});
    return {published:false,etag:null};
  }
}
export async function publishChange(db:Db,store:Store,origin:string,slug:string,gallery:boolean) {
  const encoded=encodeURIComponent(slug), key='snapshots/v1/'+encoded+'.json', url=origin+'/api/v2/playgrounds/'+encoded;
  let snapshot=null, published=false, etag:string|null=null;
  try {
    snapshot=await getSnapshot(db,slug);
    ({etag,published}=await publish(store,key,url,snapshot));
  } catch {
    await store.delete('snapshots',key).catch(()=>{});
    await store.purge(url).catch(()=>{});
  }
  const feedPublished=gallery ? (await publishFeed(db,store,origin)).published : true;
  return {slug,snapshot,published,etag,feedPublished};
}
