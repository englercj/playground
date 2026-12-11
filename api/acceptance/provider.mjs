import pg from 'pg';
import {assertStagingDatabase} from '../dist/fixtures.js';

export const staging={app:'https://staging.pixiplayground.com',media:'https://staging-media.pixiplayground.com',
  project:'cold-union-61997334',branch:'br-silent-shadow-bdllvhiu'};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function required(name){if(!process.env[name])throw Error('Missing '+name);return process.env[name];}

// Query the runtime role's completed SQL statements without collecting statement text or project content.
export async function sqlCounter(pool) {
  const {rows:[row]}=await pool.query(`SELECT COALESCE(sum(calls),0)::text AS total,
    COALESCE(sum(calls) FILTER (WHERE query ~* $2),0)::text AS project FROM pg_stat_statements
    WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) AND userid=(SELECT oid FROM pg_roles WHERE rolname=$1)
    AND query !~* $3`,['pixi_app_staging','\\m(playground|playground_asset|playground_tag)\\M','pg_stat_statements']);
  return {total:BigInt(row.total),project:BigInt(row.project)};
}
export function observerPool() {
  const connectionString=required('RUNTIME_DATABASE_URL');
  assertStagingDatabase(connectionString,required('NEON_BRANCH_ID'));
  return new pg.Pool({connectionString,max:2,application_name:'pixi-staging-acceptance'});
}
async function lines(query,from,to) {
  if(required('NEON_PROJECT_ID')!==staging.project || required('NEON_BRANCH_ID')!==staging.branch) throw Error('Wrong log project or branch');
  const endpoint=new URL('https://console.neon.tech/telemetry/v1/projects/'+staging.project+'/branches/'+staging.branch+'/loki/api/v1/query_range');
  endpoint.search=new URLSearchParams({query,start:String(BigInt(from)*1000000n),end:String(BigInt(to)*1000000n),limit:'1000'}).toString();
  const response=await fetch(endpoint,{headers:{authorization:'Bearer '+required('NEON_API_KEY')},signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('Branch logs HTTP '+response.status);
  const json=await response.json();
  if(json.status!=='success'||!Array.isArray(json.data?.result))throw Error('Unreadable branch log response');
  const entries=json.data.result.flatMap(stream=>stream.values);
  if(entries.length===1000)throw Error('Provider log window truncated');
  return entries;
}
const safeMessage=e=>String(e.message).replace(/https?:\/\/\S+/g,'[endpoint]').slice(0,160);

export function functionEvidence(entries,positiveBefore,positiveAfter) {
  const before=entries.find(([,line])=>line.includes(positiveBefore));
  const after=entries.find(([,line])=>line.includes(positiveAfter));
  if(!before || !after || BigInt(before[0])>=BigInt(after[0]))throw Error('Function control timestamps unavailable');
  // The first control ends after its app log; the second begins before its app log.
  const between=entries.filter(([time])=>BigInt(time)>BigInt(before[0])&&BigInt(time)<BigInt(after[0]));
  const begins=between.filter(([,line])=>line==='invoke begin').length;
  const ends=between.filter(([,line])=>line==='invoke end').length;
  const other=between.filter(([,line])=>line!=='invoke begin'&&line!=='invoke end');
  return {status:begins===1&&ends===1&&other.length===0?'pass':'fail',
    branchFunctionLogRecords:Math.max(0,begins-1)+Math.max(0,ends-1)+other.length,
    loggedApiRequests:other.filter(([,line])=>line.includes('requestId')).length,
    positiveControls:2,controlBoundaryRecords:{begins,ends},clock:'provider timestamps between positive-control app logs'};
}

export async function observeDelivery({pool,act,control,receipt,label,storageKey}) {
  // A known /playgrounds?q= read on either side proves both observers see this release's traffic.
  const start=Date.now()-2000;
  const positiveBefore=await control();
  let before,after,endControl;
  try {before=await sqlCounter(pool);} catch(error){receipt.sql={status:'unverified',reason:safeMessage(error)};}
  const windowStart=Date.now();
  const value=await act();
  const windowEnd=Date.now();
  if(before!==undefined){
    try {after=await sqlCounter(pool);} catch(error){receipt.sql={status:'unverified',reason:safeMessage(error)};}
  }
  const positiveAfter=await control();
  if(after!==undefined){
    endControl=await sqlCounter(pool);
    receipt.sql={status:before.total===after.total && before.project===after.project && endControl.project>after.project?'pass':'fail',
      runtimeStatements:Number(after.total-before.total),projectStatements:Number(after.project-before.project),
      positiveControlStatements:Number(endControl.project-after.project)};
  }
  receipt.window={label,from:new Date(windowStart).toISOString(),to:new Date(windowEnd).toISOString(),
    positiveControlRequestIds:[positiveBefore,positiveAfter]};
  try {
    let observed=false;
    for(let attempt=0;attempt<12;attempt++){
      const controls=await lines('{entity_type="function"} |= "requestId"',start,Date.now()+2000);
      const found=id=>id && controls.some(([,line])=>line.includes(id));
      if(found(positiveBefore)&&found(positiveAfter)) {observed=true;break;}
      if(attempt<11)await sleep(2500);
    }
    if(!observed)throw Error('Function log positive controls not both visible');
    const entries=await lines('{entity_type="function"}',start-5000,Date.now()+5000);
    receipt.function=functionEvidence(entries,positiveBefore,positiveAfter);
    let get=[];
    for(let attempt=0;attempt<12;attempt++){
      const storage=await lines('{entity_type="storage"} |= '+JSON.stringify(storageKey),windowStart-5000,windowEnd+5000);
      get=storage.filter(([,line])=>/\bGET\b|GetObject/i.test(line));
      if(get.length)break;
      if(attempt<11)await sleep(2500);
    }
    receipt.storage={status:get.length?'observed':'unverified',matchingGetLogRecords:get.length,
      scope:'Branch storage records naming this generated key'};
  } catch(error){receipt.function??={status:'unverified',reason:safeMessage(error)};receipt.storage??={status:'unverified',reason:safeMessage(error)};}
  return value;
}
