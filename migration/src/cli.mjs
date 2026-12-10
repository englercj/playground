import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join, relative, isAbsolute } from 'node:path';
import pg from 'pg';
import { inventory, localUrl, openSource } from './source.mjs';
import environments from '../../config/environments.json' with { type: 'json' };

function required(name) {
  if (!process.env[name]) throw new Error('Missing setting ' + name);
  return process.env[name];
}
async function verifyProduction(database) {
  const {project,branch,app}=environments.production;
  if(required('APP_ORIGIN')!==app || required('NEON_PROJECT_ID')!==project || required('NEON_BRANCH_ID')!==branch ||
     required('SNAPSHOT_BUCKET')!=='pixi-snapshots') throw new Error('Unexpected production environment bindings');
  const url=new URL(database);
  if(url.searchParams.get('sslmode')!=='verify-full' || url.hostname.includes('-pooler.') || url.username==='pixi_app_production')
    throw new Error('Production import requires a direct TLS-verified migration login');
  async function inspect(path) {
    const res=await fetch('https://console.neon.tech/api/v2/projects/'+project+path,{
      headers:{authorization:'Bearer '+required('NEON_API_KEY')},redirect:'error',signal:AbortSignal.timeout(15_000)});
    if(!res.ok) throw new Error('Production branch verification failed: '+res.status);
    return res.json();
  }
  const [endpoints,storage]=await Promise.all([inspect('/endpoints'),inspect('/branches/'+branch+'/storage')]);
  if(!endpoints.endpoints.some(e=>e.branch_id===branch && e.host===url.hostname) ||
    storage.s3_endpoint!==required('AWS_ENDPOINT_URL_S3')) throw new Error('Database or bucket endpoint belongs to another branch');
}
async function main() {
  const mode = process.argv[2];
  if (!['inventory', 'rehearse', 'cutover'].includes(mode)) throw new Error('Expected inventory, rehearse or cutover');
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
    else await verifyProduction(targetUrl);
    target = new pg.Client({ connectionString: targetUrl, application_name: 'pixi-v1-import' });
    await target.connect();
    const { migrate } = await import('../../api/dist/migrate.js');
    await migrate(target);
    const { transfer } = await import('./transfer.mjs');
    const receipt = await transfer(source, target, summary, reportDir, mode);
    await writeFile(join(reportDir,'receipt.json'), JSON.stringify({dumpSha256:expected,...receipt},null,2), {flag:'wx',mode:0o600});
    console.log(JSON.stringify({complete:true,counts:summary.counts,verified:receipt.verified,elapsedMs:receipt.elapsedMs}));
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
