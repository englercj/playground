import { randomUUID, createHash } from 'node:crypto';
import { open, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { S3Client, GetObjectCommand, PutObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { dbBytes } from '../../api/dist/accounting.js';
import { snapshotColumns, summaryJoins, listPublic } from '../../api/dist/queries.js';
import { FileStore, required } from '../../api/dist/storage.js';
import { batches, classicDocument, digest, isoUtc, relations } from './source.mjs';
import { planMigration } from './decisions.mjs';

function check(condition, detail) {
  if (!condition) throw new Error(detail);
}
async function* retained(source,decisions) {
  for await(const batch of batches(source)){
    const rows=batch.filter(row=>decisions[row.id].action==='import');
    if(rows.length)yield rows;
  }
}
async function importRows(db, source, links, decisions) {
  const names = new Map(links.tags.map(t => [t.id,t.name]));
  for (const {id,name} of links.tags) {
    await db.query(`with saved as (
      insert into tag(name) values ($2) on conflict(name) do update set name=excluded.name returning id)
      insert into legacy_tag(mysql_id,tag_id) select $1,id from saved`, [id,name]);
  }
  for await (const batch of retained(source,decisions)) {
    const imported = batch.map(row => {
      const tagIds = [...new Set((links.joins.get(row.id) ?? []).map(j => j.tagId).filter(id => names.has(id)))];
      const document = classicDocument(row, links.scripts.get(row.id) ?? [],decisions[row.id]);
      return {
        id:randomUUID(), mysql_id:row.id, slug:row.slug, title:row.name, description:row.description,
        visibility:row.isPublic === 1 ? 'public' : 'unlisted', document, tag_ids:tagIds,
        created_at:isoUtc(row.createdAt), updated_at:isoUtc(row.updatedAt),
        db_bytes:dbBytes(document,row.name,row.description,[]),
        raw_digest:row.rawDigest, source_digest:row.utf8Digest,
      };
    });
    // The current document, source hashes and tag edges commit together for this primary-key batch.
    await db.query(`
      with incoming as materialized (select * from jsonb_to_recordset($1) as i(
        id uuid, mysql_id bigint, slug text, title text, description text, visibility text, document jsonb,
        tag_ids bigint[], created_at timestamptz, updated_at timestamptz, db_bytes bigint,
        raw_digest text, source_digest text)),
      saved as (insert into playground(id,slug,title,description,visibility,document,created_at,updated_at,db_bytes)
        select id,slug,title,description,visibility,document,created_at,updated_at,db_bytes from incoming returning id),
      mapped as (insert into legacy_import(mysql_id,playground_id,raw_digest,source_digest)
        select i.mysql_id,i.id,i.raw_digest,i.source_digest from incoming i join saved using(id))
      insert into playground_tag(playground_id,tag_id)
        select distinct i.id,t.tag_id from incoming i join saved using(id)
        cross join lateral unnest(i.tag_ids) as incoming_tag(mysql_id)
        join legacy_tag t on t.mysql_id=incoming_tag.mysql_id`, [JSON.stringify(imported)]);
  }
}

function objectDigest(value) {
  return digest(JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map(k => [k,item[k]])) : item));
}

async function publication(mode, reportDir) {
  if (mode === 'rehearse') {
    const folder = join(reportDir,'objects');
    const store = new FileStore(folder);
    return {
      put: (key, bytes) => store.put('snapshots',key,bytes,'application/json'),
      read: key => store.get('snapshots',key),
      count: async () => (await readdir(join(folder,'snapshots','snapshots','v1')).catch(e=>{if(e.code==='ENOENT')return [];throw e;})).length,
    };
  }
  // The first cutover publishes into an empty namespace before public DNS or writes.
  const Bucket = required('SNAPSHOT_BUCKET');
  const client = new S3Client({region:required('AWS_REGION'),endpoint:required('AWS_ENDPOINT_URL_S3'),forcePathStyle:true,
    credentials:{accessKeyId:required('AWS_ACCESS_KEY_ID'),secretAccessKey:required('AWS_SECRET_ACCESS_KEY')}});
  for (const Prefix of ['snapshots/v1/', 'feeds/v1/']) {
    const page = await client.send(new ListObjectsV2Command({Bucket, Prefix, MaxKeys:1}));
    check(!page.Contents?.length, 'Cutover requires empty snapshot and feed prefixes');
  }
  return {
    put: (Key,Body) => client.send(new PutObjectCommand({Bucket,Key,Body,ContentType:'application/json',Metadata:{sha256:digest(Body)}})),
    async read(Key) {
      const res = await client.send(new GetObjectCommand({Bucket, Key}));
      return Buffer.from(await res.Body.transformToByteArray());
    },
    async count() {
      let ContinuationToken, count = 0;
      do {
        const page = await client.send(new ListObjectsV2Command({Bucket,Prefix:'snapshots/v1/',ContinuationToken}));
        count += page.Contents?.length || 0;
        ContinuationToken = page.NextContinuationToken;
      } while (ContinuationToken);
      return count;
    },
  };
}

