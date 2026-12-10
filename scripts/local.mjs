// Production web assets and edge routing against a loopback-only disposable database and object directory.
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import pg from 'pg';
import {routeRequest} from '../edge/worker.mjs';
import {FileStore} from '../api/dist/storage.js';
import {handler} from '../api/dist/handler.js';
import {HttpError,limits} from '../api/dist/accounting.js';
import {migrate} from '../api/dist/migrate.js';
import {seedFixtures} from '../api/dist/fixtures.js';
import {fileURLToPath} from 'node:url';

const directory=fileURLToPath(new URL('../web/dist/',import.meta.url));
const port=Number(process.env.LOCAL_PORT || 4173);
const origin='http://127.0.0.1:'+port, media='http://127.0.0.1:'+(port+1);
const cache=new Map();
const bucketRoot=resolve('.local/objects');
const store=new FileStore(bucketRoot);
store.purge=async url=>{cache.delete(url);};
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.wasm':'application/wasm','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.ttf':'font/ttf','.ts':'text/plain'};
async function file(dir,path) {
    const absolute=resolve(dir,'.'+decodeURIComponent(path));
    if (!absolute.startsWith(resolve(dir)+sep)) return new Response(null,{status:404});
    try {
        if (!(await stat(absolute)).isFile()) return new Response(null,{status:404});
        return new Response(await readFile(absolute),{headers:{'content-type':mime[extname(absolute)] || 'application/octet-stream'}});
    } catch(e) {if(e.code==='ENOENT')return new Response(null,{status:404}); throw e;}
}
const env={APP_ORIGIN:origin,MEDIA_ORIGIN:media,NEON_AUTH_BASE_URL:null,RELEASE_ID:'local',
    AWS_ENDPOINT_URL_S3:'https://local-storage.invalid',AWS_REGION:'us-east-2',SNAPSHOT_BUCKET:'snapshots',MEDIA_BUCKET:'media',
    SNAPSHOT_ACCESS_KEY_ID:'local-test',SNAPSHOT_SECRET_ACCESS_KEY:'local-test',NEON_FUNCTION_URL:'https://local-api.invalid',
    ASSETS:{fetch:req=>file(directory,new URL(req.url).pathname)}};
let api;
if (process.env.LOCAL_DATABASE_URL) {
    if (!['localhost','127.0.0.1','[::1]'].includes(new URL(process.env.LOCAL_DATABASE_URL).hostname)) throw Error('LOCAL_DATABASE_URL must be loopback');
    const pool=new pg.Pool({connectionString:process.env.LOCAL_DATABASE_URL});
    const db=await pool.connect();try{await migrate(db);}finally{db.release();}
    await seedFixtures(pool,store,origin);
    api=handler({pool,appOrigin:origin,mediaOrigin:media,store,limits},async()=>{throw new HttpError(401,'identity','Local server has no GitHub session');},()=>{});
}
async function upstream(req) {
    const url=new URL(req.url);
    if(url.hostname==='local-storage.invalid') {
        const [,bucket,...parts]=url.pathname.split('/');
        if (!['media','snapshots'].includes(bucket)) return new Response(null,{status:404});
        try {return new Response(await store.get(bucket,parts.map(decodeURIComponent).join('/')));}
        catch (e) {if(e.code==='ENOENT')return new Response(null,{status:404});throw e;}
    }
    if(url.hostname==='local-api.invalid' && api)return api(req);
    return new Response(null,{status:503});
}
const cacheApi={match:async req=>cache.get(req.url)?.clone(),put:async(req,res)=>cache.set(req.url,res)};
for (const [host,p] of [[origin,port],[media,port+1]]) {
    createServer(async(req,res)=>{
        try {
            const options={method:req.method,headers:req.headers};
            if(req.method!=='GET' && req.method!=='HEAD')Object.assign(options,{body:Readable.toWeb(req),duplex:'half'});
            const response=await routeRequest(new Request(new URL(req.url,host),options),env,cacheApi,upstream);
            res.writeHead(response.status,Object.fromEntries(response.headers));
            if(response.body && req.method!=='HEAD')Readable.fromWeb(response.body).pipe(res);
            else res.end();
        } catch {res.writeHead(500);res.end();}
    }).listen(p,'127.0.0.1',()=>console.log('Listening on '+host));
}
