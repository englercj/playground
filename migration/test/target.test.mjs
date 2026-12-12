import assert from 'node:assert/strict';
import {test} from 'node:test';
import environments from '../../config/environments.json' with {type:'json'};
import {verifyHostedTarget} from '../src/target.mjs';

function bindings(name) {
    const {branch,project,app} = environments[name];
    return {
        APP_ORIGIN:app, NEON_PROJECT_ID:project, NEON_BRANCH_ID:branch, NEON_API_KEY:'fixture',
        SNAPSHOT_BUCKET:'pixi-snapshots', AWS_REGION:'us-east-2', AWS_ACCESS_KEY_ID:'test', AWS_SECRET_ACCESS_KEY:'test',
        AWS_ENDPOINT_URL_S3:'https://' + name + '.storage.test',
        MIGRATION_DATABASE_URL:'postgresql://pixi_migrate@' + name + '.db.test/neondb?sslmode=verify-full'
    };
}
async function provider(url) {
    const endpoints = Object.entries(environments).map(([name, config]) => ({branch_id:config.branch,host:name+'.db.test'}));
    if (url.endsWith('/endpoints')) return Response.json({endpoints});
    const name = Object.keys(environments).find(n => url.endsWith('/branches/'+environments[n].branch+'/storage'));
    if (!name) return new Response(null,{status:404});
    return Response.json({enabled:true,region:'us-east-2',s3_endpoint:bindings(name).AWS_ENDPOINT_URL_S3});
}
for (const [mode,name,other] of [['staging','staging','production'],['cutover','production','staging']]) {
    test(mode+' checks the direct migration login, branch and storage before opening a connection',async()=>{
        const env = bindings(name);
        await verifyHostedTarget(mode,env,provider);
        await assert.rejects(verifyHostedTarget(mode,bindings(other),provider),/bindings/);
        for (const key of ['AWS_ENDPOINT_URL_S3','NEON_BRANCH_ID','APP_ORIGIN','MIGRATION_DATABASE_URL']) {
            await assert.rejects(verifyHostedTarget(mode,{...env,[key]:bindings(other)[key]},provider));
        }
        for (const url of [env.MIGRATION_DATABASE_URL.replace('migrate','app'),env.MIGRATION_DATABASE_URL+'&user=neondb_owner',
            env.MIGRATION_DATABASE_URL.replace('migrate','migrate_'+name),env.MIGRATION_DATABASE_URL.replace('verify-full','require'),
            env.MIGRATION_DATABASE_URL.replace(name+'.db.test',other+'.db.test'),env.MIGRATION_DATABASE_URL+'&host=other.db.test']) {
            await assert.rejects(verifyHostedTarget(mode,{...env,MIGRATION_DATABASE_URL:url},provider));
        }
        await assert.rejects(verifyHostedTarget(mode,env,async()=>new Response(null,{status:403})),/verification failed/);
    });
}
