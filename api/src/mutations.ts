import {randomBytes} from 'node:crypto';
import type pg from 'pg';
import {validateDocument,validatePath,validateTitle,type ProjectDocument} from '@pixi-playground/shared';
import type {Identity} from './auth.js';
import {dbBytes,forbidden,HttpError,invalid,missing,sourceBytes,type Limits} from './accounting.js';
import {insertMedia,makeMedia,readBounded,removeMedia,stillBytes,uploadedType,type StoredMedia} from './media.js';
import {accountUsage,type Db} from './queries.js';
import {publishBylines,publishChange} from './publication.js';
import type {Store} from './storage.js';

export type Action = 'create'|'replace'|'delete'|'claim'|'fork'|'upload'|'detach'|'visibility'|'title';
export interface Context {
  pool:pg.Pool,store:Store,appOrigin:string,mediaOrigin:string,limits:Limits;
  publicWritesEnabled?:boolean; approvedSmokeSubject?:string;
}
export async function account(db:Db,user:Identity) {
  // Seed from GitHub once. The conflict update locks the account during mutations.
  const {rows:[result]}=await db.query(`INSERT INTO account(auth_subject,display_name) VALUES ($1,$2)
    ON CONFLICT(auth_subject) DO UPDATE SET display_name=account.display_name
    RETURNING id,display_name AS "displayName"`,[user.subject,user.displayName]);
  return result as {id:string,displayName:string};
}
export async function renameAccount(ctx:Context,identity:Identity,req:Request){
  const {displayName}=await jsonBody(req);
  if(typeof displayName!=='string'||!displayName.trim()||[...displayName.trim()].length>120||
      /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(displayName))invalid('Enter a display name between 1 and 120 characters.');
  const db=await ctx.pool.connect();
  let user;
  try {
    await db.query('BEGIN');
    user=await account(db,identity);
    await chargeSave(db,user.id,ctx.limits.savesPerHour);
    user.displayName=displayName.trim();
    await db.query('UPDATE account SET display_name=$2 WHERE id=$1',[user.id,user.displayName]);
    await db.query('COMMIT');
  } catch(error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
  return {account:user,...await publishBylines(ctx.pool,ctx.store,ctx.appOrigin,user.id)};
}
function validated<T>(fn:()=>T):T {
  try { return fn(); } catch(error) { return invalid(error instanceof Error ? error.message : 'Invalid value'); }
}
async function jsonBody(req:Request) {
  if (!req.headers.get('content-type')?.split(';')[0].trim().match(/^application\/json$/i)) invalid('Expected JSON body');
  const bytes=await readBounded(req,8*1024**2);
  return validated(()=>{
    const body:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    if (!body || typeof body!=='object' || Array.isArray(body)) throw Error('Expected an object');
    return body as Record<string,unknown>;
  });
}
async function chargeSave(db:Db,id:string,limit:number) {
  await db.query("DELETE FROM cloud_save WHERE account_id=$1 AND saved_at<=now()-interval '1 hour'",[id]);
  const {rows:[rate]}=await db.query("SELECT count(*)::int AS n,ceil(extract(epoch FROM min(saved_at)+interval '1 hour'-now()))::int AS wait FROM cloud_save WHERE account_id=$1",[id]);
  if (rate.n>=limit) throw new HttpError(429,'saves','Hourly save limit reached',Math.max(1,rate.wait));
  await db.query('INSERT INTO cloud_save(account_id) VALUES ($1)',[id]);
}
type Source = {id:string,slug:string,owner_id:string|null,visibility:string,title:string|null,description:string|null,
  document:ProjectDocument, tags:string[],db_bytes:string,upload_bytes:string,still_asset_id:string|null,imported:boolean};
async function lockedSource(db:Db,slug:string) {
  const {rows:[source]}=await db.query<Source>(`SELECT p.*,ARRAY(SELECT t.name FROM tag t JOIN playground_tag pt ON pt.tag_id=t.id
    WHERE pt.playground_id=p.id ORDER BY t.name) AS tags,
    EXISTS(SELECT 1 FROM legacy_import l WHERE l.playground_id=p.id) AS imported FROM playground p
    WHERE p.slug=$1 AND p.deleted_at IS NULL AND p.moderation_state='active' FOR UPDATE`,[slug]);
  if (!source) missing();
  return source;
}
async function lockAssets(db:Db,source:Source|null) {
  if (!source) return [];
  const {rows}=await db.query<StoredMedia>(`SELECT id,url,mime,digest,size_bytes::int AS size,object_key AS key FROM asset
    WHERE id IN (SELECT asset_id FROM playground_asset WHERE playground_id=$1) OR id=$2 ORDER BY id FOR UPDATE`,[source.id,source.still_asset_id]);
  return rows;
}
async function replaceTags(db:Db,id:string,tags:string[]) {
  await db.query('DELETE FROM playground_tag WHERE playground_id=$1',[id]);
  if (!tags.length) return;
  await db.query('INSERT INTO tag(name) SELECT unnest($1::text[]) ORDER BY 1 ON CONFLICT(name) DO NOTHING',[tags]);
  await db.query('INSERT INTO playground_tag(playground_id,tag_id) SELECT $1,id FROM tag WHERE name=ANY($2::text[])',[id,tags]);
}
async function reclaim(db:Db,assets:StoredMedia[]) {
  if (!assets.length) return [];
  const {rows}=await db.query(`DELETE FROM asset a WHERE a.id=ANY($1::uuid[])
    AND NOT EXISTS(SELECT 1 FROM playground_asset pa WHERE pa.asset_id=a.id)
    AND NOT EXISTS(SELECT 1 FROM playground p WHERE p.still_asset_id=a.id)
    RETURNING a.object_key AS key,a.url`,[assets.map(a=>a.id)]);
  return rows as {key:string,url:string}[];
}
function checkCapacity(usage:Awaited<ReturnType<typeof accountUsage>>,limits:Limits,newSlot:boolean,byteDelta:number) {
  if (usage.projects+Number(newSlot)>limits.projects) throw new HttpError(429,'projects','Delete a playground to free a project slot');
  if (usage.dbBytes+usage.uploadBytes+byteDelta>limits.bytes) throw new HttpError(429,'storage','Free account storage and try again');
}
function parseTags(value:unknown) {
  if (!Array.isArray(value) || value.length>32 || !value.every(t=>typeof t==='string' && t.trim() && [...t].length<=64))
    invalid('Use up to 32 tags of 64 characters each');
  return [...new Set(value.map((t:string)=>t.trim()))].sort();
}
export async function mutate(ctx:Context,identity:Identity,req:Request,action:Action,slug:string,attachmentId?:string,
  onPendingMedia?:(count:number)=>void) {
  const db=await ctx.pool.connect();
  const created:StoredMedia[]=[];
  let commitAttempted=false,removed:{key:string,url:string}[]=[], gallery=false;
  try {
    await db.query('BEGIN');
    const user=await account(db,identity); // UPSERT takes the account lock through commit.
    const source=action==='create'?null:await lockedSource(db,slug);
    const create=action==='create' || action==='fork';
    if (source && !['claim','fork'].includes(action) && source.owner_id!==user.id) forbidden();
    if (action==='claim' && source?.owner_id && source.owner_id!==user.id)
      throw new HttpError(409,'claimed','Already claimed. Refresh to see the owner or fork a copy.');
    if (action==='claim' && !source?.imported) invalid('Only imported playgrounds can be claimed');
    gallery=!!source && source.visibility==='public' && action!=='fork';
    const assets=await lockAssets(db,source);
    const usage=await accountUsage(db,user.id);
    if (action==='delete' && source) {
      await db.query('DELETE FROM playground_asset WHERE playground_id=$1',[source.id]);
      await replaceTags(db,source.id,[]);
      await db.query(`UPDATE playground SET owner_id=NULL,still_asset_id=NULL,title=NULL,description=NULL,
        document=NULL,db_bytes=0,upload_bytes=0,deleted_at=now(),updated_at=now() WHERE id=$1`,[source.id]);
    } else if (action==='claim' && source) {
      if (!source.owner_id) {
        checkCapacity(usage,ctx.limits,true,Number(source.db_bytes)+Number(source.upload_bytes));
        await db.query('UPDATE playground SET owner_id=$2,updated_at=now() WHERE id=$1 AND owner_id IS NULL',[source.id,user.id]);
      }
    } else {
      const full=create || action==='replace';
      const body:Record<string,unknown>=full || action==='title' || action==='visibility' ? await jsonBody(req) : {};
      if (full || action==='title') await chargeSave(db,user.id,ctx.limits.savesPerHour);
      if (action==='title' && body.title===undefined) invalid('Title required');
      if (action==='visibility' && body.visibility===undefined) invalid('Visibility required');
      let title=source ? source.title : 'Untitled playground';
      let description=source ? source.description : '';
      let tags=source?.tags??[],visibility=source?.visibility??'public';
      if ((full || action==='title') && body.title!==undefined && body.title!==title) title=validated(()=>validateTitle(body.title));
      if (full && body.description!==undefined && body.description!==description) {
        if (typeof body.description!=='string' || [...body.description].length>8192) invalid('Invalid description');
        description=body.description;
      }
      if (full && body.tags!==undefined) tags=parseTags(body.tags);
      if ((full || action==='visibility') && body.visibility!==undefined) {
        if (body.visibility!=='public' && body.visibility!=='unlisted') invalid('Invalid visibility');
        visibility=body.visibility;
      }
      const document=full ? validated(()=>validateDocument(body.document,{allowOversized:true})) : source!.document;
      const maxSource=Math.max(ctx.limits.sourceBytes,source ? sourceBytes(source.document) : 0);
      if (sourceBytes(document)>maxSource || Object.keys(document.files).length>ctx.limits.files) throw new HttpError(413,'source','Project source exceeds the size limit');
      const url=new URL(req.url);
      const allowed=new Map(assets.filter(a=>a.id!==source?.still_asset_id).map(a=>[a.id,a]));
      const pending=new Map<StoredMedia,Buffer>();
      if (action==='upload') {
        const path=validated(()=>validatePath(url.searchParams.get('path')));
        if (Object.hasOwn(document.assets,path) || Object.hasOwn(document.files,path)) throw new HttpError(409,'path','Path already exists');
        const {extension,mime}=uploadedType(path);
        const bytes=await readBounded(req,ctx.limits.uploadBytes);
        const media=makeMedia(bytes,extension,mime,ctx.mediaOrigin);
        allowed.set(media.id,media);
        pending.set(media,bytes);
        document.assets[path]={id:media.id,url:media.url,mime:media.mime,digest:media.digest};
        validated(()=>validateDocument(document,{allowOversized:true}));
      }
      if (action==='detach') {
        const path=url.searchParams.get('path');
        const entries=Object.entries(document.assets).filter(([p,a])=>a.id===attachmentId && (!path || path===p));
        if (!entries.length) missing();
        if (entries.length>1) invalid('Choose the attachment path to remove');
        delete document.assets[entries[0][0]];
      }
      const attachments:{path:string,id:string}[]=[];
      const sizes=new Map<string,number>();
      for (const [path,ref] of Object.entries(document.assets)) {
        if (!ref.id) continue;
        const item=allowed.get(ref.id);
        if (!item || item.url!==ref.url || item.mime!==ref.mime || item.digest!==ref.digest) invalid('Attachment is not part of this playground');
        attachments.push({path,id:item.id}); sizes.set(item.digest,item.size);
      }
      const dataBytes=dbBytes(document,title,description,tags), uploadBytes=[...sizes.values()].reduce((n,v)=>n+v,0);
      const oldBytes=create ? 0 : Number(source!.db_bytes)+Number(source!.upload_bytes);
      checkCapacity(usage,ctx.limits,create,dataBytes+uploadBytes-oldBytes);
      let stillId=source?.still_asset_id??null;
      if (full) {
        const bytes=stillBytes(body.still);
        stillId=null;
        if (bytes) {
          const still=makeMedia(bytes,'.png','image/png',ctx.mediaOrigin); pending.set(still,bytes); stillId=still.id;
        }
      }
      for (const [media,bytes] of pending) {
        created.push(media);
        await ctx.store.put('media',media.key,bytes,media.mime);
        await insertMedia(db,media);
      }
      let id=source?.id;
      if (create) {
        // ON CONFLICT preserves imported, case-sensitive slug reservations, including tombstones.
        for (let attempt=0;attempt<5;attempt++) {
          slug=randomBytes(9).toString('base64url');
          const {rows:[row]}=await db.query(`INSERT INTO playground
            (slug,owner_id,parent_playground_id,title,description,document,visibility,db_bytes,upload_bytes,still_asset_id)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(slug) DO NOTHING RETURNING id`,
            [slug,user.id,source?.id??null,title,description,document,visibility,dataBytes,uploadBytes,stillId]);
          if (row) { id=row.id; break; }
          id=undefined;
        }
        if (!id) throw Error('Slug allocation failed');
      } else {
        await db.query(`UPDATE playground SET title=$2,description=$3,document=$4,visibility=$5,db_bytes=$6,upload_bytes=$7,
          still_asset_id=$8,updated_at=now() WHERE id=$1`,[id,title,description,document,visibility,dataBytes,uploadBytes,stillId]);
        await db.query('DELETE FROM playground_asset WHERE playground_id=$1',[id]);
      }
      if (attachments.length) await db.query(`INSERT INTO playground_asset (playground_id,path,asset_id)
        SELECT $1, path, id FROM unnest($2::text[],$3::uuid[]) AS ref(path,id)`,
        [id,attachments.map(a=>a.path),attachments.map(a=>a.id)]);
      await replaceTags(db,id!,tags);
      gallery ||= visibility==='public';
    }
    removed=await reclaim(db,assets);
    commitAttempted=true;
    await db.query('COMMIT');
  } catch(error) {
    await db.query('ROLLBACK').catch(()=>{});
    if (!commitAttempted) {
      const pending=await removeMedia(ctx.store,created);
      onPendingMedia?.(pending.length);
    }
    throw error;
  } finally { db.release(); }
  const pendingMedia=await removeMedia(ctx.store,removed);
  onPendingMedia?.(pendingMedia.length);
  const result=await publishChange(ctx.pool,ctx.store,ctx.appOrigin,slug,gallery);
  return {...result,pendingMedia,...(action==='delete'?{deleted:true}:{})};
}
