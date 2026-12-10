import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateDocument,starterDocument,validateTitle} from '../dist/index.js';

test('starter and preserved empty directories round trip',()=>{
  const project=starterDocument();
  project.directories.push('empty');
  assert.deepEqual(validateDocument(JSON.parse(JSON.stringify(project))),project);
});
test('files and folders occupy a common namespace',()=>{
  for(const path of ['SRC/other.js','src/main.ts/x.js','../one.js','NUL.js','src/e\u0301.js']) {
    const project=starterDocument();
    project.files[path]='';
    assert.throws(()=>validateDocument(project));
  }
});
test('title limits count Unicode code points',()=>{
  assert.equal(validateTitle('   🌟   '),'🌟');
  assert.throws(()=>validateTitle('🌟'.repeat(121)));
});
test('catalog pins must support the selected Pixi preset',()=>{
  const project=starterDocument();
  project.packages=[{kind:'catalog',name:'future-fixture',version:'1.0.0',requiresPixi:'7.0.0',url:'/packs/fixture/v1.mjs',typesUrl:'/packs/fixture/v1.d.ts',digest:'e'.repeat(64),typesDigest:'f'.repeat(64)}];
  assert.throws(()=>validateDocument(project),/Incompatible catalog pin/);
  project.packages[0].requiresPixi=project.runtime.version;
  assert.equal(validateDocument(project),project);
});
