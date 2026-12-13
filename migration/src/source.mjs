import { createHash } from 'node:crypto';
import mysql from 'mysql2/promise';
import {officialUrl} from './official-url.mjs';
import pins from '../legacy-pins.json' with { type: 'json' };
import cdn from '../legacy-cdn.json' with {type:'json'};
import changes from '../legacy-changes.json' with {type:'json'};
const artifacts=new Map(pins.map(pin=>[pin.url,pin]));
// A floating URL may be the only recorded source for its pinned stable build.
for(const pin of pins)if(!artifacts.has(pin.pinned))artifacts.set(pin.pinned,pin);


export const digest = (value) => createHash('sha256').update(value).digest('hex');

export function localUrl(value, protocol) {
  const url = new URL(value);
  if (url.protocol !== protocol || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('Local rehearsal requires a loopback database.');
  }
  return url;
}

export async function openSource(uri) {
  const url = localUrl(uri, 'mysql:');
  const db = await mysql.createConnection({
    host: url.hostname, port: Number(url.port || 3306),
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)), dateStrings: true, charset: 'utf8mb4',
  });
  await db.query("SET time_zone = '+00:00'");
  await db.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
  return db;
}

const tables = ['playgrounds', 'external_js', 'tags', 'playground_tags', 'schema_migrations'];
export async function inventory(db) {
  const [server] = await db.query('select version() version, @@time_zone sessionTimeZone, @@global.time_zone globalTimeZone, @@system_time_zone systemTimeZone');
  const [tableInfo] = await db.query('select TABLE_NAME name, ENGINE engine, TABLE_COLLATION collationName from information_schema.tables where TABLE_SCHEMA=database()');
  const ddl = {};
  const counts = {};
  for (const table of tables) {
    const [[{ count }]] = await db.query('select count(*) count from ' + table);
    counts[table] = count;
    const [[row]] = await db.query('show create table ' + table);
    ddl[table] = row['Create Table'];
  }
  const [sizes] = await db.query('select octet_length(convert(contents using utf8mb4)) size from playgrounds order by size');
  const [selectors] = await db.query('select pixiVersion selector,count(*) count from playgrounds group by binary pixiVersion,pixiVersion order by count desc');
  const [externalUrls] = await db.query('select url from external_js');
  const externalOrigins = {};
  for (const { url } of externalUrls) {
    let origin;
    try { origin = new URL(url).origin; } catch { origin = '(invalid or relative)'; }
    externalOrigins[origin] = (externalOrigins[origin] ?? 0) + 1;
  }
  const [[stats]] = await db.query(`
    select min(id) minId, max(id) maxId, min(char_length(slug)) minSlugChars, max(char_length(slug)) maxSlugChars,
      sum(isPublic=1) publicCount, sum(coalesce(isPublic,0)<>1) unlistedCount,
      sum(isPublic is null or isPublic not in (0,1)) ambiguousVisibility,
      sum(createdAt is null or updatedAt is null or createdAt > updatedAt) inconsistentTimestamps,
      sum(contents is null) nullSources, sum(octet_length(contents)=0) emptySources,
      sum(autoUpdate is null or autoUpdate not in (0,1)) ambiguousLive,
      sum(octet_length(contents)) rawSourceBytes,
      sum(octet_length(convert(contents using utf8mb4))) utf8SourceBytes,
      sum(sha2(binary contents,256) <> sha2(convert(contents using utf8mb4),256)) changedEncoding,
      sum(octet_length(convert(contents using utf8mb4)) > 524288) oversized,
      count(*)-count(distinct binary slug) exactSlugCollisions,
      count(*)-count(distinct binary lower(slug)) foldedSlugCollisions
    from playgrounds`);
  const [orphanScripts] = await db.query('select e.id sourceId from external_js e left join playgrounds p on p.id=e.playgroundId where p.id is null');
  const [orphanTags] = await db.query('select r.playgroundId,r.tagId from playground_tags r left join playgrounds p on p.id=r.playgroundId left join tags t on t.id=r.tagId where p.id is null or t.id is null');
  const [duplicateTags] = await db.query('select playgroundId,tagId,count(*) count from playground_tags group by playgroundId,tagId having count(*) > 1');
  const [unroutableSlugs] = await db.query("select id from playgrounds where slug in ('','.','..') or locate('/',slug)>0 or locate(char(92),slug)>0 or slug regexp '[[:cntrl:]]'");
  const [incompatibleSources] = await db.query('select id from playgrounds where contents is null or locate(char(0),contents)>0');
  const [missingTimestamps] = await db.query('select id from playgrounds where createdAt is null or updatedAt is null');
  const [orderedCandidates] = await db.query('select playgroundId from external_js where playgroundId is not null group by playgroundId having count(*)>1 order by playgroundId');
  const sampledOrder=[];
  for (const {playgroundId} of orderedCandidates.slice(0,20)) {
    // Match v1 findOne({ include: [Tag, ExternalJs] }) with no ORDER BY on external_js.
    const [observed]=await db.execute(`select e.id from (select id from playgrounds where id=? limit 1) p
      left join (playground_tags pt join tags t on t.id=pt.tagId) on pt.playgroundId=p.id
      left join external_js e on e.playgroundId=p.id`,[playgroundId]);
    const ids=[...new Set(observed.map(x=>x.id).filter(x=>x!==null))];
    sampledOrder.push({playgroundId,ids,ascending:ids.every((id,i)=>!i || id>ids[i-1])});
  }
  return {
    server: server[0], tableInfo, ddl, counts,
    stats: Object.fromEntries(Object.entries(stats).map(([key,value]) => [key, value === null ? null : Number(value)])),
    utf8Percentiles: Object.fromEntries([50,90,95,99,100].map(p => [p, sizes[Math.ceil(sizes.length*p/100)-1]?.size ?? 0])),
    selectors, externalOrigins, orphanScripts, orphanTags, duplicateTags, unroutableSlugs, incompatibleSources, missingTimestamps,
    externalOrder:{multiScriptProjects:orderedCandidates.map(row=>row.playgroundId),sampledOrder},
  };
}

