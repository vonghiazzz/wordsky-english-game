const evidence = {
  testedHeadSha: process.env.TESTED_HEAD_SHA || 'unknown',
  mergeSha: process.env.MERGE_SHA || 'unknown',
  productionSha: process.env.PRODUCTION_SHA || 'unknown',
  pr: process.env.PR_NUMBER || 'none',
  ci: process.env.CI_STATUS || 'unknown',
  vercel: process.env.VERCEL_STATUS || 'unknown',
  postDeploySmoke: process.env.SMOKE_STATUS || 'unknown',
  blocker: process.env.BLOCKER || 'none',
};

const known = (value) => value && value !== 'unknown' && value !== 'none';
const passed = (value) => ['PASS', 'SUCCESS', 'READY'].includes(String(value).toUpperCase());

let freshness = 'UNKNOWN';
let blocker = evidence.blocker;

if (known(evidence.mergeSha) && known(evidence.productionSha)) {
  if (evidence.mergeSha !== evidence.productionSha) {
    freshness = 'STALE';
    if (blocker === 'none') blocker = 'production SHA does not match merge SHA';
  } else if (passed(evidence.ci) && passed(evidence.vercel) && passed(evidence.postDeploySmoke)) {
    freshness = 'PASS';
  } else {
    freshness = 'PENDING';
    if (blocker === 'none') {
      const pending = [];
      if (!passed(evidence.ci)) pending.push('CI');
      if (!passed(evidence.vercel)) pending.push('Vercel');
      if (!passed(evidence.postDeploySmoke)) pending.push('post-deploy smoke');
      blocker = `waiting for ${pending.join(', ')}`;
    }
  }
}

console.log(`Tested HEAD: ${evidence.testedHeadSha}`);
console.log(`Merge SHA: ${evidence.mergeSha}`);
console.log(`Current production: ${evidence.productionSha}`);
console.log(`Open PR: ${evidence.pr}`);
console.log(`CI: ${evidence.ci}`);
console.log(`Vercel: ${evidence.vercel}`);
console.log(`Post-deploy smoke: ${evidence.postDeploySmoke}`);
console.log(`Release freshness: ${freshness}`);
console.log(`Blocker: ${blocker}`);
