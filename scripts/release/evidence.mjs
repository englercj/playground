import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {compareArtifacts} from './artifacts.mjs';
import {jsonReceipt, measurement, migrationMeasurement} from './measurements.mjs';
import environments from '../../config/environments.json' with {type: 'json'};

const areas = {
    localBrowser: 'Local browser',
    stagingBrowser: 'Browser against hosted staging',
    attended: 'Attended GitHub session on staging',
    phone: 'Physical Android Chrome on staging',
    migration: 'Local frozen-dump rehearsal',
    delivery: 'Signed-out staging delivery probe'
};

async function readRun(directory, name, workflow, archives) {
    const {data: run} = await jsonReceipt(join(directory, name + '.json'));
    assert.match(run.repository, /^[\w.-]+\/[\w.-]+$/);
    assert.match(run.id, /^\d+$/);
    assert.equal(run.url.toLowerCase(), ('https://github.com/' + run.repository + '/actions/runs/' + run.id).toLowerCase());
    assert.equal(run.workflow, workflow);
    assert.equal(run.branch, 'main');
    assert.equal(run.conclusion, 'success');
    assert.match(run.head, /^[0-9a-f]{40}$/);
    for (const archive of archives) assert.match(run.archives[archive].digest, /^sha256:[0-9a-f]{64}$/);
    return run;
}

export async function collectEvidence(inputPath) {
    const {data: input, sha256: inputSha256} = await jsonReceipt(inputPath);
    const absolute = path => resolve(dirname(inputPath), path);
    const downloads = absolute(input.downloads);
    const {commit, priorReason, checks = {}} = input;
    const {files, ...artifact} = await compareArtifacts(commit, {local: absolute(input.local),
        ci: join(downloads, 'ci'), staging: join(downloads, 'staging'), prior: input.prior && absolute(input.prior)});
    if (input.prior) assert.ok(priorReason?.trim(), 'Explain why earlier measurements apply');
    const ci = await readRun(downloads, 'ci', 'checks.yml', ['playground-release']);
    const staging = await readRun(downloads, 'staging', 'staging.yml', ['playground-release', 'deployment-receipt']);
    assert.equal(ci.head, commit, 'CI checked a different commit');
    assert.equal(staging.repository, ci.repository);
    const receipt = await jsonReceipt(join(downloads, 'receipt', 'deployment.json'));
    const deploy = receipt.data;
    assert.equal(deploy.commit, commit);
    assert.equal(deploy.sourceRun, ci.id);
    assert.equal(deploy.scope, 'full');
    assert.equal(deploy.target, 'staging');
    assert.equal(deploy.branch, environments.staging.branch);
    assert.equal(deploy.worker, environments.staging.worker);
    assert.equal(deploy.origin, environments.staging.app);
    assert.equal(deploy.migration, artifact.migration);
    assert.ok(deploy.functionDeploymentId, 'Missing Function deployment');
    for (const name of ['edge/index.mjs', 'web/index.html', 'web/preview.html']) assert.equal(deploy.sha256[name], files[name]);
    artifact.components = Object.fromEntries(['edge/index.mjs', 'function/index.mjs', 'web/index.html', 'web/preview.html',
        'migration/dist/import.mjs', 'migrations/' + artifact.migration].map(name => {
        assert.ok(files[name], 'Missing candidate component ' + name);
        return [name, files[name]];
    }));

    for (const name of Object.keys(checks)) assert.ok(Object.hasOwn(areas, name), 'Unknown check ' + name);
    const evidence = {};
    for (const [name, environment] of Object.entries(areas)) {
        const check = checks[name];
        if (!check) {
            if (name !== 'delivery') evidence[name] = {environment, status: 'pending'};
            continue;
        }
        assert.ok(check.command?.trim(), 'Supply the command used for ' + name);
        const path = absolute(check.path);
        const result = name === 'migration' ? await migrationMeasurement(path, files) : await measurement(name, path, deploy.branch);
        const isBrowser = name === 'localBrowser' || name === 'stagingBrowser';
        const tested = isBrowser ? check.commit : result.commit;
        assert.match(tested, /^[0-9a-f]{40}$/, 'Missing measured commit for ' + name);
        if (check.commit !== undefined) assert.equal(check.commit, tested);
        if (tested !== commit) assert.equal(tested, artifact.priorArtifact?.commit, 'Unverified source commit for ' + name);
        evidence[name] = {...result, commit: tested, source: check.path, environment, command: check.command,
            attribution: isBrowser ? 'operator-recorded browser target' : 'receipt', status: tested === commit ? 'measured' : 'carried forward'};
    }
    return {commit, inputSha256, artifact, priorReason, ci, staging, deployment: deploy, deploymentReceiptSha256: receipt.sha256, evidence};
}

