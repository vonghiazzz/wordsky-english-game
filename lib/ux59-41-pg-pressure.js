// UX59.41: bounded pressure fixture; synthetic SQL delay is QA-only.
import {performance} from 'node:perf_hooks';
import {validateLoadConfig,summarize} from './ux59-39-local-load.js';

export const PRESSURE_PATH='/__qa/db-pressure';
export const STAGES=Object.freeze([
  Object.freeze({requests:20,concurrency:1,rps:10}),
  Object.freeze({requests:50,concurrency:6,rps:25}),
  Object.freeze({requests:80,concurrency:8,rps:30})
]);
export const PRESSURE_POOL_MAX=3;

export function validPressureResult(body){
  return Boolean(body&&body.ok===true&&body.fixtureCount===100);
}

export async function runPressureStage({base,requests,concurrency,rps,fetcher=fetch}){
  const origin=validateLoadConfig({base,requests,concurrency,rps});
  const start=performance.now();
  const samples=new Array(requests);
  let cursor=0,inFlight=0,maxInFlight=0;
  async function worker(){
    while(true){
      const index=cursor++;
      if(index>=requests)return;
      const until=start+index*1000/rps-performance.now();
      if(until>0)await new Promise(resolve=>setTimeout(resolve,until));
      const begun=performance.now();
      let status='network-error',ok=false;
      inFlight++;
      maxInFlight=Math.max(maxInFlight,inFlight);
      try{
        const response=await fetcher(new URL(PRESSURE_PATH,origin),{
          method:'GET',redirect:'manual',cache:'no-store',
          headers:{'user-agent':'WordSky-UX59.41-Isolated-QA'},
          signal:AbortSignal.timeout(5000)
        });
        status=response.status;
        const body=await response.json();
        ok=status===200&&validPressureResult(body);
      }catch{
        // Capture as a failed request; never emit credentials or user data.
      }finally{
        samples[index]={path:PRESSURE_PATH,status,ok,
          durationMs:Math.round((performance.now()-begun)*100)/100};
        inFlight--;
      }
    }
  }
  await Promise.all(Array.from({length:concurrency},()=>worker()));
  const result=summarize(samples,performance.now()-start,maxInFlight);
  result.workload='QA-only HTTP GET with real PostgreSQL pool and 180ms synthetic SQL pause';
  result.settings={requests,concurrency,requestedRps:rps,target:'127.0.0.1-only'};
  result.note='Isolation and queuing experiment, not WordSky production API capacity or 10k users';
  return result;
}
