import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import pg from 'pg';
import {starterDocument} from '@pixi-playground/shared';
import {dbBytes,limits} from '../dist/accounting.js';
import {jwtVerifier} from '../dist/auth.js';
import {migrate} from '../dist/migrate.js';
import {seedFixtures} from '../dist/fixtures.js';
import {handler} from '../dist/handler.js';
import {quotaChecks,rateCheck} from '../acceptance/quota.mjs';

const url=process.env.TEST_DATABASE_URL;
if (!url || !['localhost','127.0.0.1','[::1]'].includes(new URL(url).hostname)) throw Error('TEST_DATABASE_URL must identify disposable loopback Postgres');
const admin=new pg.Pool({connectionString:url});
let jwksServer,verify,grant;
before(async()=>{
  const key=await generateKeyPair('ES256',{extractable:true});
  const jwk={...await exportJWK(key.publicKey),alg:'ES256',kid:'fixture'};
  jwksServer=createServer((_req,res)=>res.end(JSON.stringify({keys:[jwk]}))).listen(0,'127.0.0.1');
  await once(jwksServer,'listening');
  const iss='http://127.0.0.1:'+jwksServer.address().port;
  verify=jwtVerifier(iss,iss+'/keys','ES256','pixi-tests');
  const tokens=new Map();
  grant=async subject=>{
    if (!tokens.has(subject)) tokens.set(subject,await new SignJWT({name:subject})
      .setProtectedHeader({alg:'ES256',kid:'fixture'}).setSubject(subject).setIssuer(iss).setIssuedAt().setAudience('pixi-tests')
      .setExpirationTime('1h').sign(key.privateKey));
    return tokens.get(subject);
  };
});
after(async()=>{await admin.end(); if(jwksServer)await new Promise(done=>jwksServer.close(done));});

async function fixture(t,overrides={}) {
  const schema='pixi_test_'+randomUUID().replaceAll('-',''),role=schema+'_app';
  const pool=new pg.Pool({connectionString:url,options:'-c search_path='+schema+' -c role='+role});
  await admin.query('CREATE SCHEMA '+schema);
  await admin.query('CREATE ROLE '+role+' NOLOGIN');
  t.after(async()=>{
    await pool.end();
    await admin.query('DROP SCHEMA '+schema+' CASCADE');
    await admin.query('DROP ROLE '+role);
  });
  const owner=await admin.connect();
  try {
    await owner.query('SET search_path TO '+schema);
    await migrate(owner); await migrate(owner);
    await owner.query('GRANT USAGE ON SCHEMA '+schema+' TO '+role);
    await owner.query('GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA '+schema+' TO '+role);
  } finally {await owner.query('RESET search_path'); owner.release();}
  const objects=new Map(),purges=[],logs=[];
  const store={
    fail:false,
    async put(bucket,key,bytes){if(this.fail && key.startsWith('snapshots/'))throw Error('simulated failure');objects.set(bucket+'/'+key,Buffer.from(bytes));},
    async delete(bucket,key){objects.delete(bucket+'/'+key);},
    async purge(url){purges.push(url);}
  };
  const ctx={pool,store,appOrigin:'https://app.test',mediaOrigin:'https://media.test',limits:{...limits,...overrides}};
  const app=handler(ctx,verify,event=>logs.push(event));
  async function call(method,path,subject,body) {
    const headers={origin:ctx.appOrigin};
    if(subject)headers.authorization='Bearer '+await grant(subject);
    if(body!==undefined && !Buffer.isBuffer(body)){headers['content-type']='application/json';body=JSON.stringify(body);}
    const response=await app(new Request(ctx.appOrigin+'/api/v2/'+path,{method,headers,body}));
    return {status:response.status,data:await response.json(),headers:response.headers};
  }
  const project='playgrounds';
  const save=(user,fields={})=>call('POST',project,user,{document:starterDocument(),...fields});
  const snapshot=slug=>JSON.parse(objects.get('snapshots/snapshots/v1/'+slug+'.json'));
  const feed=()=>JSON.parse(objects.get('snapshots/feeds/v1/discover.json'));
  return {ctx,call,pool,objects,purges,logs,store,save,snapshot,feed};
}

