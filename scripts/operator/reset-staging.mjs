import assert from 'node:assert/strict';
import {setTimeout as pause} from 'node:timers/promises';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {verifyRelease,sha256} from '../release/artifacts.mjs';
import {execFileSync,spawn} from 'node:child_process';
import {S3Client,ListObjectsV2Command,DeleteObjectsCommand} from '@aws-sdk/client-s3';
import {staging,production,neon,scope,inspect,connection,checkBranch,emptyDatabase,withRole,provision,isolateInheritedLogins,checkDiscardCounts} from './branches.mjs';

const sc=scope(staging);
const endpoint='https://br-silent-shadow-bdllvhiu.storage.c-8.us-east-2.aws.neon.tech';
const roles=['pixi_app','pixi_migrate'];
async function parent() {
    await emptyDatabase(production);
    assert.equal((await inspect(production,'/functions')).functions.length,0);
    assert((await inspect(production,'/auth/oauth_providers')).providers.some(p=>p.id==='github'&&p.type==='standard'));
    return (await inspect(production,'/auth/domains')).domains.map(d=>d.domain).sort();
}
async function publicKeys(config) {
    const auth=await inspect(config,'/auth');
    assert.equal(auth.branch_id,config.branch);
    const host=config===staging?'ep-broad-wildflower-bderrqs9':'ep-red-haze-bdsriwhu';
    assert.equal(auth.base_url,'https://'+host+'.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth');
    assert.equal(auth.jwks_url,auth.base_url+'/.well-known/jwks.json');
    const res=await fetch(auth.jwks_url,{redirect:'error',signal:AbortSignal.timeout(15000)});
    assert(res.ok);
    const {keys}=await res.json();
    assert(keys.length && keys.every(k=>k.kid && (k.x||k.n)));
    return keys;
}

async function isolateAuth(domains) {
    const copied=(await inspect(staging,'/auth/domains')).domains.map(d=>d.domain);
    for(const origin of copied){
        if(origin===staging.app)continue;
        assert(domains.includes(origin));
        neon(['neon-auth','domain','delete',origin,...sc]);
    }
    // Reset can copy signing keys. Only retire matching IDs in the empty child.
    // Never select private key material or remove the inherited GitHub provider.
    const keys=await publicKeys(production);
    const shared=k=>keys.some(p=>p.kid===k.kid || (p.x||p.n)===(k.x||k.n));
    const inherited=(await publicKeys(staging)).filter(shared);
    if(inherited.length){
        await emptyDatabase(staging);
        await withRole(staging,'neondb_owner',async db=>{
            await db.query('BEGIN');
            const result=await db.query(`DELETE FROM neon_auth.jwks WHERE id::text=ANY($1::text[])
                AND NOT EXISTS (SELECT FROM neon_auth.user)`,[inherited.map(k=>k.kid)]);
            assert.equal(result.rowCount,inherited.length);
            await db.query('COMMIT');
        });
    }
    for(let i=0;i<24 && (await publicKeys(staging)).some(shared);i++)await pause(5000);
    assert(!(await publicKeys(staging)).some(shared));
    assert((await inspect(staging,'/auth/oauth_providers')).providers.some(p=>p.id==='github'&&p.type==='standard'));
    if(!copied.includes(staging.app))neon(['neon-auth','domain','add',staging.app,...sc]);
    assert.deepEqual((await inspect(staging,'/auth/domains')).domains.map(d=>d.domain),[staging.app]);
    assert.deepEqual(await parent(),domains);
}

