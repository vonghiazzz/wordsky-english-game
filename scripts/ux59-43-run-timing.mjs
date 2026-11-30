// UX59.43: run three bounded stages and report where latency comes from.
import {validateFixtureDatabase} from '../lib/ux59-40-db-api-load.js';
import {STAGES,POOL_MAX,runTimingStage} from '../lib/ux59-43-pg-timing.js';

validateFixtureDatabase(process.env.DATABASE_URL);
if(process.env.VERCEL_ENV)throw Error('Do not run UX59.43 on Vercel');
const base='http://127.0.0.1:32199';

async function readMetrics(){
  const r=await fetch(base+'/__qa/metrics',{method:'GET',redirect:'manual',signal:AbortSignal.timeout(4000)});
  if(r.status!==200)throw Error('UX59.43 metrics unavailable');
  return r.json();
}

const reports=[];
for(const [i,stage] of STAGES.entries()){
  const report=await runTimingStage({base,...stage});
  reports.push(report);
  console.log('UX59.43 TIMING STAGE '+(i+1)+' '+JSON.stringify(report));
  if(report.errors!==0)throw Error('Timing stage returned unexpected errors');
}
await new Promise(resolve=>setTimeout(resolve,500));
const metrics=await readMetrics();
console.log('UX59.43 POOL METRICS '+JSON.stringify(metrics));

if(metrics.peakPoolTotal>POOL_MAX||metrics.peakPoolBusy>POOL_MAX){
  throw Error('Pool ceiling exceeded');
}
if(metrics.peakWaiting<1){
  throw Error('No connection-acquire queue was observed');
}
if(metrics.currentWaiting!==0||metrics.currentBusy!==0){
  throw Error('Pool did not drain after timing stages');
}
if(reports[2].acquireWaitMs.p95<=reports[0].acquireWaitMs.p95){
  throw Error('High-concurrency stage did not increase acquire-wait P95');
}
if(reports.some(r=>r.queryMs.p50<150||r.queryMs.p50>320)){
  throw Error('Synthetic SQL timing escaped expected QA envelope');
}

if(process.env.GITHUB_STEP_SUMMARY){
  const {appendFileSync}=await import('node:fs');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    '## UX59.43 PostgreSQL acquire/query timing\n'+
    reports.map((r,i)=>'- Stage '+(i+1)+': acquire P95 '+r.acquireWaitMs.p95+
      ' ms; query P95 '+r.queryMs.p95+' ms; total P95 '+r.serverTotalMs.p95+
      ' ms; '+r.throughputRps+' req/s\n').join('')+
    '- Pool peak: '+metrics.peakPoolTotal+'/'+POOL_MAX+
      ', waiting peak '+metrics.peakWaiting+'\n'+
    '- Final waiting/busy: '+metrics.currentWaiting+'/'+metrics.currentBusy+'\n'+
    '- Synthetic localhost QA only; NOT production latency/capacity.\n'
  );
}
console.log('UX59.43 ISOLATED POSTGRES TIMING: 3/3 PASS');
