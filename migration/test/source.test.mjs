import assert from 'node:assert/strict';
import test from 'node:test';
import pins from '../legacy-pins.json' with {type:'json'};
import cdn from '../legacy-cdn.json' with {type:'json'};
import { classicDocument, runtimeAudit, digest, isoUtc, localUrl } from '../src/source.mjs';

test('historical CDN entries are versioned browser files for known pinned digests',()=>{
  for(const [digest,path] of Object.entries(cdn)){
    assert.match(path,/^\d+\.\d+\.\d+(?:-[\w.-]+)?\/(?:bin|dist(?:\/browser)?)\/pixi(?:\.min)?\.js$/);
    assert.ok(pins.some(p=>p.sha256===digest&&p.pinned.includes('/v'+path.split('/')[0]+'/')));
  }
});

test('each official build has an auditable jsDelivr decision, including unavailable and mismatched releases',()=>{
  for(const pin of pins){
    const result=runtimeAudit(pin.url);
    assert.equal(result.originalSha256,pin.sha256);
    if(result.artifact){
      assert.equal(result.artifact.url,'https://cdn.jsdelivr.net/npm/pixi.js@'+cdn[pin.sha256]);
      assert.match(result.artifact.sha256,/^[a-f0-9]{64}$/);
      assert.equal(result.playback,result.artifact.sha256===pin.sha256?'cdnExact':'cdnChanged');
    }else assert.equal(result.playback,'cdnUnavailable');
  }
  assert.match(runtimeAudit('v4.4.4').artifact.url,/@4\.4\.4\//);
  assert.equal(runtimeAudit('v5.0.0').difference,'versionMismatch');
  assert.equal(runtimeAudit('v5.0.0-alpha.2').difference,'noBrowserBuild');
  for(const selector of ['v7.0.0-beta','v8.0.0-beta.8','v6.4.1','v7.4.1']){
    const d=classicDocument({...base,pixiVersion:selector},[]);
    assert.equal(d.runtime.url,null);
    assert.equal(d.runtime.artifact,undefined);
    assert.equal(runtimeAudit(selector).playback,'cdnUnavailable');
  }
});

const source='const word = "café λ";\r\n';
const base={id:7,source,utf8Digest:digest(source),pixiVersion:'v4.8.9',autoUpdate:1};
test('classic document keeps text, selector, switches and relation order',() => {
  const d=classicDocument(base,[{id:4,url:'https://example.org/a.js'},{id:9,url:'http://example.org/b.js'}]);
  assert.equal(d.files['demo.js'],source);
  assert.equal(d.runtime.selector,'v4.8.9');
  assert.equal(d.runtime.url,null);
  assert.equal(d.runtime.artifact.url,'https://cdn.jsdelivr.net/npm/pixi.js@4.8.9/dist/pixi.js');
  assert.notEqual(d.runtime.artifact.sha256,runtimeAudit('v4.8.9').originalSha256);
  assert.deepEqual(d.packages.map(p=>[p.url,p.sourceId,p.ordinal]),[
    ['https://example.org/a.js',4,0],['http://example.org/b.js',9,1]]);
  assert.equal(d.settings.live,true);
});
test('release, custom URLs, empty text and blank selectors survive import',() => {
  for (const [selector,url] of [['release',null],
    ['https://example.org/pixi.js','https://example.org/pixi.js'],
    [' //example.org/pixi.js ','https://example.org/pixi.js'],['master',null],['',null]]) {
    const d=classicDocument({...base,source:'',utf8Digest:digest(''),pixiVersion:selector,autoUpdate:0},[]);
    assert.equal(d.runtime.selector,selector);
    assert.equal(d.runtime.url,url);
    if(selector==='release') assert.match(d.runtime.resolvedFrom,/\/v8\.23\.0\/pixi\.js$/);
    assert.equal(d.settings.live,false);
  }
  assert.throws(()=>classicDocument({...base,utf8Digest:digest('else')},[]),/digest mismatch/);
  assert.throws(()=>classicDocument({...base,source:null},[]),/digest mismatch/);
});
test('explicit development URLs stay external even on official Pixi hosts',()=>{
  for(const url of ['https://pixijs.download/dev/pixi.js','https://d157l7jdn8e5sf.cloudfront.net/next/pixi.min.js']){
    assert.equal(runtimeAudit(url).playback,'externalHttps');
    assert.equal(classicDocument({...base,pixiVersion:url},[]).runtime.url,url);
  }
});

test('timestamps use UTC, and local rehearsals only use loopback',() => {
  assert.equal(isoUtc('2020-03-08 02:09:00.001'),'2020-03-08T02:09:00.001Z');
  assert.equal(isoUtc(null),null);
  assert.equal(localUrl('postgresql://127.0.0.1:3456/rehearsal','postgresql:').port,'3456');
  assert.throws(()=>localUrl('postgresql://elsewhere.invalid/rehearsal','postgresql:'),/loopback/);
});
