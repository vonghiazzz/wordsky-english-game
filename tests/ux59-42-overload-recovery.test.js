import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {
  OVERLOAD_PATH,POOL_MAX,ACQUIRE_TIMEOUT_MS,SQL_DELAY_MS,
  OVERLOAD_STAGE,RECOVERY_STAGE,validSuccess,validRejection,runPhase
} from '../lib/ux59-42-overload-recovery.js';

const success={ok:true,fixtureCount:100};
const rejected={ok:false,reason:'pool-timeout'};

async function fixtureServer(handler,run){
  const requests=[];
  const server=http.createServer((req,res)=>{
    requests.push({method:req.method,path:req.url,cookie:req.headers.cookie});
    handler(req,res);
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  try{await run('http://127.0.0.1:'+server.address().port,requests);}
  finally{await new Promise(resolve=>server.close(resolve));}
}

test('UX59.42 keeps overload/recovery within prior hard safety caps',()=>{
  assert.equal(POOL_MAX,2);
  assert.equal(ACQUIRE_TIMEOUT_MS,120);
  assert.equal(SQL_DELAY_MS,250);
  assert.deepEqual(OVERLOAD_STAGE,{requests:18,concurrency:8,rps:30});
  assert.deepEqual(RECOVERY_STAGE,{requests:8,concurrency:2,rps:5});
  assert.equal(OVERLOAD_PATH,'/__qa/db-overload');
});

test('UX59.42 validates success and explicit pool-timeout rejection payloads',()=>{
  assert.equal(validSuccess(success),true);
  assert.equal(validSuccess({ok:true,fixtureCount:99}),false);
  assert.equal(validRejection(rejected),true);
  assert.equal(validRejection({ok:false,reason:'unexpected'}),false);
});

test('UX59.42 overload phase can treat only explicit 503 pool-timeout as expected',async()=>{
  let n=0;
  await fixtureServer((_req,res)=>{
    n++;
    const body=n%3===0?rejected:success;
    res.writeHead(n%3===0?503:200,{'content-type':'application/json'});
    res.end(JSON.stringify(body));
  },async(base,requests)=>{
    const report=await runPhase({
      base,requests:9,concurrency:3,rps:30,allowPoolTimeout:true
    });
    assert.equal(report.poolTimeouts,3);
    assert.equal(report.successes,6);
    assert.equal(report.unexpectedFailures,0);
    assert.equal(report.errors,0);
    for(const req of requests){
      assert.equal(req.method,'GET');
      assert.equal(req.path,OVERLOAD_PATH);
      assert.equal(req.cookie,undefined);
    }
  });
});

test('UX59.42 recovery phase rejects any 503 instead of hiding it',async()=>{
  await fixtureServer((_req,res)=>{
    res.writeHead(503,{'content-type':'application/json'});
    res.end(JSON.stringify(rejected));
  },async(base)=>{
    const report=await runPhase({
      base,requests:4,concurrency:2,rps:10,allowPoolTimeout:false
    });
    assert.equal(report.errors,4);
    assert.equal(report.poolTimeouts,4);
    assert.equal(report.successes,0);
  });
});

test('UX59.42 refuses production, localhost aliases and path injection',async()=>{
  for(const base of [
    'https://wordsky-english-game.vercel.app',
    'http://localhost:32198',
    'http://127.0.0.1:32198/write'
  ]){
    await assert.rejects(runPhase({
      base,requests:1,concurrency:1,rps:1
    }));
  }
});

test('UX59.42 server stays QA-only and enforces bounded pool timeout',()=>{
  const source=readFileSync(
    new URL('../scripts/ux59-42-overload-server.mjs',import.meta.url),'utf8'
  );
  const runner=readFileSync(
    new URL('../scripts/ux59-42-run-overload-recovery.mjs',import.meta.url),'utf8'
  );
  assert.match(source,/validateFixtureDatabase\(process\.env\.DATABASE_URL\)/);
  assert.match(source,/if\(process\.env\.VERCEL_ENV\)/);
  assert.match(source,/max:POOL_MAX/);
  assert.match(source,/connectionTimeoutMillis:ACQUIRE_TIMEOUT_MS/);
  assert.match(source,/pg_sleep/);
  assert.match(runner,/poolTimeouts<1/);
  assert.match(runner,/currentWaiting!==0\|\|finalMetrics\.currentBusy!==0/);
  assert.match(runner,/Recovery phase did not return to clean 200 responses/);
});
