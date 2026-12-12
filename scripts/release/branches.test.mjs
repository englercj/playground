import {test} from 'node:test';
import assert from 'node:assert/strict';
import {staging,production,checkBranch,checkDiscardCounts,inspect} from '../operator/branches.mjs';

test('recover a dropped metadata connection without retrying authorization failures',async t=>{
    const request=t.mock.method(globalThis,'fetch',async()=>Response.json({ready:true}));
    request.mock.mockImplementationOnce(async()=>{throw new TypeError('socket closed');});
    assert.deepEqual(await inspect(staging),{ready:true});
    assert.equal(request.mock.callCount(),2);
    request.mock.mockImplementation(async()=>new Response(null,{status:403}));
    await assert.rejects(inspect(staging),/403/);
    assert.equal(request.mock.callCount(),3);
});

test('staging replacement requires exact reviewed counts and defaults to zero',()=>{
    checkDiscardCounts({users:0,owned:0});
    checkDiscardCounts({users:1,owned:3},1,3);
    assert.throws(()=>checkDiscardCounts({users:1,owned:0}));
    assert.throws(()=>checkDiscardCounts({users:1,owned:4},1,3));
    assert.throws(()=>checkDiscardCounts({users:2,owned:3},1,3));
});

test('reset requires the known ready staging child and its default production parent',()=>{
    const child={name:'staging',project_id:staging.project,id:staging.branch,parent_id:production.branch,
        current_state:'ready',default:false,protected:false};
    const parent={...child,name:'production',id:production.branch,parent_id:null,default:true};
    checkBranch(staging,child);
    checkBranch(production,parent);
    for(const change of [{id:production.branch},{project_id:'elsewhere'},{parent_id:null},{name:'copy'},
        {default:true},{protected:true},{current_state:'initializing'}]){
        assert.throws(()=>checkBranch(staging,{...child,...change}));
    }
    assert.throws(()=>checkBranch(staging,parent));
    assert.throws(()=>checkBranch(production,child));
    assert.throws(()=>checkBranch(production,{...parent,default:false}));
});
