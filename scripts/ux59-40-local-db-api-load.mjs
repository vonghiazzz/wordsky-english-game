// UX59.40: controlled API benchmark against disposable QA PostgreSQL only.
import pg from 'pg';
import {STAGES,runApiStage,validateFixtureDatabase} from '../lib/ux59-40-db-api-load.js';

const dbUrl=validateFixtureDatabase(process.env.DATABASE_URL);
const base='http://127.0.0.1:32196';
const observer=new pg.Pool({connectionString:dbUrl,max:1,ssl:false,
  connectionTimeoutMillis:3000});
let monitorIssue=null,backendsPeak=0,activePeak=0,samples=0;
try{
  await observer.query('SELECT 1');
  for(const [index,settings] of STAGES.entries()){
    let busy=false;
    const sample=async()=>{
      if(busy)return;
      busy=true;
      try{
        const q=await observer.query(
          `SELECT count(*)::int AS backends,
            count(*) FILTER (WHERE state='active')::int AS active
           FROM pg_stat_activity
           WHERE datname=current_database() AND pid<>pg_backend_pid()`
        );
        backendsPeak=Math.max(backendsPeak,q.rows[0].backends);
        activePeak=Math.max(activePeak,q.rows[0].active);
        samples++;
      }catch(e){monitorIssue=e;}
      finally{busy=false;}
    };
    await sample();
    const timer=setInterval(()=>{void sample()},50);
    let result;
    try{result=await runApiStage({base,...settings});}
    finally{clearInterval(timer);}
    await sample();
    if(monitorIssue)throw Error('Local PostgreSQL backend observation failed');
    console.log('UX59.40 API DB STAGE '+(index+1)+' '+JSON.stringify(result));
    if(result.errors!==0)throw Error('API benchmark reported unexpected responses');
  }
  if(samples<3||backendsPeak<1){
    throw Error('No local PostgreSQL backend observed during API load');
  }
  const monitoring={samples,backendsPeak,activePeak,
    caveat:'Sampled pg_stat_activity; approximate, not a pool-level guarantee'};
  console.log('UX59.40 LOCAL POSTGRES MONITOR '+JSON.stringify(monitoring));
  console.log('UX59.40 ISOLATED DB API BENCHMARK: 3/3 PASS');
  if(process.env.GITHUB_STEP_SUMMARY){
    const {appendFileSync}=await import('node:fs');
    appendFileSync(process.env.GITHUB_STEP_SUMMARY,
      '## UX59.40 isolated PostgreSQL API benchmark\n'+
      '- QA DB: wordsky_ux59_40 (loopback only)\n'+
      '- Stages: 30 @10rps/c1; 60 @20rps/c4; 90 @30rps/c8\n'+
      '- Total: 180 GET /api/topics; all stages zero errors\n'+
      '- Max observed PostgreSQL backends: '+backendsPeak+'\n'+
      '- Local measurements are NOT 10k-user or production capacity.\n');
  }
}finally{await observer.end();}
