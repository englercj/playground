import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {PNG} from 'pngjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {FileStore} from '../dist/storage.js';
import {jwtVerifier} from '../dist/auth.js';
import {dbBytes} from '../dist/accounting.js';
import {stillBytes,readBounded,uploadedType} from '../dist/media.js';
import {starterDocument} from '@pixi-playground/shared';
import {functionEvidence} from '../acceptance/provider.mjs';

test('delivery evidence brackets provider clocks and detects additional invocations',()=>{
  const entries=[
    ['1000000000000000000','invoke begin'],
    ['1000000000000000001','{"requestId":"before-control"}'],
    ['1000000000000000002','invoke end'],
    ['1000000000000000007','invoke begin'],
    ['1000000000000000008','{"requestId":"after-control"}'],
    ['1000000000000000009','invoke end']
  ];
  const evidence=functionEvidence(entries,'before-control','after-control');
  assert.equal(evidence.status,'pass');
  assert.equal(evidence.loggedApiRequests,0);
  assert.deepEqual(evidence.controlBoundaryRecords,{begins:1,ends:1});
  const extra=[...entries,['1000000000000000003','invoke begin'],
    ['1000000000000000004','{"requestId":"unexpected"}'],['1000000000000000005','invoke end']];
  assert.equal(functionEvidence(extra,'before-control','after-control').status,'fail');
  assert.equal(functionEvidence(extra,'before-control','after-control').loggedApiRequests,1);
  assert.equal(functionEvidence(entries.filter(([,line])=>line!=='invoke end'),'before-control','after-control').status,'fail');
  assert.throws(()=>functionEvidence(entries,'missing-control','after-control'),/timestamps unavailable/);
});

test('logical database size charges duplicate UTF-8 text once plus paths and metadata',()=>{
  const doc=starterDocument(),text='é😀';
  doc.files={'a.ts':text,'b.ts':text};
  const {files,...rest}=doc;
  assert.equal(dbBytes(doc,'ñ',null,['fun']),Buffer.byteLength(JSON.stringify(rest))+8+6+2+3);
});
test('disk snapshots preserve S3 key case on Windows and POSIX',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'pixi-storage-'));
  try {
    const store=new FileStore(directory);
    const key='snapshots/v1/AbC.json',other='snapshots/v1/abc.json';
    await store.put('snapshots',key,Buffer.from('one'),'application/json');
    await assert.rejects(store.get('snapshots',other),{code:'ENOENT'});
    await store.put('snapshots',other,Buffer.from('two'),'application/json');
    assert.equal((await store.get('snapshots',key)).toString(),'one');
    assert.equal((await store.get('snapshots',other)).toString(),'two');
  } finally {await rm(directory,{recursive:true,force:true});}
});
test('bounded transfer counts bytes as they arrive',async()=>{
  const body=new ReadableStream({start(c){c.enqueue(Uint8Array.of(1,2));c.enqueue(Uint8Array.of(3));c.close();}});
  await assert.rejects(readBounded(new Request('https://app.test',{method:'POST',body,duplex:'half'}),2),{status:413});
  assert.deepEqual(uploadedType('nested/a.JPG'),{extension:'.jpg',mime:'image/jpeg'});
  assert.deepEqual(uploadedType('assets/a.WoFF2'),{extension:'.woff2',mime:'font/woff2'});
  assert.equal(uploadedType('assets/a.xml').mime,'text/plain');
  for(const path of ['a.svg','a.html','a.png.js','a.constructor','.gif','a']){
    assert.throws(()=>uploadedType(path),{status:422});
  }
});
test('still is a bounded re-encoded 640 by 360 image',()=>{
  const source=new PNG({width:640,height:360}); source.data.fill(128);
  const data='data:image/png;base64,'+PNG.sync.write(source).toString('base64');
  assert.equal(PNG.sync.read(stillBytes(data)).height,360);
  assert.equal(stillBytes('data:image/png;base64,AA=='),null);
});
test('access token signature, issuer, audience and expiration are verified by the API',async()=>{
  const {publicKey,privateKey}=await generateKeyPair('ES256',{extractable:true});
  const jwk={...await exportJWK(publicKey),kid:'test',alg:'ES256'};
  const server=createServer((_req,res)=>res.end(JSON.stringify({keys:[jwk]}))).listen(0,'127.0.0.1');
  await once(server,'listening');
  try {
    const issuer='http://127.0.0.1:'+server.address().port;
    const verify=jwtVerifier(issuer,issuer+'/jwks','ES256','test-app');
    const token=(iss,aud,exp,key=privateKey,claims={})=>new SignJWT({name:'Two',...claims}).setSubject('two').setIssuer(iss).setAudience(aud)
      .setIssuedAt().setExpirationTime(exp).setProtectedHeader({alg:'ES256',kid:'test'}).sign(key);
    assert.deepEqual(await verify(await token(issuer,'test-app','5m')),{subject:'two',displayName:'Two'});
    await assert.rejects(verify(await token(issuer+'x','test-app','5m')),{status:401});
    await assert.rejects(verify(await token(issuer,'other','5m')),{status:401});
    await assert.rejects(verify(await token(issuer,'test-app',1)),{status:401});
    await assert.rejects(verify(await token(issuer,'test-app','5m',privateKey,{role:'anonymous'})),{status:401});
    const other=await generateKeyPair('ES256');
    await assert.rejects(verify(await token(issuer,'test-app','5m',other.privateKey)),{status:401});
  } finally {await new Promise(resolve=>server.close(resolve));}
});
