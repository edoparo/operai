---
spec: 20261116
evaluated: 2026-12-21
rubric: default-v4
score: 76.8
verdict: FAIL
revision: "7c3ab9970c1bf81b5cc60c890fce2caa1a0b7c7e"
environment: "2.83.0/default-v4"
policy: evidence-v1
---
# Eval report: Letterhead service — one engine that lays out a whole document, for every tool

<!-- revision/environment/policy bind this verdict to what it judged (WF-024). -->

**Round 3 (official, rigor production), 2026-12-21.** Judged at `7c3ab997` (main, pushed).

**Rubric.** No `gates/configs/eval-rubric.yml` and no `.wellforge-gates/` in this repo. I used the plugin's bundled copy at
`~/.claude/plugins/cache/wellforge/wellforge/2.83.0/config/eval-rubric.yml`, `version: default-v4`. The 2.63.1 copy registered for
this project is not on disk. There is no `specs/20261116-letterhead-service/eval.md`, so there are no overrides.
- `pass_score` is 80.
- Floors: AC 4, spec 3, tests 3, code 3, design 3, ui_craft 2, trajectory 2.
- `design.md` exists, so **design_fidelity applies**.
- The feature's diff touches `.tsx` (letterheads-ui, crm-ui, operai-ui `PagePreview`), so **ui_craft applies**.
- The weight pool is therefore 125, and the total is normalised over it.

**What changed since QE round 5.** `git diff --stat 3b1d5ff6..HEAD` lists only `qe-report.md`, `security-report.md` and one
`.forge/runs` trace. QE round 5's results therefore stand for HEAD.

**What I verified myself at HEAD.** I used no dev database and touched nothing in production.
- `cargo test --locked -p letterhead-engine`: 414 unit + 26 corpus tests pass. That includes
  `conformance::ac_1_3_…independent_engine`, `golden::ac_1_4_…same_document`, the injection fuzz, and
  `conformance::the_text_rule_for_unprintable_characters_is_the_one_of_amendment_a6`.
- `cargo fmt --all --check` is clean.
- `gh run list --commit 7c3ab997`: letterhead-api run 50899957208 succeeded, but only the path filter ran. The heavy job last ran
  green at `cefbb886` (run 50839712718).
- The Linux failure that showed D11a was real: run 50825438531 at `7ceed859`.

