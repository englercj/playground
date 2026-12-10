import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const serviceVars=['AWS_ENDPOINT_URL_S3','AWS_REGION','SNAPSHOT_BUCKET','MEDIA_BUCKET','NEON_AUTH_BASE_URL'];
export function workerConfig(target,config,commit,{scope,env=process.env,functionUrl,releaseRoot='release'}) {
    assert.ok(target==='staging'||target==='production','Unknown deployment target');
    assert.ok(scope==='full'||(scope==='edge-only'&&target==='staging'),'Edge bootstrap requires staging');
    assert.match(commit,/^[0-9a-f]{40}$/);
    assert.ok(env.CLOUDFLARE_ACCOUNT_ID,'Missing CLOUDFLARE_ACCOUNT_ID');
    const vars={APP_ORIGIN:config.app,MEDIA_ORIGIN:config.media,ALTERNATE_ORIGIN:config.alternate,RELEASE_ID:commit};
    for (const name of ['APP_ORIGIN','MEDIA_ORIGIN','ALTERNATE_ORIGIN']) {
        if(env[name])assert.equal(env[name],vars[name],name+' conflicts with target');
    }
    for (const name of serviceVars) {
        if(env[name])vars[name]=env[name];
        else assert.equal(scope,'edge-only','Missing binding '+name);
    }
    if(functionUrl)vars.NEON_FUNCTION_URL=functionUrl;
    else assert.equal(scope,'edge-only','Missing verified Function URL');
    const publicNames=[config.app,config.media,config.alternate];
    let hostnames=publicNames;
    if(target==='production'){
        vars.CANDIDATE_ORIGIN='https://candidate.pixiplayground.com';
        vars.CANDIDATE_MEDIA_ORIGIN='https://candidate-media.pixiplayground.com';
        hostnames=[vars.CANDIDATE_ORIGIN,vars.CANDIDATE_MEDIA_ORIGIN,...(env.PUBLIC_ROUTING_ENABLED==='true'?publicNames:[])];
    }
    return {
        name:config.worker,account_id:env.CLOUDFLARE_ACCOUNT_ID,main:resolve(releaseRoot,'edge/index.mjs'),
        compatibility_date:'2026-12-10',workers_dev:false,preview_urls:false,
        observability:{enabled:true,logs:{invocation_logs:false},traces:{enabled:true,head_sampling_rate:0}},
        assets:{directory:resolve(releaseRoot,'web'),binding:'ASSETS',html_handling:'none',
            run_worker_first:['/*','!/assets/*','!/packs/*','!/runner/*','!/legacy/pixi/*']},
        routes:hostnames.map(url=>({pattern:new URL(url).hostname,custom_domain:true})),vars,
        // Preserve any existing backend bindings while staging infrastructure comes online.
        ...(scope==='edge-only'?{keep_vars:true}:{})
    };
}
export function deployArgs(path,scope,secretsFile) {
    if(scope==='full')assert.ok(secretsFile,'Full deployment requires the private snapshot reader binding');
    else {assert.equal(scope,'edge-only');assert.equal(secretsFile,undefined);}
    return ['deploy','--config',path,'--no-bundle',...(secretsFile?['--secrets-file',secretsFile]:[])];
}
export async function deployWorker(dir,worker,scope,secretsFile) {
    const path=join(dir,'wrangler.json');
    await writeFile(path,JSON.stringify(worker));
    execFileSync(process.execPath,[resolve('node_modules/wrangler/bin/wrangler.js'),...deployArgs(path,scope,secretsFile)],{stdio:'inherit'});
}
export async function verifyActiveEdge(origin,manifest) {
    const read=path=>fetch(origin+path,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
    let lastError='DNS or TLS unavailable';
    for (let i=0;i<60;i++) {
        try {
            const response=await read('/environment.json');
            assert.ok(response.ok,'Environment returned '+response.status);
            assert.equal((await response.json()).release,manifest.commit,'Environment commit');
            for(const [path,file] of [['/new','web/index.html'],['/preview.html','web/preview.html']]){
                const asset=await read(path);
                assert.ok(asset.ok && asset.headers.get('content-type')?.includes('text/html'),path+' HTTP '+asset.status);
                assert.equal(createHash('sha256').update(Buffer.from(await asset.arrayBuffer())).digest('hex'),manifest.sha256[file],path+' digest');
            }
            return;
        }catch(err){lastError=err.message;}
        if(i<59)await new Promise(done=>setTimeout(done,3000));
    }
    throw Error('Candidate verification failed on '+origin+' ('+lastError+')');
}
