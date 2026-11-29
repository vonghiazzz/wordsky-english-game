import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {
  STAGES,API_PATH,validateFixtureDatabase,validTopicFixture,runApiStage
} from '../lib/ux59-40-db-api-load.js';

const fixture={
  topics:Array.from({length:4},(_,i)=>({
    title:'QA topic '+(i+1),word_count:200,approved_a2:100
  }))
};

async function withFixtureServer(handler,run){
  const requests=[];
  const server=http.createServer((req,res)=>{
    requests.push({url:req.url,method:req.method,cookie:req.headers.cookie});
    handler(req,res);
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  try{await run('http://127.0.0.1:'+server.address().port,requests);}
  finally{await new Promise(resolve=>server.close(resolve));}
}

test('UX59.40 rejects any production/preview or non-dedicated database URL',()=>{
  const disallowed=[
    'postgres://user:pw@db.example.com:5432/wordsky_ux59_40',
    'postgres://wordsky_qa:pw@localhost:5432/wordsky_ux59_40',
    'postgres://wordsky_qa:pw@127.0.0.1:5432/production',
    'postgres://postgres:pw@127.0.0.1:5432/wordsky_ux59_40',
    'postgres://wordsky_qa:pw@127.0.0.1:6543/wordsky_ux59_40',
    'postgres://wordsky_qa:pw@127.0.0.1:5432/wordsky_ux59_40?sslmode=require',
    'https://127.0.0.1:5432/wordsky_ux59_40'
  ];
  for(const url of disallowed)assert.throws(()=>validateFixtureDatabase(url));
  const valid='postgresql://wordsky_qa:qa_only@127.0.0.1:5432/wordsky_ux59_40';
  assert.equal(validateFixtureDatabase(valid),valid);
});

test('UX59.40 has fixed conservative staged workload within old hard caps',()=>{
  assert.deepEqual(STAGES,[
    {requests:30,concurrency:1,rps:10},
    {requests:60,concurrency:4,rps:20},
    {requests:90,concurrency:8,rps:30}
  ]);
  assert.equal(STAGES.reduce((a,s)=>a+s.requests,0),180);
  assert.equal(API_PATH,'/api/topics');
});

test('UX59.40 validates populated PostgreSQL topic fixture',()=>{
  assert.equal(validTopicFixture(fixture),true);
  assert.equal(validTopicFixture({topics:[]}),false);
  assert.equal(validTopicFixture({topics:fixture.topics.slice(0,2)}),false);
  assert.equal(validTopicFixture({topics:fixture.topics.map(t=>({...t,word_count:0}))}),false);
});

test('UX59.40 exercises loopback API using GET without cookies or mutations',async()=>{
  await withFixtureServer((_req,res)=>{
    res.writeHead(200,{'content-type':'application/json'});
    res.end(JSON.stringify(fixture));
  },async(base,requests)=>{
    const r=await runApiStage({base,requests:12,concurrency:3,rps:30});
    assert.equal(r.requests,12);
    assert.equal(r.errors,0);
    assert.equal(r.statuses['200'],12);
    assert.ok(r.p95Ms>=r.p50Ms);
    assert.ok(r.p99Ms>=r.p95Ms);
    assert.ok(r.maxInFlight<=3);
    assert.equal(requests.length,12);
    for(const req of requests){
      assert.equal(req.method,'GET');
      assert.equal(req.url,API_PATH);
      assert.equal(req.cookie,undefined);
    }
    await assert.rejects(runApiStage({
      base:'https://wordsky-english-game.vercel.app',requests:2,
      concurrency:1,rps:1
    }));
  });
});

test('UX59.40 counts 503 and malformed DB responses as errors',async()=>{
  let n=0;
  await withFixtureServer((_req,res)=>{
    n++;
    res.writeHead(n%3===0?503:200,{'content-type':'application/json'});
    res.end(JSON.stringify(n%3===0?{error:'unavailable'}:fixture));
  },async(base)=>{
    const r=await runApiStage({base,requests:9,concurrency:1,rps:30});
    assert.equal(r.errors,3);
    assert.equal(r.statuses['503'],3);
    assert.equal(r.errorRate,33.33);
  });
});

test('UX59.40 genuinely permits concurrent in-flight GETs on slow local fixture',async()=>{
  await withFixtureServer((_req,res)=>{
    setTimeout(()=>{
      res.writeHead(200,{'content-type':'application/json'});
      res.end(JSON.stringify(fixture));
    },120);
  },async(base)=>{
    const r=await runApiStage({base,requests:15,concurrency:4,rps:30});
    assert.equal(r.errors,0);
    assert.ok(r.maxInFlight>=2,'Artificially slow local API should overlap');
    assert.ok(r.maxInFlight<=4);
  });
});
