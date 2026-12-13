import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {sha256} from './artifacts.mjs';

const digestPattern = /^[0-9a-f]{64}$/;

export async function jsonReceipt(path) {
    const bytes = await readFile(path);
    return {data: JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, '')), sha256: sha256(bytes)};
}

function delivery(snapshot, cold, warm) {
    assert.equal(cold.status, 200);
    assert.equal(warm.status, 200);
    assert.equal(cold.cache, 'MISS');
    assert.equal(warm.cache, 'HIT');
    assert.equal(cold.origin ?? cold.source, 'object-storage');
    assert.equal(warm.origin ?? warm.source, 'edge');
    assert.match(cold.sha256, digestPattern);
    assert.equal(warm.sha256, cold.sha256);
    assert.equal(snapshot.sql.status, 'pass');
    assert.equal(snapshot.sql.runtimeStatements, 0);
    assert.ok(snapshot.sql.positiveControlStatements > 0);
    assert.equal(snapshot.function.status, 'pass');
    assert.equal(snapshot.function.branchFunctionLogRecords, 0);
    assert.ok(snapshot.function.positiveControls > 0);
    assert.equal(snapshot.storage.status, 'observed');
    assert.ok(snapshot.storage.matchingGetLogRecords > 0);
    return {cold: cold.cache, warm: warm.cache, snapshotSha256: cold.sha256, sql: snapshot.sql,
        function: snapshot.function, storageGets: snapshot.storage.matchingGetLogRecords};
}

export async function measurement(kind, path, branch) {
    const {data, sha256: receiptSha256} = await jsonReceipt(path);
    let result;
    switch (kind) {
        case 'localBrowser':
        case 'stagingBrowser': {
            const {expected, unexpected, flaky, skipped} = data.stats;
            assert.ok(Number.isInteger(expected) && expected > 0, 'Empty browser suite');
            assert.equal(unexpected, 0, 'Browser failures');
            assert.equal(flaky, 0, 'Flaky browser results');
            assert.ok(Number.isInteger(skipped) && skipped >= 0);
            assert.deepEqual(data.errors, [], 'Playwright runner errors');
            result = {expected, unexpected, flaky, skipped};
            break;
        }
        case 'phone': {
            const {model, android, chrome, network, measuredAt, cold, warm, edit, medians} = data;
            assert.equal(data.status, 'pass', 'Incomplete physical-phone receipt');
            assert.equal(model, 'Pixel 10 Pro XL');
            assert.ok(chrome && android && network && measuredAt);
            for (const [metric, samples] of Object.entries({cold, warm, edit: edit.map(sample => sample.ms)})) {
                assert.equal(samples.length, 3);
                assert.ok(samples.every(ms => Number.isFinite(ms) && ms > 0));
                assert.equal(medians[metric], [...samples].sort((a, b) => a - b)[1]);
            }
            result = {model, android, chrome, network, measuredAt, cold, warm, edit, medians};
            break;
        }
        case 'attended': {
            assert.equal(data.status, 'pass', 'Incomplete attended receipt');
            assert.equal(data.environment, 'hosted staging');
            assert.equal(data.branch, branch);
            assert.equal(data.signIn.attended, true);
            assert.equal(data.signIn.provider, 'GitHub');
            assert.equal(data.signIn.returnedToDraft, true);
            assert.equal(data.signIn.explicitSaveStatus, 201);
            assert.equal(data.freshSignedOut.status, 'pass');
            assert.deepEqual(data.ownership.deniedPutUploadDelete, [403, 403, 403]);
            assert.equal(data.ownership.parentUnchanged, true);
            const snapshot = delivery(data.snapshot, data.snapshot.cold, data.snapshot.warm);
            assert.equal(data.afterSave.status, 200);
            assert.match(data.afterSave.sha256, digestPattern);
            assert.notEqual(data.afterSave.sha256, snapshot.snapshotSha256);
            result = {signIn: data.signIn, freshSignedOut: data.freshSignedOut, snapshot,
                updatedSha256: data.afterSave.sha256, ownership: data.ownership, qualification: data.qualification?.reason,
                originalReceiptSha256: data.qualification?.originalSha256};
            break;
        }
        case 'delivery':
            result = delivery(data, ...data.reads);
            break;
        default:
            throw new Error('Unknown receipt type ' + kind);
    }
    return {commit: data.commit, receiptSha256, ...result};
}

