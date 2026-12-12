import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {workerConfig,deployWorker,verifyActiveEdge} from './edge.mjs';
import './verify.mjs';

const target=process.argv[2];
const scope=process.argv[3]??'full';
const environments=JSON.parse(await readFile('config/environments.json','utf8'));
const config=environments[target];
assert.ok(config && ['production','staging'].includes(target),'Choose staging or production');
assert.ok(scope==='full'||(scope==='edge-only'&&target==='staging'),'Edge bootstrap requires staging');
const manifest=JSON.parse(await readFile('release/manifest.json','utf8'));
const env=process.env;
function required(key) {
    if (!env[key]) throw Error('Missing binding '+key);
    return env[key];
}
required('CLOUDFLARE_API_TOKEN');
required('CLOUDFLARE_ACCOUNT_ID');
const dir=await mkdtemp(join(tmpdir(),'pixi-deploy-'));
const branch=['--project-id',config.project,'--branch',config.branch];
const neonEntry=resolve('node_modules/neon/dist/cli.js');
function neon(args,json=false) {
    const result=execFileSync(process.execPath,[neonEntry,...args,...(json?['-o','json']:[])],{encoding:'utf8',stdio:['ignore',json?'pipe':'inherit','inherit']});
    return json ? JSON.parse(result) : undefined;
}
async function deployFull() {
    if(target==='staging')assert.ok(['fixtures','migration'].includes(env.STAGING_DATA_MODE || 'fixtures'),'Invalid staging data mode');
    for (const key of ['NEON_API_KEY','AUTH_ISSUER','AUTH_JWKS_URL','AUTH_ALGORITHM','CF_ZONE_ID','CF_PURGE_TOKEN','AWS_ENDPOINT_URL_S3','AWS_REGION','SNAPSHOT_BUCKET','MEDIA_BUCKET','NEON_AUTH_BASE_URL']) required(key);
    assert.equal(env.NEON_PROJECT_ID,config.project);
    assert.equal(env.NEON_BRANCH_ID,config.branch);
    assert.equal(env.APP_ORIGIN,config.app);
    assert.equal(env.MEDIA_ORIGIN,config.media);
    assert.equal(env.ALTERNATE_ORIGIN,config.alternate);
    assert.equal(env.SNAPSHOT_BUCKET,'pixi-snapshots');
    assert.equal(env.MEDIA_BUCKET,'pixi-media');
    const live=neon(['branches','get',config.branch,'--project-id',config.project],true);
    assert.equal(live.id,config.branch);assert.equal(live.project_id,config.project);
    const endpoints=neon(['api','/projects/'+config.project+'/endpoints'],true).endpoints;
    const hosts=endpoints.filter(e=>e.branch_id===config.branch).map(e=>e.host);
    for (const key of ['MIGRATION_DATABASE_URL','RUNTIME_DATABASE_URL']) {
        const runtime=key==='RUNTIME_DATABASE_URL';
        env[key] ||= execFileSync(process.execPath,[neonEntry,'connection-string',config.branch,'--project-id',config.project,
            '--database-name','neondb','--ssl','verify-full','--role-name',runtime?'pixi_app':'pixi_migrate',...(runtime?['--pooled']:[])],{encoding:'utf8'}).trim();
        const url=new URL(required(key));
        assert.ok(hosts.includes(url.hostname.replace('-pooler.','.')),'DB endpoint must belong to '+target);
        assert.equal(url.pathname,'/neondb');
        assert.equal(url.searchParams.getAll('sslmode').join(),'verify-full');
        assert.ok([...url.searchParams.keys()].every(k=>['sslmode','channel_binding'].includes(k)));
        assert.equal(url.username,runtime?'pixi_app':'pixi_migrate');
        assert.equal(url.hostname.includes('-pooler.'),runtime);
    }
    const state=neon(['api','/projects/'+config.project+'/branches/'+config.branch+'/storage'],true);
    assert.equal(state.s3_endpoint,env.AWS_ENDPOINT_URL_S3);
    const auth=neon(['neon-auth','status',...branch],true);
    assert.equal(auth.base_url,env.NEON_AUTH_BASE_URL);
    assert.equal(auth.jwks_url,env.AUTH_JWKS_URL);
    const records=neon(['credentials','list',...branch],true);
    const readerName='pixi-'+target+'-cdn-read';
    const readerMeta=records.find(row=>row.name===readerName);
    if(readerMeta)assert.deepEqual(readerMeta.scopes,['storage:read']);
    const reader=readerMeta?neon(['credentials','reveal',readerMeta.token_id,...branch],true):
        neon(['credentials','create','--name',readerName,'--scope','storage:read',...branch],true);
    assert.ok(reader.token_id && reader.s3_secret_access_key);
    const secrets=join(dir,'reader.json');
    await writeFile(secrets,JSON.stringify({SNAPSHOT_ACCESS_KEY_ID:reader.token_id,SNAPSHOT_SECRET_ACCESS_KEY:reader.s3_secret_access_key}),{mode:0o600});
    env.RELEASE_ID=manifest.commit;
    execFileSync(process.execPath,['release/api/dist/migrate.js'],{stdio:'inherit'});
    const envFile=join(dir,'.env');
    await writeFile(envFile,'',{mode:0o600});
    neon(['deploy',...branch,'--env',envFile,'--no-env-pull',...(target==='production'?['--allow-protected']:[])]);
    const fn=neon(['api','/projects/'+config.project+'/branches/'+config.branch+'/functions/playground'],true).function;
    assert.ok(fn.invocation_url && fn.active_deployment?.id,'No active Function deployment');
    const worker=workerConfig(target,config,manifest.commit,{scope,env,functionUrl:fn.invocation_url});
    await deployWorker(dir,worker,scope,secrets);
    if (target==='staging' && env.STAGING_DATA_MODE!=='migration') {
        const publishers=neon(['credentials','list',...branch],true);
        const existing=publishers.find(c=>c.name==='pixi-staging-publisher');
        if (existing) assert.deepEqual([...existing.scopes].sort(),['storage:read','storage:write']);
        const publisher=existing ? neon(['credentials','reveal',existing.token_id,...branch],true) :
            neon(['credentials','create','--name','pixi-staging-publisher','--scope','storage:read','--scope','storage:write',...branch],true);
        execFileSync(process.execPath,['release/seed/fixtures.mjs'],{stdio:'inherit',
            env:{...env,AWS_ACCESS_KEY_ID:publisher.token_id,AWS_SECRET_ACCESS_KEY:publisher.s3_secret_access_key}});
    }
    return {migration:manifest.migration,branch:live.id,functionId:fn.id??fn.slug,functionDeploymentId:fn.active_deployment.id,
        origin:target==='staging'?config.app:worker.vars.CANDIDATE_ORIGIN};
}
try {
    let deployment;
    if(scope==='edge-only'){
        const worker=workerConfig(target,config,manifest.commit,{scope,env,functionUrl:env.NEON_FUNCTION_URL});
        await deployWorker(dir,worker,scope);
        deployment={origin:config.app};
    }else deployment=await deployFull();
    await verifyActiveEdge(deployment.origin,manifest);
    await mkdir('.local',{recursive:true});
    const receipt=scope==='edge-only'?'.local/edge-only-deployment.json':'.local/deployment.json';
    await writeFile(receipt,JSON.stringify({scope,target,commit:manifest.commit,worker:config.worker,sourceRun:env.SOURCE_RUN,
        sha256:Object.fromEntries(['edge/index.mjs','web/index.html','web/preview.html'].map(path=>[path,manifest.sha256[path]])),
        ...deployment},null,2));
} finally {
    await rm(dir,{recursive:true,force:true});
}
