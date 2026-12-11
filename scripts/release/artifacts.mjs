import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstat, readFile, realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {fileDigests} from './digests.mjs';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export async function verifyRelease(directory, expectedCommit) {
    const path = join(directory, 'manifest.json');
    assert.ok((await lstat(path)).isFile(), 'Expected a regular release manifest');
    const bytes = await readFile(path);
    const {commit, migration, sha256: files} = JSON.parse(bytes);
    assert.match(commit, /^[0-9a-f]{40}$/);
    if (expectedCommit !== undefined) assert.equal(commit, expectedCommit, 'Candidate commit mismatch');
    assert.match(migration, /^[^/\\]+\.sql$/);
    const actual = await fileDigests(directory);
    for (const name of new Set([...Object.keys(files), ...Object.keys(actual)])) {
        assert.equal(actual[name], files[name], 'Release content differs at ' + name);
    }
    for (const required of ['function/index.mjs', 'edge/index.mjs', 'web/index.html', 'web/preview.html', 'migrations/' + migration]) {
        assert.ok(files[required], 'Missing release component ' + required);
    }
    return {commit, migration, manifestSha256: sha256(bytes), fileCount: Object.keys(files).length, files};
}

export async function compareArtifacts(commit, {local, ci, staging, prior}) {
    assert.match(commit, /^[0-9a-f]{40}$/);
    const locations = await Promise.all([local, ci, staging].map(path => realpath(path)));
    assert.equal(new Set(locations).size, 3, 'Supply separate local, CI and staging release directories');
    const candidate = await verifyRelease(local, commit);
    for (const [name, directory] of Object.entries({ci, staging})) {
        const other = await verifyRelease(directory, commit);
        assert.equal(other.manifestSha256, candidate.manifestSha256, name + ' manifest differs from local');
    }
    let priorArtifact = null;
    if (prior) {
        const tested = await verifyRelease(prior);
        assert.equal(tested.migration, candidate.migration, 'Prior migration differs');
        assert.equal(tested.fileCount, candidate.fileCount, 'Prior file count differs');
        for (const [name, digest] of Object.entries(candidate.files)) {
            assert.equal(tested.files[name], digest, 'Prior release differs at ' + name);
        }
        priorArtifact = {commit: tested.commit, manifestSha256: tested.manifestSha256};
    }
    return {...candidate, priorArtifact};
}
