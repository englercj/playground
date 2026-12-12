import {test} from 'node:test';
import assert from 'node:assert/strict';
import {staging,production,checkBranch} from '../operator/branches.mjs';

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
