/* global document */
// Local compatibility comparison. Only public runtime bytes and synthetic fixtures can be supplied to CI.
import {execFileSync} from 'node:child_process';
import {mkdir, readFile, readdir, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium} from '@playwright/test';
import {PNG} from 'pngjs';
import ts from 'typescript';
import {classicDocument,digest} from '../src/source.mjs';
import pins from '../legacy-pins.json' with {type:'json'};

const [v1Root,assetDir,output,archive]=process.argv.slice(2);
if(!v1Root || !assetDir || !output) throw Error('Expected <v1 worktree> <verified legacy files> <private output> [rehearsal report]');
if(archive && process.env.CI) throw Error('Private archive playback runs only on the operator workstation');
if(execFileSync('git',['-C',v1Root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!=='fda63c9a6c9441d8fe8f1b405b1f39814c769d38') throw Error('v1 baseline mismatch');
const baseline=(await build({entryPoints:[join(v1Root,'client/src/results.ts')],bundle:true,format:'iife',write:false})).outputFiles[0].contents;
const previewHtml=await readFile('runner/dist/preview.html','utf8');
const runnerPath=previewHtml.match(/src="(\/runner\/[\w-]+\.js)"/)[1];
const runner=await readFile('runner/dist'+runnerPath);
await mkdir(output,{recursive:true});
const origin='http://localhost:8080';
const fixtureOrigin='https://playback.example.invalid';
const source=(version,ordered=false)=>{
  if(version==='release') return `(async()=>{const app=new PIXI.Application(); await app.init({width:160,height:96,background:0x112233,autoStart:false});document.body.appendChild(app.canvas);app.stage.addChild(new PIXI.Graphics().rect(20,20,60,40).fill(0xe04070));app.render();})()`;
  return `const app=new PIXI.Application({width:160,height:96,backgroundColor:0x112233,autoStart:false});document.body.appendChild(app.view);
    const g=new PIXI.Graphics();g.beginFill(${ordered?"window.playbackOrder===12?0xe04070:0xff00ff":"0xe04070"});g.drawRect(20,20,60,40);g.endFill();app.stage.addChild(g);app.renderer.render(app.stage);`;
};
function fixture(name,selector,text,scripts=[],extra={}) {
  const row={id:1,pixiVersion:selector,source:text,utf8Digest:digest(text),autoUpdate:1};
  return {name,doc:classicDocument(row,scripts.map((url,i)=>({id:i+1,url}))),...extra};
}
const cases=[
  fixture('v4','v4.8.8',source('v4')),
  fixture('v5-ordered','v5.0.4',source('v5',true),[fixtureOrigin+'/a.js',fixtureOrigin+'/b.js']),
  fixture('v6-phone','v6.5.10',source('v6'),[],{phone:true}),
  fixture('release','release',source('release')),
  fixture('custom-large-unicode',fixtureOrigin+'/runtime.js','/*'+ 'λ'.repeat(262145)+'*/\n'+source('v5'),[],{fixtureRuntime:'v5.0.4'}),
  fixture('scheme-relative','//playback.example.invalid/runtime.js',source('v5'),[],{fixtureRuntime:'v5.0.4'}),
  fixture('missing-image','v4.8.8',source('v4')+'\nnew Image().src="'+fixtureOrigin+'/missing.png";'),
  fixture('missing-script','v4.8.8',source('v4'),[fixtureOrigin+'/missing.js']),
  fixture('unresolved-relative','master','document.body.append(PIXI.VERSION)',[],{expectedCanvas:false}),
  fixture('native-with-unresolved-runtime','master',
    "const c=document.createElement('canvas');c.width=60;c.height=40;document.body.appendChild(c);const g=c.getContext('2d');g.fillStyle='#102030';g.fillRect(0,0,60,40);g.fillStyle='#aaa';g.fillRect(5,5,20,10);"),
];

// Select only straight-line local drawing examples for private browser playback.
// The isolated frame also receives a deny-by-default resource router in a fresh browser context.
const names=new Set('PIXI document window innerWidth innerHeight body appendChild append Application autoDetectRenderer CanvasRenderer WebGLRenderer Container Graphics Rectangle Sprite Point renderer view canvas stage addChild render beginFill endFill drawRect drawCircle drawRoundedRect lineStyle moveTo lineTo position x y set width height backgroundColor transparent antialias resolution autoStart forceCanvas preserveDrawingBuffer alpha rotation scale pivot graphicsData fillColor tint roundPixels autoResize screen clear start stop rendererOptions interactive buttonMode console log'.split(' '));
const nodes=new Set(['SourceFile','EndOfFileToken','FirstStatement','VariableDeclarationList','VariableDeclaration','Identifier','NewExpression','CallExpression','PropertyAccessExpression','ExpressionStatement','ObjectLiteralExpression','PropertyAssignment','TrueKeyword','FalseKeyword','FirstLiteralToken','StringLiteral','BinaryExpression','EqualsToken','SlashToken','AsteriskToken','PlusToken','MinusToken','PrefixUnaryExpression','ParenthesizedExpression','EmptyStatement']);
function straightLine(code) {
  if(code.length>4000 || !code.includes('Graphics') || !code.includes('appendChild')) return false;
  const tree=ts.createSourceFile('demo.js',code,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS);
  if(tree.parseDiagnostics.length) return false;
  const known=new Set(names);
  let ok=true;
  function visit(node) {
    if(!ok) return;
    if(!nodes.has(ts.SyntaxKind[node.kind])) {ok=false;return;}
    if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name)) known.add(node.name.text);
    if(ts.isIdentifier(node)&&!known.has(node.text)) {ok=false;return;}
    ts.forEachChild(node,visit);
  }
  visit(tree);
  return ok;
}
if(archive) {
  const ids=new Map((await readFile(join(archive,'reconciliation.ndjson'),'utf8')).trimEnd().split('\n').map(line=>{
    const {id,snapshot}=JSON.parse(line);return [snapshot,id];
  }));
  const chosen=new Map();
  const dir=join(archive,'objects/snapshots/snapshots/v1');
  for(const file of await readdir(dir)) {
    const bytes=await readFile(join(dir,file));
    const {document:doc}=JSON.parse(bytes);
    const match=/^v([4567])\./.exec(doc.runtime.selector);
    if(!match || doc.packages.length || !straightLine(doc.files['demo.js'])) continue;
    const mapped=classicDocument({id:1,source:doc.files['demo.js'],utf8Digest:digest(doc.files['demo.js']),pixiVersion:doc.runtime.selector,autoUpdate:doc.settings.live?1:0},[]);
    if(!mapped.runtime.artifact) continue;
    if(doc.runtime.artifact?.sha256!==mapped.runtime.artifact.sha256 ||
        doc.runtime.artifact?.url!==mapped.runtime.artifact.url) throw Error('Published snapshot lost its pinned runtime');
    const id=ids.get(digest(bytes));
    if(id===undefined) throw Error('Snapshot outside the verified reconciliation');
    if(!chosen.has(match[1]) || id<chosen.get(match[1]).id) {
      chosen.set(match[1],{id,name:'archive-v'+match[1]+'-id-'+id,doc});
    }
  }
  cases.push(...chosen.values());
}

