import type pg from 'pg';
import { HttpError, missing } from './accounting.js';

export type Db = Pick<pg.PoolClient,'query'>;
export const active = "p.deleted_at IS NULL AND p.moderation_state='active'";
export const summaryColumns = `
  p.id, p.slug, p.title, p.description, p.visibility,
  CASE WHEN a.id IS NULL THEN NULL ELSE json_build_object('id',a.id,'displayName',a.display_name) END AS owner,
  to_char(p.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",
  to_char(p.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "updatedAt",
  s.url AS "stillUrl",
  ARRAY(SELECT t.name FROM playground_tag pt JOIN tag t ON t.id=pt.tag_id
    WHERE pt.playground_id=p.id ORDER BY t.name COLLATE "C") AS tags`;
export const snapshotColumns = summaryColumns+', p.document';
export const summaryJoins = 'LEFT JOIN account a ON a.id=p.owner_id LEFT JOIN asset s ON s.id=p.still_asset_id';
export async function getSnapshot(db:Db,slug:string) {
  const {rows} = await db.query(`SELECT ${snapshotColumns} FROM playground p ${summaryJoins} WHERE p.slug=$1 AND ${active}`,[slug]);
  return rows[0] ?? null;
}
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
function cursorValues(cursor?:string) {
  if (!cursor) return [null,null];
  try {
    const [time,id] = JSON.parse(Buffer.from(cursor,'base64url').toString());
    if (typeof id !== 'string' || !uuid.test(id) || typeof time !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(time) || Number.isNaN(Date.parse(time))) throw Error();
    return [time,id];
  } catch { throw new HttpError(422,'cursor','Invalid page cursor'); }
}
export async function listPublic(db:Db, options:{q?:string,tag?:string,creatorId?:string,cursor?:string} = {}) {
  const {q='',tag='',creatorId,cursor} = options;
  if (q.length>512 || tag.length>128) throw new HttpError(422,'filter','Filter too long');
  if (creatorId && !uuid.test(creatorId)) missing();
  const [time,id] = cursorValues(cursor);
  const term = '%'+q.replace(/[!%_]/g,m=>'!'+m)+'%';
  const {rows:[result]} = await db.query(`
    WITH matches AS MATERIALIZED (
      SELECT p.id,p.updated_at FROM playground p LEFT JOIN account a ON a.id=p.owner_id
      WHERE ${active} AND p.visibility='public' AND ($1::uuid IS NULL OR p.owner_id=$1)
        AND ($2='' OR EXISTS (SELECT 1 FROM playground_tag pt JOIN tag t ON t.id=pt.tag_id
          WHERE pt.playground_id=p.id AND t.name=$2))
        AND ($3='%%' OR p.title ILIKE $3 ESCAPE '!' OR p.description ILIKE $3 ESCAPE '!'
          OR a.display_name ILIKE $3 ESCAPE '!' OR EXISTS (SELECT 1 FROM playground_tag pt JOIN tag t ON t.id=pt.tag_id
          WHERE pt.playground_id=p.id AND t.name ILIKE $3 ESCAPE '!'))
    ), page AS (
      SELECT ${summaryColumns} FROM (SELECT id FROM matches
        WHERE $4::timestamptz IS NULL OR (updated_at,id)<($4::timestamptz,$5::uuid)
        ORDER BY updated_at DESC,id DESC LIMIT 25) m JOIN playground p ON p.id=m.id ${summaryJoins}
    )
    SELECT (SELECT count(*)::int FROM matches) AS total,
      COALESCE((SELECT json_agg(page ORDER BY "updatedAt" DESC,id DESC) FROM page),'[]') AS items,
      (SELECT json_build_object('id',id,'displayName',display_name) FROM account WHERE id=$1) AS creator`,
    [creatorId??null,tag,term,time,id]);
  if (creatorId && !result.creator) missing();
  const more = result.items.length>24;
  const items = result.items.slice(0,24);
  const last = items.at(-1);
  const nextCursor = more ? Buffer.from(JSON.stringify([last.updatedAt,last.id])).toString('base64url') : null;
  return {items,nextCursor,total:result.total,...(creatorId?{creator:result.creator}:{})};
}
export async function accountUsage(db:Db,accountId:string) {
  const {rows:[usage]}=await db.query(`SELECT count(*)::int AS projects,
    COALESCE(sum(p.db_bytes),0)::float8 AS "dbBytes",
    COALESCE(sum(p.upload_bytes),0)::float8 AS "uploadBytes" FROM playground p WHERE p.owner_id=$1 AND p.deleted_at IS NULL`,[accountId]);
  return usage as {projects:number,dbBytes:number,uploadBytes:number};
}
export async function library(db:Db,accountId:string) {
  const {rows}=await db.query(`SELECT ${summaryColumns} FROM playground p ${summaryJoins}
    WHERE p.owner_id=$1 AND ${active} ORDER BY p.updated_at DESC,p.id DESC`,[accountId]);
  return {items:rows,nextCursor:null,total:rows.length,usage:await accountUsage(db,accountId)};
}
export async function lineage(db:Db,slug:string) {
  const {rows:[node]}=await db.query(`SELECT id,parent_playground_id FROM playground p WHERE p.slug=$1 AND ${active}`,[slug]);
  if (!node) missing();
  const {rows:[parent]} = await db.query(`SELECT ${summaryColumns} FROM playground p ${summaryJoins}
    WHERE p.id=$1 AND ${active} AND p.visibility='public'`,[node.parent_playground_id]);
  const {rows:children}=await db.query(`SELECT ${summaryColumns} FROM playground p ${summaryJoins}
    WHERE p.parent_playground_id=$1 AND ${active} AND p.visibility='public' ORDER BY p.updated_at DESC,p.id DESC`,[node.id]);
  const {rowCount}=await db.query('SELECT 1 FROM playground WHERE id=$1 AND deleted_at IS NOT NULL',[node.parent_playground_id]);
  return {parent:parent??null,sourceUnavailable:!!rowCount,children};
}
