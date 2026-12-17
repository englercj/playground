/* global document, Image */
// Run without operator profiles. Only the publication step needs credentials.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {chromium} from '@playwright/test';
import {PNG} from 'pngjs';
import {digest} from '../../api/dist/accounting.js';
import {staging,production} from './branches.mjs';
import {allowRequest,startProxy} from './thumbnail-network.mjs';

const [environment,dir,option,input]=process.argv.slice(2);
assert(['staging','production'].includes(environment)&&dir);
const config=environment==='staging'?staging:production;
const api=config.app+'/api/v2/playgrounds';
const read=file=>JSON.parse(readFileSync(file));
const get=async url=>{
    const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20000)});
    assert(response.ok);
    return response.json();
};
assert(!process.env.RUNTIME_DATABASE_URL&&!process.env.AWS_SECRET_ACCESS_KEY&&!process.env.NEON_API_KEY);
const release=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const file=join(dir,'batch.json');
const batch=existsSync(file)?read(file):{environment,release,started:Date.now(),results:[]};
assert(batch.environment===environment&&batch.release===release);
if(!batch.targets){
    if(option==='--replace-trial'){
        assert(config===staging);
        batch.targets=read(input).results.map(({slug,hash,sha})=>({slug,hash,prior:sha}));
    }else{
        assert(!option||option==='--after');
        let cursor;
        if(option){
            const prior=read(input);
            assert(prior.environment===environment&&prior.nextCursor);
            cursor=prior.nextCursor;
            batch.cursor=cursor;
        }
        batch.targets=[];
        // Checkpoint at a full Discover page boundary, including skipped cards.
        for(let i=0;i<4;i++){
            const page=await get(api+(cursor?'?cursor='+encodeURIComponent(cursor):''));
            for(const row of page.items){
                if(!row.owner&&!row.stillUrl&&row.visibility==='public')batch.targets.push({slug:row.slug});
            }
            cursor=page.nextCursor;
            if(!cursor)break;
        }
        batch.nextCursor=cursor;
    }
    assert(batch.targets.length<=100&&new Set(batch.targets.map(t=>t.slug)).size===batch.targets.length);
    mkdirSync(dir,{recursive:true});
    writeFileSync(file,JSON.stringify(batch),{flag:'wx'});
}

// Use the deployed origin and preview policy for relative URLs and CSP.
// The local shell and runner use a fresh, signed-out context for each capture.
assert.equal((await get(config.app+'/environment.json')).release,release);
const preview=await fetch(config.app+'/preview.html',{redirect:'error',signal:AbortSignal.timeout(15000)});
const policy=preview.headers.get('content-security-policy');
assert(preview.ok&&policy?.includes('sandbox allow-scripts'));
await preview.body.cancel();
const bundle=await build({entryPoints:['web/src/preview.ts'],bundle:true,write:false,format:'esm'});
const host=config.app;
const html=readFileSync('runner/dist/preview.html','utf8');
const runner=html.match(/src="(\/runner\/bootstrap-[a-f0-9]+\.js)"/)[1];
const files=new Map([
    ['/', ['text/html','<!doctype html><style>body{margin:0;overflow:hidden;height:100vh}iframe{border:0;position:absolute;left:50%;top:50%}</style><body></body>']],
    ['/preview.js',['application/javascript',bundle.outputFiles[0].text]],
    ['/preview.html',['text/html',html]],
    [runner,['application/javascript',readFileSync('runner/dist'+runner)]]
]);
async function route(request){
    const req=request.request(),url=new URL(req.url());
    if(!allowRequest(req.method(),url))return request.abort();
    if(url.origin===host&&files.has(url.pathname)){
        const [contentType,body]=files.get(url.pathname);
        const headers=url.pathname==='/preview.html'?{'content-security-policy':policy,
            'referrer-policy':'no-referrer','permissions-policy':'camera=(), microphone=(), geolocation=(), payment=(), usb=()'}
            :url.pathname===runner?{'access-control-allow-origin':'*'}:{};
        return request.fulfill({contentType,body,headers});
    }
    if(req.isNavigationRequest())return request.abort();
    return request.continue();
}

