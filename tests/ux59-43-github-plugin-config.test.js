import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const marketplace=JSON.parse(readFileSync(
  new URL('../.agents/plugins/marketplace.json',import.meta.url),'utf8'
));
const config=readFileSync(
  new URL('../.codex/config.toml',import.meta.url),'utf8'
);
const plan=readFileSync(
  new URL('../docs/WORDSKY_PLAN.md',import.meta.url),'utf8'
);

test('UX59.43 marketplace contains one pinned official GitHub plugin',()=>{
  assert.equal(marketplace.name,'wordsky-local');
  assert.deepEqual(marketplace.interface,{displayName:'WordSky Plugins'});
  assert.equal(marketplace.plugins.length,1);
  const plugin=marketplace.plugins[0];
  assert.equal(plugin.name,'github');
  assert.equal(plugin.category,'Developer Tools');
  assert.deepEqual(plugin.policy,{
    installation:'AVAILABLE',
    authentication:'ON_INSTALL'
  });
  assert.equal(plugin.source.source,'git-subdir');
  assert.equal(plugin.source.url,'https://github.com/openai/plugins.git');
  assert.equal(plugin.source.path,'./plugins/github');
  assert.match(plugin.source.sha,/^[0-9a-f]{40}$/);
});

test('UX59.43 repo config enables only the WordSky-local GitHub plugin',()=>{
  assert.match(config,/^\[plugins\."github@wordsky-local"\]$/m);
  assert.match(config,/^enabled = true$/m);
  assert.doesNotMatch(config,/model\s*=|reasoning|auth|login|token|api[_-]?key/i);
});

test('UX59.43 tracked plan explains plan/log boundaries and production safety',()=>{
  assert.match(plan,/GitHub Actions checks and workflow logs/);
  assert.match(plan,/GitHub does not create a project plan by itself/);
  assert.match(plan,/never production/i);
  assert.match(plan,/8\/8 production smoke/);
});
