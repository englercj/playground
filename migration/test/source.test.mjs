import assert from 'node:assert/strict';
import test from 'node:test';
import pins from '../legacy-pins.json' with {type:'json'};
import cdn from '../legacy-cdn.json' with {type:'json'};
import { classicDocument, digest, isoUtc, localUrl } from '../src/source.mjs';

test('historical CDN entries are versioned browser files for known pinned digests',()=>{
  for(const [digest,path] of Object.entries(cdn)){
    assert.match(path,/^\d+\.\d+\.\d+(?:-[\w.-]+)?\/(?:bin|dist(?:\/browser)?)\/pixi(?:\.min)?\.js$/);
    assert.ok(pins.some(p=>p.sha256===digest&&p.pinned.includes('/v'+path.split('/')[0]+'/')));
  }
});

const source='const word = "café λ";\r\n';
const base={id:7,source,utf8Digest:digest(source),pixiVersion:'v4.8.9',autoUpdate:1};
test('classic document keeps text, selector, switches and relation order',() => {
  const d=classicDocument(base,[{id:4,url:'https://example.org/a.js'},{id:9,url:'http://example.org/b.js'}]);
  assert.equal(d.files['demo.js'],source);
  assert.equal(d.runtime.selector,'v4.8.9');
  assert.equal(d.runtime.url,'https://d157l7jdn8e5sf.cloudfront.net/v4.8.9/pixi.js');
  assert.equal(d.runtime.artifact.url,'/legacy/pixi/8877740355b737a9b71c5c3dcab72b8d496ed7370a5216bda7be5277e50d566b.js');
  assert.deepEqual(d.packages.map(p=>[p.url,p.sourceId,p.ordinal]),[
    ['https://example.org/a.js',4,0],['http://example.org/b.js',9,1]]);
  assert.equal(d.settings.live,true);
});
test('release, custom URLs, empty text and blank selectors survive import',() => {
  for (const [selector,url] of [['release','https://d157l7jdn8e5sf.cloudfront.net/release/pixi.js'],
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
test('timestamps use UTC, and local rehearsals only use loopback',() => {
  assert.equal(isoUtc('2020-03-08 02:09:00.001'),'2020-03-08T02:09:00.001Z');
  assert.equal(isoUtc(null),null);
  assert.equal(localUrl('postgresql://127.0.0.1:3456/rehearsal','postgresql:').port,'3456');
  assert.throws(()=>localUrl('postgresql://elsewhere.invalid/rehearsal','postgresql:'),/loopback/);
});