| Dimension | Weight | Score (/5) | Floor | Weighted | Evidence |
|---|---|---|---|---|---|
| AC satisfaction | 35 | 4 | 4 | 28.0 | **All 79 ACs pass** in QE round 5 (qe-report.md:886-911), with no FAIL and nothing waiting.<br>**Deployed latency:** AC-1.9 and AC-1.10 are met on the T40 record (spike.md:118-135): preview p95 662 ms client / 324 ms server against 1 s, PDF p95 622 / 206 ms against 3 s, with server `ms=` log lines that agree.<br>**Region (AC-3.8):** `europe-west4-drams3a`, bucket in `ams` (spike.md:137-138).<br>**Sign-off (AC-10.1):** recorded by the owner (signoff/README.md:84-92).<br>**Previous gaps closed:** AC-10.14's two cases are served by the service, with an e2e that passes 9/9 (qe-report.md:827).<br>**Not 5, because evidence is thin in places:**<br>• AC-8.4 and AC-10.4 rest on a local proxy (spike.md:140-145, tasks.md:250-251). The owner accepted it, but spike.md itself says the deployed service is about 2x slower and that the 25-page case "could approach or pass" 2 s. The CRM switch is still off, so no deployed wizard behaviour has been observed (QE O6).<br>• AC-1.3 holds only in its A6 form, which is still "Not owner-approved" (spec.md:599-606).<br>• AC-1.9 and AC-1.10 come from one owner run that QE could not reproduce (qe-report.md:832). |
| Spec fidelity / no drift | 20 | **3** (was 4) | 3 | 12.0 | **(a) Behaviour added after the merge and never recorded in any spec.** It went to `main` in feat commits outside the spec workflow, and no spec, plan or design mentions it (`grep -w Inter\|gapMm\|titleSizePt` over `specs/` finds 0):<br>• `8e343d04` adds the Inter font. The closed list now has 15 files (`engine/src/layout/tests.rs:27`), and `engine/src/config/model.rs:9` documents AC-7.5 as "the suite's fonts, wellD's brand fonts and Inter". AC-7.5 itself lists only DM Sans, DM Mono, Syne, Ubuntu and Noto Serif (spec.md:332-337).<br>• `8e343d04`/`21b8d025` add a per-frame `gapMm` of 0-40 mm. This makes the frame gap configurable, while the ADR amendment calls changing it "a new layout" (ADR 20261116-a-letterhead-version-pins…:120).<br>• `6881e6b9`/`1e948ef9` add `look.title` at 8-36 pt. This option is not in AC-5.9's closed set (spec.md AC-5.9).<br>• `3fbc8719` adds `Paragraph.checkbox`. Only an ADR amendment records it, not the spec.<br>All four are default-preserving and keep the goldens byte-identical, so they are harmless. They are still drift between the contract and the code.<br>**(b) A month on, every orchestrator amendment is still marked "owner to confirm".** That covers A6 (spec.md:599), plan batches 2 and 3 (plan.md:536, :664), design amendments 1-8 (design.md:1007), the decisions on T46, T51 and T53, including T53's relaxed try-preview guard (design.md:313-319), and the 2026-11-17 ADR amendment. Meanwhile the owner acted on this spec (T40 amendment tasks.md:251, fix-round grants), so these were open to confirm.<br>**Why 3 and not lower:** everything in (b) is documented, and the implementation matches the spec's intent. That is "minor drift, documented or harmless". |
| Test quality | 20 | 4 (was 3) | 3 | 16.0 | **No mutation evidence:** `mutation.json` is absent, and QE marked mutation "ADVISORY - not run" (qe-report.md:830), even though letterheads-ui and crm-ui test on Vitest. This score rests on reading the tests and on QE's runs.<br>**Round 2's blockers are closed:**<br>• The T34 e2e, which asserted the pre-T53 behaviour, is fixed (T54). The letterheads e2e passes 22/22 and the wizard e2e 9/9 (qe-report.md:826-827).<br>• The heavy CI job ran green with the `*_REQUIRE_*` flags on (run 50839712718).<br>• T9's 1 pt control is asserted in-test, with a difference of 0.5721 % against the 0.5 % limit (qe-report.md:584).<br>**Strong points:**<br>• Conformance against an independent engine.<br>• A residue test with a planted marker and real `pg_dump` 17.<br>• The AC-10.6 failure matrix.<br>• Byte-identical second renders.<br>• Injection fuzz.<br>**Not 5:**<br>• **O5 is a latent flake.** `servicePdf()` builds a pdf-lib document twice and compares the bytes, and pdf-lib stamps a time to the second (`crm-api/src/offers/generation.letterhead.test.ts:59-67` vs `:236`, `:558`, `:647`). QE showed it failing once.<br>• **E9 is not hermetic.** `offerDrafts.preview.test.ts:705-740` fails on any machine whose `crm-api/.env` holds `SERVICE_CLIENT_ID`.<br>• **O1 and O4 are load and port races** in the Rust integration harness.<br>• **D11a narrowed its test** to "wait until the killed worker has exited" (`api/tests/pool.rs:1109-1116`, commit `8b468148`). The plan documents the race it now steps around: a job meeting a dying idle worker gets 503 `worker_failed` (plan.md:680), so nothing tests that path. |
| Code quality & conventions | 15 | 4 | 3 | 12.0 | **Clean and idiomatic:**<br>• `unsafe_code = "forbid"`.<br>• `fmt` (re-run) and `clippy -D warnings` (qe-report.md:812) are clean.<br>• Errors are RFC 7807 with closed codes.<br>• Workers are killable and run with a cleared environment.<br>• The fix rounds touched only lockfiles and tests: D7 brought serde_json 1.0.157 and url 2.5.9, D8 and D13 brought cross-spawn 7.1.2 and vite 8.3.8.<br>• `cargo audit` exits 0 with the CI ignores, and no critical remains in pnpm or bun (qe-report.md:806, :816, :819).<br>• The stale `out_of_scope` comment (N7) is gone (`crm-ui/src/lib/crmApi.ts:481`).<br>**Open low findings, unchanged since November** (security-report.md:25-49, :125-127):<br>• F1/N1/N6: one queue shared by previews and PDFs under `system:crm-api`.<br>• F5: no worker confinement.<br>• F6: service routes on the public listener, with no header-read timeout.<br>• F7: an orphaned upload when the insert fails.<br>• F9: actions and images pinned by tag.<br>• N3: the retire script trusts its own switch.<br>• D12: an aborted preview keeps its crm-api slot (`crm-api/src/offers/contentSchema.ts:67`).<br>Also, the `advisories` job was red for four weeks with no action (qe-report.md:514). |
| Design fidelity (UI) | 15 | 4 | 3 | 12.0 | **design.md is complete:** F1-F15, states S1-S10, an a11y plan, and a reuse map.<br>**QE round 5 walked the designed states** in 31 real-browser journeys: empty entity, read-only, versions, history, conflict, refused values, preview-pane states, F13 retries, not configured, and Try the wizard saved, never-saved and read-only. Unit axe checks are green (qe-report.md:828).<br>**Round-2 gaps that are now closed:**<br>• design.md:317 matches the built guard ("no entity scope", design.md:316-319).<br>• The F13 busy rule matches `useServicePreview.ts`.<br>**Not 5:**<br>• The four CRM states were designed after they were built, and none is confirmed (design.md:1007-1037).<br>• `template_format_mismatch` still offers a **Try again** that "cannot fix it", left as an open owner decision (design.md:283-288).<br>• The `gapMm`, document-title and Inter controls added on 2026-11-18 (`21b8d025`, `1e948ef9`) have no design entry. |
| UI craft | 10 | 4 | 2 | 8.0 | I ran `slop-check.py` per directory over the feature's UI paths:<br>• letterheads-ui/src: 24 files, 0 signs.<br>• crm-ui offerWizard: 26 files, 0 signs.<br>• crm-ui templateEditor: 5 files, 0 signs.<br>• crm-ui/src/pages: 11 files, 0 signs.<br>• operai-ui PagePreview: 1 sign.<br>The one sign this feature added is `[off-grid-spacing] max-w-[794px]` at `operai-ui/src/components/PagePreview/PagePreview.tsx:69` (from `4b6e43ed`). It is A4 width at 96 dpi, so it is deliberate, but it carries no `slop-ok` with a reason.<br>The shell signs (`AboutModal.tsx:41,82`, `Bell.tsx:80`, `ToastHost.tsx:228`) predate the feature (`6811d3cc`, `ad637606`, `7d710177`) and are not counted.<br>Copy is product-specific, and colours are token utilities. |
| Trajectory | 10 | 4 (was 2) | 2 | 8.0 | **Run traces exist for the whole December loop**, all `wellforge-run/v3`: `.forge/runs/2026-12-21T*-implement-20261116-letterhead-service.json`.<br>**The order is right:** QE round 3 FAIL and security, then fix round 3 (D7, then D8-D11), then QE round 4 FAIL (D13) and security, then T40 (owner) and fix round 4, then QE round 5 PASS and security.<br>**Process records:**<br>• The owner's grants past the fix cap are recorded (`fix_rounds.extensions`, rounds 3 and 4).<br>• Each fix trace says "verified in the main loop, not by QE; QE FAIL stands until a full QE run". Each fix was followed by an independent QE run on the final revision.<br>• T40's done-when changed by a named owner amendment (tasks.md:251), not by an agent.<br>**Round-2 items closed:** QE re-ran after T53/T54, and CI ran.<br>**Not 5:**<br>• **Fixes ran in the main loop**, with no dev-agent separation.<br>• **The traces were reconstructed by hand.** Start times are rounded (10:00:00Z, 11:30:00Z), and two traces overlap for the same round. The T40/round-4 trace says `started 17:05:00Z` and `finished 16:45:34Z`, and the start is also after the T40 commit it records (`753fa5dd`, 16:36Z).<br>• **Spec workflow bypassed:** the 2026-11-18 and 2026-12-04 changes to this feature's service (`8e343d04`, `6881e6b9`, `21b8d025`, `1e948ef9`, `3fbc8719`) went to `main` with no task in this spec and no QE of this spec until December. |
| **Total** | 125 | | | **96.0 / 125 = 76.8/100** | |

