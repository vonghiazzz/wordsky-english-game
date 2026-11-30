# WordSky Engineering Plan

This file is the repo-visible plan/tracker for GitHub/Codex/100x workflows.

## Current baseline
- Production branch: `main`
- Verified production commit before UX59.43: `86e639437d95eeec14d7c04c50f6fa2d74758734`
- Post-deploy verification: exact-SHA Vercel success + 8 read-only production GET checks
- Load tests: isolated localhost/QA PostgreSQL only; never production

## UX59.43 — GitHub plugin + plan/log observability
Status: IN PROGRESS

Goals:
1. Add the official OpenAI GitHub plugin as a repo-scoped marketplace entry, pinned to a reviewed upstream commit.
2. Enable it only for this repo via `.codex/config.toml`.
3. Keep authentication, model, reasoning level, and global Codex/100x settings untouched.
4. Validate the marketplace/config shape in CI.
5. Use GitHub PR/Actions data and logs as release evidence.
6. Do not introduce application runtime behavior changes.

Success criteria:
- Marketplace JSON parses and contains exactly one `github` entry.
- Source is `openai/plugins`, plugin subdir `./plugins/github`, pinned to an exact 40-char SHA.
- Repo config enables `github@wordsky-local`.
- Existing WordSky CI and Preview remain green.
- After merge/deploy, the normal 8/8 production smoke remains green.

## What the GitHub plugin can help with
- Inspect repository state, branches, pull requests, issues, and reviews.
- Inspect GitHub Actions checks and workflow logs.
- Trace a failing CI job to the relevant log/step.
- Prepare or perform GitHub write flows when explicitly authorized.

## What counts as a "plan"
GitHub does not create a project plan by itself. A plan should live in a tracked file (this file), a GitHub issue, or a PR description. The GitHub plugin can read/update those sources and combine them with CI/log evidence.

## Next candidates
- UX59.44: turn release evidence into a compact PR/check summary artifact.
- UX59.45: add failure-budget thresholds for isolated DB recovery tests.
- Later: staging-only scale tests; no production load generation.
