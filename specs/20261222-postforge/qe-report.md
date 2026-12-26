## QE verdict: PASS (scope: full, measured at afad8924)

Pass 7. Revision measured: `afad892437d4e6d874cae17f43bd0919820b69e6` on main (clean tree at start). Tier production, risk critical. Diff base `ff0e3620`. Fresh agent: I read pass 6 (PASS at `3a823f7a`) and its `mutation.json` first. This pass exists only because the done gate refuses inputs that changed after pass 6.

**The diff `3a823f7a..afad8924` is as stated (verified).** `git diff --stat`: five files, all non-application: the run trace under `.forge/runs/`, `eval-report.md`, `mutation.json` and `qe-report.md` (mine or the evaluator's) and `social-api/.envrc` (+5 lines, committed by `afad8924`). `git diff --name-only 3a823f7a..HEAD` outside `specs/` and `.forge/`: that one file, nothing else. **No source or test file changed since `3a823f7a`.** I did not read the direnv file (a hook blocks it); I only checked its effects (below).

**What could not be executed, named up front**
1. **CI evidence for the secret scan and SAST: none, by decision (ledger D27, D28).** Nothing is pushed and the repo has no `quality.yml`; both rows are `verified locally, 2026-12-26, <command>`. I read no CI run.
2. **Stryker was not re-run, on purpose.** No source or test file changed since pass 6, so pass 6's measurement stands and is reused (below). Stryker cannot drive social-api (Bun); its boundary mutants were applied by hand in pass 5 and that code is unchanged.
3. **Whole-suite shell e2e: not run, on purpose** (budget unchanged). The Postforge journeys (`pnpm e2e social-`) ran.

| Check | Threshold | Actual | Result |
|---|---|---|---|
| Revision handed over = non-application change since pass 6 | no source/test change | 5 files, only `specs/`, `.forge/` and `social-api/.envrc` | ✓ |
| AC coverage (88 ACs) | each AC id cited by an executed test | **88/88** (ids of spec.md vs tracked test/spec files of social-api, social-ui, auth, shell and the feature dir; 0 missing) | ✓ |
| social-api tests, test DB `social_test` only | green | **1098 pass, 0 fail**, 52 files; `db:deploy` "No pending migrations"; URL never printed, checked to name `social_test` | ✓ |
| social-api typecheck | clean | `bun x tsc --noEmit` exit 0 | ✓ |
| social-ui lint / build / tests | green | lint exit 0; build exit 0; vitest **906 pass**, 52 files | ✓ |
| shell lint / tests | green | eslint exit 0; vitest **816/816**, 49 files | ✓ |
| `mise run shared:check` / `env:doctor` / changeset check `--base=ff0e3620 --head=HEAD` | green | 40 groups in sync / all checks passed, social-api included, secrets shown as `${OP:...}` / OK, `postforge-*` changesets cover auth, operai-ui, shell, social-api, social-ui | ✓ |
| Effect of the new direnv file on env:doctor and changeset:check | none | env:doctor reads the service templates and resolves nothing from it (same output as pass 6); the changeset check passes with the file in the range, and `social-api` is already covered by `postforge-social-api.md` | ✓ |
| Line coverage | >= 80% | carried from pass 6 (no source or test file changed): social-api 95.49 % lines, social-ui 93.59 % lines. Not re-measured | ✓ (carried) |
| **Mutation, whole social-ui package** | repo has no gate; reported | **Reused from pass 6, not re-run:** 2953 mutants, 94.18 %, 168 survived + 4 no coverage, all 172 matched to an `accepted` entry, 0 unmatched. Valid at `afad8924` because no file in the mutated set (social-ui src and tests) changed (`git diff --name-only 3a823f7a..HEAD`) | ✓ reported |
| Dependency audit | no high/critical in production deps | social-api `bun audit --prod`: 1 low (hono Lambda adapter, not used). social-ui, operai-ui `pnpm audit --prod`: none. shell: 2 high + 1 moderate, every path under `better-auth > vitest` (dev tooling), pre-existing, no shell package file changed since `ff0e3620` | ✓ |
| Secret scan (security floor, D28) | zero findings | `betterleaks git . --log-opts="ff0e3620..HEAD" --redact --no-banner` at `afad8924`: **no leaks found** (~2.46 MB scanned). The range includes the direnv-file commit, so the pre-commit result is confirmed independently. Verified locally, 2026-12-26 | ✓ |
| SAST | no high | `semgrep scan --config p/typescript --config p/owasp-top-ten --metrics=off --error social-api/src social-api/scripts social-ui/src`: 82 rules, 246 files, **0 findings**. Public packs, not the gates' own rules. Verified locally, 2026-12-26 | ✓ |
| social-api with the committed direnv file | answers `/health`, config resolves | `direnv exec` in `social-api` loads it (allowed); `DATABASE_URL`, `SOCIAL_TOKEN_KEYS`, `AUTH_JWKS_URL` all non-empty (values never printed); the running social-api answers `GET :8091/health` 200 `{"status":"ok","db":{"status":"ok"}}` | ✓ |
| Postforge e2e `cd shell && pnpm e2e social-` (stack up, dev-stack `E2E_*_REMOTE_PORT`, social on 5188) | green | **18 passed (6.0 min)** on the second run. First run: 17 passed, **1 failed** (AC-4.12 journey; a race of the test with the live scheduler, below; not a product defect) | ✓ (see Test race) |
| Design states / accessibility / responsive / themes (design.md) | all present | unchanged: no application file changed since the pass-5 real-app runs (axe and 360 px journeys among the 18 e2e) | ✓ |

### Test race found in the e2e (first run), root cause shown

First run, `shell/e2e/social-metrics.spec.ts:329` (AC-4.12, Sync now): `expect(after.lastRun?.trigger).toBe('manual')` received `"scheduled"`. Rerun of the whole `social-` set: 18/18.

Root cause, from the dev `social` database (a read-only `select` on `sync_run`) and the code: the manual run of that test started at 09:21:16 and **a scheduled run of the same account started at 09:21:19**, the next 60-second tick. The account was due because the earlier connect and Reconnect journeys re-run `completeConnection`, which sets `nextSyncAt: now` (`social-api/src/connections/completeConnection.ts:157,170`); a manual claim by design moves no `nextSyncAt` and the scheduled claim has no gap rule (`claim.ts`; AC-4.1 against AC-4.12/4.13: the 5-minute gap governs manual runs only). So when the click lands in the same 60 s window as the account's first scheduled run, `lastRun` is the scheduled one. The service did what the spec says; the test reads `lastRun` instead of the run its click started. The rerun waited out the 5-minute gap and passed because the scheduler had already consumed the due slot.

Not an application defect, so the row is ✓ and the verdict is not FAIL. It is a real fragility of a committed e2e test against the dev stack's live scheduler, and it can fail a run at random. I did not edit it (this commit is limited to this file). Recommended fix, for a dev or the next QE pass: assert on the run the click started (the newest `manual` run of `GET /v1/accounts/{id}/runs`, or the run id the sync call returns) instead of `lastRun`, or wait until the account's `nextSyncAt` has moved before clicking. Class check: `grep lastRun` over `shell/e2e/social-*.ts` and `helpers/*social*` finds this journey only (lines 346-348 and 363, plus the type); no other Postforge test reads `lastRun`. It was **missed earlier**, not new since a fix: the test is unchanged since pass 6 and passed there by timing.

### Defects
**No application defect open.** One test-code fragility (above), filed as a recommendation.

**Carried observation, not a defect (spec question, unchanged).** With no account and only archived brands the Accounts empty panel's body reads "Connect an Instagram account to start collecting metrics." while its only action is New brand; design.md fixes no copy for the state. Owner decision.

### Residual risk (not defects)
- The mutation figure is carried from pass 6, not re-measured (valid because the mutated files are byte-identical; the next change to social-ui source or tests needs a re-run).
- 172 survivors stand on recorded reasons, three on "stable for the page's life" or "unreachable in the UI" arguments; `BrandDialogs.tsx:73` is unproven in a real browser. `router.tsx:44` and `writeFailure.ts:33` hold only for this lockfile's router build and two identical sentences (pass 6).
- The package score is a measurement, not a gate: no mutation workflow exists, so no CI run judges it.
- I did not read the direnv file's content (a hook blocks it). Betterleaks over the range is the evidence that it holds no secret.

### Environment faults
None this pass. (The pass-6 `ECONNRESET` in global setup did not recur: no Stryker ran.)

### Tests added
None. Committed: `specs/20261222-postforge/qe-report.md` only. Evidence on disk, in `/private/tmp/claude-501/s/817595992243/scratchpad/`: `e2e-social8.log` (first run, 1 failed), `e2e-social8b.log` (second run, 18 passed), `q8-acs.txt` and `q8-cited.txt` (AC lists), `q8.sql` (the read-only run query).

### Blocked
None.

### Recommendations
- Harden `shell/e2e/social-metrics.spec.ts:329` as above before the next full e2e run is relied on.
- Security: the parallel `owasp-reviewer` pass stands as reported; no application code changed since.
- Owner copy decision for the empty Accounts panel with only archived brands.
- If the project wants the package mutation score held, add a mutation workflow with a threshold.
