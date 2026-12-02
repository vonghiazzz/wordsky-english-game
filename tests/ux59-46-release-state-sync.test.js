import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

function run(env) {
  return spawnSync(process.execPath, ['scripts/release-evidence.mjs'], {
    encoding: 'utf8',
    env: {...process.env, ...env},
  });
}

test('UX59.46 reports PASS for exact-SHA fully green release', () => {
  const sha = '55768fb0ef473f2ac491b7081d5444fd3236cef4';
  const result = run({
    TESTED_HEAD_SHA: '63dafbb2df7c0bb3aa190482cb32777284a8afb7',
    MERGE_SHA: sha,
    PRODUCTION_SHA: sha,
    PR_NUMBER: '#225',
    CI_STATUS: 'PASS',
    VERCEL_STATUS: 'READY',
    SMOKE_STATUS: 'PASS',
    BLOCKER: 'none',
  });

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Release freshness: PASS/);
  assert.match(result.stdout, /Blocker: none/);
});

test('UX59.46 reports STALE when production SHA differs from merge SHA', () => {
  const result = run({
    MERGE_SHA: 'new-release-sha',
    PRODUCTION_SHA: 'old-production-sha',
    CI_STATUS: 'PASS',
    VERCEL_STATUS: 'READY',
    SMOKE_STATUS: 'PASS',
    BLOCKER: 'none',
  });

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Release freshness: STALE/);
  assert.match(result.stdout, /Blocker: production SHA does not match merge SHA/);
});

test('UX59.46 reports PENDING when exact-SHA release still has an unfinished gate', () => {
  const result = run({
    MERGE_SHA: 'same-sha',
    PRODUCTION_SHA: 'same-sha',
    CI_STATUS: 'PASS',
    VERCEL_STATUS: 'BUILDING',
    SMOKE_STATUS: 'unknown',
    BLOCKER: 'none',
  });

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Release freshness: PENDING/);
  assert.match(result.stdout, /waiting for Vercel, post-deploy smoke/);
});
