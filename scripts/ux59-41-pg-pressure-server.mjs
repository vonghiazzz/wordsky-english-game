// UX59.41: standalone QA-only server, never imported by production routes.
import http from 'node:http';
import pg from 'pg';
import {validateFixtureDatabase} from '../lib/ux59-40-db-api-load.js';
import {PRESSURE_PATH,PRESSURE_POOL_MAX} from '../lib/ux59-41-pg-pressure.js';

const connectionString=validateFixtureDatabase(process.env.DATABASE_URL);
const port=Number(process.env.UX59_41_PORT||32197);
if(port!==32197)throw Error('QA pressure server requires local port 32197');
if(process.env.VERCEL_ENV)throw Error('QA pressure server must not run on Vercel');
const pool=new pg.Pool({connectionString,max:PRESSURE_POOL_MAX,ssl:false,
  connectionTimeoutMillis:3000,application_name:'wordsky_ux59_41_load'});
const observer=new pg.Client({connectionString,ssl:false,
  application_name:'wordsky_ux59_41_observer'});
await observer.connect();
const fixture=await observer.query('SELECT count(*)::int AS n FROM ws_words WHERE id<=100');
if(fixture.rows[0].n!==100)throw Error('QA fixture must contain exactly 100 matching word IDs');
const metrics={requests:0,completed:0,failed:0,
  peakWaiting:0,peakPoolTotal:0,peakPoolBusy:0,peakPgActive:0,
  sampledPgActivity:0};
let monitoring=false;
const poll=async()=>{
  if(monitoring)return;
  monitoring=true;
  try{
    const q=await observer.query(
      `SELECT count(*)::int AS active FROM pg_stat_activity
       WHERE datname=current_database()
       AND application_name='wordsky_ux59_41_load' AND state='active'`
    );
    metrics.peakPgActive=Math.max(metrics.peakPgActive,q.rows[0].active);
    metrics.sampledPgActivity++;
  }finally{monitoring=false;}
};
const samplePool=()=>{
  metrics.peakWaiting=Math.max(metrics.peakWaiting,pool.waitingCount);
  metrics.peakPoolTotal=Math.max(metrics.peakPoolTotal,pool.totalCount);
  metrics.peakPoolBusy=Math.max(metrics.peakPoolBusy,pool.totalCount-pool.idleCount);
};
const timer=setInterval(()=>{
  samplePool();
  poll().catch(()=>{metrics.failed++;});
},15);
const server=http.createServer(async(req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1:'+port).pathname;
  res.setHeader('content-type','application/json');
  if(req.method!=='GET'||!['/__qa/metrics',PRESSURE_PATH].includes(path)){
    res.statusCode=404;res.end(JSON.stringify({error:'not found'}));return;
  }
  if(path==='/__qa/metrics'){
    samplePool();
    res.end(JSON.stringify({...metrics,poolMax:PRESSURE_POOL_MAX}));
    return;
  }
  metrics.requests++;
  try{
    // Deliberately pauses SQL to make pool queuing observable at low QA load.
    // The only table read is the 800-row disposable local fixture.
    const result=await pool.query(
      `WITH wait AS MATERIALIZED (SELECT pg_sleep(0.18))
       SELECT count(w.id)::int AS n
       FROM wait CROSS JOIN ws_words w WHERE w.id<=100`
    );
    if(result.rows[0].n!==100)throw Error('QA SQL fixture mismatch');
    metrics.completed++;
    res.end(JSON.stringify({ok:true,fixtureCount:result.rows[0].n}));
  }catch{
    metrics.failed++;
    res.statusCode=503;res.end(JSON.stringify({ok:false}));
  }finally{samplePool();}
});
await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));
console.log('UX59.41 isolated PostgreSQL pressure server ready on loopback');
async function stop(){
  clearInterval(timer);
  server.close();
  await pool.end();
  await observer.end();
}
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>{stop().then(()=>process.exit(0)).catch(()=>process.exit(1))});
