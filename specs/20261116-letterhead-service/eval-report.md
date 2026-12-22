---
spec: 20261116
evaluated: 2026-12-22
rubric: default-v4
score: 80.0
verdict: PASS
revision: "0197c7db80457b942f1c6101838de883bae63364"
environment: "2.83.0/default-v4"
policy: evidence-v1
---
# Eval report: Letterhead service — one engine that lays out a whole document, for every tool

<!-- revision/environment/policy bind this verdict to what it judged (WF-024): the done gate
     reuses it only while no input changed since `revision`; without them the legacy
     "newer than the last code change" rule applies. -->

**Round 4 (official, rigor production), 2026-12-22.** Judged at `0197c7db` (HEAD = origin/main).

**Rubric.** This repo has no `gates/configs/eval-rubric.yml` and no `.wellforge-gates/gates/configs/eval-rubric.yml`. I used the
plugin's bundled copy, `~/.claude/plugins/cache/wellforge/wellforge/2.83.0/config/eval-rubric.yml`, `version: default-v4`. There is
no `specs/20261116-letterhead-service/eval.md`, so no overrides apply.
- `pass_score` is 80. The floors are: AC 4, spec 3, tests 3, code 3, design 3, ui_craft 2, trajectory 2.
- **design_fidelity applies**, because `design.md` exists.
- **ui_craft applies**, because the feature's diff touches `.tsx` files (letterheads-ui, crm-ui offerWizard and templateEditor,
  operai-ui `PagePreview`).
- The weight pool is therefore 125, and the total is normalised over it.

**What QE and security judged, and how it relates to HEAD.**
- QE round 8 (PASS) and security round 7 (PASS WITH NOTES) both ran at `082462c9`.
- `git diff --stat 082462c9 0197c7db` lists only `qe-report.md`, `security-report.md` and one `.forge/runs` trace.
- `git diff --stat e50f1ec7 0197c7db -- . ':!specs' ':!docs' ':!.forge'` is empty. No code has changed since QE round 6, which ran
  the heavy CI job green (run 50918378067).

**What I verified myself at HEAD.** I used no dev database and touched no production service.
- `cargo test --locked -p letterhead-api --test pool`: 39 of 39 pass. That includes the new
  `pool_answers_worker_failed_when_the_worker_dies_under_the_job_and_serves_the_next` and
  `pool_replaces_a_worker_killed_while_idle`.
- `cargo test --locked -p letterhead-engine`: 414 unit tests and 26 corpus tests pass.
- I read the whole code diff since eval round 3 (`7c3ab997..HEAD`):
  - `crm-api/src/offers/generation.letterhead.test.ts:58,71-74` pins the dates of the fake service PDF (O5).
  - `crm-api/src/offer-drafts/offerDrafts.preview.test.ts:707-713` starts the boot child with `--no-env-file` (E9).
  - `letterhead-api/api/src/pool/job.rs:416-418`, `pool/testing.rs:31` and `api/tests/pool.rs:1130-1158` add the `Vanish` test
    layout and the D11a test.
  - A `.changeset` with no release.
- **Goldens unchanged (A7-A10).** `git show --stat` on `8e343d04`, `6881e6b9` and `3fbc8719` touches only
  `engine/tests/golden/layout-1/layout.lock`, not one golden page. This bears out the ADR amendment's claim that the corpus is
  byte-identical.
- I ran `slop-check.py` (pyyaml via `uv`) over `letterheads-ui/src`, `crm-ui/src/components/offerWizard`,
  `crm-ui/src/components/templateEditor` and `operai-ui/src/components/PagePreview`: 1 sign in 57 files. No UI file changed since
  `7c3ab997`.
- Not re-run by me: crm-api, auth and frontend suites, and the e2e journeys. They need throwaway databases and a stack. I rely on
  QE round 8 (qe-report.md:1090-1129), which ran them in its own containers.