test('display names belong to the signed-in account and refresh public and unlisted bylines',async t=>{
  const {call,save,snapshot,feed,store,ctx}=await fixture(t);
  const rename=(displayName,token='Ada')=>call('PATCH','me/profile',token,{displayName});
  const a=(await save('Ada')).data.slug,b=(await save('Ada',{visibility:'unlisted'})).data.slug;
  const c=(await save('Bob')).data.slug;
  const owner=snapshot(a).owner.id,updated=snapshot(a).updatedAt;
  assert.equal((await rename('Other',null)).status,401);
  for(const name of [' ','x'.repeat(121),'a\nb',4])assert.equal((await rename(name)).status,422);
  ctx.appOrigin='https://www.pixiplayground.com';
  assert.equal((await rename('Paused')).status,503);
  ctx.publicWritesEnabled=true;
  const batches=[];
  store.purgeMany=async urls=>{batches.push(urls);};
  const result=await rename('  New name  ');
  assert.deepEqual(batches.flat().sort(),[a,b].map(slug=>ctx.appOrigin+'/api/v2/playgrounds/'+slug).sort());
  assert.equal(result.status,200);
  assert.equal(result.data.published,true);
  assert.deepEqual(result.data.account,{id:owner,displayName:'New name'});
  assert.deepEqual((await call('GET','me/playgrounds','Ada')).data.account,result.data.account);
  assert.deepEqual(snapshot(a).owner,result.data.account);
  assert.deepEqual(snapshot(b).owner,result.data.account);
  assert.equal(snapshot(c).owner.displayName,'Bob');
  assert.equal(snapshot(a).updatedAt,updated);
  assert.deepEqual(feed().items.find(x=>x.slug===a).owner,result.data.account);
  assert.equal(feed().items.some(x=>x.slug===b),false);
  assert.equal((await call('GET','playgrounds?q=New%20name')).data.total,1);
  store.fail=true;
  assert.equal((await rename('Retry name')).data.published,false);
  store.fail=false;
  assert.equal((await rename('Retry name')).data.published,true);
  assert.equal(snapshot(b).owner.displayName,'Retry name');
});
test('owners can fork their own playground and only a child exposes its public parent',async t=>{
  const {call,save,snapshot}=await fixture(t);
  const {slug}= (await save('Ada',{title:'Original'})).data;
  const parent=snapshot(slug);
  const fork=await call('POST','playgrounds/'+slug+'/forks','Ada',{title:'Copy',document:parent.document});
  assert.equal(fork.status,201);
  assert.notEqual(fork.data.slug,slug);
  assert.deepEqual(snapshot(slug),parent);
  assert.deepEqual(fork.data.snapshot.owner,parent.owner);
  const lineage=async id=>(await call('GET','playgrounds/'+id+'/lineage')).data;
  assert.deepEqual(await lineage(slug),{parent:null,sourceUnavailable:false});
  assert.equal((await lineage(fork.data.slug)).parent.slug,slug);
});
test('restricted-role guest, save, owner metadata, purge, library and visibility flow',async t=>{
  const {call,pool,objects,purges,save,snapshot,feed,store}=await fixture(t);
  assert.equal((await call('POST','playgrounds',null,{document:starterDocument()})).status,401);
  assert.equal(objects.size,0);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM account')).rows[0].n,0);
  const create=await save('Ada',{title:'100% glow',tags:['a_b'],description:'bright'});
  assert.equal(create.status,201); assert.equal(create.data.published,true); assert.ok(create.data.etag);
  const {slug}=create.data, route='playgrounds/'+slug;
  const first=snapshot(slug),creator=first.owner.id;
  assert.equal(first.visibility,'public'); assert.equal(first.title,'100% glow');
  assert.equal(feed().items[0].id,first.id);
  assert.equal((await call('GET','playgrounds?q=%25')).data.total,1);
  assert.equal((await call('GET','playgrounds?q=x%25')).data.total,0);
  assert.equal(Object.hasOwn(first,'tags'),false);
  assert.equal((await call('GET','playgrounds?q=a_b')).data.total,0);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM tag')).rows[0].n,0);
  const renamed=await call('PATCH',route+'/title','Ada',{title:' Renamed '});
  assert.equal(renamed.status,200); assert.equal(snapshot(slug).title,'Renamed');
  assert.deepEqual(snapshot(slug).document,first.document);
  assert.equal((await call('PATCH',route+'/title','Bob',{title:'No'})).status,403);
  assert.equal((await call('PATCH',route+'/title','Ada',{title:'  '})).status,422);
  assert.equal((await call('PUT',route,'Bob',{document:starterDocument()})).status,403);
  assert.equal((await call('POST',route+'/attachments?path=file.png','Bob',Buffer.from('x'))).status,403);
  assert.equal((await call('DELETE',route,'Bob')).status,403);
  for(const [visibility,count] of [['unlisted',0],['public',1]]) {
    assert.equal((await call('PATCH',route+'/visibility','Ada',{visibility})).status,200);
    assert.equal(feed().total,count);assert.equal(snapshot(slug).visibility,visibility);
    assert.equal((await call('GET','creators/'+creator+'/playgrounds')).data.total,count);
    assert.equal((await call('GET','playgrounds?q=Renamed')).data.total,count);
    const library=await call('GET','me/playgrounds','Ada');
    assert.equal(library.data.total,1); assert.equal(library.data.usage.projects,1);
    assert.equal(library.data.limits.bytes,50*1024**2); assert.equal(library.headers.get('cache-control'),'no-store');
  }
  store.fail=true;
  const doc=starterDocument();doc.files['src/orbit.ts']+='// changed';
  const failed=await call('PUT',route,'Ada',{document:doc});
  assert.equal(failed.status,200); assert.equal(failed.data.published,false); assert.equal(failed.data.slug,slug);
  assert.equal(objects.has('snapshots/snapshots/v1/'+slug+'.json'),false);
  assert.ok(purges.includes('https://app.test/api/v2/'+route));
  assert.deepEqual((await call('GET','me/'+route,'Ada')).data.document,doc);
  assert.equal((await call('GET','me/'+route,'Bob')).status,403);
  store.fail=false;
  assert.equal((await call('PUT',route,'Ada',{document:doc})).data.published,true);
  assert.deepEqual(snapshot(slug).document,doc);
  assert.equal((await call('DELETE',route,'Ada')).data.deleted,true);
  assert.equal(feed().total,0); assert.equal(objects.has('snapshots/snapshots/v1/'+slug+'.json'),false);
  assert.equal((await call('GET','me/playgrounds','Ada')).data.usage.dbBytes,0);
});

