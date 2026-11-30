# WordSky Engineering Plan

## Current baseline
- Main baseline for UX59.44: `48043aa56bf7e0d01e9b11204bff353e9c560aa8`
- Repo-local release skill: `.agents/skills/wordsky-github-release`
- Production verification rule: exact-SHA Vercel READY + GitHub Vercel success + WordSky Post-Deploy HTTP Smoke success
- Load/pressure benchmarks remain isolated; production receives read-only smoke checks only

## UX59.44 — Official GitHub plugin + release plan/log observability
Status: IN PROGRESS

Goals:
1. Add the official OpenAI GitHub plugin as a repo-scoped marketplace entry pinned to an exact upstream commit.
2. Enable the plugin only for WordSky without changing model, reasoning, auth, token or global 100x settings.
3. Keep `wordsky-github-release` as the repo-specific workflow skill.
4. Use the GitHub plugin as the connector/tool layer for PRs, issues, Actions checks and logs.
5. Keep this file as the persistent engineering plan source when a human-readable plan is needed.

## How plan and logs work
- `wordsky-github-release` can derive a live release plan from current GitHub state: production SHA, open PR, CI gates, next action and blocker.
- GitHub Actions logs can be read by run/job and narrowed to the failing or in-progress step.
- A long-lived product/engineering plan should live in this file, a GitHub issue, or a PR description; GitHub itself does not invent a durable plan.
- The official GitHub plugin complements the skill by providing repository/PR/issue/Actions connector capabilities.

## Success criteria
- Marketplace contains one official `github` plugin entry.
- Plugin source points to `openai/plugins` subdir `./plugins/github` and is pinned to a 40-char SHA.
- `.codex/config.toml` enables `github@wordsky-local`.
- Existing repo skill remains present.
- No model/reasoning/auth/token settings are introduced.
- All required WordSky CI and Preview gates pass.
- After merge/deploy, normal production 8/8 read-only smoke remains green.

## Next candidate
UX59.45: compact release-evidence summary generated from GitHub checks/logs so "plan tới đâu" can be answered from one artifact plus live state.
