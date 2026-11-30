---
name: wordsky-github-release
description: Inspect and operate the WordSky GitHub release workflow. Use for requests about release plans, open PRs, commit SHA verification, GitHub Actions checks, failing CI/jobs/steps/logs, merge readiness, merge-by-tested-SHA, Vercel release status, and post-deploy verification for vonghiazzz/wordsky-english-game. Prefer live GitHub connector tools when available; fall back to gh CLI in a local Codex session. Never treat queued/in-progress checks as PASS and never load-test production.
---

# WordSky GitHub Release

Use this workflow for `vonghiazzz/wordsky-english-game`.

## 1. Establish the exact release state

1. Confirm repository, current `main` SHA, open PRs, and latest production deployment.
2. For a target PR, pin its current HEAD SHA before testing or merging.
3. Treat GitHub, CI, Vercel Preview, production deployment, and post-deploy smoke as separate gates.
4. Never infer PASS from a previous run, another SHA, or a still-running job.

When a GitHub connector is available, use it first. In local Codex, use `gh` for equivalent reads:

```bash
gh pr list --repo vonghiazzz/wordsky-english-game
gh pr view <number> --repo vonghiazzz/wordsky-english-game --json headRefOid,mergeable,statusCheckRollup
gh run list --repo vonghiazzz/wordsky-english-game --limit 20
gh run view <run-id> --repo vonghiazzz/wordsky-english-game --json jobs,conclusion,status
gh run view <run-id> --repo vonghiazzz/wordsky-english-game --log-failed
```

## 2. Show the plan from live state

When asked "plan tới đâu", "tiếp plan", or similar:

- Summarize the last completed release and exact production SHA.
- List any open PRs and the next uncompleted gate.
- State blockers with the exact workflow/job/step and current status.
- Propose only the next smallest releasable increment; do not invent completed work.

Use this compact shape:

```text
Current production: <short-sha> — READY/PENDING/UNKNOWN
Open PR: #<n> <title> — <head-sha>
Gates: unit <status>; browser <status>; extra QA <status>; preview <status>
Next: <single next action>
Blocker: <none or exact failed/in-progress job>
```

## 3. Read CI and logs efficiently

For a failing or hanging workflow:

1. Fetch the workflow run and jobs.
2. Identify the failing/in-progress job first.
3. Read only the relevant job log or failed steps before fetching broad logs.
4. Quote or summarize the decisive error; do not dump secrets or full noisy logs.
5. Separate application failures from CI infrastructure/tooling failures.
6. If a retry is justified by a transient failure, rerun only the failed job/run when supported.

For successful runs, report the workflow/job names and exact tested HEAD SHA.

## 4. WordSky pre-merge gates

Do not merge until all required gates on the exact PR HEAD are completed successfully:

- WordSky Learning CI: `unit-and-postgres` success.
- WordSky Learning CI: `browser-srs-e2e` success.
- UX55 production public GET smoke success when present on the PR.
- Feature-specific QA workflow(s) for the current UX increment success.
- Post-deploy workflow syntax check success when changed.
- Vercel Preview for the same HEAD SHA is `READY`.
- PR is mergeable and HEAD SHA has not changed since verification.

Merge using the expected/tested HEAD SHA. If HEAD changes, re-evaluate the gates.

## 5. Production release gates

After merge:

1. Verify the merge SHA on `main`.
2. Deploy that exact merge SHA to Vercel production.
3. Require Vercel production `READY` and GitHub `Vercel: success` for that SHA.
4. Require `WordSky Post-Deploy HTTP Smoke: success` on the same SHA.
5. Inspect Vercel `error`/`fatal` runtime logs for the release window.
6. Report production as verified only after those checks pass.

Production smoke is GET-only. Never run UX59 load/pressure benchmarks against production.

## 6. Safety rules

- Never mutate real users or production learning/SRS state for QA.
- Do not print auth tokens, `.env` contents, cookies, or secret-bearing logs.
- Do not delete branches/PRs or force-push unless explicitly requested.
- Do not call a queued, skipped-required, cancelled, or in-progress check PASS.
- Do not merge a SHA different from the one whose required gates were verified.
- Load tests and DB pressure tests must remain isolated/local CI only.

## 7. Final release report

Report:

- PR number and state.
- Tested PR HEAD SHA.
- Merge SHA.
- Required CI gates and conclusions.
- Preview status.
- Production deployment state and exact SHA.
- Post-deploy smoke result.
- Runtime error scan result.
- Any remaining blocker or next UX increment.
