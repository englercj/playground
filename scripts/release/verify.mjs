import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {fileDigests} from './digests.mjs';
const manifest=JSON.parse(await readFile('release/manifest.json','utf8'));
assert.equal(manifest.commit,execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),'candidate commit differs from checkout');
assert.deepEqual(await fileDigests('release'),manifest.sha256,'release contents changed');
for (const required of ['function/index.mjs','edge/index.mjs','web/index.html','web/preview.html','migrations/'+manifest.migration]) assert.ok(manifest.sha256[required],required);
console.log('Verified release '+manifest.commit);
