---
spec: 20261222
evaluated: 2026-12-26
rubric: default-v4
score: 81.6
verdict: PASS
revision: "7c3aae2b4c18cba962badc7f522e0c6ceda9beca"
environment: "2.83.0/default-v4"
policy: evidence-v1
---
# Eval report: Postforge, social accounts and Instagram metrics (official re-evaluation at 7c3aae2b)

<!-- revision/environment/policy bind this verdict to what it judged (WF-024): the done gate
     reuses it only while no input changed since `revision`; without them the legacy
     "newer than the last code change" rule applies. -->

## Inputs

- **Rubric:** `default-v4`, from `/Users/matteocodogno/.claude/plugins/cache/wellforge/wellforge/2.83.0/config/eval-rubric.yml`.
  That is the bundled copy at the `installPath` of `wellforge@wellforge` 2.83.0 in `~/.claude/plugins/installed_plugins.json`, the only version on disk.
  (The project-scope entry names 2.63.1, but that directory is not in the cache.) The repo has no `gates/configs/eval-rubric.yml` and no `.wellforge-gates/`.
  There is no `specs/20261222-postforge/eval.md`, so no overrides apply. To pass, the weighted total must be at least **80** and every applicable dimension must be at or above its floor. Policy `evidence-v1`.
- **Applicable dimensions:** all seven. `design.md` exists, so design fidelity applies. The diff touches 37 UI files, so UI craft applies. The weight pool is 125.
- **Revision judged:** `7c3aae2b` (`git rev-parse HEAD`), with a clean tree. The diff base is `ff0e3620`.
  The previous official eval was at `43e280b5`: PASS, 81.6.
- **What changed since `43e280b5` (verified):** `git diff --name-only 43e280b5..HEAD` lists four files:
  - the run trace;
  - `eval-report.md` (this file);
  - `qe-report.md`;
  - `social-api/.envrc`, 5 added lines, commit `afad8924` by the person.

  `mutation.json` is unchanged. **No source file, test file or e2e spec changed.**
  I did not read the direnv file, because a plugin hook protects it. I checked its effects instead (see the next section).
- **QE verdict:** PASS, pass 7, scope full, measured at `afad8924`. `afad8924..HEAD` changes only `qe-report.md`. The verdict is not BLOCKED, so scoring proceeds.
  Security (owasp-reviewer): PASS with 0 findings at `afad8924`, as the caller reports. I did not re-run that review.
- **Run trace:** `.forge/runs/2026-12-22T16-02-45Z-orchestrate-20261222-postforge.json`, schema `wellforge-run/v3`, plugin 2.83.0. It is now final:
  - `result: completed`, `finished: 2026-12-25T22:35:46Z`;
  - an `evaluator` PASS 81.6 entry at `43e280b5`, and `verdicts.eval: PASS`.

### What I checked myself (not taken from QE)

- **The direnv commit:**
  - `betterleaks git . --log-opts="43e280b5..HEAD" --redact`: no leaks found.
  - `social-api/Dockerfile` copies only named paths: `package.json`, `bun.lock`, `bunfig.toml`, `tsconfig.json`, `prisma.config.ts`, `prisma`, `src` and `scripts` (lines 9-36). The file is not in the image.
  - It fulfils a planned item. `tasks.md:28` (T1) asks for "`.envrc` / `.env.example` as hours-api (no secret values)".
    `decisions.md:24` records that an agent could not write it (hook) and that a person would. social-api is now the 15th tracked directory with a committed `.envrc`, like the other services.
  - Limit: whether it holds only `op read` references and derivations rests on betterleaks and on the security review, not on my reading.
