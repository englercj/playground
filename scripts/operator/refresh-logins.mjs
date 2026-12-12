import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import settings from '../../config/operator-secrets.json' with {type:'json'};
import {production,staging,checkBranch,inspect,connection,provision} from './branches.mjs';
import {stagingStorage} from './reset-staging.mjs';

function vault(args,input) {
    return JSON.parse(execFileSync('op',[...args,'--account',settings.account,'--vault',settings.vault,'--format','json'],
        {encoding:'utf8',stdio:'pipe',input,timeout:120000,windowsHide:true}));
}
async function refresh(config) {
    checkBranch(config,(await inspect(config)).branch);
    const name=config===staging?'Neon Staging':'Neon Production';
    const values={runtime_database_url:connection(config,'pixi_app',true),migration_database_url:connection(config,'pixi_migrate')};
    if(config===staging){
        const storage=await stagingStorage();
        const auth=await inspect(staging,'/auth');
        const fn=(await inspect(staging,'/functions/playground')).function;
        assert(auth.branch_id===staging.branch && fn.active_deployment?.id);
        Object.assign(values,{storage_access_key_id:storage.AWS_ACCESS_KEY_ID,storage_secret_access_key:storage.AWS_SECRET_ACCESS_KEY,
            storage_endpoint:storage.AWS_ENDPOINT_URL_S3,function_url:fn.invocation_url,auth_base_url:auth.base_url});
    }
    const item=vault(['item','get',name,'--reveal']);
    assert(item.title===name && item.vault.id===settings.vault && !item.files?.length && item.category==='SECURE_NOTE');
    function field(label){
        const fields=item.fields.filter(f=>f.label===label);
        assert.equal(fields.length,1,'Expected one field '+label);
        return fields[0];
    }
    assert(field('branch_id').value===config.branch && field('project_id').value===config.project);
    let count=0;
    for(const [key,value] of Object.entries(values)){
        assert(value);
        if(config===production && key==='migration_database_url' && !item.fields.some(f=>f.label===key))continue;
        const f=field(key);
        if(key.includes('database_url')||key.includes('secret'))assert.equal(f.type,'CONCEALED');
        if(f.value!==value){f.value=value;count++;}
    }
    if(count){
        const saved=vault(['item','edit',item.id],JSON.stringify(item));
        assert(saved.id===item.id);
    }
    console.log(name,'fields refreshed:',count);
}
try {
    if(process.argv[2]==='--create-empty-production-roles')await provision(production);
    else if(process.argv[2]==='--refresh-production')await refresh(production);
    else if(process.argv[2]==='--refresh-staging')await refresh(staging);
    else throw Error('Unknown operator action');
} catch(e) {
    console.error('Login setup failed',e.code??e.name,e.stack?.split('\n').filter(s=>/at .*operator\//.test(s)).slice(0,2));
    process.exitCode=1;
}