**Verdict: FAIL.** The total of 76.8 is below `pass_score` 80. Every dimension meets its floor. Spec fidelity (3/3) and AC
satisfaction (4/4) are exactly at their floors.

## Findings

- **Spec fidelity, 3. This decides the verdict.**
  - **Gap:** the code at HEAD does more than the spec says, and the spec has not been amended. This round found it; round 2
    predates it.
    - AC-7.5's font list lacks Inter, which the code ships and documents as part of AC-7.5 (`engine/src/config/model.rs:9`).
    - AC-5.9's closed look options lack `title`.
    - AC-5.2, the plan and the ADR say nothing of a configurable `gapMm`.
    - The content model's `Paragraph.checkbox` is recorded only in an ADR.
  - **Also open:** the long list of orchestrator amendments is still unconfirmed (A6, plan batches 2 and 3, design 1-8,
    T46/T51/T53, ADR 2026-11-17).
  - **To reach 4:**
    - The PO records a spec amendment for Inter (AC-7.5), `look.title` (AC-5.9), `gapMm` (AC-5.2) and `Paragraph.checkbox`, with the
      matching plan and design entries.
    - The owner confirms, or rejects, the "owner to confirm" amendments.
  - **Effect:** this alone gives 100/125 = **80.0**, exactly on the line.