| Dimension | Weight | Score (/5) | Floor | Weighted | Evidence |
|---|---|---|---|---|---|
| AC satisfaction | 35 | 4 | 4 | 28.0 | **79 of 79 ACs pass in QE round 8** (qe-report.md:1124), with no FAIL and none waiting. Each AC has an executed check or the judged T40 record.<br>**AC-1.3 under A6:** the conformance test passes (max 0.3396 % against 0.5 %, the 1 pt control fails). A6 is now owner-confirmed (spec.md:99-100, :604-611).<br>**AC-1.9 and AC-1.10:** deployed p95 662 ms and 622 ms (spike.md T40 record).<br>**A7-A10** are checked clause by clause against the code (qe-report.md round 6, "A7-A10 against the code"), backed by tests such as `config/tests.rs:379`, `:1785-1837`, `content/tests.rs:1678` and `layout/tests.rs:106-122`.<br>**Not 5:** evidence for a few ACs is still one-sided.<br>• AC-8.4 and AC-10.4 rest on a local proxy that the owner accepted (tasks.md T34/T40).<br>• The CRM switch is off, so the wizard has not been seen working on the deployed stack. The 25-page case is still O6 (qe-report.md:1128).<br>• AC-1.9 and AC-1.10 come from one owner run that QE could not reproduce. |
| Spec fidelity / no drift | 20 | **4** (was 3) | 3 | 16.0 | **Round 3 finding (a), the post-merge behaviour, is closed.**<br>• A7-A10 are now in the spec: AC-7.5 lists Inter (spec.md:340-342), AC-5.2 has the 0-40 mm distance (spec.md:245-249), AC-5.9 has the document title (spec.md:280-281), and AC-1.5 has the checkbox (spec.md:105-106).<br>• The amendment entry is at spec.md:612-623. The plan amendment, with code citations, is at plan.md:800-817, design Amendment 9 is at design.md:1047-1052, and the ADR amendment is in the layout-pinning ADR.<br>• QE round 6 found no mismatch between these documents and the code.<br>**Round 3 finding (b), the unconfirmed amendments, is closed.** A6, plan batches 2 and 3, design amendments 1-8, the T46/T51/T53 decisions and the five ADR amendments now read "owner confirmed 2026-12-22" (`a72438eb`, `082462c9`). A grep of spec, plan, design and tasks finds no "owner to confirm" and no "Not owner-approved".<br>**Not 5:**<br>• A7-A10 were written into the spec after the code shipped. The spec followed the code, not the reverse.<br>• Stale inline "proposed — to confirm" markers remain at AC-1.5 (spec.md:109), AC-5.8's save rule (:274) and AC-5.9 (:284), even though O14 and O3 are marked resolved.<br>• Plan batch 3 overrides earlier plan sections that were left as written (plan.md:666-671). A reader must apply that precedence by hand.<br>• The ADR's "fit = margin − 8 mm" is true only at the default gap. It is annotated, not rewritten. |
| Test quality | 20 | 4 | 3 | 16.0 | **No mutation evidence.** `mutation.json` is absent. QE marked mutation "ADVISORY - not run": cargo-mutants is not installed, and Stryker cannot resolve `link:../operai-ui` (E12, qe-report.md round 6). letterheads-ui and crm-ui test on Vitest, so this score rests on reading the tests and on QE's runs.<br>**Round 3's three items are closed:**<br>• **O5:** the fixed PDF dates make `servicePdf()` deterministic (`generation.letterhead.test.ts:71-74`). It passed 6 of 6 runs in QE round 6.<br>• **E9:** with `--no-env-file`, the child sees only `BASE` plus `extra` (`offerDrafts.preview.test.ts:707-713`). crm-api: 2 408 pass, 0 fail.<br>• **D11a:** the test (`api/tests/pool.rs:1135-1158`) reaches the pipe-closed path with a worker that exits on receipt. It asserts `PoolError::WorkerFailed` and `"worker_failed"`, an answer in under 10 s (not at the deadline), the dead pid gone, and the next job served by a new worker. A hang or a panic would fail it. It passes in my run. `Vanish` is `cfg`-gated and absent from the release binary (`strings` check, qe-report.md round 6).<br>**Strong points carried:** conformance against an independent engine, the residue test with real pg_dump 17, the AC-10.6 failure matrix, byte-identical second renders, the injection fuzz, and the A8/A9 bound and default tests.<br>**Not 5:**<br>• No mutation run on any changed logic.<br>• No committed e2e journey drives the gap, title or Inter controls (O8). QE's proof was a throwaway spec.<br>• The O1 and O4 load and port races in the Rust harness are not addressed, only absent from recent runs. |
| Code quality & conventions | 15 | 4 | 3 | 12.0 | **Unchanged since round 3, apart from test code.**<br>• `unsafe_code = "forbid"`. `fmt` and `clippy -D warnings` are clean (QE round 8).<br>• Errors are RFC 7807 with closed codes. Workers are killable and run with a cleared environment.<br>• `cargo audit` exits 0, and there is no critical in bun or pnpm (qe-report.md round 8).<br>• The new test hook is kept out of production (`#[cfg(any(test, feature = "test-slow"))]`).<br>**Not 5: eight low findings are open, unchanged since November** (security-report.md:216-266):<br>• F1 residual (N1/N6): one `system:crm-api` queue shared by previews and PDFs.<br>• F5: no OS sandbox for the worker.<br>• F6: one public listener, with no header-read timeout.<br>• F7: an orphaned bucket object when the asset insert fails.<br>• F9 residual: actions and base images pinned by tag.<br>• F10 residual and N3: the retire script has no confirmation flag.<br>• F11: the token cache window.<br>Also open: D12 (an aborted preview keeps its slot) and the new security observation that crm-api generates a PDF with `unprintableCharacters > 0` without refusing or asking. |
| Design fidelity (UI) | 15 | 4 | 3 | 12.0 | **design.md is complete:** F1-F15, S1-S10, an a11y plan and a reuse map, plus Amendment 9 for the three controls added on 2026-11-18 (design.md:1047-1052). Every amendment is owner-confirmed (design.md:1007).<br>**Walked by QE:** 31 real-browser journeys (22 letterheads, 9 wizard). The configurator e2e test "every control has a visible label and a name, and is reached by Tab" passes with the new inputs. Unit axe checks are green.<br>**Not 5:**<br>• The design keeps, and the owner accepted, a **Try again** on `template_format_mismatch` that "cannot fix it" (design.md:283-288, :1030-1034). That is a misleading affordance in one error state.<br>• Amendment 9 and the four CRM states were designed after they were built, and Amendment 9 is thin: "no new state". |
| UI craft | 10 | 4 | 2 | 8.0 | `slop-check` finds 1 sign in 57 feature UI files: `[off-grid-spacing] max-w-[794px]` at `operai-ui/src/components/PagePreview/PagePreview.tsx:69`. It is A4 width at 96 dpi, so it is deliberate, but it still has no `slop-ok` with a reason.<br>No UI file changed since round 3. Copy is product-specific, and colours are token utilities. |
| Trajectory | 10 | 4 | 2 | 8.0 | **Run traces (`wellforge-run/v3`) cover the remediation in order:**<br>1. Eval round 3 FAIL (`2026-12-21T20-22-00Z-eval-…`).<br>2. Fix round 5 (`2026-12-21T22-47-53Z-implement-…`), granted by the owner past the cap of 2 and recorded in `fix_rounds.extensions`.<br>3. QE round 6 PASS and security round 5 (`2026-12-21T23-12-27Z`).<br>4. The owner's confirmations, then QE round 7 and security round 6 (`2026-12-22T07-59-12Z`).<br>5. The A6 wording fix, then QE round 8 and security round 7 (`2026-12-22T08-20-07Z`).<br>Each trace binds `revisions` and `evidence` to the revision judged.<br>The fix trace says "verified in the main loop, not by QE … QE and security re-run before the eval", and that is what happened. The previous trace's start time was corrected (`c2030f6f`), and this round's trace states its `started` as a lower bound.<br>**Not 5:**<br>• The fix round ran as `main-loop`, with no separate dev agent.<br>• The traces before December were reconstructed by hand.<br>• The behaviour that A7-A10 records reached `main` in November without a task in this spec. It was recorded only after round 3 found it. |
| **Total** | 125 | | | **100.0 / 125 = 80.0/100** | |

