// UX59.43: standalone QA-only timing server.
import http from 'node:http';
import pg from 'pg';
import {performance} from 'node:perf_hooks';
import {validateFixtureDatabase} from '../lib/ux59-40-db-api-load.js';
import {TIMING_PATH,POOL_MAX,SQL_DELAY_MS} from '../lib/ux59-43-pg-timing.js';

const connectionString=validateFixtureDatabase(process.env.DATABASE_URL);
if(process.env.VERCEL_ENV)throw Error('UX59.43 must never run on Vercel');
const port=Number(process.env.UX59_43_PORT||32199);
if(port!==32199)throw Error('UX59.43 requires local port 32199');

const pool=new pg.Pool({
  connectionString,max:POOL_MAX,ssl:false,connectionTimeoutMillis:2000,
  application_name:'wordsky_ux59_43_load'
});
const observer=new pg.Client({
  connectionString,ssl:false,application_name:'wordsky_ux59_43_observer'
});
await observer.connect();
const fixture=await observer.query('SELECT count(*)::int AS n FROM ws_words WHERE id<=100');
if(fixture.rows[0].n!==100)throw Error('QA fixture must contain 100 rows');

const metrics={
  requests:0,completed:0,failed:0,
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
  if(req.method!=='GET'||![TIMING_PATH,'/__qa/metrics'].includes(path)){
    res.statusCode=404;res.end(JSON.stringify({error:'not found'}));return;
  }
  if(path==='/__qa/metrics'){
    sample();
    res.end(JSON.stringify({...metrics,poolMax:POOL_MAX}));
    return;
  }

  metrics.requests++;
  const totalStart=performance.now();
  let client;
  try{
    const acquireStart=performance.now();
    client=await pool.connect();
    const acquireWaitMs=performance.now()-acquireStart;

    const queryStart=performance.now();
    const seconds=(SQL_DELAY_MS/1000).toFixed(3);
    const result=await client.query(
      `WITH wait AS MATERIALIZED (SELECT pg_sleep(${seconds}))
       SELECT count(w.id)::int AS n
       FROM wait CROSS JOIN ws_words w WHERE w.id<=100`
    );
    const queryMs=performance.now()-queryStart;
    const serverTotalMs=performance.now()-totalStart;
    if(result.rows[0].n!==100)throw Error('QA SQL result mismatch');

    metrics.completed++;
    res.end(JSON.stringify({
      ok:true,fixtureCount:result.rows[0].n,
      acquireWaitMs:Math.round(acquireWaitMs*100)/100,
      queryMs:Math.round(queryMs*100)/100,
      serverTotalMs:Math.round(serverTotalMs*100)/100
    }));
  }catch{
    metrics.failed++;
    res.statusCode=503;
    res.end(JSON.stringify({ok:false}));
  }finally{
    if(client)client.release();
    sample();
  }
});
await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));
console.log('UX59.43 isolated PostgreSQL timing server ready');

async function stop(){
  clearInterval(timer);
  await new Promise(resolve=>server.close(resolve));
  await pool.end();
  await observer.end();
}
for(const signal of ['SIGTERM','SIGINT']){
  process.once(signal,()=>{stop().then(()=>process.exit(0)).catch(()=>process.exit(1))});
}
