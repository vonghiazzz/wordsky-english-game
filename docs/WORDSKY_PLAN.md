# WordSky Engineering Plan

## Current baseline
- Current verified production baseline: `55768fb0ef473f2ac491b7081d5444fd3236cef4`
- Repo-local release skill: `.agents/skills/wordsky-github-release`
- Official GitHub plugin: `github@wordsky-local`
- Production verification rule: exact-SHA Vercel READY + release smoke + runtime error scan
- Load/pressure benchmarks remain isolated; production receives read-only smoke checks only

## UX59.44 — Official GitHub plugin + release plan/log observability
Status: DONE

Completed:
- PR #224 merged.
- GitHub plugin is pinned and enabled repo-locally.
- WordSky release skill remains the release workflow source.
- GitHub Actions runs, jobs and logs can be inspected directly.
- Production for PR #224 was verified on `7fdec226e6325d130f34c8b7a0d96413ffa2fae8`.

## UX59.45 — Compact release-evidence summary
Status: DONE

Completed:
- PR #225 merged.
- Tested PR HEAD: `63dafbb2df7c0bb3aa190482cb32777284a8afb7`.
- Merge SHA: `55768fb0ef473f2ac491b7081d5444fd3236cef4`.
- Required PR workflows completed successfully.
- Production deployment `dpl_5WN6VbvX9KkBkw2z8EdTPWoH5fQg` reached READY on the exact merge SHA.
- Runtime error scan after deployment found no errors.
- `scripts/release-evidence.mjs` provides the compact release summary.

## UX59.46 — Release-state freshness validation
Status: IN PROGRESS

Goals:
1. Carry tested PR HEAD, merge SHA and production SHA in one release-evidence output.
2. Detect when production is stale because its SHA differs from the merged release SHA.
3. Report PASS only when merge/production SHA match and CI, Vercel and post-deploy smoke are all successful.
4. Preserve UX59.45 output compatibility.
5. Validate the freshness behavior in a dedicated GitHub Actions workflow.

Success criteria:
- Fresh exact-SHA release reports `Release freshness: PASS`.
- Merge/production mismatch reports `Release freshness: STALE` with a concrete blocker.
- Same-SHA release with an unfinished gate reports `Release freshness: PENDING`.
- Existing UX59.45 regression test remains green.
- UX59.46 CI is green on the exact PR HEAD before merge.