// Ignore the letterbox and edge antialiasing when rejecting solid frames.
function hasDetail(png,aspect){
    const {width,height,data}=PNG.sync.read(png);
    const x0=Math.ceil(Math.max(0,width-height*aspect)/2)+2;
    const y0=Math.ceil(Math.max(0,height-width/aspect)/2)+2;
    const counts=new Map();
    let total=0,max=0;
    for(let y=y0;y<height-y0;y++)for(let x=x0;x<width-x0;x++){
        const pixel=data.readUInt32LE((y*width+x)*4);
        const n=(counts.get(pixel)??0)+1;
        counts.set(pixel,n);
        max=Math.max(max,n);
        if(++total-max>60)return true;
    }
    return false;
}
const proxy=await startProxy();
const browser=await chromium.launch({channel:'chrome',chromiumSandbox:true,proxy:{server:proxy.url},
    env:Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|localappdata|temp|tmp|windir|programfiles|userprofile)$/i.test(k))),
    args:['--disable-quic','--dns-prefetch-disable','--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
        '--disable-background-networking','--disable-extensions','--use-angle=swiftshader']})
    .catch(error=>{proxy.close();throw error;});
async function capture({slug,hash,prior},i){
    assert(/^[a-zA-Z0-9_~-]+$/.test(slug));
    const row={slug,i,prior,issue:'snapshot'};
    let context,deadline;
    try{
        const d=await get(api+'/'+slug);
        row.hash=digest(JSON.stringify(d.document));
        row.updated=d.updatedAt;
        row.previousUrl=d.stillUrl;
        row.id=d.id;
        row.issue='ineligible';
        if(d.slug!==slug||d.visibility!=='public'||d.document.mode!=='classic')return row;
        if(hash&&hash!==row.hash)return row;
        if(prior ? config!==staging||!d.stillUrl : d.owner||d.stillUrl)return row;
        context=await browser.newContext({serviceWorkers:'block',acceptDownloads:false});
        deadline=setTimeout(()=>context.close().catch(()=>{}),30000);
        const page=await context.newPage();
        context.on('page',p=>p.close().catch(()=>{}));
        await context.routeWebSocket('**/*',s=>s.close());
        let requests=0;
        await context.route('**/*',r=>(++requests<=160?route(r):r.abort()).catch(()=>r.abort().catch(()=>{})));
        row.issue='runner';
        await page.goto(host,{timeout:10000});
        const viewport=await page.evaluate(async()=>(await import('/preview.js')).galleryViewport);
        await page.setViewportSize(viewport);
        await page.evaluate(async doc=>{
            const {Preview}=await import('/preview.js');
            const player=new Preview(document.body,{state(){},logs(){},fps(){},reset(){}},'capture');
            player.update(doc,'open');
        },d.document);
        const canvas=page.frameLocator('iframe[title="Thumbnail preview"]').locator('canvas[data-tile-canvas]').first();
        row.issue='no canvas';
        await canvas.waitFor({timeout:11000});
        for(let attempt=0;attempt<3;attempt++){
            await page.waitForTimeout(1100+attempt*650);
            row.issue='capture';
            row.canvas=await canvas.evaluate(c=>[c.width,c.height],undefined,{timeout:3000});
            // Read the composited frame, including static WebGL scenes whose
            // drawing buffer was already cleared after the initial render.
            const src=await page.screenshot({timeout:5000,scale:'css'});
            if(!hasDetail(src,row.canvas[0]/row.canvas[1])){row.issue='blank';continue;}
            const raw=await page.evaluate(async data=>{
                const image=new Image();
                image.src='data:image/png;base64,'+data;
                await image.decode();
                const out=document.createElement('canvas');
                out.width=640;out.height=360;
                const ctx=out.getContext('2d');
                ctx.imageSmoothingQuality='high';
                ctx.drawImage(image,0,0,out.width,out.height);
                return out.toDataURL().split(',')[1];
            },src.toString('base64'));
            const bytes=PNG.sync.write(PNG.sync.read(Buffer.from(raw,'base64')),{colorType:6});
            if(bytes.length>1_100_000){row.issue='size';continue;}
            writeFileSync(join(dir,i+'.png'),bytes);
            row.bytes=bytes.length;
            row.sha=digest(bytes);
            delete row.issue;
            break;
        }
    }catch(error){row.failure=error.name;}
    finally{clearTimeout(deadline);await context?.close().catch(()=>{});}
    return row;
}
let next=0;
async function worker(){
    while(next<batch.targets.length){
        const i=next++;
        if(batch.results[i]?.sha)continue;
        const result=await capture(batch.targets[i],i);
        batch.results[i]=result;
        batch.ended=Date.now();
        writeFileSync(file,JSON.stringify(batch,null,2));
        console.log(i,result.issue||result.bytes);
    }
}
try{await Promise.all([worker(),worker(),worker()]);}finally{proxy.close();await browser.close();}
