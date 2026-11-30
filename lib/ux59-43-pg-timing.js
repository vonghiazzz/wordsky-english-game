// UX59.43: isolate connection-acquire wait from SQL execution time in QA only.
import {performance} from 'node:perf_hooks';
import {validateLoadConfig,percentile} from './ux59-39-local-load.js';

export const TIMING_PATH='/__qa/db-timing';
export const POOL_MAX=3;
export const SQL_DELAY_MS=180;
export const STAGES=Object.freeze([
  Object.freeze({requests:18,concurrency:1,rps:10}),
  Object.freeze({requests:36,concurrency:4,rps:20}),
  Object.freeze({requests:54,concurrency:8,rps:30})
]);

const round=v=>Math.round(v*100)/100;
export function summarizeTiming(samples,elapsedMs,maxInFlight){
  const good=samples.filter(s=>s.ok);
  const values=key=>good.map(s=>s[key]);
  return {
    requests:samples.length,
    successes:good.length,
    errors:samples.length-good.length,
    errorRate:round(100*(samples.length-good.length)/samples.length),
    elapsedMs:round(elapsedMs),
    throughputRps:round(samples.length*1000/elapsedMs),
    maxInFlight,
    acquireWaitMs:{
      p50:round(percentile(values('acquireWaitMs'),0.50)),
      p95:round(percentile(values('acquireWaitMs'),0.95)),
      p99:round(percentile(values('acquireWaitMs'),0.99))
    },
    queryMs:{
      p50:round(percentile(values('queryMs'),0.50)),
      p95:round(percentile(values('queryMs'),0.95)),
      p99:round(percentile(values('queryMs'),0.99))
    },
    serverTotalMs:{
      p50:round(percentile(values('serverTotalMs'),0.50)),
      p95:round(percentile(values('serverTotalMs'),0.95)),
      p99:round(percentile(values('serverTotalMs'),0.99))
    }
  };
}

export function validTimingBody(body){
  return Boolean(body&&body.ok===true&&body.fixtureCount===100 &&
    Number.isFinite(body.acquireWaitMs)&&body.acquireWaitMs>=0 &&
    Number.isFinite(body.queryMs)&&body.queryMs>=0 &&
    Number.isFinite(body.serverTotalMs)&&body.serverTotalMs>=0 &&
    body.serverTotalMs+2>=body.acquireWaitMs+body.queryMs);
}

export async function runTimingStage({base,requests,concurrency,rps,fetcher=fetch}){
  const origin=validateLoadConfig({base,requests,concurrency,rps});
  const started=performance.now();
  const samples=new Array(requests);
  let cursor=0,inFlight=0,maxInFlight=0;
  async function worker(){
    for(;;){
      const index=cursor++;
      if(index>=requests)return;
      const wait=started+index*1000/rps-performance.now();
      if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait));
      const requestStart=performance.now();
      inFlight++;
      maxInFlight=Math.max(maxInFlight,inFlight);
      let status='network-error',ok=false,body=null;
      try{
        const response=await fetcher(new URL(TIMING_PATH,origin),{
          method:'GET',redirect:'manual',cache:'no-store',
          headers:{'user-agent':'WordSky-UX59.43-Isolated-QA'},
          signal:AbortSignal.timeout(5000)
        });
        status=response.status;
        body=await response.json();
        ok=status===200&&validTimingBody(body);
      }catch{}
      samples[index]={
        status,ok,
        acquireWaitMs:ok?body.acquireWaitMs:0,
        queryMs:ok?body.queryMs:0,
        serverTotalMs:ok?body.serverTotalMs:0,
        clientTotalMs:round(performance.now()-requestStart)
      };
      inFlight--;
    }
  }
  await Promise.all(Array.from({length:concurrency},()=>worker()));
  return summarizeTiming(samples,performance.now()-started,maxInFlight);
}