function markdown(report) {
    const {commit, ci, staging, artifact, evidence} = report;
    const lines = ['# Pixi Playground staging evidence', '',
        'Candidate `' + commit + '` on ' + report.deployment.origin + '.',
        '', 'All ' + artifact.fileCount + ' files matched across the local, CI and staging releases. Manifest SHA-256 `' + artifact.manifestSha256 + '`.',
        '', '[Hosted checks](' + ci.url + ') (attempt ' + ci.attempt + ') · [Full staging deployment](' + staging.url + ') (attempt ' + staging.attempt + ').'];
    if (artifact.priorArtifact) lines.push('', 'Prior verified payload `' + artifact.priorArtifact.commit + '`. ' + report.priorReason);
    lines.push('', '| Environment | Evidence | Measured commit |', '| --- | --- | --- |');
    for (const check of Object.values(evidence)) lines.push('| ' + check.environment + ' | ' + check.status + ' | ' + (check.commit ?? '—') + ' |');
    for (const check of [evidence.localBrowser, evidence.stagingBrowser]) {
        if (check.commit) lines.push('', check.environment + ' recorded ' + check.expected + ' expected results and ' + check.skipped + ' skipped.');
    }
    if (evidence.phone.commit) {
        const {model, network, medians} = evidence.phone;
        lines.push('', model + ' on ' + network + '. Median time to frame in milliseconds was ' +
            medians.cold.toFixed(1) + ' cold, ' + medians.warm.toFixed(1) + ' warm and ' + medians.edit.toFixed(1) + ' after an edit.');
    }
    if (evidence.migration.commit) lines.push('', 'Frozen rehearsal reconciled ' + evidence.migration.verified + ' imported projects and ' + (evidence.migration.decisions?.skipped??0) + ' exclusions. Aggregate SHA-256 `' + evidence.migration.sourceSetSha256 + '`.');
    for (const result of [evidence.attended?.snapshot, evidence.delivery].filter(Boolean)) {
        lines.push('', 'Snapshot `' + result.snapshotSha256 + '` returned MISS then HIT with zero runtime SQL statements and zero Function log records in the observation window.');
    }
    if (evidence.attended?.qualification) lines.push('', 'Attended receipt qualification: ' + evidence.attended.qualification);
    lines.push('', '[Run details, archive digests, commands and receipt hashes](evidence.json).', '');
    return lines.join('\n');
}

if (import.meta.main) {
    const [input, output, ...extra] = process.argv.slice(2);
    if (!output || extra.length) throw new Error('Usage: node scripts/release/evidence.mjs <input.json> <new-report-directory>');
    const report = await collectEvidence(input);
    await mkdir(output);
    await writeFile(join(output, 'evidence.json'), JSON.stringify(report, null, 2) + '\n', {flag: 'wx'});
    await writeFile(join(output, 'handoff.md'), markdown(report), {flag: 'wx'});
    console.log(join(output, 'handoff.md'));
    if (Object.values(report.evidence).some(check => check.status === 'pending')) process.exitCode = 2;
}