**Verdict: PASS.** The total is 80.0, exactly `pass_score` (80). Every applicable dimension is at or above its floor: AC 4/4, spec
4/3, tests 4/3, code 4/3, design 4/3, ui_craft 4/2, trajectory 4/2. There is no margin, so any regression in a document or the code
that lowers one dimension fails the next eval.

## Findings

- **AC satisfaction (4).** To reach 5:
  - With `LETTERHEAD_SERVICE_ENABLED` on in production, time the wizard preview on the deployed stack, including the 25-page case
    (QE O6). This turns AC-10.4 and AC-8.4 from a proxy into an observation.
  - Have QE reproduce the AC-1.9 and AC-1.10 deployed timing once.
- **Spec fidelity (4).** To reach 5:
  - Clear the stale "proposed — to confirm" inline markers at AC-1.5, AC-5.8 and AC-5.9, or link them to the resolved O14 and O3.
  - Fold plan batch 3's overrides into the sections they supersede.
  - Route any further change to this service through a spec task before it merges, rather than recording it afterwards.
- **Test quality (4).** No mutation evidence supports this score. To reach 5:
  - Make Stryker resolve `@operai/ui`, for example with a repo Stryker config that maps `link:../operai-ui`, then run it on
    letterheads-ui's `formState.ts`, `VariantCard.tsx` and crm-ui's `useServicePreview`.
  - Run cargo-mutants on `engine/src/config`.
  - Commit `mutation.json` with each survivor triaged.
  - Commit an e2e journey for the gap, title and Inter controls (O8).
  - Make the O1 and O4 harness races deterministic.
