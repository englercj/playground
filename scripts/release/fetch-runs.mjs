import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const [repository, checksId, stagingId, directory, ...extra] = process.argv.slice(2);
if (!directory || extra.length) throw new Error('Usage: node scripts/release/fetch-runs.mjs <owner/repo> <checks-run> <staging-run> <new-directory>');
assert.match(repository, /^[\w.-]+\/[\w.-]+$/);
await mkdir(directory);

for (const [key, id, workflow, downloads] of [
    ['ci', checksId, 'checks.yml', {'playground-release': 'ci'}],
    ['staging', stagingId, 'staging.yml', {'playground-release': 'staging', 'deployment-receipt': 'receipt'}]
]) {
    assert.match(id, /^\d+$/);
    const api = (suffix, ...options) => JSON.parse(execFileSync('gh', ['api', 'repos/' + repository + '/actions/runs/' + id + suffix, ...options], {encoding: 'utf8'}));
    const run = api('');
    assert.equal(run.path, '.github/workflows/' + workflow);
    assert.equal(run.head_repository.full_name.toLowerCase(), repository.toLowerCase());
    assert.equal(run.head_branch, 'main');
    assert.equal(run.conclusion, 'success');
    const jobs = api('/attempts/' + run.run_attempt + '/jobs?per_page=100', '--paginate', '--slurp')
        .flatMap(page => page.jobs).map(job => ({name: job.name, conclusion: job.conclusion,
            steps: job.steps.map(step => ({name: step.name, conclusion: step.conclusion}))}));
    const artifacts = api('/artifacts?per_page=100', '--paginate', '--slurp').flatMap(page => page.artifacts);
    const archives = {};
    for (const [name, path] of Object.entries(downloads)) {
        const matches = artifacts.filter(artifact => artifact.name === name && !artifact.expired);
        assert.equal(matches.length, 1, 'Expected one available ' + name + ' in run ' + id);
        const artifact = matches[0];
        archives[name] = {id: artifact.id, digest: artifact.digest};
        execFileSync('gh', ['run', 'download', id, '--repo', repository, '--name', name, '--dir', join(directory, path)], {stdio: 'inherit'});
    }
    const metadata = {repository, workflow, id, attempt: run.run_attempt, branch: run.head_branch, head: run.head_sha,
        url: run.html_url, conclusion: run.conclusion, jobs, archives};
    await writeFile(join(directory, key + '.json'), JSON.stringify(metadata, null, 2) + '\n', {flag: 'wx'});
}