export async function relations(db) {
  const [tags] = await db.query('select id,name from tags order by id');
  const [joins] = await db.query('select playgroundId,tagId from playground_tags order by playgroundId,tagId');
  // V1 has no persisted order column. Source IDs give repeatable execution order.
  const [scripts] = await db.query('select id,url,playgroundId from external_js order by playgroundId,id');
  return { tags, joins: Map.groupBy(joins, r => r.playgroundId), scripts: Map.groupBy(scripts, r => r.playgroundId) };
}

export async function* batches(db) {
  let after = -2147483649;
  for (;;) {
    const [rows] = await db.execute(`
      select id,slug,name,description,pixiVersion,autoUpdate,isPublic,createdAt,updatedAt,
        author,starCount,versionsCount,isFeatured,isOfficial,lockVersion,
        convert(contents using utf8mb4) source, sha2(binary contents,256) rawDigest,
        sha2(convert(contents using utf8mb4),256) utf8Digest
      from playgrounds where id > ? order by id limit 100`, [after]);
    if (!rows.length) return;
    yield rows;
    after = rows.at(-1).id;
  }
}

// Mirrors release/v1.x client/src/util/semver.ts and client/src/results.ts.
const semver = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;
function runtimeUrl(selector) {
  if (selector==='release' || semver.test(selector)) {
    return 'https://d157l7jdn8e5sf.cloudfront.net/'+selector+'/pixi.js';
  }
  const candidate=selector.trim();
  if (!/^(?:https?:)?\/\//i.test(candidate)) return null;
  try {
    // v1 assigned the string to script.src on its HTTPS preview document.
    const url=new URL(candidate.startsWith('//')?'https:'+candidate:candidate);
    return url.username || url.password ? null : url.href;
  } catch { return null; }
}
// Public release metadata only. Never send a playground, selector or custom URL to a resolver.
export function runtimeAudit(selector) {
  const original=runtimeUrl(selector);
  const pin=artifacts.get(original);
  if(!pin){
    if(original&&officialUrl(original))return {playback:'cdnUnavailable',selector,original,difference:'noVerifiedBuild'};
    return {playback:!original?'unresolvedRelative':original.startsWith('https:')?'externalHttps':'mixedContent'};
  }
  const path=cdn[pin.sha256],change=changes[pin.sha256];
  if(!path&&!change)throw Error('Missing compatibility decision for '+pin.sha256);
  return {
    playback:!path?'cdnUnavailable':change?'cdnChanged':'cdnExact',
    selector,original:pin.pinned,originalSha256:pin.sha256,difference:change?.difference??'none',
    ...(path?{artifact:{url:'https://cdn.jsdelivr.net/npm/pixi.js@'+path,sha256:change?.sha256??pin.sha256}}:{})
  };
}
export function classicDocument(row, scripts, decision) {
  if (typeof row.source !== 'string' || digest(row.source) !== row.utf8Digest) {
    throw new Error('Decoded source digest mismatch at source ID ' + row.id);
  }
  const selector = decision?.target??row.pixiVersion;
  const audit=decision?.audit??runtimeAudit(selector);
  return {
    schemaVersion: 1, mode: 'classic', entry: 'demo.js', files: { 'demo.js': row.source },
    runtime: {
      kind:'classic',selector,url:audit.original?null:runtimeUrl(selector),
      ...(audit.artifact?{artifact:audit.artifact,resolvedFrom:audit.original}:{}),
    },
    packages: scripts.map(({ id, url }, ordinal) => ({ kind: 'classic', url, sourceId: id, ordinal })),
    assets: {}, settings: { live: row.autoUpdate === 1 },
  };
}

export function isoUtc(value) {
  return value === null ? null : new Date(value.replace(' ', 'T') + 'Z').toISOString();
}
