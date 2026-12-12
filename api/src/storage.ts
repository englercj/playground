import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { resolve, dirname, sep } from 'node:path';
import { digest } from './accounting.js';

export type Bucket = 'snapshots' | 'media';
export interface Store {
  put(bucket:Bucket,key:string,bytes:Uint8Array,mime:string):Promise<void>;
  delete(bucket:Bucket,key:string):Promise<void>;
  purge(url:string):Promise<void>;
  purgeMany?(urls:string[]):Promise<void>;
}
export async function discard(store:Store,bucket:Bucket,key:string,url:string) {
  // Attempt the global purge even if the origin delete fails.
  const originDeleted=await store.delete(bucket,key).then(()=>true,()=>false);
  const cachePurged=await store.purge(url).then(()=>true,()=>false);
  return {originDeleted,cachePurged};
}
export class FileStore implements Store {
  constructor(readonly root:string) {}
  private path(bucket:Bucket,key:string) {
    const dir=resolve(this.root,bucket);
    // NTFS folds case by default. Hash each case-sensitive object's leaf name while keeping the prefix inspectable.
    const match=/^(snapshots\/v1\/|v1\/)([^/]+)$/.exec(key);
    const diskKey=match ? match[1]+digest(match[2]) : key;
    const path=resolve(dir,diskKey);
    if (!path.startsWith(dir+sep)) throw Error('Invalid object key');
    return path;
  }
  async put(bucket:Bucket,key:string,bytes:Uint8Array,_mime:string) {
    const path=this.path(bucket,key);
    await mkdir(dirname(path),{recursive:true});
    const temporary=path+'.'+randomUUID();
    try { await writeFile(temporary,bytes); await rename(temporary,path); }
    finally { await rm(temporary,{force:true}); }
  }
  async delete(bucket:Bucket,key:string) { await rm(this.path(bucket,key),{force:true}); }
  get(bucket:Bucket,key:string) { return readFile(this.path(bucket,key)); }
  async purge(_url:string) {} // The disk adapter has no CDN.
}
export function required(name:string) {
  const value=process.env[name];
  if (!value) throw new Error('Missing environment variable '+name);
  return value;
}
export function deployedStore():Store {
  const client=new S3Client({region:required('AWS_REGION'),endpoint:required('AWS_ENDPOINT_URL_S3'),forcePathStyle:true,
    credentials:{accessKeyId:required('AWS_ACCESS_KEY_ID'),secretAccessKey:required('AWS_SECRET_ACCESS_KEY')}});
  const buckets={snapshots:required('SNAPSHOT_BUCKET'),media:required('MEDIA_BUCKET')};
  const zone=required('CF_ZONE_ID'), token=required('CF_PURGE_TOKEN');
  return {
    async put(bucket,key,bytes,mime) {
      await client.send(new PutObjectCommand({Bucket:buckets[bucket],Key:key,Body:bytes,ContentType:mime,
        Metadata:bucket==='snapshots'?{sha256:digest(bytes)}:undefined}));
    },
    async delete(bucket,key) {
      await client.send(new DeleteObjectCommand({Bucket:buckets[bucket],Key:key}));
    },
    async purge(url) { await this.purgeMany!([url]); },
    async purgeMany(urls) {
      const res=await fetch('https://api.cloudflare.com/client/v4/zones/'+encodeURIComponent(zone)+'/purge_cache',{
        method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},
        body:JSON.stringify({files:urls}),signal:AbortSignal.timeout(8000)});
      if (!res.ok || !(await res.json() as {success?:boolean}).success) throw Error('Purge failed');
    }
  };
}
