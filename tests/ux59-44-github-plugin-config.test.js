import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';

const marketplace=JSON.parse(readFileSync(
  new URL('../.agents/plugins/marketplace.json',import.meta.url),'utf8'
));
const config=readFileSync(new URL('../.codex/config.toml',import.meta.url),'utf8');
const plan=readFileSync(new URL('../docs/WORDSKY_PLAN.md',import.meta.url),'utf8');

test('UX59.44 pins the official OpenAI GitHub plugin for this repo',()=>{
  assert.equal(marketplace.name,'wordsky-local');
  assert.equal(marketplace.plugins.length,1);
  const p=marketplace.plugins[0];
  assert.equal(p.name,'github');
  assert.equal(p.source.source,'git-subdir');
  assert.equal(p.source.url,'https://github.com/openai/plugins.git');
  assert.equal(p.source.path,'./plugins/github');
  assert.match(p.source.sha,/^[0-9a-f]{40}$/);
  assert.equal(p.policy.installation,'AVAILABLE');
  assert.equal(p.policy.authentication,'ON_INSTALL');
});

test('UX59.44 enables the plugin without touching model/reasoning/auth configuration',()=>{
  assert.match(config,/^\[plugins\."github@wordsky-local"\]$/m);
  assert.match(config,/^enabled = true$/m);
  assert.doesNotMatch(config,/model\s*=|reasoning|auth|login|token|api[_-]?key/i);
});

test('UX59.44 retains the WordSky GitHub release skill and explains plan/log boundaries',()=>{
  assert.equal(existsSync(new URL('../.agents/skills/wordsky-github-release/SKILL.md',import.meta.url)),true);
  assert.match(plan,/Actions checks and logs/);
  assert.match(plan,/GitHub itself does not invent a durable plan/);
  assert.match(plan,/wordsky-github-release/);
  assert.match(plan,/8\/8 read-only smoke/);
});
