// Reads the capture receipt and PNGs only. Never run browser code with these profiles.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import pg from 'pg';
import {S3Client,PutObjectCommand,GetObjectCommand} from '@aws-sdk/client-s3';
import {insertMedia,makeMedia,stillBytes} from '../../api/dist/media.js';
import {digest} from '../../api/dist/accounting.js';
import {active,getSnapshot,listPublic} from '../../api/dist/queries.js';
import {staging,production} from './branches.mjs';

const [environment,dir,action]=process.argv.slice(2);
const config=environment==='staging'?staging:production;
const env=process.env;
const report={started:Date.now(),environment,results:[]};
let step='preflight';
async function run(){
    assert(['staging','production'].includes(environment)&&dir);
    assert(action==='--check'||action==='--publish-'+environment);
    const publish=action!=='--check';
    const batch=JSON.parse(readFileSync(join(dir,'batch.json')));
    const release=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
    assert(batch.release===release&&batch.environment===environment);
    assert(batch.results.length===batch.targets.length&&batch.results.length<=100);
    const live=await fetch(config.app+'/environment.json',{redirect:'error'});
    assert(live.ok&&(await live.json()).release===release);
    report.release=release;
    const url=new URL(env.RUNTIME_DATABASE_URL);
    const compute=config===staging?'ep-broad-wildflower-bderrqs9':'ep-red-haze-bdsriwhu';
    assert(url.hostname===compute+'-pooler.c-8.us-east-2.aws.neon.tech'&&url.pathname==='/neondb');
    assert(url.username==='pixi_app'&&url.searchParams.get('sslmode')==='verify-full');
    const endpoint='https://'+config.branch+'.storage.c-8.us-east-2.aws.neon.tech';
    assert(env.AWS_ENDPOINT_URL_S3===endpoint&&env.MEDIA_BUCKET==='pixi-media'&&env.SNAPSHOT_BUCKET==='pixi-snapshots');
    const client=new S3Client({region:'us-east-2',endpoint,forcePathStyle:true,credentials:{
        accessKeyId:env.AWS_ACCESS_KEY_ID,secretAccessKey:env.AWS_SECRET_ACCESS_KEY}});
    async function put(Bucket,Key,Body,ContentType){
        const sha256=digest(Body);
        await client.send(new PutObjectCommand({Bucket,Key,Body,ContentType,Metadata:{sha256}}));
        const obj=await client.send(new GetObjectCommand({Bucket,Key}));
        assert(digest(await obj.Body.transformToByteArray())===sha256);
    }
    const json=(key,value)=>put(env.SNAPSHOT_BUCKET,key,Buffer.from(JSON.stringify(value)),'application/json');
    const db=new pg.Client({connectionString:url.href,connectionTimeoutMillis:20000});
    await db.connect();
    try{
        assert((await db.query('SELECT current_user')).rows[0].current_user==='pixi_app');
        for(const [i,row] of batch.results.entries()){
            step='validate '+i;
            const target=batch.targets[i];
            assert(row&&row.i===i&&row.slug===target.slug&&/^[a-zA-Z0-9_~-]+$/.test(row.slug));
            if(!row.sha)continue;
            if(row.prior)assert(config===staging&&target.hash===row.hash&&target.prior===row.prior);
            const bytes=stillBytes('data:image/png;base64,'+readFileSync(join(dir,i+'.png')).toString('base64'));
            assert(bytes&&digest(bytes)===row.sha);
            const result={i,status:'skipped'};
            report.results.push(result);
            await db.query('BEGIN');
            try{
                // Guard the exact document, visibility and previous asset at the point of use.
                const {rows:[source]}=await db.query(`SELECT p.owner_id,p.still_asset_id,s.digest,s.url FROM playground p
                    LEFT JOIN asset s ON s.id=p.still_asset_id WHERE p.id=$1 AND p.slug=$2 AND ${active}
                    AND p.visibility='public' AND EXISTS(SELECT FROM legacy_import l WHERE l.playground_id=p.id)
                    FOR UPDATE OF p`,[row.id,row.slug]);
                if(!source||(!row.prior&&source.owner_id))continue;
                const current=await getSnapshot(db,row.slug);
                if(current.updatedAt!==row.updated||digest(JSON.stringify(current.document))!==row.hash)continue;
                if(source.digest===row.sha){
                    result.status='unchanged';
                }else{
                    if(row.prior ? source.digest!==row.prior||source.url!==row.previousUrl : source.still_asset_id)continue;
                    result.status='eligible';
                    if(!publish)continue;
                    const media=makeMedia(bytes,'.png','image/png',config.media);
                    step='upload '+i;
                    await put(env.MEDIA_BUCKET,media.key,bytes,media.mime);
                    await insertMedia(db,media);
                    const update=await db.query('UPDATE playground SET still_asset_id=$1 WHERE id=$2',[media.id,row.id]);
                    assert(update.rowCount===1);
                    result.status='updated';
                }
                await db.query('COMMIT');
                if(!publish)continue;
                // On retry, republish matching rows too, including interrupted object writes.
                step='snapshot '+i;
                await db.query('BEGIN');
                await db.query('SELECT id FROM playground WHERE id=$1 FOR UPDATE',[row.id]);
                const snapshot=await getSnapshot(db,row.slug);
                if(snapshot?.visibility!=='public'||snapshot.updatedAt!==row.updated||!snapshot.stillUrl){
                    result.status='changed';continue;
                }
                await json('snapshots/v1/'+encodeURIComponent(row.slug)+'.json',snapshot);
                result.url=snapshot.stillUrl;
                await db.query('COMMIT');
            }finally{
                await db.query('ROLLBACK');
            }
        }
        if(publish&&report.results.some(r=>r.url)){
            step='feed';
            const feed=await listPublic(db);
            if(feed.items.some(item=>report.results.some(r=>r.url&&r.url===item.stillUrl))){
                await json('feeds/v1/discover.json',feed);
                report.feed=true;
            }
        }
    }finally{await db.end();client.destroy();}
    report.ended=Date.now();
    writeFileSync(join(dir,publish?'published.json':'checked.json'),JSON.stringify(report,null,2));
    console.log(Object.fromEntries(Object.entries(Object.groupBy(report.results,r=>r.status)).map(([k,v])=>[k,v.length])));
}
run().catch(error=>{
    console.error('Thumbnail operation stopped at',step,error.name,error.code);
    process.exitCode=1;
});
