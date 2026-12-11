import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,open} from 'node:fs/promises';
import {dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from '@playwright/test';
import {PNG} from 'pngjs';
import {S3Client,ListObjectsV2Command} from '@aws-sdk/client-s3';
import {staging,observerPool,observeDelivery} from './provider.mjs';
import {quotaChecks,rateCheck} from './quota.mjs';
import {signedRequests} from './session.mjs';

function assertCheck(ok,label) { if(!ok)throw Error(label); }
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
async function read(url,method='GET') {
  const r=await fetch(url,{method,redirect:'error',credentials:'omit',signal:AbortSignal.timeout(20000)});
  const bytes=Buffer.from(await r.arrayBuffer());
  return {status:r.status,bytes,etag:r.headers.get('etag'),cache:r.headers.get('x-playground-cache'),
    origin:r.headers.get('x-playground-origin'),colo:r.headers.get('cf-ray')?.split('-').at(-1),
    cors:r.headers.get('access-control-allow-origin'),mime:r.headers.get('content-type'),requestId:r.headers.get('x-request-id')};
}
function deliveryMetric(r){return {status:r.status,bytes:r.bytes.length,sha256:hash(r.bytes),etag:r.etag,cache:r.cache,origin:r.origin,colo:r.colo};}
async function pair(url,record) {
  const cold=await read(url),warm=await read(url);
  Object.assign(record,{cold:deliveryMetric(cold),warm:deliveryMetric(warm)});
  assert.equal(cold.status,200);assert.equal(warm.status,200);
  assert.equal(cold.cache,'MISS');assert.equal(cold.origin,'object-storage');assert.equal(warm.cache,'HIT');assert.equal(warm.origin,'edge');
  assert.ok(cold.colo);assert.equal(cold.colo,warm.colo);assertCheck(cold.bytes.equals(warm.bytes),'Read bytes changed');
  assert.ok(cold.etag);assert.equal(warm.etag,cold.etag);
  return cold;
}
async function inventory(pool) {
  const {rows:[db]}=await pool.query(`SELECT (SELECT count(*)::int FROM playground) AS projects,(SELECT count(*)::int FROM asset) AS assets,
    (SELECT count(*)::int FROM account) AS accounts,(SELECT count(*)::int FROM cloud_save) AS saves`);
  const s3=new S3Client({endpoint:process.env.AWS_ENDPOINT_URL_S3,region:process.env.AWS_REGION,forcePathStyle:true,
    credentials:{accessKeyId:process.env.AWS_ACCESS_KEY_ID,secretAccessKey:process.env.AWS_SECRET_ACCESS_KEY}});
  const objects={};
  try {
    for(const name of ['SNAPSHOT_BUCKET','MEDIA_BUCKET']){
      let count=0,token;
      do {
        const result=await s3.send(new ListObjectsV2Command({Bucket:process.env[name],ContinuationToken:token}));
        count+=result.KeyCount??0;token=result.NextContinuationToken;
      }while(token);
      objects[name]=count;
    }
  } catch {return {db,objects:null};}
  finally{s3.destroy();}
  return {db,objects};
}
async function browserSlice(page,pool,receipt) {
  const marker='// acceptance '+randomUUID(),before=await inventory(pool);
  await page.goto(staging.app+'/new');
  await page.waitForFunction(()=>performance.getEntriesByName('pixi:navigation-to-frame').length>0,{},{timeout:90000});
  await page.getByRole('button',{name:'Files',exact:true}).click();
  await page.getByRole('button',{name:'Open src/orbit.ts',exact:true}).click();
  const source=page.getByRole('textbox',{name:'Source editor',exact:true});
  const text=await source.inputValue();
  // Change the imported helper's actual render color; a run-scoped rendered-frame mark confirms the rebuild drew.
  const edited=text.replace(/^export const color = 0x[0-9a-f]{6};/m,'export const color = 0x24c890;')+'\n'+marker+'\n';
  assert.notEqual(edited.split('\n')[0],text.split('\n')[0]);
  await source.fill(edited);
  await page.getByRole('button',{name:'Preview',exact:true}).click();
  await page.waitForFunction(()=>performance.getEntriesByName('pixi:edit-to-frame').length>0,{},{timeout:45000});
  receipt.guestTimings=await page.evaluate(()=>performance.getEntriesByType('measure').filter(m=>m.name.startsWith('pixi:'))
    .map(m=>({name:m.name,ms:m.duration,generation:m.detail?.generation})));
  const after=await inventory(pool);assert.deepEqual(before,after);
  receipt.guestCloudWrites={databaseDelta:0,objectDelta:before.objects!==null?0:null};
  const signIn={visitedGitHub:false};
  const visited=frame=>{if(frame===page.mainFrame() && new URL(frame.url()).hostname==='github.com')signIn.visitedGitHub=true;};
  page.on('framenavigated',visited);
  try {
    await page.getByRole('button',{name:'Save',exact:true}).click();
    const saved=page.waitForResponse(r=>r.url()===staging.app+'/api/v2/playgrounds' && r.request().method()==='POST',{timeout:600000});
    saved.catch(()=>{}); // An abandoned attended login must not leave an unhandled rejection.
    await page.getByRole('button',{name:'Continue with GitHub',exact:true}).click();
    console.log('Complete GitHub sign-in in the open staging browser. The run resumes after the app confirms Save.');
    const response=await saved;
    assert.equal(response.status(),201);
    const result=await response.json();
    assert.equal(result.published,true);assert.equal(result.snapshot.document.files['src/orbit.ts'],edited);
    assertCheck(signIn.visitedGitHub,'GitHub sign-in page was not observed');
    await page.waitForURL(staging.app+'/p/'+encodeURIComponent(result.slug),{timeout:45000});
    receipt.signIn={provider:'GitHub',attended:true,returnedToDraft:true,explicitSaveStatus:201};
    return result;
  } finally {page.off('framenavigated',visited);}
}
async function verifyVisibility({api,slug,title,owner}) {
  const project='/playgrounds/'+slug,states=[];
  for(const [visibility,listed] of [['unlisted',false],['public',true]]){
    const update=await api('PATCH',project+'/visibility',{visibility});assert.equal(update.data?.feedPublished,true);
    const [feed,search,creator,share,library]=await Promise.all([
      read(staging.app+'/api/v2/playgrounds'),read(staging.app+'/api/v2/playgrounds?q='+encodeURIComponent(title)),
      read(staging.app+'/api/v2/creators/'+owner+'/playgrounds'),read(staging.app+'/api/v2'+project),api('GET','/me/playgrounds')]);
    for(const result of [feed,search,creator])assert.equal(JSON.parse(result.bytes).items.some(p=>p.slug===slug),listed);
    assert.equal(JSON.parse(share.bytes).visibility,visibility);assert.equal(library.ok,true);
    states.push({visibility,searchTotal:JSON.parse(search.bytes).total,creatorTotal:JSON.parse(creator.bytes).total,
      libraryCount:library.data.total,directStatus:share.status});
  }
  assert.equal(states[1].creatorTotal-states[0].creatorTotal,1);
  return states;
}
export async function runStagingChecks(page,{commit,receipt,pool}) {
  assert.match(commit,/^[a-f0-9]{40}$/);
  const env=JSON.parse((await read(staging.app+'/environment.json')).bytes);
  assert.equal(env.release,commit);
  const owned=new Set();
  const project=await browserSlice(page,pool,receipt);
  const {slug,snapshot}=project;
  owned.add(slug);
  const api=await signedRequests(page);
  const publicUrl=staging.app+'/api/v2/playgrounds/'+encodeURIComponent(slug);
  const route='/playgrounds/'+slug;
  const control=async()=>{
    const r=await read(staging.app+'/api/v2/playgrounds?q=generated-observer-control');
    assert.equal(r.status,200);assert.ok(r.requestId);return r.requestId;
  };
  const fresh=await page.context().browser().newContext({viewport:{width:1280,height:800}});
  try {
    receipt.snapshot={};
    // The OAuth callback may mount the saved route and warm it. An explicit owner PUT purges its URL before measuring.
    const again=await api('PUT',route,{document:snapshot.document});assert.equal(again.data?.published,true);
    const first=await observeDelivery({pool,control,receipt:receipt.snapshot,label:'cold and repeat exact-slug snapshot',
      storageKey:'snapshots/v1/'+slug+'.json',act:()=>pair(publicUrl,receipt.snapshot)});
    assertCheck(JSON.parse(first.bytes).document.files['src/orbit.ts']===snapshot.document.files['src/orbit.ts'],'Published guest edit differs');
    const anonymous=await fresh.newPage();
    await anonymous.goto(staging.app+'/p/'+slug);
    await anonymous.waitForFunction(()=>performance.getEntriesByName('pixi:navigation-to-frame').length>0,{},{timeout:90000});
    receipt.freshSignedOut={status:'pass',profile:'new empty browser context',
      renderMs:await anonymous.evaluate(()=>performance.getEntriesByName('pixi:navigation-to-frame')[0].duration)};
    const title='Synthetic acceptance '+randomUUID(),draft=structuredClone(snapshot.document);
    draft.files['src/orbit.ts']+='\n// explicit replacement';
    const replacement=await api('PUT',route,{document:draft,title});
    assert.equal(replacement.data?.published,true);
    const replaced=await read(publicUrl);
    assert.equal(replaced.cache,'MISS');assert.notEqual(replaced.etag,first.etag);
    // Cloudflare marks the tag weak when it compresses the published representation.
    assert.equal(replaced.etag?.replace(/^W\//,''),replacement.data.etag);
    assert.equal('"'+hash(replaced.bytes)+'"',replacement.data.etag);
    assertCheck(JSON.parse(replaced.bytes).document.files['src/orbit.ts']===draft.files['src/orbit.ts'],'Replacement missing');
    receipt.afterSave=deliveryMetric(replaced);
    receipt.visibility=await verifyVisibility({api,slug,title,owner:snapshot.owner.id});
    const other='/playgrounds/SyntheticOwnerV2';
    const parent=await read(staging.app+'/api/v2'+other);
    assert.equal(parent.status,200);
    const fixture=JSON.parse(parent.bytes);assert.notEqual(fixture.owner.id,snapshot.owner.id);
    const denial=[];
    for(const [method,suffix,data] of [['PUT','',{document:fixture.document}],['POST','/attachments?path=denied.json',{testBytes:'e30='}],['DELETE','',undefined]]){
      const denied=await api(method,other+suffix,data);denial.push(denied.status);assert.equal(denied.status,403);
    }
    const fork=await api('POST',other+'/forks',{document:fixture.document,title:'Synthetic fixture fork',visibility:'unlisted'});
    if(fork.data?.slug)owned.add(fork.data.slug);assert.equal(fork.data?.published,true);
    assert.equal(fork.data.snapshot.owner.id,snapshot.owner.id);
    const parentAfter=await read(staging.app+'/api/v2'+other);
    assertCheck(parent.bytes.equals(parentAfter.bytes),'Different-owner parent changed');
    receipt.ownership={ownSave:true,deniedPutUploadDelete:denial,foreignFork:true,parentUnchanged:true};
    const image=new PNG({width:2,height:2});image.data.fill(255);
    const texture=PNG.sync.write(image);
    const attachment=await api('POST',route+'/attachments?path=acceptance.png',{testBytes:texture.toString('base64')});
    assert.equal(attachment.data?.published,true);
    const ref=attachment.data.snapshot.document.assets['acceptance.png'];
    assert.equal(new URL(ref.url).origin,staging.media);
    receipt.texture={};
    const key=new URL(ref.url).pathname.slice(1);
    const media=await observeDelivery({pool,control,receipt:receipt.texture,label:'cold and repeat credentialless texture',storageKey:key,
      act:()=>pair(ref.url,receipt.texture)});
    assertCheck(texture.equals(media.bytes),'Published texture bytes differ');assert.equal(media.cors,'*');
    const head=await read(ref.url,'HEAD');assert.equal(head.status,200);assert.equal(head.mime,'image/png');assert.equal(head.cors,'*');
    const endpoint=new URL(process.env.AWS_ENDPOINT_URL_S3);
    endpoint.pathname=endpoint.pathname.replace(/\/$/,'')+'/'+encodeURIComponent(process.env.MEDIA_BUCKET)+'/'+key;
    const raw=await read(endpoint.href);assert.equal(raw.status,200);assertCheck(texture.equals(raw.bytes),'Public origin bytes differ');
    endpoint.pathname=endpoint.pathname.slice(0,-key.length);endpoint.search='list-type=2&max-keys=0';
    const list=await read(endpoint.href);
    assertCheck([401,403,404].includes(list.status),'Public media origin permits listing');
    receipt.texture.rawPublicGet=raw.status;receipt.texture.rawAnonymousList=list.status;receipt.texture.headStatus=head.status;
    const textured=structuredClone(attachment.data.snapshot.document);
    textured.files[textured.entry]+='\n'+[
      "const { Assets, Sprite } = await import('pixi.js');",
      'const texture = await Assets.load('+JSON.stringify(ref.url)+');',
      'const sprite = new Sprite(texture);',
      'sprite.width = 48; sprite.height = 48; app.stage.addChild(sprite);',
      'app.renderer.render(app.stage);',
      "document.body.dataset.acceptanceTexture = texture.width + 'x' + texture.height;"
    ].join('\n');
    const textureSave=await api('PUT',route,{document:textured});
    assert.equal(textureSave.data?.published,true);
    await anonymous.goto(staging.app+'/p/'+slug);
    const textureBody=anonymous.frameLocator('iframe[title="Playground preview"]').locator('body[data-acceptance-texture="2x2"]');
    await textureBody.waitFor({state:'attached',timeout:90000});
    const browserTexture=await textureBody.evaluate(async(_body,url)=>{
      const resource=await fetch(url,{credentials:'omit'}),blob=await resource.blob(),bitmap=await createImageBitmap(blob);
      return {status:resource.status,width:bitmap.width,height:bitmap.height};
    },ref.url);
    assert.deepEqual(browserTexture,{status:200,width:2,height:2});receipt.texture.signedOutOpaqueFrame={...browserTexture,pixiRender:true};
    assert.equal((await api('DELETE',route+'/attachments/'+ref.id)).data?.published,true);
    assert.equal((await read(ref.url)).status,404);
    receipt.capacity={};await quotaChecks(pool,api,receipt.capacity);
    receipt.saveRate={};await rateCheck(pool,api,receipt.saveRate);
    assert.equal((await api('DELETE',route)).data?.deleted,true);owned.delete(slug);
    assert.equal((await read(publicUrl)).status,404);
    const removedSearch=await read(staging.app+'/api/v2/playgrounds?q='+encodeURIComponent(title));
    assert.equal(JSON.parse(removedSearch.bytes).total,0);
    receipt.deletion={snapshot:404,searchTotal:0,texture:404};
    for(const metric of [receipt.snapshot,receipt.texture]){
      assert.equal(metric.sql?.status,'pass','Project SQL count needs positive controls');
      assert.equal(metric.function?.status,'pass','Function invocation count needs positive controls');
      assert.equal(metric.storage?.status,'observed','Storage origin GET needs provider evidence');
    }
    assert.equal(receipt.guestCloudWrites.objectDelta,0,'Staging object inventory unavailable');
  } finally {
    await fresh.close();
    const pending=[];
    for(const slug of owned) {
      const deleted=await api('DELETE','/playgrounds/'+slug).catch(()=>null);
      if(!deleted?.data?.deleted)pending.push(slug);
    }
    receipt.cleanup={pendingSyntheticSlugs:pending};
    assert.equal(pending.length,0,'Synthetic account fixture cleanup incomplete');
  }
}
async function main(){
  const [, ,commit,receiptPath]=process.argv;
  if(!commit || !receiptPath)throw Error('Usage: node api/acceptance/staging.mjs <integrated-main-sha> <receipt.json>');
  const pool=observerPool();
  await mkdir(dirname(receiptPath),{recursive:true});
  const output=await open(receiptPath,'wx');
  const receipt={environment:'hosted staging',commit,branch:staging.branch,started:new Date().toISOString()};
  let browser;
  try {
    const browserEnv={...process.env};
    for(const key of Object.keys(browserEnv)){
      if (/^(NEON_|AWS_|CLOUDFLARE_|CF_|DATABASE_URL$|RUNTIME_DATABASE_URL$|MIGRATION_DATABASE_URL$|GH_TOKEN$|GITHUB_TOKEN$)/i.test(key)) delete browserEnv[key];
    }
    browser=await chromium.launch({headless:false,channel:process.env.PLAYWRIGHT_CHANNEL || undefined,env:browserEnv});
    const context=await browser.newContext({viewport:{width:412,height:870},hasTouch:true,isMobile:true});
    await runStagingChecks(await context.newPage(),{pool,commit,receipt});
    receipt.status='pass';
  }catch(error){
    receipt.status='incomplete';
    // Avoid serializing assertion values (project bodies, headers, account identifiers) to operator receipts.
    const site=error.stack?.split('\n').find(line=>line.includes('/acceptance/')||line.includes('\\acceptance\\'));
    receipt.failure={kind:error.name,site:site?.trim()};
    console.error('Staging acceptance incomplete',receipt.failure);
    process.exitCode=1;
  }finally{
    await browser?.close();await pool.end();receipt.finished=new Date().toISOString();
    try {await output.writeFile(JSON.stringify(receipt,null,2)+'\n');} finally {await output.close();}
    console.log('Receipt written to '+receiptPath);
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await main();
