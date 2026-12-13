import {readFile,writeFile,rename} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import releases from '../legacy-releases.json' with {type:'json'};
import starters from '../legacy-starters.json' with {type:'json'};
import reviewed from '../legacy-reviewed-skips.json' with {type:'json'};
import pins from '../legacy-pins.json' with {type:'json'};
import cdn from '../legacy-cdn.json' with {type:'json'};
import changes from '../legacy-changes.json' with {type:'json'};
import {batches,digest,isoUtc,runtimeAudit} from './source.mjs';

// Increment when the rules change. Catalog updates invalidate old results too.
const policy=digest(JSON.stringify([2,starters,releases,pins,cdn,changes,reviewed]));
const reviewedSkips=new Set(reviewed);
const aliasKey=selector=>selector==='Master'?'master':selector;
const calendar=Object.entries(releases).map(([version,date])=>({
  version,major:Number(version.split('.')[0]),published:Date.parse(date),
})).sort((a,b)=>a.version.localeCompare(b.version,'en',{numeric:true}));

export function inferVersion(row) {
  const code=row.source;
  const time=Date.parse(isoUtc(row.updatedAt??row.createdAt));
  if(!Number.isFinite(time))throw Error('Missing version date at ID '+row.id);
  // Prefer discriminating APIs over the date; e.g. old playgrounds edited after v8.
  let min=4,max=8,reason='last-edit';
  if(/\bawait\s+[\w$.]+\.init\s*\(|\bPIXI\.(?:GraphicsContext|WebGPURenderer)\b/.test(code)){
    min=8;reason='async-init-or-v8';
  }else if(/\bPIXI\.(?:loader\b|extras\.|particles\.|loaders\.)/.test(code)){
    max=4;reason='v4-namespace';
  }else if(/\bPIXI\.Loader\b|\b\w+\.loader\.(?:add|load|resources)\b/.test(code)){
    min=5;max=6;reason='legacy-loader';
  }else{
    if(/\bPIXI\.Assets\b/.test(code)){min=7;reason='assets';}
    if(/\bPIXI\.(?:BaseTexture|DisplayObject|utils)\b|\b(?:app|application)\.view\b|\.beginFill\s*\(/i.test(code)){
      max=7;reason=min===7?'assets-and-legacy':'pre-v8';
    }
  }
  const eligible=calendar.filter(v=>v.major>=min&&v.major<=max);
  // Highest stable semver already published. A late backport cannot roll back a major.
  const pick=eligible.findLast(v=>v.published<=time)??eligible[0];
  return {target:pick.version,reason};
}

export function decide(row,scripts=[],tags=[],fingerprint) {
  if(row.pixiVersion==='e')return {action:'skip',reason:'invalid-e'};
  const starter=starters[row.utf8Digest];
  if(starter && row.isPublic===1 && row.autoUpdate===1 && row.createdAt===row.updatedAt &&
      !scripts.length && !tags.length && ![row.name,row.description,row.author].some(v=>v?.trim()) &&
      !row.isFeatured && !row.isOfficial && !row.starCount && !(row.versionsCount>1) && !(row.lockVersion>0)){
    return {action:'skip',reason:'unchanged-starter',starter};
  }
  // Only the approved copies qualify. Even a metadata edit changes the lookup key.
  if(starter && row.isPublic===1 && !scripts.length && !tags.length && fingerprint &&
      reviewedSkips.has(digest('pixi-v1-reviewed-skip:'+fingerprint))){
    return {action:'skip',reason:'reviewed-starter',starter};
  }
  const alias=aliasKey(row.pixiVersion);
  if(alias==='release'||alias==='master'){
    const {target,reason}=inferVersion(row);
    const audit=runtimeAudit('v'+target);
    if(!audit.artifact?.url.startsWith('https://cdn.jsdelivr.net/npm/pixi.js@'+target+'/')){
      throw Error('Missing verified alias pin at ID '+row.id);
    }
    return {action:'import',reason,target,audit};
  }
  const audit=runtimeAudit(row.pixiVersion);
  return {action:'import',reason:audit.playback,target:row.pixiVersion,audit};
}

export function lookup(row,links,previous) {
  if(digest(row.source)!==row.utf8Digest)throw Error('Source digest mismatch at ID '+row.id);
  const scripts=links.scripts.get(row.id)??[],tags=links.joins.get(row.id)??[];
  // Include all source fields that affect filtering or mapping. Store no source text.
  const {source,...metadata}=row;
  const fingerprint=digest(JSON.stringify([metadata,scripts,tags]));
  if(previous?.fingerprint===fingerprint)return previous;
  return {fingerprint,selector:row.pixiVersion,raw:row.rawDigest,utf8:row.utf8Digest,
    visibility:row.isPublic===1?'public':'unlisted',scripts:scripts.length,...decide(row,scripts,tags,fingerprint)};
}

export async function planMigration(source,links,reportDir,cacheFile) {
  let prior={};
  try {
    const table=JSON.parse(await readFile(cacheFile,'utf8'));
    if(table.policy===policy){
      if(digest(JSON.stringify(table.rows))!==table.checksum)throw Error('Corrupt migration decision table');
      prior=table.rows;
    }
  } catch(error) {
    if(error.code!=='ENOENT')throw error;
  }
  const rows={};
  const stats={source:0,reused:0,skipped:0,skippedPublic:0,skippedScripts:0,reasons:{},aliases:{master:{},release:{}}};
  for await(const batch of batches(source)){
    for(const row of batch){
      const d=lookup(row,links,prior[row.id]);
      rows[row.id]=d;
      stats.source++;
      if(d===prior[row.id])stats.reused++;
      if(d.action==='skip'){
        stats.skipped++;
        stats.skippedPublic+=Number(row.isPublic===1);
        stats.skippedScripts+=d.scripts;
        stats.reasons[d.reason]=(stats.reasons[d.reason]??0)+1;
      }else if(Object.hasOwn(stats.aliases,aliasKey(d.selector))){
        const versions=stats.aliases[aliasKey(d.selector)];
        versions[d.target]=(versions[d.target]??0)+1;
      }
    }
  }
  const bytes=JSON.stringify({policy,checksum:digest(JSON.stringify(rows)),rows})+'\n';
  const path=join(reportDir,'decisions.json');
  await writeFile(path,bytes,{flag:'wx',mode:0o600});
  if(stats.reused!==stats.source||Object.keys(prior).length!==stats.source){
    const temp=cacheFile+'.'+randomUUID()+'.tmp';
    await writeFile(temp,bytes,{flag:'wx',mode:0o600});
    await rename(temp,cacheFile);
  }
  return {rows,stats:{...stats,sha256:digest(bytes)}};
}
