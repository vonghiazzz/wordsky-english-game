import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {
  STAGES,PRESSURE_POOL_MAX,PRESSURE_PATH,validPressureResult,runPressureStage
} from '../lib/ux59-41-pg-pressure.js';
const response={ok:true,fixtureCount:100};

async function localServer(reply,callback){
  const requests=[];
  const server=http.createServer((req,res)=>{
    requests.push({method:req.method,path:req.url,cookie:req.headers.cookie});
    reply(req,res);
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  try{await callback('http://127.0.0.1:'+server.address().port,requests);}
  finally{await new Promise(resolve=>server.close(resolve));}
}

test('UX59.41 uses conservative fixed stages below UX59.39 caps',()=>{
  assert.deepEqual(STAGES,[
    {requests:20,concurrency:1,rps:10},
    {requests:50,concurrency:6,rps:25},
    {requests:80,concurrency:8,rps:30}
  ]);
  assert.equal(PRESSURE_POOL_MAX,3);
  assert.equal(STAGES.reduce((n,s)=>n+s.requests,0),150);
  assert.equal(PRESSURE_PATH,'/__qa/db-pressure');
});

test('UX59.41 counts incorrect or malformed PostgreSQL payloads as errors',()=>{
  for(const invalid of [null,{},[],{ok:true},{ok:false,fixtureCount:100},
    {ok:true,fixtureCount:99}])assert.equal(validPressureResult(invalid),false);
  assert.equal(validPressureResult(response),true);
});

test('UX59.41 sends only anonymous loopback GETs and measures overlapping requests',async()=>{
  await localServer((_req,res)=>{
    setTimeout(()=>{
      res.writeHead(200,{'content-type':'application/json'});
      res.end(JSON.stringify(response));
    },180);
  },async(base,requests)=>{
    const report=await runPressureStage({base,requests:15,concurrency:5,rps:30});
    assert.equal(report.errors,0);
    assert.equal(report.statuses['200'],15);
    assert.ok(report.maxInFlight>=3,'Local synthetic pressure should overlap');
    assert.ok(report.maxInFlight<=5);
    assert.ok(report.p99Ms>=report.p95Ms);
    for(const request of requests){
      assert.equal(request.method,'GET');
      assert.equal(request.path,PRESSURE_PATH);
      assert.equal(request.cookie,undefined);
    }
  });
});

test('UX59.41 fails closed for remote production or unsafe load ceilings',async()=>{
  for(const base of ['https://wordsky-english-game.vercel.app',
    'http://localhost:32197','http://127.0.0.1:32197/write']){
    await assert.rejects(runPressureStage({
      base,requests:1,concurrency:1,rps:1
    }));
  }
  await assert.rejects(runPressureStage({
    base:'http://127.0.0.1:32197',requests:251,concurrency:12,rps:30
  }));
});

test('UX59.41 reports HTTP failures as errors',async()=>{
  await localServer((_req,res)=>{
    res.writeHead(503,{'content-type':'application/json'});
    res.end(JSON.stringify({ok:false}));
  },async(base)=>{
    const report=await runPressureStage({base,requests:5,concurrency:2,rps:30});
    assert.equal(report.errors,5);
    assert.equal(report.errorRate,100);
    assert.equal(report.statuses['503'],5);
  });
});

test('UX59.41 pressure SQL and monitoring are isolated to QA-only scripts',()=>{
  const server=readFileSync(new URL('../scripts/ux59-41-pg-pressure-server.mjs',import.meta.url),'utf8');
  const runner=readFileSync(new URL('../scripts/ux59-41-run-pressure.mjs',import.meta.url),'utf8');
  assert.match(server,/validateFixtureDatabase\(process\.env\.DATABASE_URL\)/);
  assert.match(server,/server\.listen\(port,'127\.0\.0\.1'/);
  assert.match(server,/pg_sleep\(0\.18\)/);
  assert.match(server,/pg_stat_activity/);
  assert.match(server,/pool\.waitingCount/);
  assert.match(runner,/peakPgActive<2/);
  assert.match(runner,/peakWaiting<1/);
  assert.match(runner,/peakPoolTotal>PRESSURE_POOL_MAX/);
});
