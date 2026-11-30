// UX59.42: prove fail-fast under DB saturation and clean recovery afterwards.
import {validateFixtureDatabase} from '../lib/ux59-40-db-api-load.js';
import {
  OVERLOAD_STAGE,RECOVERY_STAGE,POOL_MAX,runPhase
} from '../lib/ux59-42-overload-recovery.js';

validateFixtureDatabase(process.env.DATABASE_URL);
if(process.env.VERCEL_ENV)throw Error('Do not run overload recovery against Vercel');
const base='http://127.0.0.1:32198';

async function readMetrics(){
  const response=await fetch(base+'/__qa/metrics',{
    method:'GET',redirect:'manual',signal:AbortSignal.timeout(4000)
  });
  if(response.status!==200)throw Error('UX59.42 metrics endpoint unavailable');
  return response.json();
}

const overload=await runPhase({...OVERLOAD_STAGE,base,allowPoolTimeout:true});
console.log('UX59.42 OVERLOAD '+JSON.stringify(overload));
if(overload.poolTimeouts<1)throw Error('Overload phase did not trigger pool acquisition timeout');
if(overload.successes<1)throw Error('Overload phase had no successful DB request');
if(overload.unexpectedFailures!==0)throw Error('Overload phase had unexpected failures');
if(overload.maxInFlight<4)throw Error('Overload phase did not create overlapping requests');

await new Promise(resolve=>setTimeout(resolve,700));
const afterOverload=await readMetrics();
console.log('UX59.42 AFTER OVERLOAD '+JSON.stringify(afterOverload));
if(afterOverload.peakPoolTotal>POOL_MAX||afterOverload.peakWaiting<1){
  throw Error('Pool ceiling or waiting queue was not observed correctly');
}

const recovery=await runPhase({...RECOVERY_STAGE,base,allowPoolTimeout:false});
console.log('UX59.42 RECOVERY '+JSON.stringify(recovery));
if(recovery.errors!==0||recovery.successes!==RECOVERY_STAGE.requests||
   recovery.poolTimeouts!==0){
  throw Error('Recovery phase did not return to clean 200 responses');
}

await new Promise(resolve=>setTimeout(resolve,400));
const finalMetrics=await readMetrics();
console.log('UX59.42 FINAL METRICS '+JSON.stringify(finalMetrics));
if(finalMetrics.currentWaiting!==0||finalMetrics.currentBusy!==0){
  throw Error('Pool did not drain after recovery');
}
if(finalMetrics.failed!==0){
  throw Error('Unexpected server/database failures occurred');
}
if(finalMetrics.completed!==overload.successes+recovery.successes ||
   finalMetrics.rejected!==overload.poolTimeouts){
  throw Error('Server accounting does not match client observations');
}

if(process.env.GITHUB_STEP_SUMMARY){
  const {appendFileSync}=await import('node:fs');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    '## UX59.42 PostgreSQL overload recovery\n'+
    '- Overload: '+overload.successes+' success, '+overload.poolTimeouts+
      ' pool-timeout rejections\n'+
    '- Overload P95/P99: '+overload.p95Ms+' / '+overload.p99Ms+' ms\n'+
    '- Pool peak: '+afterOverload.peakPoolTotal+'/'+POOL_MAX+
      ', waiting peak '+afterOverload.peakWaiting+'\n'+
    '- Recovery: '+recovery.successes+'/'+RECOVERY_STAGE.requests+
      ' success, 0 pool timeouts\n'+
    '- Recovery P95/P99: '+recovery.p95Ms+' / '+recovery.p99Ms+' ms\n'+
    '- Final pool waiting/busy: 0/0\n'+
    '- Disposable localhost PostgreSQL only; NOT production capacity.\n'
  );
}
console.log('UX59.42 ISOLATED POSTGRES OVERLOAD/RECOVERY: PASS');
