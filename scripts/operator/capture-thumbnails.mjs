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

// Bundle the editor's real Preview class. The browser gets only the built runner,
// public documents, Pixi builds and reviewed sample textures, never a site session.
const bundle=await build({entryPoints:['web/src/preview.ts'],bundle:true,write:false,format:'esm'});
const host='https://capture.invalid';
const html=readFileSync('runner/dist/preview.html','utf8');
const runner=html.match(/src="(\/runner\/bootstrap-[a-f0-9]+\.js)"/)[1];
const files=new Map([
    ['/', ['text/html','<!doctype html><style>body{margin:0;overflow:hidden;height:100vh}iframe{border:0;position:absolute;left:50%;top:50%}</style><body></body>']],
    ['/preview.js',['application/javascript',bundle.outputFiles[0].text]],
    ['/preview.html',['text/html',html]],
    [runner,['application/javascript',readFileSync('runner/dist'+runner)]]
]);
const textures=['https://pixijs.io/examples/examples/assets/bunny.png','https://pixijs.com/assets/bunny.png','https://pixijs.com/assets/p2.jpeg'];
const cache=new Map();
async function route(request){
    const req=request.request(),url=new URL(req.url());
    if(req.method()!=='GET'||url.username||url.password)return request.abort();
    if(url.origin===host&&files.has(url.pathname)){
        const [contentType,body]=files.get(url.pathname);
        return request.fulfill({contentType,body});
    }
    const pixi=/^https:\/\/cdn\.jsdelivr\.net\/npm\/pixi\.js(?:-legacy)?@[\w.-]+\/[\w./-]+\.js$/.test(url.href);
    if(!pixi&&!textures.includes(url.href))return request.abort();
    if(!cache.has(url.href)){
        cache.set(url.href,fetch(url.href,{redirect:'error',signal:AbortSignal.timeout(15000)}).then(async res=>{
            assert(res.ok);
            return Buffer.from(await res.arrayBuffer());
        }).catch(error=>{cache.delete(url.href);throw error;}));
    }
    return request.fulfill({body:await cache.get(url.href),contentType:pixi?'application/javascript':
        url.pathname.endsWith('.png')?'image/png':'image/jpeg',headers:{'access-control-allow-origin':'*'}});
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
const browser=await chromium.launch({channel:'chrome',chromiumSandbox:true,
    env:Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|localappdata|temp|tmp|windir|programfiles|userprofile)$/i.test(k))),
    args:['--force-webrtc-ip-handling-policy=disable_non_proxied_udp','--disable-background-networking','--disable-extensions','--use-angle=swiftshader']});
async function capture({slug,hash,prior},i){
    assert(/^[a-zA-Z0-9_~-]+$/.test(slug));
    const row={slug,i,prior,issue:'snapshot'};
    let context;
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
        const page=await context.newPage();
        context.on('page',p=>p.close().catch(()=>{}));
        await context.routeWebSocket('**/*',s=>s.close());
        await context.route('**/*',r=>route(r).catch(()=>r.abort().catch(()=>{})));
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
    finally{await context?.close().catch(()=>{});}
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
try{await Promise.all([worker(),worker(),worker()]);}finally{await browser.close();}
