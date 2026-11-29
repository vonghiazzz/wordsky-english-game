// UX59.41: real, simultaneous DB work only on disposable local PostgreSQL.
import {STAGES,runPressureStage,PRESSURE_POOL_MAX} from '../lib/ux59-41-pg-pressure.js';
import {validateFixtureDatabase} from '../lib/ux59-40-db-api-load.js';
validateFixtureDatabase(process.env.DATABASE_URL);
if(process.env.VERCEL_ENV)throw Error('Do not run database pressure in Vercel');
const base='http://127.0.0.1:32197';
async function metrics(){
  const res=await fetch(base+'/__qa/metrics',{method:'GET',
    redirect:'manual',signal:AbortSignal.timeout(4000)});
  if(res.status!==200)throw Error('Isolated pool observer unavailable');
  return res.json();
}
const stages=[];
for(const [index,stage] of STAGES.entries()){
  const result=await runPressureStage({base,...stage});
  stages.push(result);
  console.log('UX59.41 DB PRESSURE STAGE '+(index+1)+' '+JSON.stringify(result));
  if(result.errors!==0)throw Error('Pressure stage returned unexpected HTTP errors');
}
const m=await metrics();
console.log('UX59.41 POSTGRES POOL OBSERVATION '+JSON.stringify(m));
if(m.peakPoolTotal>PRESSURE_POOL_MAX||m.poolMax!==PRESSURE_POOL_MAX){
  throw Error('PostgreSQL pool connection ceiling exceeded');
}
if(m.peakPgActive<2||m.peakWaiting<1||m.peakPoolBusy<2){
  throw Error('Real concurrent database queries and a nonempty pool wait queue were not observed');
}
if(stages[2].maxInFlight<4){
  throw Error('Stage 3 did not create overlapping HTTP requests');
}
if(m.completed!==STAGES.reduce((total,s)=>total+s.requests,0)||m.failed!==0){
  throw Error('Pressure server request accounting or PostgreSQL sampling failed');
}
if(process.env.GITHUB_STEP_SUMMARY){
  const {appendFileSync}=await import('node:fs');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    '## UX59.41 Isolated PostgreSQL pool pressure\n'+
    '- Total: '+m.completed+' successful local GET requests\n'+
    '- PostgreSQL peak active: '+m.peakPgActive+'\n'+
    '- Pool waiting peak: '+m.peakWaiting+'\n'+
    '- Max pool connections: '+m.peakPoolTotal+' / '+m.poolMax+'\n'+
    stages.map((s,i)=>'- Stage '+(i+1)+': '+s.throughputRps+
      ' req/s, P95 '+s.p95Ms+' ms, P99 '+s.p99Ms+' ms\n').join('')+
    '- Synthetic SQL pause, disposable QA PostgreSQL; NOT production capacity.\n'
  );
}
console.log('UX59.41 ISOLATED POSTGRES POOL PRESSURE: 3/3 PASS');
