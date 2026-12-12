import environments from '../../config/environments.json' with { type: 'json' };

export async function verifyHostedTarget(mode, env, request = fetch) {
    if (mode !== 'staging' && mode !== 'cutover') throw new Error('Expected an explicit hosted import mode');
    const name = mode === 'staging' ? 'staging' : 'production';
    const {project, branch, app} = environments[name];
    if (env.APP_ORIGIN !== app || env.NEON_PROJECT_ID !== project || env.NEON_BRANCH_ID !== branch ||
        env.SNAPSHOT_BUCKET !== 'pixi-snapshots' || !env.NEON_API_KEY || !env.AWS_ACCESS_KEY_ID ||
        !env.AWS_SECRET_ACCESS_KEY || !env.AWS_ENDPOINT_URL_S3 || !env.AWS_REGION) {
        throw new Error('Unexpected or missing ' + name + ' bindings');
    }
    const url = new URL(env.MIGRATION_DATABASE_URL);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.pathname !== '/neondb' ||
        url.searchParams.getAll('sslmode').join() !== 'verify-full' || url.hostname.includes('-pooler.') ||
        url.username !== 'pixi_migrate_' + name || ['host','hostaddr','user','database','ssl'].some(k => url.searchParams.has(k))) {
        throw new Error('Expected direct TLS-verified ' + name + ' migration login');
    }
    async function inspect(path) {
        const res = await request('https://console.neon.tech/api/v2/projects/' + project + path, {
            headers: {authorization:'Bearer ' + env.NEON_API_KEY}, redirect:'error', signal:AbortSignal.timeout(15000)
        });
        if (!res.ok) throw new Error(name + ' branch verification failed: ' + res.status);
        return res.json();
    }
    const [db, storage] = await Promise.all([inspect('/endpoints'), inspect('/branches/' + branch + '/storage')]);
    if (!db.endpoints.some(e => e.branch_id === branch && e.host === url.hostname) ||
        !storage.enabled || storage.s3_endpoint !== env.AWS_ENDPOINT_URL_S3 || storage.region !== env.AWS_REGION) {
        throw new Error('Database or bucket endpoint does not match ' + name);
    }
}
