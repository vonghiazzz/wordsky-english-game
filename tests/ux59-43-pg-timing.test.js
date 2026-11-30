import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {
  STAGES,POOL_MAX,SQL_DELAY_MS,TIMING_PATH,
  validTimingBody,runTimingStage
} from '../lib/ux59-43-pg-timing.js';

async function fixtureServer(handler,run){
  const seen=[];
  const server=http.createServer((req,res)=>{
    seen.push({method:req.method,path:req.url,cookie:req.headers.cookie});
    handler(req,res);
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  try{await run('http://127.0.0.1:'+server.address().port,seen);}
  finally{await new Promise(resolve=>server.close(resolve));}
}

test('UX59.43 keeps timing workload bounded and isolated',()=>{
  assert.equal(POOL_MAX,3);
  assert.equal(SQL_DELAY_MS,180);
  assert.deepEqual(STAGES,[
    {requests:18,concurrency:1,rps:10},
    {requests:36,concurrency:4,rps:20},
    {requests:54,concurrency:8,rps:30}
  ]);
  assert.equal(STAGES.reduce((n,s)=>n+s.requests,0),108);
  assert.equal(TIMING_PATH,'/__qa/db-timing');
});

test('UX59.43 validates decomposed timing payloads',()=>{
  assert.equal(validTimingBody({
    ok:true,fixtureCount:100,acquireWaitMs:10,queryMs:180,serverTotalMs:190
  }),true);
  for(const body of [
    null,
    {ok:true,fixtureCount:99,acquireWaitMs:1,queryMs:180,serverTotalMs:181},
    {ok:true,fixtureCount:100,acquireWaitMs:-1,queryMs:180,serverTotalMs:179},
    {ok:true,fixtureCount:100,acquireWaitMs:20,queryMs:180,serverTotalMs:100}
  ])assert.equal(validTimingBody(body),false);
});

test('UX59.43 reports acquire/query/total percentiles from loopback GETs',async()=>{
  let n=0;
  await fixtureServer((_req,res)=>{
    n++;
    const acquire=n%2?5:25;
    const body={
      ok:true,fixtureCount:100,acquireWaitMs:acquire,
      queryMs:180,serverTotalMs:acquire+180
    };
    res.writeHead(200,{'content-type':'application/json'});
    res.end(JSON.stringify(body));
  },async(base,seen)=>{
    const r=await runTimingStage({base,requests:10,concurrency:3,rps:30});
    assert.equal(r.errors,0);
    assert.equal(r.successes,10);
    assert.equal(r.acquireWaitMs.p50,5);
    assert.equal(r.acquireWaitMs.p95,25);
    assert.equal(r.queryMs.p95,180);
    assert.ok(r.serverTotalMs.p95>=205);
    assert.ok(r.maxInFlight<=3);
    for(const req of seen){
      assert.equal(req.method,'GET');
      assert.equal(req.path,TIMING_PATH);
      assert.equal(req.cookie,undefined);
    }
  });
});

test('UX59.43 counts malformed or non-200 timing responses as errors',async()=>{
  let n=0;
  await fixtureServer((_req,res)=>{
    n++;
    res.writeHead(n%2?503:200,{'content-type':'application/json'});
    res.end(JSON.stringify(n%2?{ok:false}:{ok:true,fixtureCount:100}));
  },async(base)=>{
    const r=await runTimingStage({base,requests:6,concurrency:2,rps:30});
    assert.equal(r.errors,6);
    assert.equal(r.successes,0);
  });
});

test('UX59.43 rejects production, localhost alias and path injection',async()=>{
  for(const base of [
    'https://wordsky-english-game.vercel.app',
    'http://localhost:32199',
    'http://127.0.0.1:32199/write'
  ]){
    await assert.rejects(runTimingStage({base,requests:1,concurrency:1,rps:1}));
  }
});