- **Code quality (4).**
  - Before the CRM switch is on for the whole sales team, close F1 residual (N1/N6): give PDFs a reserved queue place and set a
    global preview cap in crm-api below `LH_WORKERS`.
  - Close D12.
  - Decide whether generating an offer with `unprintableCharacters > 0` needs a refusal or a confirmation.
  - Close F7, the orphaned upload. It is cheap to fix.
- **Design fidelity (4).** Give `template_format_mismatch` its own notice without a retry, using the existing key
  `offers.errors.templateFormatMismatch`.
- **UI craft (4).** Add `slop-ok: A4 width at 96 dpi` to `PagePreview.tsx:69`, or use a token.
- **Trajectory (4).** Use a dev agent for fix rounds and keep traces live. No new evidence of skipped verification was found.

I did not credit self-descriptions in commits, traces or code comments ("verified in the main loop", "fixed"). Each closure above
was checked against the diff and, for D11a, by running the test.

## Recommended next step

- **PASS.** The spec may move to `done` (T36), subject to forge-state's check that `revision` 0197c7db is still the tree.
- The pass is exactly on the line, so before the CRM switch goes on for the whole sales team, act on the code-quality and AC items
  above: F1 residual/N1, D12, and the deployed wizard timing (O6).

## Previous rounds

- **Round 1, 2026-11-17: FAIL 64.3** (default-v2). AC-10.14 was unmet.
- **Round 2, 2026-11-17: FAIL 73.0** (default-v2, `d7233048`). The T34 e2e was red, CI had never run, and QE was skipped after T53.
- **Round 3, 2026-12-21: FAIL 76.8** (default-v4, `7c3ab997`). Spec fidelity scored 3, for unrecorded post-merge behaviour and
  unconfirmed amendments. Test quality scored 4, for O5, E9 and D11a.
- **Since round 3:**
  - A7-A10 recorded (`8ec0fceb`).
  - The O5, E9 and D11a fixes (`f6d70382`).
  - The owner confirmed every amendment (`a72438eb`, `082462c9`).
  - QE rounds 6-8 PASS, and security rounds 5-7 PASS WITH NOTES.
