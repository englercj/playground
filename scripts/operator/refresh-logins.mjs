import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import settings from '../../config/operator-secrets.json' with {type:'json'};
import {production,staging,provision} from './branches.mjs';
import {branchBindings,updateItem} from './bindings.mjs';

function vault(args,input) {
    return JSON.parse(execFileSync('op',[...args,'--account',settings.account,'--vault',settings.vault,'--format','json'],
        {encoding:'utf8',stdio:'pipe',input,timeout:120000,windowsHide:true}));
}
async function refresh(config) {
    const name=config===staging?'Neon Staging':'Neon Production';
    const values=await branchBindings(config);
    const item=vault(['item','get',name,'--reveal']);
    const {count,reordered}=updateItem(item,config,values);
    if(count||reordered){
        const saved=vault(['item','edit',item.id],JSON.stringify(item));
        const verified=updateItem(saved,config,values);
        assert(saved.id===item.id && !verified.count && !verified.reordered,'Verify the saved vault item');
    }
    console.log(name,'fields refreshed:',count,'order updated:',reordered);
    if(!values.function_url)console.log('Function URL pending first production deployment.');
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
