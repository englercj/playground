import {randomUUID} from 'node:crypto';
import {extname} from 'node:path';
import {PNG} from 'pngjs';
import {digest,HttpError,invalid} from './accounting.js';
import type {Db} from './queries.js';
import {discard,type Store} from './storage.js';

export async function readBounded(req:Request,max:number) {
  if (Number(req.headers.get('content-length'))>max) throw new HttpError(413,'size','Request exceeds the size limit');
  const reader=req.body?.getReader();
  const parts:Uint8Array[]=[];
  let total=0;
  if (reader) {
    try {
      for (;;) {
        const {done,value}=await reader.read();
        if (done) break;
        total+=value.byteLength;
        if (total>max) { await reader.cancel(); throw new HttpError(413,'size','Request exceeds the size limit'); }
        parts.push(value);
      }
    } finally { reader.releaseLock(); }
  }
  return Buffer.concat(parts,total);
}
const mimeTypes:Record<string,string>={'.json':'application/json','.png':'image/png','.webp':'image/webp','.jpeg':'image/jpeg','.jpg':'image/jpeg'};
export function uploadedType(path:string) {
  const extension=extname(path).toLowerCase(), mime=mimeTypes[extension];
  if (!mime) invalid('Choose a PNG, JPEG, WebP or JSON file');
  return {extension,mime};
}
export interface StoredMedia {id:string,url:string,mime:string,digest:string,size:number,key:string}
export function makeMedia(bytes:Uint8Array,extension:string,mime:string,origin:string):StoredMedia {
  const id=randomUUID(), key='v1/'+id+extension;
  return {id,key,url:origin+'/'+key,mime,digest:digest(bytes),size:bytes.byteLength};
}
export async function insertMedia(db:Db,media:StoredMedia) {
  await db.query('INSERT INTO asset(id,object_key,url,digest,mime,size_bytes) VALUES ($1,$2,$3,$4,$5,$6)',
    [media.id,media.key,media.url,media.digest,media.mime,media.size]);
}
export function stillBytes(data:unknown):Buffer|null {
  if (typeof data!=='string' || data.length>1800000 || !data.startsWith('data:image/png;base64,')) return null;
  try {
    const buffer=Buffer.from(data.slice('data:image/png;base64,'.length),'base64');
    if (buffer.length<33 || !buffer.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) return null;
    if (buffer.readUInt32BE(8)!==13 || buffer.toString('ascii',12,16)!=='IHDR' ||
      buffer.readUInt32BE(16)!==640 || buffer.readUInt32BE(20)!==360 ||
      buffer[24]!==8 || ![2,6].includes(buffer[25]) || buffer[26]!==0 || buffer[27]!==0 || buffer[28]!==0) return null;
    // Canvas stills are non-interlaced RGB/RGBA. Keep the decoder's output bound tied to this single header.
    let offset=33;
    while (offset<buffer.length) {
      if (offset+12>buffer.length || buffer.toString('ascii',offset+4,offset+8)==='IHDR') return null;
      offset+=12+buffer.readUInt32BE(offset);
    }
    if (offset!==buffer.length) return null;
    const decoded=PNG.sync.read(buffer,{checkCRC:true});
    if (decoded.width!==640 || decoded.height!==360) return null;
    return PNG.sync.write(decoded,{colorType:6});
  } catch { return null; }
}
export async function removeMedia(store:Store,items:{key:string,url:string}[]) {
  const pending:{url:string,originDeleted:boolean,cachePurged:boolean}[]=[];
  for (const item of items) {
    const result=await discard(store,'media',item.key,item.url);
    if (!result.originDeleted || !result.cachePurged) pending.push({url:item.url,...result});
  }
  return pending;
}
