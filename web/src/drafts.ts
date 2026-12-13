import type {ProjectDocument} from '@pixi-playground/shared';
import type {Visibility} from './client';
export interface Draft {document:ProjectDocument;title:string;description:string;visibility:Visibility;active:string;line:number;dirty:boolean}
let connection:Promise<IDBDatabase>|undefined;
function database(){
  return connection??=new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open('pixi-playground-v2',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('drafts');
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
}
export async function loadDraft(key:string){
  const db=await database();
  return new Promise<Draft|undefined>((resolve,reject)=>{
    const req=db.transaction('drafts').objectStore('drafts').get(key);
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
}
// Compare and delete in one transaction so another tab's newer edits survive.
// Ignore file selection and cursor position when comparing the two drafts.
export async function discardDraft(key:string,current:Draft){
  const db=await database();
  const contents=(d:Draft)=>JSON.stringify([d.title,d.description,d.visibility,d.document]);
  return new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('drafts','readwrite');
    const store=tx.objectStore('drafts'),read=store.get(key);
    read.onsuccess=()=>{
      const stored:Draft|undefined=read.result;
      if(stored?.dirty&&contents(stored)!==contents(current)){
        reject(Error('Another tab has different local edits. Reload to review them before discarding.'));
        return;
      }
      store.delete(key);
    };
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error);
  });
}
export async function saveDraft(key:string,draft:Draft|null){
  const db=await database();
  return new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('drafts','readwrite');
    const store=tx.objectStore('drafts');if(draft)store.put(draft,key);else store.delete(key);
    tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
  });
}
