// UX59.42: standalone QA-only PostgreSQL overload server.
import http from 'node:http';
import pg from 'pg';
import {validateFixtureDatabase} from '../lib/ux59-40-db-api-load.js';
import {
  OVERLOAD_PATH,POOL_MAX,ACQUIRE_TIMEOUT_MS,SQL_DELAY_MS
} from '../lib/ux59-42-overload-recovery.js';

const connectionString=validateFixtureDatabase(process.env.DATABASE_URL);
const port=Number(process.env.UX59_42_PORT||32198);
if(port!==32198)throw Error('UX59.42 requires local port 32198');
if(process.env.VERCEL_ENV)throw Error('UX59.42 must never run on Vercel');

const pool=new pg.Pool({
  connectionString,
  max:POOL_MAX,
  ssl:false,
  connectionTimeoutMillis:ACQUIRE_TIMEOUT_MS,
  application_name:'wordsky_ux59_42_load'
});
const observer=new pg.Client({
  connectionString,ssl:false,application_name:'wordsky_ux59_42_observer'
});
await observer.connect();
const fixture=await observer.query('SELECT count(*)::int AS n FROM ws_words WHERE id<=100');
if(fixture.rows[0].n!==100)throw Error('QA fixture must contain 100 rows');

const metrics={
  requests:0,completed:0,rejected:0,failed:0,
  peakWaiting:0,peakPoolTotal:0,peakPoolBusy:0,
  currentWaiting:0,currentBusy:0
};
const sample=()=>{
  metrics.currentWaiting=pool.waitingCount;
  metrics.currentBusy=pool.totalCount-pool.idleCount;
  metrics.peakWaiting=Math.max(metrics.peakWaiting,metrics.currentWaiting);
  metrics.peakPoolTotal=Math.max(metrics.peakPoolTotal,pool.totalCount);
  metrics.peakPoolBusy=Math.max(metrics.peakPoolBusy,metrics.currentBusy);
};
const timer=setInterval(sample,10);

const server=http.createServer(async(req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1:'+port).pathname;
  res.setHeader('content-type','application/json');
  if(req.method!=='GET'||![OVERLOAD_PATH,'/__qa/metrics'].includes(path)){
    res.statusCode=404;
    res.end(JSON.stringify({error:'not found'}));
    return;
  }
  if(path==='/__qa/metrics'){
    sample();
    res.end(JSON.stringify({...metrics,poolMax:POOL_MAX,acquireTimeoutMs:ACQUIRE_TIMEOUT_MS}));
    return;
  }

  metrics.requests++;
  sample();
  try{
    const seconds=(SQL_DELAY_MS/1000).toFixed(3);
    const result=await pool.query(
      `WITH wait AS MATERIALIZED (SELECT pg_sleep(${seconds}))
       SELECT count(w.id)::int AS n
       FROM wait CROSS JOIN ws_words w WHERE w.id<=100`
    );
    if(result.rows[0].n!==100)throw Error('QA SQL result mismatch');
    metrics.completed++;
    res.end(JSON.stringify({ok:true,fixtureCount:result.rows[0].n}));
  }catch(error){
    const text=String(error?.message||error);
    if(/timeout exceeded when trying to connect/i.test(text)){
      metrics.rejected++;
      res.statusCode=503;
      res.end(JSON.stringify({ok:false,reason:'pool-timeout'}));
    }else{
      metrics.failed++;
      res.statusCode=500;
      res.end(JSON.stringify({ok:false,reason:'unexpected'}));
    }
  }finally{sample();}
});
await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));
console.log('UX59.42 isolated overload server ready');

async function stop(){
  clearInterval(timer);
  await new Promise(resolve=>server.close(resolve));
  await pool.end();
  await observer.end();
}
for(const signal of ['SIGTERM','SIGINT']){
  process.once(signal,()=>{stop().then(()=>process.exit(0)).catch(()=>process.exit(1))});
}
