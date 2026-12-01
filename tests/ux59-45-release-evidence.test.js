import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

test('UX59.45 prints compact release evidence', () => {
  const result = spawnSync(
    process.execPath,
    ['scripts/release-evidence.mjs'],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        PRODUCTION_SHA: 'abcdef1',
        PR_NUMBER: '#225',
        CI_STATUS: 'PASS',
        VERCEL_STATUS: 'PASS',
        SMOKE_STATUS: 'PASS',
        BLOCKER: 'none',
      },
    }
  );

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Current production: abcdef1/);
  assert.match(result.stdout, /Open PR: #225/);
  assert.match(result.stdout, /CI: PASS/);
  assert.match(result.stdout, /Vercel: PASS/);
  assert.match(result.stdout, /Post-deploy smoke: PASS/);
  assert.match(result.stdout, /Blocker: none/);
});