- **social-api:** `direnv exec . bun test`: **1098 pass, 0 fail**, 52 files. The preload `test-support/env.ts` forces `social_test`.
  An earlier run without direnv failed on database credentials (496 pass, 566 fail, password authentication against the test database's default URL). That is an environment fault, not a code fault.
- **social-ui:** checked on a fresh `git archive` copy of HEAD (social-ui, operai-ui, social-api/src):
  - `vitest run`: **906/906**, 52 files;
  - `eslint .`: exit 0;
  - `tsc -b`: exit 0.

  A first run without social-api in the copy failed only `strings.problemCodes.test.ts`, on ENOENT. That test reads social-api's code lists by path. This was my copy's fault.
- **slop-check** `--diff-base ff0e3620 --json` (run with pyyaml through `uv`): 37 files scanned, **0 findings**. No `slop-ok` in social-ui.
- **Mutation:** I did not re-run Stryker. That is justified: social-ui source and tests and `mutation.json` are byte-identical to `43e280b5`, where my own whole-package run gave 2953 mutants, 94.18 %, and 172/172 survivors matched to `accepted`.
- **The QE pass-7 e2e race (`shell/e2e/social-metrics.spec.ts:329`):** I confirmed the root cause in the code.
  - **The race:** the journey asserts `after.lastRun?.trigger === 'manual'` (line 346), and its later `GET /v1/runs/${after.lastRun!.id}` (line 363) also depends on `lastRun`.
    Earlier connect and Reconnect journeys set `nextSyncAt: now` (`completeConnection.ts:157, 170`). A manual claim does not move `nextSyncAt` (`claim.ts`, `claimManual`).
    The manual run against the fake Instagram ends within seconds and releases its lease (`run.ts:357-361`).
    Then the next 60-second tick's `claimScheduled` legitimately takes the still-due account, and `lastRun` becomes the scheduled run.
  - **No product fault:** it is not two concurrent runs. The scheduled claim requires `leaseUntil IS NULL OR < now()`.
    It is not a spec violation either: AC-4.13's 5-minute gap governs Sync now only (`spec.md:108`).
  - **Not a regression:** the test is unchanged since pass 6 and passed then by timing.

## Score

| Dimension | Weight | Score (/5) | Floor | Weighted | Evidence |
|---|---|---|---|---|---|
| AC satisfaction | 35 | 4 | 4 | 28.0 | All 88 ACs are cited by passing tests. social-api 1098/1098 and social-ui 906/906 were run here at HEAD. The shell e2e `social-*` passed 18/18 on QE pass 7's second run. No application file changed since `7bb56793`, where behaviour was seen in the real app (pass 5, 28 runs, en/it, axe clean). AC-1.2's two-brand test and AC-2.9's literal `note.id` stand. AC-4.12 is also held below the e2e layer, by `claim.test.ts:71, :85` and `runs.routes.test.ts:54`, so the e2e race does not leave it untested. Two ACs are still thin, unchanged: AC-7.8 (watch time assumed in ms, decisions T17) and AC-2.6 (the non-tester refusal text assumed). Both wait on the person's T-live probe. |
| Spec fidelity | 20 | 4 | 3 | 16.0 | No AC, route, member or application file changed. The only new input, `social-api/.envrc`, is the item T1 planned (`tasks.md:28`), deferred to a person (`decisions.md:24`), and kept out of the image (Dockerfile COPY list). The harmless, unamended supersets stand: the `GET /health` body (plan.md:754), `no-store` on every answer, `captionOf`, and the `nextSyncAt` process-clock write (decisions T8). |
| Test quality | 20 | 4 | 3 | 16.0 | The measured evidence is unchanged. Whole-package Stryker gave 94.18 %, with all 172 survivors matched to accepted reasons (my run at byte-identical code). The AC-named survivors were killed by hand at the last eval (H1–H3 on AC-1.2 and AC-2.9). The backend boundary mutants for AC-2.13 and AC-4.12 were killed by hand earlier, on unchanged code. **New evidence against, not decisive:** the committed AC-4.12 journey (`social-metrics.spec.ts:329-364`) reads `lastRun` instead of the run its click started, so it fails at random when the scheduler's first tick lands in the same minute. QE pass 7 saw 17/18, then 18/18. A flaky e2e invites reruns, which weakens it as a regression detector. It is not shallow: it asserts the trigger, the outcome, a new run id and the gap. The unit and route tests above hold AC-4.12 deterministically. That is a missing hardening, the "a few edge cases missing" of 4, not the 3 anchor. **Still not 5:** social-api has only hand-applied mutant sets, and the `accountsApi.ts:15` and `mediaApi.ts:25` reason does not cover an `undefined` (204) body. The `router.tsx:44` and `writeFailure.ts:33` equivalences hold only for this lockfile and this copy. The `router.test.tsx` AC-2.8 test pins TanStack's defaults. |
| Code quality | 15 | 4 | 3 | 12.0 | Unchanged. The code is clean and conventional, with one authority for the 5-minute rule (`src/sync/manualGap.ts`). The claim statements are sound under the race QE found (`claim.ts`: lease condition on both claims). Lint and typecheck are clean here. Nits stand: the hono 4.13.16 low advisory (Lambda adapter, unused); the Dockerfile `COPY scripts` ships the import script's tests; hidden table text is patched locally (D2, D6); social-api is absent from `scripts/check-single-replica.ts`; the `router.tsx:61-63` comment overstates AC-2.8. |
| Design fidelity | 15 | 4 | 3 | 12.0 | Unchanged. design.md is complete: F1–F11, S0–S6 with loading, empty and error states, an a11y plan, and reuse mapped to `@operai/ui`. It is realised, and tests pin S1 and F7. It is not 5 for two reasons. The chart table's copy differs from design.md:465 (`strings/detail.ts:58-59`). The archived-only empty Accounts panel copy is undecided (design.md:286, carried by QE pass 7). |
| UI craft | 10 | 5 | 2 | 10.0 | slop-check over the feature's diff: 0 signs in 37 files, no `slop-ok`. The token ESLint rules are active and lint is clean. The copy is specific to the product in en and it. |
| Trajectory | 10 | 4 | 2 | 8.0 | The trace is now final (`result: completed`). It records the agents in dependency order: product-owner → scout → architect (plus an independent plan review) → adr-writer → designer → backend-dev → frontend-dev → QE. After that it records fix rounds, each followed by owasp-reviewer and QE, then the evaluator (FAIL at `7bb56793`, D31 round, PASS at `43e280b5`). The three extensions beyond the cap are authorised (D29–D31). Git agrees: `1cebe4ba` → `d9e045a7` → `afad8924` (person) → `7c3aae2b` (QE pass 7). **Still not 5:** the trace is one file the orchestrator wrote late and finalised after the fact (`tokens` and `cost_usd` null). It does not record QE pass 7 or security at `afad8924`, which only git and `qe-report.md` show, so it trails the run's actual end. |
| **Total** | 125 | | | **102.0 / 125 = 81.6 / 100** | |

**Verdict: PASS.** The weighted total is 81.6, above `pass_score` 80, and no applicable dimension is below its floor. The score is **unchanged from 81.6**.

- **What changed:**
  - the direnv file, which fulfils planned T1 and touches no behaviour;
  - the trace, now final but still retrospective;
  - QE pass 7, which re-confirms every gate and adds one test-fragility finding.
- **Why the score holds:** none of these moves an anchor. The race weakens one e2e journey, but AC-4.12 keeps deterministic coverage at the unit and route levels, and the mutation evidence for test quality is unchanged.
- **The margin is narrow:** test quality at 3, or trajectory at 3, would fail the feature (78.4 or 79.6). I hold both at 4 on the evidence above, not by default.

## Findings (non-blocking)

1. **New: the AC-4.12 e2e journey can fail at random (`shell/e2e/social-metrics.spec.ts:346`, `:348`, `:363`).**
   - **What is wrong:** it asserts on `lastRun`, which a scheduled run started seconds after the manual one replaces. This happens whenever the account is still due (`nextSyncAt: now` after connect or Reconnect, `completeConnection.ts:157, 170`).
   - **Fix:** take the run id from the `POST /v1/accounts/{id}/sync` answer, or from the newest `manual` run of `GET /v1/accounts/{id}/runs`, and assert on that run. Or wait until `nextSyncAt` has moved before clicking.
   - **Scope:** QE's class check (`grep lastRun` over `shell/e2e/social-*`) found no other journey with the same fragility.
   - **Owner:** frontend-dev or QE.
2. **Carried: an accepted mutation reason is incomplete (`accountsApi.ts:15`, `mediaApi.ts:25`).**
   - **What is wrong:** the reason does not cover an `undefined` (204) body.
   - **Fix:** add one assertion each, or reword the reason to "unreachable: social-api never answers 204 on these GETs".
3. **Carried: the AC-2.8 comment is overstated (`router.tsx:61-63`).**
   - **What is wrong:** `location.search` and `match.search` hold `code` and `state` until `clearReturnQuery` runs. The real-browser e2e covers the address the person sees.
4. **Carried: some equivalences depend on the environment.**
   - `router.tsx:44` holds only for `@tanstack/router-core` 1.171.14.
   - `writeFailure.ts:33` holds only while two sentences are identical.
   - No CI job holds the 94.18 % score.
5. **Carried: design, code and spec items.**
   - **Design:** the chart table's copy against design.md:465, and the archived-only empty Accounts panel copy (owner decision).
   - **Code nits:** listed under Code quality.
   - **Spec supersets:** listed under Spec fidelity.
   - **T-live:** AC-7.8 and AC-2.6 stay the person's probe, outside the done gate.
6. **Process: the trace stops before QE pass 7 and security at `afad8924`.**
   - **Fix:** if the orchestrator wants the trace to be the record of the run's end, append those two entries and this eval.

## Recommended next step

- **PASS.** The spec may move to `done`.
- Harden the AC-4.12 journey (finding 1) before the next full e2e run is relied on. Findings 2 and 3 are small, test-or-comment-only follow-ups that need not reopen the feature.
- The person keeps T-live as recorded.