export async function migrationMeasurement(directory, files) {
    const read = name => jsonReceipt(join(directory, name));
    const run = await read('run.json');
    const receipt = await read('receipt.json');
    const inventory = await read('inventory.json');
    const playback = await read('playback/playback.json');
    const {commit, workingTreeDirty, dumpSha256, elapsedMs, sourceImage, target, artifactSha256} = run.data;
    assert.equal(workingTreeDirty, false, 'Dirty migration checkout');
    assert.match(dumpSha256, digestPattern);
    assert.ok(artifactSha256['migration/dist/import.mjs'], 'Missing importer digest');
    for (const [name, digest] of Object.entries(artifactSha256)) assert.equal(files[name], digest, 'Migration artifact differs at ' + name);
    const {totals, verified, sourceSetSha256, targetSetSha256, pages, runtimeClasses} = receipt.data;
    assert.ok(Number.isSafeInteger(verified) && verified > 0);
    assert.equal(verified, totals.projects);
    const {decisions}=receipt.data;
    assert.equal(verified+(decisions?.skipped??0), inventory.data.counts.playgrounds);
    assert.equal(verified, totals.public + totals.unlisted);
    assert.match(sourceSetSha256, digestPattern);
    assert.equal(targetSetSha256, sourceSetSha256);
    const records = await readFile(join(directory, 'reconciliation.ndjson'));
    const aggregate = createHash('sha256');
    const ids = new Set();
    for (const line of records.toString('utf8').trimEnd().split('\n')) {
        const row = JSON.parse(line);
        assert.ok(!ids.has(row.id), 'Duplicate reconciliation ID');
        ids.add(row.id);
        assert.match(row.utf8, digestPattern);
        assert.equal(row.utf8, row.targetUtf8);
        assert.match(row.sourceRecord, digestPattern);
        assert.equal(row.sourceRecord, row.targetRecord);
        aggregate.update(row.id + ' ' + row.utf8 + '\n');
    }
    assert.equal(ids.size, verified, 'Missing reconciliation records');
    if (decisions) {
        const table = await read('decisions.json');
        assert.equal(table.sha256, decisions.sha256);
        const rows = Object.entries(table.data.rows);
        assert.equal(rows.length, inventory.data.counts.playgrounds);
        let skipped = 0;
        for (const [id, entry] of rows) {
            if (entry.action === 'import') assert.ok(ids.delete(Number(id)), 'Missing import decision');
            else {
                assert.equal(entry.action, 'skip');
                assert.ok(['invalid-e', 'unchanged-starter', 'reviewed-starter'].includes(entry.reason));
                skipped++;
            }
        }
        assert.equal(ids.size, 0);
        assert.equal(skipped, decisions.skipped);
    }
    assert.equal(aggregate.digest('hex'), sourceSetSha256, 'Reconciliation aggregate differs');
    assert.ok(playback.data.cases.length && playback.data.cases.every(c => c.pass === true), 'Incomplete v1 playback');
    return {commit, verified, totals, pages, runtimeClasses, decisions, dumpSha256, sourceSetSha256, elapsedMs, sourceImage, target,
        playbackCases: playback.data.cases.length, hashes: {...(decisions?{'decisions.json':decisions.sha256}:{}), 'run.json': run.sha256, 'receipt.json': receipt.sha256,
            'inventory.json': inventory.sha256, 'reconciliation.ndjson': sha256(records), 'playback/playback.json': playback.sha256}};
}