const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL || undefined,
  args:['--enable-unsafe-swiftshader'],chromiumSandbox:true});
const report={browser:browser.version(),reader:process.version,cases:[]};
try {
  for(const sample of cases.filter(s=>!process.env.REPLAY_CASE || s.name===process.env.REPLAY_CASE)) {
    const d=sample.doc;
    const activeRuntime=d.runtime.artifact ?? (sample.fixtureRuntime &&
      fixture('runtime',sample.fixtureRuntime,'').doc.runtime.artifact);
    const pin=activeRuntime&&pins.find(p=>p.pinned===(sample.fixtureRuntime?fixture('runtime',sample.fixtureRuntime,'').doc.runtime.resolvedFrom:d.runtime.resolvedFrom));
    if(activeRuntime&&!pin)throw Error('Missing v1 reference pin');
    const original=pin?await readFile(join(assetDir,pin.sha256+'.js')):null;
    if(original&&digest(original)!==pin.sha256)throw Error('Historical runtime integrity mismatch');
    const bytes=activeRuntime?Buffer.from(await (await fetch(activeRuntime.url,
      {redirect:'error',signal:AbortSignal.timeout(30000)})).arrayBuffer()):null;
    if(bytes && digest(bytes)!==activeRuntime.sha256) throw Error('Runtime integrity mismatch');
    const row={name:sample.name,...(pin?{originalSha256:pin.sha256,cdnSha256:activeRuntime.sha256}:{})};
    for(const implementation of ['v1','v2']) {
      const context=await browser.newContext({serviceWorkers:'block',viewport:sample.phone?{width:390,height:844}:{width:1280,height:800}});
      try {
        await context.routeWebSocket('**/*',socket=>socket.close());
        await context.route('**/*',async route=>{
          const u=new URL(route.request().url());
          let body, type='application/javascript', headers={};
          if(u.href===origin+'/') {body='<!doctype html><style>*{margin:0}iframe{width:100vw;height:100vh;border:0}</style>';type='text/html';}
          else if(u.href===origin+'/old') {body='<!doctype html><style>body,html{margin:0;padding:0;width:100%;height:100%;overflow:hidden}canvas{float:left}</style><script src="/v1.js"></script>';type='text/html';}
          else if(u.href===origin+'/v1.js') body=Buffer.from(baseline);
          else if(u.href===origin+'/preview.html') {body=previewHtml;type='text/html';}
          else if(u.href===origin+runnerPath) body=runner;
          else if(activeRuntime && u.href===activeRuntime.url) {body=bytes;headers={'access-control-allow-origin':'*'};}
          else if(bytes && (u.href===pin.url || u.href===d.runtime.url || u.href==='https://d157l7jdn8e5sf.cloudfront.net/'+d.runtime.selector+'/pixi.js' || sample.fixtureRuntime && u.href===new URL(d.runtime.selector,origin).href)) {
            body=original;if(sample.fixtureRuntime) headers={'access-control-allow-origin':'*'};
          }
          else if(u.href===fixtureOrigin+'/a.js' || u.href===fixtureOrigin+'/b.js') {
            body=u.pathname==='/a.js'?'window.playbackOrder=1;':'window.playbackOrder=window.playbackOrder*10+2;';
            headers={'access-control-allow-origin':'*'};
          } else return route.abort('blockedbyclient');
          await route.fulfill({body,contentType:type,headers});
        });
        const page=await context.newPage();
        await page.goto(origin);
        const start=performance.now();
        await page.evaluate(async ({implementation,d})=>{
          const frame=document.createElement('iframe');
          frame.setAttribute('sandbox','allow-scripts');
          const loaded=new Promise(resolve=>frame.onload=resolve);
          frame.src=implementation==='v1'?'/old':'/preview.html';document.body.append(frame);
          await loaded;
          if(implementation==='v1') {
            frame.contentWindow.postMessage({contents:d.files[d.entry],pixiVersion:d.runtime.selector,externaljs:d.packages},'*');
          } else {
            const id=crypto.randomUUID(), {port1,port2}=new MessageChannel();
            port1.onmessage=async ({data})=>{
              if(data.id!==id || data.type!=='connected') return;
              let pixi;
              if(d.runtime.artifact) {
                const response=await fetch(d.runtime.artifact.url);
                pixi=await response.arrayBuffer();
                const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',pixi)),n=>n.toString(16).padStart(2,'0')).join('');
                if(actual!==d.runtime.artifact.sha256) throw Error('CDN readback mismatch');
              }
              port1.postMessage({id,type:'start',payload:{mode:'classic',pixi,runtime:d.runtime.url,code:d.files[d.entry],
                css:'',imports:{},scripts:d.packages.map(s=>s.url),origins:['https://playback.example.invalid']}},pixi?[pixi]:[]);
            };
            frame.contentWindow.postMessage({id,type:'connect'},'*',[port2]);
          }
        },{implementation,d});
        const canvas=page.frameLocator('iframe').locator('canvas').first();
        let visible=true;
        try {await canvas.waitFor({state:'visible',timeout:sample.expectedCanvas===false?1800:6500});}
        catch {visible=false;}
        if(!visible){row[implementation]={canvas:false};continue;}
        const latency=Math.round(performance.now()-start);
        // Legacy Application can attach the canvas before its ticker draws. Wait for stable visible output.
        let png,image,pixels,last='',colors,stable=false;
        for(let attempt=0;attempt<8;attempt++) {
          await page.waitForTimeout(125);
          png=await canvas.screenshot();
          image=PNG.sync.read(png);
          pixels=digest(image.data);
          colors=new Set();
          for(let i=0;i<image.data.length && colors.size<16;i+=4) colors.add(image.data.readUInt32BE(i));
          if(colors.size>1 && pixels===last) {stable=true;break;}
          last=pixels;
        }
        const filename=sample.name+'-'+implementation+'.png';
        await writeFile(join(output,filename),png);
        row[implementation]={canvas:true,colors:colors.size,width:image.width,height:image.height,
          pngSha256:digest(png),pixels,stable,latency};
      } finally {await context.close();}
    }
    row.pass=sample.expectedCanvas===false ? !row.v1.canvas&&!row.v2.canvas :
      !!row.v1.canvas && !!row.v2.canvas && row.v1.stable && row.v2.stable && row.v1.width===row.v2.width &&
      row.v1.height===row.v2.height && row.v1.pixels===row.v2.pixels;
    report.cases.push(row);
    console.log(row.name,row.pass?'matched':'different');
  }
} finally {
  await browser.close();
  await writeFile(join(resolve(output),'playback.json'),JSON.stringify(report,null,2));
}
if(report.cases.some(row=>!row.pass) || archive && !report.cases.some(row=>row.name.startsWith('archive-'))) process.exitCode=1;
