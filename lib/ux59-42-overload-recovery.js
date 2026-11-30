// UX59.42: bounded overload/recovery probe for disposable localhost PostgreSQL only.
import {performance} from 'node:perf_hooks';
import {validateLoadConfig,summarize} from './ux59-39-local-load.js';

export const OVERLOAD_PATH='/__qa/db-overload';
export const POOL_MAX=2;
export const ACQUIRE_TIMEOUT_MS=120;
export const SQL_DELAY_MS=250;
export const OVERLOAD_STAGE=Object.freeze({requests:18,concurrency:8,rps:30});
export const RECOVERY_STAGE=Object.freeze({requests:8,concurrency:2,rps:5});

export function validSuccess(body){
  return Boolean(body&&body.ok===true&&body.fixtureCount===100);
}
export function validRejection(body){
  return Boolean(body&&body.ok===false&&body.reason==='pool-timeout');
}

export async function runPhase({
  base,requests,concurrency,rps,allowPoolTimeout=false,fetcher=fetch
}){
  const origin=validateLoadConfig({base,requests,concurrency,rps});
  const start=performance.now();
  const samples=new Array(requests);
  let cursor=0,inFlight=0,maxInFlight=0;
  async function worker(){
    for(;;){
      const index=cursor++;
      if(index>=requests)return;
      const wait=start+(index*1000/rps)-performance.now();
      if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait));
      const begun=performance.now();
      inFlight++;
      maxInFlight=Math.max(maxInFlight,inFlight);
      let status='network-error',ok=false,rejected=false;
      try{
        const response=await fetcher(new URL(OVERLOAD_PATH,origin),{
          method:'GET',redirect:'manual',cache:'no-store',
          headers:{'user-agent':'WordSky-UX59.42-Isolated-QA'},
          signal:AbortSignal.timeout(4000)
        });
        status=response.status;
        const body=await response.json();
        ok=status===200&&validSuccess(body);
        rejected=status===503&&validRejection(body);
        if(rejected&&allowPoolTimeout)ok=true;
      }catch{
        // Count network, timeout, parse and unexpected payload failures.
      }finally{
        samples[index]={
          path:OVERLOAD_PATH,status,ok,rejected,
          durationMs:Math.round((performance.now()-begun)*100)/100
        };
        inFlight--;
      }
    }
  }
  await Promise.all(Array.from({length:concurrency},()=>worker()));
  const result=summarize(samples,performance.now()-start,maxInFlight);
  result.successes=samples.filter(s=>s.status===200&&s.ok).length;
  result.poolTimeouts=samples.filter(s=>s.rejected).length;
  result.unexpectedFailures=samples.filter(s=>!s.ok).length;
  result.settings={requests,concurrency,rps,target:'127.0.0.1-only'};
  result.note='Synthetic local pool timeout/recovery test; never production capacity.';
  return result;
}