function comparable(row, tagNames, scripts, selector) {
  return [
    row.slug,row.name,row.description,row.isPublic===1?'public':'unlisted',isoUtc(row.createdAt),isoUtc(row.updatedAt),
    row.utf8Digest,selector,row.autoUpdate===1,tagNames,
    scripts.map(({id,url},ordinal) => [id,url,ordinal]),
  ];
}
function fromSnapshot(s,archivedTags) {
  const d=s.document;
  return [s.slug,s.title,s.description,s.visibility,
    s.createdAt===null?null:new Date(s.createdAt).toISOString(),
    s.updatedAt===null?null:new Date(s.updatedAt).toISOString(),
    digest(d.files['demo.js']),d.runtime.selector,d.settings.live,[...archivedTags].sort(),
    d.packages.map(p => [p.sourceId,p.url,p.ordinal])];
}

export async function transfer(source, db, inventory, reportDir, mode, cacheFile) {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now()-started);
  const timings = {};
  const counts = inventory.counts;
  const links = await relations(source);
  const objects = await publication(mode, reportDir);
  const available = await db.query('select pg_try_advisory_lock(623924012) locked');
  check(available.rows[0].locked, 'Another import is running');
  const empty = await db.query(`select not exists(select 1 from playground) and not exists(select 1 from account)
    and not exists(select 1 from tag) and not exists(select 1 from asset) empty`);
  check(empty.rows[0].empty,'Migration requires an empty target');
  check(inventory.stats.exactSlugCollisions===0, 'Exact source slug collision');
  check(inventory.unroutableSlugs.length===0 && inventory.incompatibleSources.length===0 &&
    inventory.missingTimestamps.length===0,'Unrepresentable v1 field. Inspect source IDs in the restricted inventory.');
  const {rows:decisions,stats}=await planMigration(source,links,reportDir,cacheFile);
  check(stats.source===counts.playgrounds,'Incomplete decision table');
  await importRows(db,source,links,decisions);
  timings.importMs=elapsed();
  const {rows:[totals]}=await db.query(`select count(*)::int projects,
    count(*) filter(where p.visibility='public')::int public,count(*) filter(where p.visibility='unlisted')::int unlisted,
    count(*) filter(where p.owner_id is not null)::int owned,
    count(*) filter(where l.playground_id is null)::int unmapped
    from playground p left join legacy_import l on l.playground_id=p.id`);
  check(totals.projects+stats.skipped===counts.playgrounds && totals.public+stats.skippedPublic===inventory.stats.publicCount &&
    totals.unlisted+stats.skipped-stats.skippedPublic===inventory.stats.unlistedCount && !totals.owned && !totals.unmapped,'Target count or visibility mismatch');
  const {rows:targetMapping}=await db.query('select l.mysql_id,t.name from legacy_tag l join tag t on t.id=l.tag_id order by l.mysql_id');
  check(targetMapping.length===links.tags.length && links.tags.every((t,i) =>
    t.id===Number(targetMapping[i].mysql_id) && t.name===targetMapping[i].name), 'Tag mapping mismatch');
  const tagNames=new Map(links.tags.map(t=>[t.id,t.name]));
  const publicIds=new Set();
  const targetIds = new Set((await db.query('select mysql_id from legacy_import')).rows.map(r=>Number(r.mysql_id)));
  const sourceSetHash=createHash('sha256'), targetSetHash=createHash('sha256'), rawSetHash=createHash('sha256');
  const records = await open(join(reportDir,'reconciliation.ndjson'),'wx',0o600);
  let verified=0,scriptRows=0,objectBytes=0;
  const runtimeClasses={cdnExact:0,cdnChanged:0,cdnUnavailable:0,unresolvedRelative:0,externalHttps:0,mixedContent:0};
  try {
    for await (const batch of retained(source,decisions)) {
      const {rows}=await db.query(`select l.mysql_id,l.raw_digest,l.source_digest,
        ARRAY(SELECT t.name FROM playground_tag pt JOIN tag t ON t.id=pt.tag_id WHERE pt.playground_id=p.id) AS archived_tags,
        ${snapshotColumns}
        from legacy_import l join playground p on p.id=l.playground_id ${summaryJoins}
        where l.mysql_id=any($1::bigint[]) order by l.mysql_id`,[batch.map(r=>r.id)]);
      check(rows.length===batch.length,'Missing import at source batch ' + batch[0].id);
      const proofs=[];
      for (let offset=0;offset<batch.length;offset+=8) {
        const group=await Promise.all(batch.slice(offset,offset+8).map(async (row,k) => {
          const {mysql_id,raw_digest,source_digest,archived_tags,...s}=rows[offset+k];
          const scripts=links.scripts.get(row.id)??[];
          const names=[...new Set((links.joins.get(row.id)??[]).map(j=>tagNames.get(j.tagId)).filter(n=>n!==undefined))].sort();
          check(Number(mysql_id)===row.id && targetIds.delete(row.id),'Source identity mismatch at ID '+row.id);
          check(raw_digest===row.rawDigest && source_digest===row.utf8Digest,'Source ledger mismatch at ID '+row.id);
          const decision=decisions[row.id];
          const expectedDocument=classicDocument(row,scripts,decision);
          const {playback,...runtime}=decision.audit;
          runtimeClasses[playback]++;
          check(s.owner===null && objectDigest(s.document)===objectDigest(expectedDocument),'Source document mismatch at ID '+row.id);
          const expected=digest(JSON.stringify(comparable(row,names,scripts,decision.target)));
          check(expected===digest(JSON.stringify(fromSnapshot(s,archived_tags))), 'Metadata mismatch at source ID '+row.id);
          const key='snapshots/v1/'+encodeURIComponent(s.slug)+'.json';
          const bytes=Buffer.from(JSON.stringify(s));
          await objects.put(key,bytes);
          const stored=await objects.read(key);
          check(bytes.equals(stored), 'Object readback mismatch at source ID '+row.id);
          const target=digest(JSON.stringify(fromSnapshot(JSON.parse(stored),archived_tags)));
          check(target===expected, 'Publication mismatch at source ID '+row.id);
          if (row.isPublic===1) publicIds.add(s.id);
          scriptRows+=scripts.length;
          objectBytes+=stored.length;
          return {id:row.id,selector:decision.selector,target:decision.target,playback,...(runtime.original?{runtime}:{}),raw:row.rawDigest,utf8:row.utf8Digest,targetUtf8:digest(s.document.files['demo.js']),
            sourceRecord:expected,targetRecord:target,snapshot:digest(stored)};
        }));
        proofs.push(...group);
      }
      for (const proof of proofs) {
        sourceSetHash.update(proof.id+' '+proof.utf8+'\n');
        targetSetHash.update(proof.id+' '+proof.targetUtf8+'\n');
        rawSetHash.update(proof.id+' '+proof.raw+'\n');
      }
      await records.writeFile(proofs.map(p=>JSON.stringify(p)+'\n').join(''));
      verified+=proofs.length;
    }
  } finally { await records.close(); }
  check(!targetIds.size && verified+stats.skipped===counts.playgrounds,'Unmatched source or target IDs');
  check(scriptRows+stats.skippedScripts+inventory.orphanScripts.length===counts.external_js,'External script count mismatch');
  check(await objects.count()===verified,'Published object count mismatch');
  timings.reconcileAndPublishMs=elapsed()-timings.importMs;
  const feed=await listPublic(db);
  const feedBytes=Buffer.from(JSON.stringify(feed));
  await objects.put('feeds/v1/discover.json',feedBytes);
  check((await objects.read('feeds/v1/discover.json')).equals(feedBytes),'Feed object mismatch');
  let page=feed, pages=0;
  for (;;) {
    for (const item of page.items) check(publicIds.delete(item.id),'Unlisted, duplicate or unknown project in discovery');
    pages++;
    if (!page.nextCursor) break;
    page=await listPublic(db,{cursor:page.nextCursor});
  }
  check(publicIds.size===0 && feed.total===totals.public, 'Discovery omitted public rows');
  const {rows:storage}=await db.query(`select relname,pg_relation_size(relid)::float8 heap_bytes,
    pg_indexes_size(relid)::float8 index_bytes,pg_total_relation_size(relid)::float8 total_bytes
    from pg_stat_user_tables order by relname`);
  const {rows:[version]}=await db.query('select version() as version,pg_database_size(current_database())::float8 as database_bytes');
  const {rows:schema}=await db.query('select name,digest from schema_migration order by name');
  const sourceSetSha256=sourceSetHash.digest('hex'), targetSetSha256=targetSetHash.digest('hex');
  check(sourceSetSha256===targetSetSha256,'Aggregate UTF-8 digest differs');
  return {mode,verified,decisions:stats,scriptRows,pages,totals,runtimeClasses,rawSetSha256:rawSetHash.digest('hex'),sourceSetSha256,targetSetSha256,
    snapshotBytes:objectBytes,feedBytes:feedBytes.length,feedSha256:digest(feedBytes),schema,storage,version,timings,elapsedMs:elapsed()};
}