test('only the owner library includes each playground’s contribution to storage',async t=>{
  const {call,save,snapshot,feed}=await fixture(t);
  const small=(await save('Ada',{title:'Tiny',visibility:'public'})).data.snapshot;
  const large=(await save('Ada',{title:'Textures',visibility:'unlisted'})).data.snapshot;
  const path='playgrounds/'+large.slug+'/attachments?path=',bytes=Buffer.alloc(4096,65);
  for(const file of ['one.png','two.png'])assert.equal((await call('POST',path+file,'Ada',bytes)).status,200);
  const library=(await call('GET','me/playgrounds','Ada')).data;
  const sizes=new Map(library.items.map(item=>[item.slug,item.storageBytes]));
  assert.equal(sizes.get(small.slug),dbBytes(small.document,small.title,small.description,[]));
  assert.equal(sizes.get(large.slug),library.usage.dbBytes-sizes.get(small.slug)+bytes.length);
  assert.equal([...sizes.values()].reduce((sum,n)=>sum+n,0),library.usage.dbBytes+library.usage.uploadBytes);
  assert.equal('storageBytes' in snapshot(small.slug),false);
  assert.equal('storageBytes' in feed().items[0],false);
});

test('attachment limits, references, fork accounting and physical release',async t=>{
  const {call,save,snapshot,objects}=await fixture(t);
  const {slug}= (await save('Ada',{visibility:'unlisted'})).data, path='playgrounds/'+slug;
  const post=(file,bytes)=>call('POST',path+'/attachments?path='+file,'Ada',bytes);
  assert.equal((await post('bad.svg',Buffer.from('x'))).status,422);
  assert.equal((await post('empty.mp3',Buffer.alloc(0))).status,422);
  const font=await post('assets/Font.WOFF2',Buffer.from('font'));
  assert.equal(font.status,200);
  const file=font.data.snapshot.document.assets['assets/Font.WOFF2'];
  assert.equal(file.mime,'font/woff2');
  assert.match(file.url,/\.woff2$/);
  assert.equal((await call('DELETE',path+'/attachments/'+file.id+'?path=assets%2FFont.WOFF2','Ada')).status,200);
  assert.equal((await post('big.png',Buffer.alloc(limits.uploadBytes+1))).status,413);
  const bytes=Buffer.alloc(limits.uploadBytes,65);
  assert.equal((await post('tex/a.PNG',bytes)).status,200);
  const ref=snapshot(slug).document.assets['tex/a.PNG'],key='media'+new URL(ref.url).pathname;
  assert.deepEqual(objects.get(key),bytes);
  const json=Buffer.from('{ "image": "missing.png" }\r\n');
  assert.equal((await post('mesh.json',json)).status,200);
  assert.deepEqual(objects.get('media'+new URL(snapshot(slug).document.assets['mesh.json'].url).pathname),json);
  assert.equal((await post('tex/b.png',bytes)).status,200);
  assert.equal((await post('tex/a.PNG',bytes)).status,409);
  assert.equal((await call('GET','me/playgrounds','Ada')).data.usage.uploadBytes,bytes.length+json.length);
  const before=snapshot(slug);
  const child=await call('POST',path+'/forks','Bob',{document:before.document});
  assert.equal(child.status,201);assert.equal(child.data.snapshot.visibility,'unlisted');
  assert.deepEqual(child.data.snapshot.document.assets,before.document.assets);
  assert.equal((await call('GET','me/playgrounds','Bob')).data.usage.uploadBytes,bytes.length+json.length);
  assert.equal((await call('GET','playgrounds/'+child.data.slug+'/lineage')).data.parent,null);
  const unrelated=await save('Bob',{document:before.document});
  assert.equal(unrelated.status,422);
  const changed=structuredClone(before.document); changed.files['src/orbit.ts']='// fork';
  assert.equal((await call('PUT','playgrounds/'+child.data.slug,'Bob',{document:changed})).status,200);
  assert.deepEqual(snapshot(slug).document,before.document);
  assert.equal((await call('DELETE',path,'Ada')).status,200);
  assert.ok(objects.has(key)); assert.equal((await call('GET','playgrounds/'+child.data.slug+'/lineage')).data.sourceUnavailable,true);
  assert.equal((await call('DELETE','playgrounds/'+child.data.slug+'/attachments/'+ref.id,'Bob')).status,200);
  assert.equal(objects.has(key),false);
  assert.equal((await call('DELETE','playgrounds/'+child.data.slug,'Bob')).status,200);
  assert.equal([...objects.keys()].filter(k=>k.startsWith('media/')).length,0);
});

