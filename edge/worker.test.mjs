import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, {routeRequest} from './worker.mjs';

const app = 'https://staging.example.test';
const media = 'https://media.example.test';
const env = {APP_ORIGIN:app,MEDIA_ORIGIN:media,ALTERNATE_ORIGIN:'https://legacy.example.test',
    AWS_ENDPOINT_URL_S3:'https://storage.example.test', AWS_REGION:'us-east-2',
    SNAPSHOT_BUCKET:'snapshots', MEDIA_BUCKET:'media',SNAPSHOT_ACCESS_KEY_ID:'test', SNAPSHOT_SECRET_ACCESS_KEY:'fixture',
    NEON_FUNCTION_URL:'https://function.example.test',NEON_AUTH_BASE_URL:'https://auth.example.test/db/auth',
    ASSETS:{fetch:async()=>new Response('<!doctype html>',{headers:{'content-type':'text/html'}})}};
function setup(response=()=>new Response('fixture',{headers:{etag:'"1"'}})) {
    const requests=[];
    const store=new Map();
    const cache={match:async req=>store.get(req.url)?.clone(),put:async(req,res)=>store.set(req.url,res)};
    return {requests,store,send:(url,init)=>routeRequest(new Request(url,init),env,cache,async r=>{requests.push(r);return response(r);})};
}
test('only staging discourages indexing on both pages and shared data',async t=>{
    const previous=globalThis.caches;
    globalThis.caches={default:{match:async()=>new Response('{}')}};
    t.after(()=>{if(previous)globalThis.caches=previous;else delete globalThis.caches;});
    for(const host of ['staging','www']){
        const origin='https://'+host+'.pixiplayground.com';
        for(const path of ['/p/Shared','/api/v2/playgrounds/Shared']){
            const res=await worker.fetch(new Request(origin+path),{...env,APP_ORIGIN:origin});
            assert.equal(res.status,200);
            assert.equal(res.headers.get('x-robots-tag'),host==='staging'?'noindex, nofollow, noarchive':null);
        }
    }
});
test('cold, warm and purged snapshot reads use only the fixed private object',async()=>{
    let value='before';
    const {send,requests,store}=setup(()=>new Response(value));
    const url=app+'/api/v2/playgrounds/AbC';
    const cold=await send(url,{headers:{cookie:'test=guest',authorization:'Bearer fixture'}});
    assert.equal(cold.headers.get('x-playground-cache'),'MISS');
    assert.equal(await cold.text(),'before');
    assert.equal((await send(url)).headers.get('x-playground-cache'),'HIT');
    const conditional=await send(url,{headers:{'if-none-match':'W/'+cold.headers.get('etag')}});
    assert.equal(conditional.status,304);
    assert.equal(conditional.headers.get('x-playground-cache'),'HIT');
    assert.equal(requests.length,1);
    assert.equal(requests[0].url,'https://storage.example.test/snapshots/snapshots/v1/AbC.json');
    assert.match(requests[0].headers.get('authorization'),/^AWS4-HMAC-SHA256 /);
    assert.equal(requests[0].headers.get('cookie'),null);
    value='after';store.delete(url);
    assert.equal(await (await send(url)).text(),'after');
});
test('feed and search use distinct upstreams',async()=>{
    const {send,requests}=setup();
    await send(app+'/api/v2/playgrounds'); await send(app+'/api/v2/playgrounds?q=cat');
    assert.deepEqual(requests.map(r=>r.url),['https://storage.example.test/snapshots/feeds/v1/discover.json','https://function.example.test/api/v2/playgrounds?q=cat']);
});
test('media GET and HEAD share a credentialless cached representation',async()=>{
    const {send,requests}=setup();
    const url=media+'/v1/synthetic.png';
    const result=await send(url,{method:'HEAD',headers:{cookie:'test=guest'}});
    assert.equal(await result.text(),''); assert.equal(result.headers.get('content-type'),'image/png');
    assert.equal(result.headers.get('access-control-allow-origin'),'*');
    assert.equal(await (await send(url)).text(),'fixture');
    assert.equal(requests.length,1);assert.equal([...requests[0].headers].length,0);
    assert.equal((await send(url+'?key=1')).status,404);
    assert.equal((await send(media+'/')).status,404);
});
test('media routes assign fixed types and never serve executable extensions',async()=>{
    const {send,requests}=setup(()=>new Response('fixture',{headers:{'content-type':'text/html'}}));
    for(const [ext,type] of Object.entries({gif:'image/gif',ktx2:'image/ktx2',mp3:'audio/mpeg',webm:'video/webm',woff2:'font/woff2',atlas:'text/plain',skel:'application/octet-stream'})){
        const res=await send(media+'/v1/test.'+ext);
        assert.equal(res.status,200);
        assert.equal(res.headers.get('content-type'),type);
        assert.equal(res.headers.get('x-content-type-options'),'nosniff');
    }
    for(const ext of ['html','js','svg','constructor','png.js'])assert.equal((await send(media+'/v1/test.'+ext)).status,404);
    assert.equal(requests.length,7);
});
test('missing objects never populate a positive cache entry',async()=>{
    const {send,store}=setup(()=>new Response(null,{status:404}));
    assert.equal((await send(app+'/api/v2/playgrounds/Gone')).status,404);assert.equal(store.size,0);
});
test('only preview admits playground execution, with opaque sandbox',async()=>{
    const {send}=setup();
    const preview=await send(app+'/preview.html'), shell=await send(app+'/p/AbC');
    assert.match(preview.headers.get('content-security-policy'),/sandbox allow-scripts/);
    assert.match(preview.headers.get('content-security-policy'),/connect-src blob: https: wss:;/);
    assert.match(preview.headers.get('content-security-policy'),/media-src blob: data: https:;/);
    assert.doesNotMatch(shell.headers.get('content-security-policy'),/wss:|media-src[^;]*data:/);
    for(const response of [shell,preview])assert.match(response.headers.get('cache-control'),/no-transform/);
    assert.doesNotMatch(shell.headers.get('content-security-policy'),/script-src[^;]*'unsafe-inline'/);
    assert.equal((await send(env.ALTERNATE_ORIGIN+'/index.html?a=b')).headers.get('location'),app+'/index.html?a=b');
});
