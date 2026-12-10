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
