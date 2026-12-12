import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import pg from 'pg';
import settings from '../../config/environments.json' with {type:'json'};

export const {production,staging}=settings;
assert.equal(production.project,'cold-union-61997334');
assert.equal(staging.project,production.project);
assert.equal(staging.branch,'br-silent-shadow-bdllvhiu');
assert.equal(production.branch,'br-odd-meadow-bdct06hu');
assert.equal(staging.app,'https://staging.pixiplayground.com');

export function checkBranch(config,branch) {
    assert([production,staging].includes(config));
    assert.equal(branch.id,config.branch);
    assert.equal(branch.project_id,config.project);
    assert.equal(branch.name,config===production?'production':'staging');
    assert.equal(branch.current_state,'ready');
    assert.equal(branch.default,config===production);
    if(config===staging){
        assert.equal(branch.parent_id,production.branch);
        assert(!branch.protected);
    }
}

export async function inspect(config,path='') {
    assert([production,staging].includes(config));
    const response=await fetch('https://console.neon.tech/api/v2/projects/'+config.project+'/branches/'+config.branch+path,{
        redirect:'error',headers:{Authorization:'Bearer '+process.env.NEON_API_KEY},signal:AbortSignal.timeout(20000)
    });
    assert(response.ok,'Neon metadata unavailable '+response.status);
    return response.json();
}

export function neon(args,json=false) {
    const value=execFileSync(process.execPath,['node_modules/neon/dist/cli.js',...args,...(json?['--output','json']:[])],
        {encoding:'utf8',stdio:'pipe',windowsHide:true,timeout:180000}).trim();
    return json?JSON.parse(value):value;
}
export const scope=config=>['--project-id',config.project,'--branch',config.branch];

export function connection(config,role,pooled=false) {
    assert([production,staging].includes(config));
    const value=neon(['connection-string',config.branch,'--project-id',config.project,'--role-name',role,
        '--database-name','neondb','--ssl','verify-full',...(pooled?['--pooled']:[])]);
    const u=new URL(value);
    const compute=config===staging?'ep-broad-wildflower-bderrqs9':'ep-red-haze-bdsriwhu';
    assert.equal(u.hostname,compute+(pooled?'-pooler':'')+'.c-8.us-east-2.aws.neon.tech');
    assert.equal(u.pathname,'/neondb');
    assert.equal(u.username,role);
    assert(u.password && u.searchParams.getAll('sslmode').join()==='verify-full');
    assert([...u.searchParams.keys()].every(k=>['sslmode','channel_binding'].includes(k)));
    return value;
}

export async function withRole(config,role,run) {
    const db=new pg.Client({connectionString:connection(config,role),connectionTimeoutMillis:20000});
    await db.connect();
    try {
        assert.equal((await db.query('select current_user')).rows[0].current_user,role);
        return await run(db);
    } finally { await db.end(); }
}
export async function emptyDatabase(config) {
    checkBranch(config,(await inspect(config)).branch);
    await withRole(config,'neondb_owner',async db=>{
        const {rows:[r]}=await db.query(`SELECT
            EXISTS(SELECT FROM pg_tables WHERE schemaname='public') AS tables,
            EXISTS(SELECT FROM neon_auth.user) AS users`);
        assert(!r.users && !r.tables,'Refusing a nonempty database');
    });
}

export async function provision(config) {
    await emptyDatabase(config);
    const roles=(await inspect(config,'/roles')).roles;
    for(const role of ['pixi_app','pixi_migrate']){
        if(!roles.some(r=>r.name===role)){
            neon(['roles','create','--name',role,'--access','read_write','--schema','public','--database','neondb',...scope(config)]);
        } else if(config===staging) {
            neon(['roles','reset-password',role,...scope(staging)]);
        }
        await withRole(config,role,async db=>{
            const {rows:[row]}=await db.query(`SELECT rolsuper,rolcreaterole,rolcreatedb,
                pg_has_role(current_user,'neon_superuser','MEMBER') AS admin FROM pg_roles WHERE rolname=current_user`);
            assert(row && !Object.values(row).some(Boolean),'Unexpected privileged role');
        });
    }
    await withRole(config,'neondb_owner',async db=>{
        await db.query('GRANT CREATE, USAGE ON SCHEMA public TO pixi_migrate');
        if(config===staging)await db.query('CREATE EXTENSION IF NOT EXISTS pg_stat_statements');
    });
    await withRole(config,'pixi_migrate',async db=>{
        await db.query('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO pixi_app');
        await db.query('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO pixi_app');
    });
}
