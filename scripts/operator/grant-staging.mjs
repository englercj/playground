import {execFileSync} from 'node:child_process';
import pg from 'pg';

// Run after provisioning pixi_migrate_staging as a scoped login on this branch.
const branch='br-silent-shadow-bdllvhiu',project='cold-union-61997334';
const args=['node_modules/neon/dist/cli.js'];
async function withRole(role,run) {
    const connectionString=execFileSync(process.execPath,[...args,'connection-string',branch,'--project-id',project,'--role-name',role,
        '--database-name','neondb','--ssl','verify-full'],{encoding:'utf8'}).trim();
    const url=new URL(connectionString);
    if(url.hostname!=='ep-broad-wildflower-bderrqs9.c-8.us-east-2.aws.neon.tech'||url.username!==role)throw Error('Unexpected database identity');
    const db=new pg.Client({connectionString});await db.connect();
    try{await run(db);}finally{await db.end();}
}
await withRole('neondb_owner',async db=>{
    await db.query('GRANT CREATE, USAGE ON SCHEMA public TO pixi_migrate_staging');
    await db.query('CREATE EXTENSION IF NOT EXISTS pg_stat_statements');
});
await withRole('pixi_migrate_staging',async db=>{
    await db.query('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO pixi_app_staging');
    await db.query('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO pixi_app_staging');
});
console.log('Confirmed staging schema-owner and default runtime grants');
