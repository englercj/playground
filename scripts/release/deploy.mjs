import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import './verify.mjs';

const target=process.argv[2];
const environments=JSON.parse(await readFile('config/environments.json','utf8'));
const config=environments[target];
assert.ok(config && ['production','staging'].includes(target),'Choose staging or production');
const manifest=JSON.parse(await readFile('release/manifest.json','utf8'));
const env=process.env;
function required(key) {
    if (!env[key]) throw Error('Missing binding '+key);
    return env[key];
}
for (const key of ['NEON_API_KEY','CLOUDFLARE_API_TOKEN','CLOUDFLARE_ACCOUNT_ID','AUTH_ISSUER','AUTH_JWKS_URL','AUTH_ALGORITHM','CF_ZONE_ID','CF_PURGE_TOKEN','AWS_ENDPOINT_URL_S3','AWS_REGION','SNAPSHOT_BUCKET','MEDIA_BUCKET','NEON_AUTH_BASE_URL']) required(key);
assert.equal(env.NEON_PROJECT_ID,config.project);
assert.equal(env.NEON_BRANCH_ID,config.branch);
assert.equal(env.APP_ORIGIN,config.app);
assert.equal(env.MEDIA_ORIGIN,config.media);
assert.equal(env.ALTERNATE_ORIGIN,config.alternate);
assert.equal(env.SNAPSHOT_BUCKET,'pixi-snapshots');
assert.equal(env.MEDIA_BUCKET,'pixi-media');
const dir=await mkdtemp(join(tmpdir(),'pixi-deploy-'));
const branch=['--project-id',config.project,'--branch',config.branch];
const neonEntry=resolve('node_modules/neon/dist/cli.js');
const wranglerEntry=resolve('node_modules/wrangler/bin/wrangler.js');
function neon(args,json=false) {
    const result=execFileSync(process.execPath,[neonEntry,...args,...(json?['-o','json']:[])],{encoding:'utf8',stdio:['ignore',json?'pipe':'inherit','inherit']});
    return json ? JSON.parse(result) : undefined;
}
function wrangler(args) {
    execFileSync(process.execPath,[wranglerEntry,...args],{stdio:'inherit'});
}
try {
    const live=neon(['branches','get',config.branch,'--project-id',config.project],true);
    assert.equal(live.id,config.branch);assert.equal(live.project_id,config.project);
    const endpoints=neon(['api','/projects/'+config.project+'/endpoints'],true).endpoints;
    const hosts=endpoints.filter(e=>e.branch_id===config.branch).map(e=>e.host);
    for (const key of ['MIGRATION_DATABASE_URL','RUNTIME_DATABASE_URL']) {
        const runtime=key==='RUNTIME_DATABASE_URL';
        env[key] ||= execFileSync(process.execPath,[neonEntry,'connection-string',config.branch,'--project-id',config.project,
            '--database-name','neondb','--ssl','verify-full','--role-name',(runtime?'pixi_app_':'pixi_migrate_')+target,...(runtime?['--pooled']:[])],{encoding:'utf8'}).trim();
        const url=new URL(required(key));
        assert.ok(hosts.includes(url.hostname.replace('-pooler.','.')),'DB endpoint must belong to '+target);
        assert.equal(url.searchParams.get('sslmode'),'verify-full');
        if(key==='RUNTIME_DATABASE_URL')assert.equal(url.username,'pixi_app_'+target);
        else assert.ok(!url.hostname.includes('-pooler.') && url.username!=='pixi_app_'+target);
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
    const vars=Object.fromEntries(['APP_ORIGIN','MEDIA_ORIGIN','ALTERNATE_ORIGIN','AWS_ENDPOINT_URL_S3','AWS_REGION','SNAPSHOT_BUCKET','MEDIA_BUCKET','NEON_AUTH_BASE_URL','RELEASE_ID'].map(k=>[k,required(k)]));
    vars.NEON_FUNCTION_URL=fn.invocation_url;
    if(target==='production'){
        vars.CANDIDATE_ORIGIN='https://candidate.pixiplayground.com';
        vars.CANDIDATE_MEDIA_ORIGIN='https://candidate-media.pixiplayground.com';
    }
    // On production updates leave owner-managed public DNS and routes in place.
    const publicNames=[config.app,config.media,config.alternate];
    const hostnames=target==='staging'?publicNames:[vars.CANDIDATE_ORIGIN,vars.CANDIDATE_MEDIA_ORIGIN,...(env.PUBLIC_ROUTING_ENABLED==='true'?publicNames:[])];
    const cf=join(dir,'wrangler.json');
    await writeFile(cf,JSON.stringify({name:config.worker,account_id:env.CLOUDFLARE_ACCOUNT_ID,main:resolve('release/edge/index.mjs'),
        compatibility_date:'2026-12-10',workers_dev:false,preview_urls:false,observability:{enabled:true,logs:{invocation_logs:false},traces:{enabled:true,head_sampling_rate:0}},
        assets:{directory:resolve('release/web'),binding:'ASSETS',html_handling:'none',run_worker_first:['/*','!/assets/*','!/packs/*','!/runner/*','!/legacy/pixi/*']},
        routes:hostnames.map(url=>({pattern:new URL(url).hostname,custom_domain:true})),vars}));
    wrangler(['deploy','--config',cf,'--no-bundle','--secrets-file',secrets]);
    if (target==='staging') {
        const publishers=neon(['credentials','list',...branch],true);
        const existing=publishers.find(c=>c.name==='pixi-staging-publisher');
        if (existing) assert.deepEqual([...existing.scopes].sort(),['storage:read','storage:write']);
        const publisher=existing ? neon(['credentials','reveal',existing.token_id,...branch],true) :
            neon(['credentials','create','--name','pixi-staging-publisher','--scope','storage:read','--scope','storage:write',...branch],true);
        execFileSync(process.execPath,['release/seed/fixtures.mjs'],{stdio:'inherit',
            env:{...env,AWS_ACCESS_KEY_ID:publisher.token_id,AWS_SECRET_ACCESS_KEY:publisher.s3_secret_access_key}});
    }
    const releaseOrigin=target==='staging'?config.app:vars.CANDIDATE_ORIGIN;
    let active=false;
    for (let i=0;i<30 && !active;i++) {
        try {
            const response=await fetch(releaseOrigin+'/environment.json',{cache:'no-store',signal:AbortSignal.timeout(8000)});
            active=response.ok && (await response.json()).release===manifest.commit;
        } catch { /* A new custom hostname can take time to resolve. */ }
        if(!active)await new Promise(done=>setTimeout(done,3000));
    }
    assert.ok(active,'Candidate did not become reachable on '+releaseOrigin);
    await mkdir('.local',{recursive:true});
    await writeFile('.local/deployment.json',JSON.stringify({commit:manifest.commit,migration:manifest.migration,
        branch:live.id,functionId:fn.id??fn.slug,functionDeploymentId:fn.active_deployment.id,worker:config.worker,origin:releaseOrigin},null,2));
} finally {
    await rm(dir,{recursive:true,force:true});
}