test('failed final-reference removal and failed snapshot discard are reported without logging object URLs',async t=>{
  const {call,save,store,logs}=await fixture(t);
  const saved=await save('Ada',{visibility:'unlisted'}),slug=saved.data.slug,path='playgrounds/'+slug;
  const uploaded=await call('POST',path+'/attachments?path=data.json','Ada',Buffer.from('{}'));
  const asset=uploaded.data.snapshot.document.assets['data.json'];
  store.delete=async()=>{throw Error('Simulated origin failure');};
  store.purge=async()=>{throw Error('Simulated CDN failure');};
  const removed=await call('DELETE',path+'/attachments/'+asset.id,'Ada');
  assert.equal(removed.status,200);assert.equal(removed.data.snapshot.document.assets['data.json'],undefined);
  assert.deepEqual(removed.data.pendingMedia,[{url:asset.url,originDeleted:false,cachePurged:false}]);
  assert.deepEqual(removed.data.snapshotCleanup,{originDeleted:false,cachePurged:false});
  const event=logs.at(-1);
  assert.equal(event.pendingMedia,1);assert.equal(event.publication.published,false);
  assert.equal(JSON.stringify(event).includes(asset.url),false);assert.equal(JSON.stringify(event).includes(slug),false);
});

test('seed refuses an existing unrelated playground at a reserved fixture slug',async t=>{
  const {ctx,pool,store,call,save}=await fixture(t);
  const existing=await save('Real staging tester',{title:'Separate project',visibility:'unlisted'});
  await pool.query("UPDATE playground SET slug='SyntheticOwnerV2' WHERE id=$1",[existing.data.snapshot.id]);
  await assert.rejects(seedFixtures(pool,store,ctx.appOrigin),/belongs to another record/);
  const read=await call('GET','me/playgrounds/SyntheticOwnerV2','Real staging tester');
  assert.equal(read.status,200);assert.equal(read.data.title,'Separate project');
});

