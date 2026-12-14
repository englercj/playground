import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {digest} from '../../api/dist/accounting.js';
import {staging,production} from './branches.mjs';

const [dir]=process.argv.slice(2);
const read=name=>JSON.parse(readFileSync(join(dir,name)));
const batch=read('batch.json'),published=read('published.json');
const config=batch.environment==='staging'?staging:production;
assert(batch.release===published.release&&published.environment===batch.environment);
const get=async url=>{
    const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20000)});
    assert.equal(r.status,200);
    return r;
};
const json=async url=>(await get(url)).json();
assert.equal((await json(config.app+'/environment.json')).release,batch.release);
const api=config.app+'/api/v2/playgrounds';
let cursor=batch.cursor;
const items=new Map();
for(let i=0;i<5;i++){
    const page=await json(api+(cursor?'?cursor='+encodeURIComponent(cursor):''));
    for(const row of page.items)items.set(row.slug,row);
    cursor=page.nextCursor;
    if(!cursor)break;
}
const report={started:Date.now(),release:batch.release,images:0,bytes:0,wide:0};
for(const {i,url} of published.results){
    if(!url)continue;
    const row=batch.results[i];
    assert.equal(new URL(url).origin,config.media);
    assert.match(new URL(url).pathname,/^\/v1\/[a-f0-9-]+\.png$/);
    assert.equal(items.get(row.slug)?.stillUrl,url,'Gallery differs at '+i);
    const snapshot=await json(api+'/'+encodeURIComponent(row.slug));
    assert(snapshot.id===row.id&&snapshot.visibility==='public'&&snapshot.updatedAt===row.updated);
    assert.equal(digest(JSON.stringify(snapshot.document)),row.hash);
    assert.equal(snapshot.stillUrl,url,'Snapshot differs at '+i);
    const bytes=Buffer.from(await (await get(url)).arrayBuffer());
    assert.equal(digest(bytes),row.sha);
    assert(bytes.readUInt32BE(16)===640&&bytes.readUInt32BE(20)===360);
    report.images++;
    report.bytes+=bytes.length;
    if(row.canvas[0]*9===row.canvas[1]*16)report.wide++;
}
report.ended=Date.now();
console.log(report);
writeFileSync(join(dir,'verified.json'),JSON.stringify(report,null,2));
