import assert from 'node:assert/strict';
import {cp, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {test} from 'node:test';
import {compareArtifacts, sha256} from './artifacts.mjs';
import {collectEvidence} from './evidence.mjs';
import {migrationMeasurement} from './measurements.mjs';
import environments from '../../config/environments.json' with {type: 'json'};

const commit = 'a'.repeat(40);
const prior = 'b'.repeat(40);
const migration = '001-test.sql';
const required = ['edge/index.mjs', 'function/index.mjs', 'web/index.html', 'web/preview.html', 'web/.vite/license.md', 'migration/dist/import.mjs', 'migrations/' + migration];
const files = Object.fromEntries(required.map(name => [name, sha256(name)]));
const json = (path, value) => writeFile(path, JSON.stringify(value));

async function fixture(t) {
    const root = await mkdtemp(join(tmpdir(), 'pixi-evidence-'));
    t.after(() => rm(root, {recursive: true, force: true}));
    const dirs = Object.fromEntries(['local', 'ci', 'staging', 'prior'].map(name => [name, join(root, name)]));
    for (const name of required) {
        const path = join(dirs.local, name);
        await mkdir(dirname(path), {recursive: true});
        await writeFile(path, name);
    }
    const manifest = {commit, migration, sha256: files};
    await json(join(dirs.local, 'manifest.json'), manifest);
    for (const name of ['ci', 'staging', 'prior']) await cp(dirs.local, dirs[name], {recursive: true});
    await json(join(dirs.prior, 'manifest.json'), {...manifest, commit: prior});
    for (const [name, id, workflow] of [['ci', '1', 'checks.yml'], ['staging', '2', 'staging.yml']]) {
        const archive = {id: 1, digest: 'sha256:' + sha256('archive')};
        await json(join(root, name + '.json'), {repository: 'test/pixi', workflow, id, attempt: 1, branch: 'main', head: commit,
            url: 'https://github.com/test/pixi/actions/runs/' + id, conclusion: 'success', archives: {'playground-release': archive, 'deployment-receipt': archive}});
    }
    const staging = environments.staging;
    const deploy = {commit, migration, sourceRun: '1', target: 'staging', scope: 'full', origin: staging.app,
        worker: staging.worker, branch: staging.branch, functionDeploymentId: '1', sha256: files};
    await mkdir(join(root, 'receipt'));
    await json(join(root, 'receipt', 'deployment.json'), deploy);
    const input = {commit, local: 'local', downloads: '.', checks: {}};
    const collect = async () => {
        const path = join(root, 'input.json');
        await json(path, input);
        return collectEvidence(path);
    };
    return {root, dirs, input, collect, deploy};
}

test('compares physical release files and enforces the exact same-commit manifest', async t => {
    const {dirs} = await fixture(t);
    const comparison = await compareArtifacts(commit, dirs);
    assert.equal(comparison.fileCount, required.length);
    assert.equal(comparison.priorArtifact.commit, prior);
    const manifestPath = join(dirs.ci, 'manifest.json');
    const original = await readFile(manifestPath);
    await writeFile(manifestPath, Buffer.concat([original, Buffer.from('\n')]));
    await assert.rejects(compareArtifacts(commit, dirs), /ci manifest differs/);
    await writeFile(manifestPath, original);
    await assert.rejects(compareArtifacts(prior, dirs), /Candidate commit mismatch/);
    await rm(join(dirs.staging, 'web/.vite/license.md'));
    await assert.rejects(compareArtifacts(commit, dirs), /Release content differs at web\/.vite/);
});

test('rejects a modified earlier payload even when its own manifest is valid', async t => {
    const {dirs} = await fixture(t);
    await writeFile(join(dirs.prior, 'web/index.html'), 'changed');
    await assert.rejects(compareArtifacts(commit, dirs), /Release content differs at web\/index.html/);
    await json(join(dirs.prior, 'manifest.json'), {commit: prior, migration, sha256: {...files, 'web/index.html': sha256('changed')}});
    await assert.rejects(compareArtifacts(commit, dirs), /Prior release differs at web\/index.html/);
});

test('reports gaps, requires verified prior bytes and preserves browser skips and attribution', async t => {
    const {root, input, collect} = await fixture(t);
    assert.equal((await collect()).evidence.attended.status, 'pending');
    input.checks.localBrowser = {path: 'browser.json', commit: prior, command: 'npm run test:browser'};
    await json(join(root, 'browser.json'), {stats: {expected: 2, skipped: 1, unexpected: 0, flaky: 0}, errors: []});
    await assert.rejects(collect(), /Unverified source commit/);
    Object.assign(input, {prior: 'prior', priorReason: 'Only operator documentation changed.'});
    const result = (await collect()).evidence.localBrowser;
    assert.equal(result.status, 'carried forward');
    assert.equal(result.commit, prior);
    assert.equal(result.skipped, 1);
    await json(join(root, 'browser.json'), {stats: {expected: 2, skipped: 1, unexpected: 1, flaky: 0}});
    await assert.rejects(collect(), /Browser failures/);
});

test('refuses unrelated or partial deployments and failed provider observations', async t => {
    const {root, input, collect, deploy} = await fixture(t);
    const path = join(root, 'receipt', 'deployment.json');
    for (const change of [{scope: 'edge-only'}, {target: 'production'}, {sourceRun: '999'}, {commit: prior}, {sha256: {}}]) {
        await json(path, {...deploy, ...change});
        await assert.rejects(collect(), {name: 'AssertionError'});
    }
    await json(path, deploy);
    input.checks.attended = {path: 'attended.json', command: 'staging harness'};
    await json(join(root, 'attended.json'), {commit, status: 'incomplete'});
    await assert.rejects(collect(), /Incomplete attended receipt/);
});

test('checks the frozen reconciliation ledger against the receipt and importer', async t => {
    const {root} = await fixture(t);
    const value = sha256('project');
    const row = {id: 1, utf8: value, targetUtf8: value, sourceRecord: value, targetRecord: value};
    const digest = sha256('1 ' + value + '\n');
    const importer = 'migration/dist/import.mjs';
    await json(join(root, 'run.json'), {commit, workingTreeDirty: false, dumpSha256: value, artifactSha256: {[importer]: files[importer]}});
    await json(join(root, 'receipt.json'), {totals: {projects: 1, public: 0, unlisted: 1}, verified: 1, sourceSetSha256: digest, targetSetSha256: digest});
    await json(join(root, 'inventory.json'), {counts: {playgrounds: 1}});
    await mkdir(join(root, 'playback'));
    await json(join(root, 'playback/playback.json'), {cases: [{pass: true}]});
    const ledger = join(root, 'reconciliation.ndjson');
    await json(ledger, row);
    assert.equal((await migrationMeasurement(root, files)).verified, 1);
    await assert.rejects(migrationMeasurement(root, {...files, [importer]: value}), /Migration artifact differs/);
    await json(ledger, {...row, id: 2});
    await assert.rejects(migrationMeasurement(root, files), /Reconciliation aggregate differs/);
    await json(ledger, {...row, targetRecord: sha256('different')});
    await assert.rejects(migrationMeasurement(root, files), {name: 'AssertionError'});
    await json(ledger, row);
    const table = {rows: {1: {action: 'import'}, 2: {action: 'skip', reason: 'invalid-e'}}};
    await json(join(root, 'decisions.json'), table);
    await json(join(root, 'inventory.json'), {counts: {playgrounds: 2}});
    const receipt = JSON.parse(await readFile(join(root, 'receipt.json'), 'utf8'));
    receipt.decisions = {skipped: 1, sha256: sha256(JSON.stringify(table))};
    await json(join(root, 'receipt.json'), receipt);
    assert.equal((await migrationMeasurement(root, files)).decisions.skipped, 1);
    await json(join(root, 'decisions.json'), {rows: {}});
    await assert.rejects(migrationMeasurement(root, files), {name: 'AssertionError'});
});