test('fixtures, competing claims, first-save rate limit and concurrent final slot',async t=>{
  const {ctx,call,save,pool,snapshot}=await fixture(t,{projects:2,savesPerHour:2});
  await seedFixtures(pool,ctx.store,ctx.appOrigin);
  assert.equal(snapshot('SyntheticOwnerV2').owner.displayName,'Fixture creator');
  assert.equal(snapshot('SyntheticUnlistedV2').visibility,'unlisted');
  const route='playgrounds/ClaimMeV2/claim';
  const results=await Promise.all(['Ada','Bob'].map(user=>call('POST',route,user)));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const winner=results[0].status===200?'Ada':'Bob';
  assert.equal((await call('POST',route,winner)).status,200);
  const concurrent=await Promise.all([save(winner),save(winner)]);
  assert.deepEqual(concurrent.map(r=>r.status).sort(),[201,429]);
  assert.equal(concurrent.find(r=>r.status===429).data.code,'projects');
  const saved=concurrent.find(r=>r.status===201).data;
  assert.equal((await call('PUT','playgrounds/'+saved.slug,winner,{document:starterDocument()})).status,200);
  const limited=await call('PUT','playgrounds/'+saved.slug,winner,{document:starterDocument()});
  assert.equal(limited.status,429);assert.equal(limited.data.code,'saves');assert.ok(Number(limited.headers.get('retry-after'))>0);
});

test('production public writes default closed through both API paths; smoke allowance is subject-scoped',async t=>{
  const {ctx,call,pool,save}=await fixture(t);
  ctx.appOrigin='https://www.pixiplayground.com';
  assert.equal((await save('Public')).data.code,'read_only');
  assert.equal((await call('GET','me/playgrounds','Public')).data.code,'read_only');
  const direct=handler(ctx,verify);
  const request=()=>new Request('https://native-function.example/v2/playgrounds',{method:'POST',
    headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({document:starterDocument()})});
  const token=await grant('Public');
  assert.equal((await direct(request())).status,503);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM account')).rows[0].n,0);
  ctx.approvedSmokeSubject='Smoke';
  assert.equal((await save('Smoke')).status,201);
  assert.equal((await save('Public')).status,503);
  ctx.publicWritesEnabled=true;
  assert.equal((await direct(request())).status,201);
});

test('hosted capacity fixtures reach exact 50 MiB, 200 slots and 60 saves, then release test data',async t=>{
  const {pool,call}=await fixture(t);
  const api=async(method,path,body)=>{
    const response=await call(method,path.slice(1),'Capacity',body);
    return response.status<300 ? {ok:true,data:{...response.data,returned:response.data.items?.length}} :
      {ok:false,status:response.status,code:response.data.code};
  };
  const capacity={},rate={};
  await quotaChecks(pool,api,capacity);
  assert.equal(capacity.bytes,50*1024**2);assert.equal(capacity.slots,200);
  await rateCheck(pool,api,rate);assert.equal(rate.firstDenied,61);
  const library=await api('GET','/me/playgrounds');
  assert.deepEqual(library.data.usage,{projects:0,dbBytes:0,uploadBytes:0});
  const {rows:[count]}=await pool.query('SELECT count(*)::int AS n FROM cloud_save');
  assert.equal(count.n,4);
});

