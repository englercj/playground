import assert from 'node:assert/strict';
import {production,staging,inspect,checkBranch,neon,scope,connection} from './branches.mjs';
import settings from '../../config/operator-secrets.json' with {type:'json'};

export async function branchStorage(config,create=false) {
    assert(!create || config===staging,'Only a staging reset may create credentials');
    checkBranch(config,(await inspect(config)).branch);
    const storage=await inspect(config,'/storage');
    const endpoint='https://'+config.branch+'.storage.c-8.us-east-2.aws.neon.tech';
    assert(storage.enabled && storage.s3_endpoint===endpoint && storage.region==='us-east-2');
    const inherited=config===staging?(await inspect(production,'/credentials')).credentials:[];
    const prefix=config===staging?'pixi-staging-':'pixi-production-';
    const sc=scope(config);
    let publisher;
    for(const suffix of ['publisher','cdn-read']){
        const name=prefix+suffix;
        const scopes=suffix==='publisher'?['storage:read','storage:write']:['storage:read'];
        const find=async()=> (await inspect(config,'/credentials')).credentials.filter(c=>c.name===name);
        let matches=await find();
        if(create && !matches.length){
            neon(['credentials','create','--name',name,...scopes.flatMap(s=>['--scope',s]),...sc]);
            matches=await find();
        }
        assert.equal(matches.length,1,'Expected one '+name);
        const [c]=matches;
        assert(c.branch_id===config.branch && !inherited.some(p=>p.token_id===c.token_id));
        assert.deepEqual(c.scopes.sort(),scopes);
        if(suffix==='publisher'){
            publisher=neon(['credentials','reveal',c.token_id,...sc],true);
            assert(publisher.token_id===c.token_id && publisher.s3_secret_access_key);
        }
    }
    return {AWS_ACCESS_KEY_ID:publisher.token_id,AWS_SECRET_ACCESS_KEY:publisher.s3_secret_access_key,
        AWS_REGION:storage.region,AWS_ENDPOINT_URL_S3:endpoint,SNAPSHOT_BUCKET:'pixi-snapshots',MEDIA_BUCKET:'pixi-media'};
}

export async function branchBindings(config) {
    const storage=await branchStorage(config);
    const auth=await inspect(config,'/auth');
    const host=config===staging?'ep-broad-wildflower-bderrqs9':'ep-red-haze-bdsriwhu';
    assert(auth.branch_id===config.branch && auth.base_url==='https://'+host+'.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth');
    const values={
        runtime_database_url:connection(config,'pixi_app',true),
        migration_database_url:connection(config,'pixi_migrate'),
        storage_endpoint:storage.AWS_ENDPOINT_URL_S3,
        storage_access_key_id:storage.AWS_ACCESS_KEY_ID,
        storage_secret_access_key:storage.AWS_SECRET_ACCESS_KEY,
        snapshot_bucket:storage.SNAPSHOT_BUCKET,media_bucket:storage.MEDIA_BUCKET,
        auth_base_url:auth.base_url,
    };
    const functions=(await inspect(config,'/functions')).functions;
    if(config===production && functions.length===0)return values;
    const fn=functions.find(f=>f.slug==='playground');
    assert(fn?.active_deployment?.id && fn.invocation_url?.startsWith('https://'),'Expected active playground Function');
    values.function_url=fn.invocation_url;
    return values;
}

const fieldOrder=['project_id','branch_id','runtime_database_url','migration_database_url',
    'storage_endpoint','storage_access_key_id','storage_secret_access_key','snapshot_bucket','media_bucket',
    'auth_base_url','function_url'];

function orderFields(item) {
    const byLabel=new Map(item.fields.map(f=>[f.label,f]));
    const managed=fieldOrder.map(label=>byLabel.get(label)).filter(Boolean);
    const other=item.fields.filter(f=>!fieldOrder.includes(f.label));
    const ordered=[...other.filter(f=>f.label==='notesPlain'),...managed,...other.filter(f=>f.label!=='notesPlain')];
    // 1Password renders section fields after ungrouped fields, regardless of array order.
    const moved=new Set(managed.flatMap(f=>f.section?[f.section.id]:[]));
    if(!moved.size && ordered.every((f,i)=>f===item.fields[i]))return false;
    for(const f of managed)delete f.section;
    if(item.sections)item.sections=item.sections.filter(s=>!moved.has(s.id)||other.some(f=>f.section?.id===s.id));
    item.fields=ordered;
    return true;
}

const concealed=new Set(['runtime_database_url','migration_database_url','storage_access_key_id','storage_secret_access_key']);

export function updateItem(item,config,values) {
    assert(config===production || config===staging);
    const name=config===staging?'Neon Staging':'Neon Production';
    assert(item.title===name && item.id && item.vault.id===settings.vault && !item.files?.length && item.category==='SECURE_NOTE');
    function field(label){
        const fields=item.fields.filter(f=>f.label===label);
        assert(fields.length<=1,'Duplicate field '+label);
        return fields[0];
    }
    assert(field('branch_id')?.value===config.branch && field('project_id')?.value===config.project);
    if(!values.function_url)assert(config===production && !field('function_url')?.value,'Unexpected missing Function');
    let count=0;
    for(const [label,value] of Object.entries(values)){
        assert(fieldOrder.includes(label) && !['project_id','branch_id'].includes(label));
        assert(typeof value==='string' && value.trim() && !/[\r\n]/.test(value),'Invalid field '+label);
        let f=field(label);
        if(!f){
            f={label,type:concealed.has(label)?'CONCEALED':'STRING'};
            item.fields.push(f);
        }
        if(concealed.has(label))assert.equal(f.type,'CONCEALED','Expected a concealed '+label);
        if(f.value!==value){f.value=value;count++;}
    }
    return {count,reordered:orderFields(item)};
}
