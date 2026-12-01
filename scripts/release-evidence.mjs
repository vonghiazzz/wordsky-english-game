const evidence = {
  productionSha: process.env.PRODUCTION_SHA || 'unknown',
  pr: process.env.PR_NUMBER || 'none',
  ci: process.env.CI_STATUS || 'unknown',
  vercel: process.env.VERCEL_STATUS || 'unknown',
  postDeploySmoke: process.env.SMOKE_STATUS || 'unknown',
  blocker: process.env.BLOCKER || 'none',
};

console.log(`Current production: ${evidence.productionSha}`);
console.log(`Open PR: ${evidence.pr}`);
console.log(`CI: ${evidence.ci}`);
console.log(`Vercel: ${evidence.vercel}`);
console.log(`Post-deploy smoke: ${evidence.postDeploySmoke}`);
console.log(`Blocker: ${evidence.blocker}`);