- **AC satisfaction, 4.**
  - **To reach 5:**
    - Time the wizard preview (AC-10.4) on the deployed stack once the CRM switch is on, including the 25-page case (QE O6).
      spike.md:143-145 itself flags that it may pass 2 s.
    - Have the owner confirm A6 for AC-1.3.
- **Test quality, 4.**
  - **To reach 5:**
    - Fix O5: build the expected PDF once, or set pdf-lib's dates.
    - Make E9 hermetic: run the child with an explicit environment.
    - Add a test for the dying-idle-worker path (503 `worker_failed`), which D11a's fix now steps around.
    - Run Stryker on letterheads-ui's form and preview logic and on crm-ui's `useServicePreview`, and cargo-mutants on
      `engine/src/config`, and commit `mutation.json`.
- **Code quality, 4.** The low findings are unchanged since November: F1/N1/N6, F5, F6, F7, F9, N3 and D12. Close at least N1
  (reserve a queue place for PDFs) and D12 before the CRM switch is on for the whole sales team.
- **Design fidelity, 4.** Decide `template_format_mismatch`: give it its own notice with no retry. Add design entries for the
  2026-11-18 configurator controls, and get the amendments confirmed.
- **UI craft, 4.** Add `slop-ok: A4 width at 96 dpi` to `PagePreview.tsx:69`, or use a token.
- **Trajectory, 4.** Make future traces live rather than reconstructed, and fix the inverted timestamps in
  `2026-12-21T17-05-00Z-…json`. Route changes to a spec'd service through that spec, or a new one.

QE round 5's AC-7 row cites "13 pinned fonts". The test now asserts 15 (`engine/src/layout/tests.rs:27`). That row was carried
forward without being re-derived.

I did not credit self-descriptions in commits or code comments. I did not take the "verified in the main loop" notes as
evidence; QE's independent runs are the evidence.

## Recommended next step

FAIL. Do not move the spec to `done`, and leave T36 open.

The gap is in the documents, not in the behaviour. The fix is:
1. A PO spec amendment, with plan and design sync, for Inter, `look.title`, `gapMm` and `Paragraph.checkbox`.
2. The owner confirms, or rejects, the "owner to confirm" amendments.

That gives 80.0 with no margin. For margin, also close O5 and E9 and add mutation evidence (test quality to 5, 84.0).

Then re-run `/wellforge:eval 20261116-letterhead-service`. No code change is needed for the verdict. Under evidence-v1 the feature's own spec text is an input, though, so check
with forge-state whether QE's round-5 verdict must be refreshed after the amendment.

## Previous rounds

- **Round 1, 2026-11-17, FAIL 64.3.** It used rubric default-v2. AC-10.14 was unmet in two cases, below the floor. There was no run
  trace.
- **Round 2, 2026-11-17, FAIL 73.0.** It used default-v2, at `d7233048`. AC-10.14 was resolved by T53. Test quality was 3 because the
  T34 e2e was red after T53 and CI had never run. Trajectory was 2 because QE was skipped after T53.
- **Since round 2:**
  - T54 fixed the e2e.
  - QE rounds 3, 4 and 5 ran, and CI ran.
  - The owner completed T40 and T35.
- **Still open from round 2:** the unconfirmed amendments, the absence of mutation evidence, and the open low security items.
