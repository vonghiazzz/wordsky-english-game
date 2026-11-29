// UX59.40: bounded GET benchmark against *only* a local, disposable PostgreSQL fixture.
import {performance} from 'node:perf_hooks';
import {validateLoadConfig,summarize} from './ux59-39-local-load.js';

export const STAGES=Object.freeze([
  Object.freeze({requests:30,concurrency:1,rps:10}),
  Object.freeze({requests:60,concurrency:4,rps:20}),
  Object.freeze({requests:90,concurrency:8,rps:30})
]);
export const API_PATH='/api/topics';

export function validateFixtureDatabase(connectionString){
  if(typeof connectionString!=='string')throw Error('Dedicated PostgreSQL QA URL is required');
  let url;
  try{url=new URL(connectionString);}
  catch{throw Error('Invalid PostgreSQL QA URL');}
  if(!['postgres:','postgresql:'].includes(url.protocol) ||
     url.hostname!=='127.0.0.1'||url.port!=='5432'||
     url.username!=='wordsky_qa'||url.pathname!=='/wordsky_ux59_40'||
     !url.password || url.search || url.hash){
    throw Error('PostgreSQL target must be 127.0.0.1:5432/wordsky_ux59_40, user wordsky_qa');
  }
  return url.toString();
}
export function validTopicFixture(payload){
  return Boolean(payload&&typeof payload==='object' &&
    Array.isArray(payload.topics)&&payload.topics.length===4 &&
    payload.topics.every(t=>typeof t.title==='string' &&
      Number.isInteger(t.word_count)&&t.word_count>=100 &&
      Number.isInteger(t.approved_a2)&&t.approved_a2>=0));
}

export async function runApiStage({base,requests,concurrency,rps,fetcher=fetch}){
  const origin=validateLoadConfig({base,requests,concurrency,rps});
  const begin=performance.now();
  const samples=new Array(requests);
  let next=0,active=0,peak=0;
  async function worker(){
    for(;;){
      const n=next++;
      if(n>=requests)return;
      const sleep=begin+(n*1000/rps)-performance.now();
      if(sleep>0)await new Promise(resolve=>setTimeout(resolve,sleep));
      const started=performance.now();
      active++;
      peak=Math.max(peak,active);
      let status='network-error',ok=false;
      try{
        const res=await fetcher(new URL(API_PATH,origin),{
          method:'GET',redirect:'manual',cache:'no-store',
          headers:{'user-agent':'WordSky-UX59.40-Local-QA'},
          signal:AbortSignal.timeout(4000)
        });
        status=res.status;
        // Enforce the expected DB-backed fixture, not just an HTTP 200.
        const body=await res.json();
        ok=status===200&&validTopicFixture(body);
      }catch{
        // Count network, parsing, timeout and schema failures as failed requests.
      }finally{
        samples[n]={
          path:API_PATH,status,ok,
          durationMs:Math.round((performance.now()-started)*100)/100
        };
        active--;
      }
    }
  }
  await Promise.all(Array.from({length:concurrency},()=>worker()));
  const report=summarize(samples,performance.now()-begin,peak);
  report.workload='anonymous GET /api/topics backed by isolated PostgreSQL';
  report.fixture='wordsky_ux59_40';
  report.settings={requests,concurrency,rps,target:'127.0.0.1-only'};
  report.note='Bounded local QA measurements. Not production capacity or a 10k-user test.';
  return report;
}