test('byte, file and library limits including oversized archive content',async t=>{
  const {call,save,ctx,pool,store}=await fixture(t);
  const doc=starterDocument();doc.files={[doc.entry]:'a'.repeat(limits.sourceBytes)};
  const valid=await save('Ada',{document:doc});
  assert.equal(valid.status,201);
  doc.files[doc.entry]+='a';
  assert.equal((await save('Ada',{document:doc})).status,413);
  doc.files[doc.entry]='a';
  for(let i=0;i<63;i++)doc.files['f'+i+'.js']='x';
  assert.equal((await save('Ada',{document:doc})).status,201);
  doc.files['f64.js']='x';assert.equal((await save('Ada',{document:doc})).status,422);
  await seedFixtures(pool,store,ctx.appOrigin);
  const big=snapshotDoc();big.files={'demo.js':'x'.repeat(limits.sourceBytes+9000)};
  function snapshotDoc(){return {schemaVersion:1,mode:'classic',entry:'demo.js',files:{},runtime:{kind:'classic',selector:'release',url:null},packages:[],assets:{},settings:{live:true}};}
  await pool.query("UPDATE playground SET document=$1,db_bytes=$2 WHERE slug='ClaimMeV2'",[big,dbBytes(big,'Synthetic · unclaimed',null,[])]);
  const lossless=await call('POST','playgrounds/ClaimMeV2/forks','Oversized',{document:big});
  assert.equal(lossless.status,201);
  assert.equal((await call('PATCH','playgrounds/'+lossless.data.slug+'/title','Oversized',{title:'Legacy copy'})).status,200);
  big.files['demo.js']+='x';
  assert.equal((await call('PUT','playgrounds/'+lossless.data.slug,'Oversized',{document:big})).status,413);

  const userId=valid.data.snapshot.owner.id;
  await pool.query(`INSERT INTO playground(owner_id,slug,title,document,visibility,db_bytes) SELECT $1,'bulk'||i,'Bulk',$2,'unlisted',$3
    FROM generate_series(1,198) i`,[userId,starterDocument(),dbBytes(starterDocument(),'Bulk',null,[])]);
  const library=(await call('GET','me/playgrounds','Ada')).data;
  assert.equal(library.total,200);assert.equal(library.usage.projects,200);
  assert.equal((await save('Ada')).data.code,'projects');
  assert.equal((await call('DELETE','playgrounds/bulk1','Ada')).status,200);
  assert.equal((await save('Ada')).status,201);

  const small=starterDocument(),base=dbBytes(small,'Untitled playground','',[]);
  const {slug}= (await save('Storage')).data;
  const key='data.json', meta=structuredClone(small);
  meta.assets[key]={id:'a'.repeat(36),digest:'0'.repeat(64),mime:'application/json',url:'https://media.test/v1/'+'a'.repeat(36)+'.json'};
  const overhead=dbBytes(meta,'Untitled playground','',[])-base;
  ctx.limits.bytes=base+overhead+100;
  const attach=(p,n)=>call('POST','playgrounds/'+slug+'/attachments?path='+p,'Storage',Buffer.alloc(n));
  const near=await Promise.all([attach('data.json',100),attach('data2.json',100)]);
  assert.deepEqual(near.map(r=>r.status).sort(),[200,429]);
  assert.equal(near.find(r=>r.status===429).data.code,'storage');
  const exact=(await call('GET','me/playgrounds','Storage')).data.usage;
  assert.equal(exact.dbBytes+exact.uploadBytes,ctx.limits.bytes);
  assert.equal((await call('POST','playgrounds/ClaimMeV2/claim','Storage')).data.code,'storage');
});