export async function stagingStorage(create=false) {
    checkBranch(staging,(await inspect(staging)).branch);
    const storage=await inspect(staging,'/storage');
    assert(storage.enabled && storage.s3_endpoint===endpoint && storage.region==='us-east-2');
    const inherited=(await inspect(production,'/credentials')).credentials;
    let publisher;
    for(const name of ['pixi-staging-publisher','pixi-staging-cdn-read']){
        const write=name==='pixi-staging-publisher';
        const scopes=write?['storage:read','storage:write']:['storage:read'];
        const find=async()=> (await inspect(staging,'/credentials')).credentials.find(c=>c.name===name);
        if(create && !await find())neon(['credentials','create','--name',name,...scopes.flatMap(s=>['--scope',s]),...sc]);
        const c=await find();
        assert(c && c.branch_id===staging.branch && !inherited.some(p=>p.token_id===c.token_id));
        assert.deepEqual(c.scopes.sort(),scopes);
        if(write)publisher=neon(['credentials','reveal',c.token_id,...sc],true);
    }
    assert(publisher.token_id && publisher.s3_secret_access_key);
    return {AWS_ACCESS_KEY_ID:publisher.token_id,AWS_SECRET_ACCESS_KEY:publisher.s3_secret_access_key,
        AWS_REGION:storage.region,AWS_ENDPOINT_URL_S3:endpoint,SNAPSHOT_BUCKET:'pixi-snapshots',MEDIA_BUCKET:'pixi-media'};
}
async function clearStagingObjects(env) {
    const s3=new S3Client({region:env.AWS_REGION,endpoint,forcePathStyle:true,
        credentials:{accessKeyId:env.AWS_ACCESS_KEY_ID,secretAccessKey:env.AWS_SECRET_ACCESS_KEY}});
    try {
        for(const Bucket of [env.SNAPSHOT_BUCKET,env.MEDIA_BUCKET]){
            let removed=0;
            while(true){
                const page=await s3.send(new ListObjectsV2Command({Bucket,MaxKeys:500}));
                if(!page.Contents?.length)break;
                const Objects=page.Contents.map(({Key})=>({Key}));
                assert(Objects.every(({Key})=>Bucket===env.MEDIA_BUCKET?Key.startsWith('v1/'):
                    Key.startsWith('snapshots/v1/')||Key==='feeds/v1/discover.json'));
                const result=await s3.send(new DeleteObjectsCommand({Bucket,Delete:{Objects}}));
                assert(!result.Errors?.length);
                removed+=Objects.length;
            }
            console.log('Cleared',removed,'old staging objects from',Bucket);
        }
    } finally {s3.destroy();}
}

async function reset(resume) {
    let step='preflight';
    try {
        const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
        await verifyRelease('release',sha);
        assert.equal(sha256(readFileSync(process.argv[3])),process.argv[4].toLowerCase());
        const domains=await parent();
        checkBranch(staging,(await inspect(staging)).branch);
        assert(!domains.includes(staging.app));
        if(!resume){
            await withRole(staging,'neondb_owner',async db=>{
                const {rows:[{users,app}]}=await db.query("SELECT (SELECT count(*)::int FROM neon_auth.user) AS users, to_regclass('public.playground') AS app");
                const owned=app?(await db.query('SELECT count(*)::int AS n FROM playground WHERE owner_id IS NOT NULL AND deleted_at IS NULL')).rows[0].n:0;
                checkDiscardCounts({users,owned},Number(process.argv[5]??0),Number(process.argv[6]??0));
            });
            step='reset staging from empty parent';
            neon(['branches','reset',staging.branch,'--project-id',staging.project,'--parent']);
            for(let i=0;i<40 && (await inspect(staging)).branch.current_state!=='ready';i++)await pause(3000);
        }
        step='empty child and disconnected functions';
        await emptyDatabase(staging);
        assert.equal((await inspect(staging,'/functions')).functions.length,0);
        step='isolate staging Auth';
        await isolateAuth(domains);
        console.log('Isolated signing keys and staging origin. GitHub provider present.');
        step='rotate child roles';
        await isolateInheritedLogins();
        await provision(staging);
        const parentRoles=(await inspect(production,'/roles')).roles;
        for(const role of roles)if(parentRoles.some(r=>r.name===role)){
            assert(new URL(connection(staging,role)).password!==new URL(connection(production,role)).password);
        }
        step='staging storage';
        const storage=await stagingStorage(true);
        await clearStagingObjects(storage);
        step='verified staging import';
        const env={...process.env,...storage,NEON_PROJECT_ID:staging.project,NEON_BRANCH_ID:staging.branch,
            APP_ORIGIN:staging.app,MIGRATION_DATABASE_URL:connection(staging,'pixi_migrate')};
        // Keep the event loop running during the multi-minute restore so idle
        // sockets and timeouts are handled before the final metadata checks.
        await new Promise((resolve,reject)=>{
            const child=spawn('pwsh',['-NoProfile','-File','migration/rehearse.ps1','-StagingImport',
                '-DumpPath',process.argv[3],'-DumpSha256',process.argv[4]],{env,stdio:'inherit',windowsHide:true});
            child.once('error',reject);
            child.once('close',code=>code===0?resolve():reject(Error('Import exited '+code)));
        });
        step='post-import parent verification';
        assert.deepEqual(await parent(),domains);
    } catch(e) {
        console.error('Stopped during',step,e.code??e.name,e.stack?.split('\n').filter(s=>/at .*operator\//.test(s)).slice(0,2));
        process.exitCode=1;
    }
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
    assert(process.argv[2]==='--replace-staging'||process.argv[2]==='--resume-empty-staging');
    assert(process.env.NEON_API_KEY && process.argv[3] && /^[a-f0-9]{64}$/i.test(process.argv[4]));
    await reset(process.argv[2]==='--resume-empty-staging');
}
