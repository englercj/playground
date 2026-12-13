import {test} from 'node:test';
import assert from 'node:assert/strict';
import settings from '../../config/operator-secrets.json' with {type:'json'};
import {production,staging} from '../operator/branches.mjs';
import {branchStorage,updateItem} from '../operator/bindings.mjs';

const fields=['project_id','branch_id','runtime_database_url','migration_database_url','storage_endpoint',
    'storage_access_key_id','storage_secret_access_key','snapshot_bucket','media_bucket','auth_base_url','function_url'];
const values=Object.fromEntries(fields.slice(2,-1).map(label=>[label,'test-'+label]));
const deployed={...values,function_url:'https://example.invalid/function'};

function fixture(config){
    return {
        id:'fixture',category:'SECURE_NOTE',vault:{id:settings.vault},
        title:config===production?'Neon Production':'Neon Staging',
        fields:[
            {label:'notesPlain',value:'Keep these notes'},
            {label:'project_id',value:config.project},
            {label:'branch_id',value:config.branch},
            {label:'runtime_database_url',value:values.runtime_database_url,type:'CONCEALED'},
        ],
    };
}

test('production adds seven fields, then appends the deployed Function without rotating credentials',()=>{
    const item=fixture(production);
    assert.equal(updateItem(item,production,values).count,7);
    assert.deepEqual(item.fields.slice(1).map(f=>f.label),fields.slice(0,-1));
    assert.deepEqual(item.fields.filter(f=>f.type==='CONCEALED').map(f=>f.label),
        ['runtime_database_url','migration_database_url','storage_access_key_id','storage_secret_access_key']);
    assert.deepEqual(updateItem(item,production,values),{count:0,reordered:false});
    assert.equal(updateItem(item,production,deployed).count,1);
    assert.deepEqual(item.fields.slice(1).map(f=>f.label),fields);
    assert.throws(()=>updateItem(item,production,values),/missing Function/);
});

test('move legacy staging fields out of sections and preserve unrelated fields, notes and IDs',()=>{
    const item=fixture(staging);
    updateItem(item,staging,deployed);
    const legacy=item.fields.splice(1,3);
    item.sections=[{id:'legacy'},{id:'keep'}];
    for(const f of legacy){f.section={id:'legacy'};f.id=f.label;}
    const extra={label:'other',section:{id:'keep'},value:'untouched'};
    item.fields.push(...legacy,extra);
    assert.deepEqual(updateItem(item,staging,deployed),{count:0,reordered:true});
    assert.deepEqual(item.fields.map(f=>f.label),['notesPlain',...fields,'other']);
    assert.equal(item.fields[0].value,'Keep these notes');
    assert.equal(item.fields[3].id,'runtime_database_url');
    assert(!item.fields[3].section);
    assert.equal(item.fields.at(-1),extra);
    assert.deepEqual(item.sections,[{id:'keep'}]);
    assert.deepEqual(updateItem(item,staging,deployed),{count:0,reordered:false});
});

test('refuse wrong targets, duplicate or visible secrets, missing staging deployment and production creation',async()=>{
    const item=fixture(production);
    assert.throws(()=>updateItem(item,staging,deployed));
    assert.throws(()=>updateItem(fixture(staging),staging,values));
    item.fields[2].value=staging.branch;
    assert.throws(()=>updateItem(item,production,values));
    const visible=fixture(production);
    visible.fields[3].type='STRING';
    assert.throws(()=>updateItem(visible,production,values),/concealed/);
    const duplicate=fixture(staging);
    duplicate.fields.push({label:'migration_database_url'});
    duplicate.fields.push({label:'migration_database_url'});
    assert.throws(()=>updateItem(duplicate,staging,deployed),/Duplicate/);
    await assert.rejects(branchStorage(production,true),/staging reset/);
});

test('both profile sets have identical mappings to separate vault items',()=>{
    for(const prefix of ['neon','migration','database','auth','endpoints','storage']){
        const a=settings.profiles[prefix+'-production'],b=settings.profiles[prefix+'-staging'];
        assert.equal(a.item,'Neon Production');
        assert.equal(b.item,'Neon Staging');
        assert.deepEqual(a.fields,b.fields);
        assert(Object.values(a.fields).every(f=>fields.includes(f)));
    }
});
