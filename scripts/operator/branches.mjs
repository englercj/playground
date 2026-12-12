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

export function checkDiscardCounts({users,owned},expectedUsers=0,expectedOwned=0) {
    if(![users,owned].every(n=>Number.isSafeInteger(n)&&n>=0) || users!==expectedUsers || owned!==expectedOwned){
        console.error('Review staging before replacement. Auth users:',users,'owned playgrounds:',owned);
        throw Error('Staging counts differ from approved replacement');
    }
}

export async function inspect(config,path='') {
    assert([production,staging].includes(config));
    const url='https://console.neon.tech/api/v2/projects/'+config.project+'/branches/'+config.branch+path;
    // A long import can outlive a pooled HTTPS connection. Only retry metadata GETs.
    for(let attempt=0;attempt<3;attempt++){
        try {
            const response=await fetch(url,{
                redirect:'error',headers:{Authorization:'Bearer '+process.env.NEON_API_KEY},signal:AbortSignal.timeout(20000)
            });
            assert(response.ok,'Neon metadata unavailable '+response.status);
            return await response.json();
        } catch(error) {
            if(attempt===2 || !(error instanceof TypeError || error.name==='TimeoutError'))throw error;
            await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)));
        }
    }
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

// A reset also copies unrelated passwords on an unprotected parent. Re-key only
// known child copies. The current application logins rotate in provision().
export async function isolateInheritedLogins() {
    checkBranch(staging,(await inspect(staging)).branch);
    await emptyDatabase(production);
    const parent=(await inspect(production,'/roles')).roles;
    const child=(await inspect(staging,'/roles')).roles;
    const inherited=parent.filter(p=>child.some(c=>c.name===p.name));
    const known=['neondb_owner','pixi_app_production','pixi_migrate_production'];
    assert(inherited.every(r=>[...known,'pixi_app','pixi_migrate'].includes(r.name)),
        'Review unexpected inherited database roles');
    for(const {name} of inherited.filter(r=>known.includes(r.name))){
        const password=config=>new URL(connection(config,name)).password;
        const original=password(production);
        if(password(staging)===original){
            neon(['roles','reset-password',name,...scope(staging)]);
            assert(password(production)===original,'Parent login changed');
        }
        assert(password(staging)!==original,'Password still shared');
    }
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
