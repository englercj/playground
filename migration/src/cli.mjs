import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join, dirname, relative, isAbsolute } from 'node:path';
import pg from 'pg';
import { inventory, localUrl, openSource } from './source.mjs';
import { verifyHostedTarget } from './target.mjs';

function required(name) {
  if (!process.env[name]) throw new Error('Missing setting ' + name);
  return process.env[name];
}
async function main() {
  const mode = process.argv[2];
  if (!['inventory', 'rehearse', 'staging', 'cutover'].includes(mode)) throw new Error('Expected inventory, rehearse, staging or cutover');
  const reportDir = resolve(required('MIGRATION_REPORT_DIR'));
  const checkout = relative(process.cwd(), reportDir);
  if (!isAbsolute(checkout) && !checkout.startsWith('..' + (process.platform === 'win32' ? '\\' : '/'))) {
    throw new Error('Use a restricted report directory outside the checkout.');
  }
  await mkdir(reportDir, { recursive: true, mode: 0o700 });
  const archive = required('FROZEN_DUMP_PATH');
  const expected = required('FROZEN_DUMP_SHA256').toLowerCase();
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(archive)) hash.update(chunk);
  if (expected !== hash.digest('hex')) throw new Error('Frozen dump SHA-256 mismatch');
  const source = await openSource(required('FROZEN_MYSQL_URL'));
  let target;
  try {
    const summary = await inventory(source);
    await writeFile(join(reportDir, 'inventory.json'), JSON.stringify(summary,null,2), { flag: 'wx', mode: 0o600 });
    if (mode === 'inventory') return;
    const targetUrl = required('MIGRATION_DATABASE_URL');
    if (mode === 'rehearse') localUrl(targetUrl, 'postgresql:');
    else await verifyHostedTarget(mode,process.env);
    target = new pg.Client({ connectionString: targetUrl, application_name: 'pixi-v1-import' });
    await target.connect();
    const { migrate } = await import('../../api/dist/migrate.js');
    await migrate(target);
    const { transfer } = await import('./transfer.mjs');
    const receipt = await transfer(source, target, summary, reportDir, mode, join(dirname(archive), "pixi-v1-decisions.json"));
    await writeFile(join(reportDir,'receipt.json'), JSON.stringify({dumpSha256:expected,...receipt},null,2), {flag:'wx',mode:0o600});
    console.log(JSON.stringify({complete:true,counts:summary.counts,verified:receipt.verified,skipped:receipt.decisions.skipped,reused:receipt.decisions.reused,elapsedMs:receipt.elapsedMs}));
  } finally {
    if (target) await target.end();
    await source.end();
  }
}
// MySQL and PostgreSQL error details can include private source or unlisted slugs.
main().catch(error => {
  const message = error.code ? String(error.code) : String(error.message).slice(0,220);
  console.error('Migration stopped:', message);
  process.exitCode = 1;
});
