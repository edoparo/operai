---
spec: 20261116
stage: qe
date: 2026-12-22
revision: 082462c9a08b091461f20659577df6105f673be9
scope: full
branch: main (rounds 3, 4, 5, 6, 7 and 8); lh/qe (round 1, at b6d2a66c), lh/qe2 (round 2, at af331fbb)
verdict: PASS (round 8, 2026-12-22, scope full, at 082462c9: code identical to a72438eb, O10 closed, every production gate re-run green, 79 of 79 ACs pass; supersedes) (round 7, 2026-12-22, scope full, at a72438eb: code identical to e50f1ec7, owner-confirmed amendments match the code, every production gate re-run green, 79 of 79 ACs pass; supersedes) (round 6, 2026-12-22, scope full, at e50f1ec7: A7-A10 verified against the code, O5 and E9 closed, D11a gap closed, every production gate green, 79 of 79 ACs pass; supersedes round 5 PASS, round 4 FAIL, round 3 FAIL, round 2 PASS and round 1 FAIL)
---

# QE report: Letterhead service

> Round 1 (sections up to 9) is kept as written: its verdict was FAIL on D1. **Round 2 at the end of this file (`## Round 2
> (2026-11-17)`) supersedes that verdict: PASS**, with the parts that belong to the owner (T35, T40) still pending.

Every number below comes from a command run in this worktree on 2026-11-17, against my own databases
(`letterhead_lh_qe`, `letterhead_svc_lh_qe`, `letterhead_e2e_lh_qe`, `letterhead_e2e2_lh_qe`, `auth_lh_qe`, `crm_lh_qe`,
`activities_lh_qe`), my own buckets (`lh-qe`, `lh-qe-test`, `lh-qe-crm`) and my own containers and ports (3101, 18391-18395,
18484, 18487, 18541, 5473, 55xx). No compose up/down, no database dropped. The worktree was at `d3f46ab8` when I started; the
feature branch moved to `b6d2a66c` (T34 e2e, T50) meanwhile, so I fast-forwarded and re-ran everything T34/T50 touched
(crm-api, crm-ui, shell, the contract test). letterhead-api sources are identical between the two commits (only `perf/` differs).

## Verdict: FAIL

One design requirement is not met (D1, medium): the wizard answers crm-api's new per-person cap (429 `preview_busy`) with the
generic "The preview could not be updated" notice and never retries, although design F13 says a busy answer is retried once
after its `Retry-After`. All 79 ACs have an executed check; none of them FAILs on its letter. AC-1.9, AC-1.10, the deployed
parts of AC-3.8, AC-8.4 and AC-10.4, and the real-offer sign-off of AC-10.1 are pending the owner (T40, T35).

| Check | Threshold | Actual | Result |
|---|---|---|---|
| AC coverage | 79/79 with an executed check | 79/79 (section 7); 6 with a part pending owner | ✓ |
| AC run results | no failing AC | 0 FAIL; 75 PASS; 4 PASS with a part pending owner (3.8, 8.4, 10.1, 10.4); 2 pending owner (1.9, 1.10) | ✓ |
| Design.md: states, a11y, reuse | all designed states present | F13 "one automatic retry for busy" missing for the 429 path (D1); all other states, a11y and the reuse inventory seen | ✗ |
| letterhead-api fmt | clean | clean | ✓ |
| letterhead-api clippy -D warnings | 0 | 0 warnings (workspace, all targets, `--locked`) | ✓ |
| letterhead-api `cargo test --workspace --locked` (DB + S3 required) | all green | 611 passed, 0 failed, 1 ignored (a manual-script fixture); macOS | ✓ |
| Same, Linux container (rust:1.100.0-bookworm) | all green | 609 passed; 2 residue tests fail for an environment reason (E3) | ✓ (see E3) |
| Conformance with pdfium 8125, `LETTERHEAD_REQUIRE_PDFIUM=1` | pixel diff <= 0.5 %, text equal, 1 pt control fails | max 0.3396 % (limit 0.5), smallest control difference 0.5721 %; 10 fixtures; 2 tests pass | ✓ |
| Worst-case tests, release, Linux container `--memory=5000000000` | green | `pool` 38/38 and `render` 31/31 passed; the 300+ page table gives 422 `too_many_pages` in 22.0 s, the low-cap run is killed in 3.2 s | ✓ |
| Residue test (real `pg_dump` 17, `LETTERHEAD_RESIDUE_REQUIRE_PG_DUMP=1`) | green | 4 passed, 0 failed; 7 temp files scanned, 0 unreadable | ✓ |
| crm-api `bun test` | green | 2109 pass, 2 skip (the contract file when no URL), 0 fail (after one load-induced failure, E4) | ✓ |
| crm-api `tsc --noEmit`; shared-copies | clean | clean; 33 groups in sync, 28 tests pass | ✓ |
| Contract test against my letterhead-api container | green | 6 pass, 0 fail, 510 expects (`LETTERHEAD_REQUIRE_CONTRACT=1`), run at both commits | ✓ |
| auth `bun test`, tsc | green | 922 pass, 0 fail; tsc clean | ✓ |
| operai-ui test / typecheck / lint / storybook build | green | 245 pass; all rc 0 | ✓ |
| letterheads-ui test / `tsc -b` / lint / build | green | 517 pass (one flaky run in 4, D2); others rc 0 | ✓ |
| crm-ui test / `tsc -b` / lint / build | green | 1607 pass (80 files); others rc 0 | ✓ |
| shell test / `tsc -b` / lint / build | green | 639 pass (42 files); others rc 0 | ✓ |
| `check-react-skew.mjs` | one version | OK, 11 frontends on react 19.2.7 | ✓ |
| `check-changeset.test.mjs` | green | 7 pass | ✓ |
| `bun test tools/env-doctor/` | green | 232 pass, 1 fail: notify-api PUSH_ENABLED, the same test fails the same way on main (932de77a) | ✓ (pre-existing) |
| T26 configurator e2e on an image built from this worktree | green | 19 passed (1.9 min), CORS credentials fix included | ✓ |
| T34 CRM service e2e (run here as a supplement) | green | 8 passed (1.6 min); the "no letterhead" journey ran (fresh service DB) | ✓ |
| Rapid typing with the per-person cap (exploratory) | previous pages kept, quiet recovery | pages kept, but a failure notice and no retry (D1) | ✗ |
| Local performance, 10 pages, 2 CPU / 5 GB container | preview p95 < 1 s; PDF p95 < 3 s | preview p95 165 ms, PDF p95 89 ms (50 runs each) | ✓ (supporting only) |
| Secret scan of `932de77a...HEAD` | 0 real secrets | 0 (section 6) | ✓ |
| Critical CVE check | 0 critical | 0 critical in npm and bun trees and in Cargo.lock (section 6) | ✓ |
| Deployed measurements AC-1.9/1.10, 8.4/10.4 p95, region check | owner's step | not run | pending owner (T40) |
| Sign-off of three real offers (T35) | owner approval | not given yet | pending owner (T35) |

## Defects

**D1 (medium, dev for the fix, architect for the cap value). The wizard shows a failure notice and does not retry when crm-api
answers 429 `preview_busy`.**

- Where: `crm-ui/src/components/offerWizard/useServicePreview.ts:83-87` (`askingAgain` retries only `status === 503`); the 429 comes
  from `crm-api/src/offers/contentSchema.ts:60` (cap of 2 in flight per person, `Retry-After: 1`, T49).
- Design: `design.md` F13 says "One automatic retry after the service's `Retry-After` for `busy`." The 503 busy path does that and
  is tested (`useServicePreview.test.tsx:171`); the 429 path was added by T49 after T34's design and has no test and no handling.
- Repro 1, unit level (a throwaway test in crm-ui, deleted): `ask` resolves, then rejects with `ApiError{status 429, code preview_busy,
  retryAfterSeconds 1}`, then would resolve. Result after 1.1 s and after 20 s: `{calls: 2, state: "failed", notice: {kind:"failed"},
  pages: ["kept"]}`. The same script with 503 + `Retry-After: 1` gives `{calls: 3, state: "ready", notice: null, pages: ["fresh"]}`.
- Repro 2, real stack (shell + crm-ui + crm-api with the switch on + auth + letterhead-api container; a 160-paragraph template of
  about 20 pages; one seller typing into "Project subject"; the spec was a throwaway in `shell/e2e/`, deleted). The cause is that
  a request the browser aborts still holds its slot in crm-api (documented at `contentSchema.ts` near the `finally`), so with
  the 250 ms debounce a typist needs about ceil(render time / 250 ms) slots:

  | Service CPU limit | Preview time at crm-api | Typing | Result |
  |---|---|---|---|
  | none | p50 281 ms, max 315 ms (62 requests) | 40, 280, 350, 700 ms per character | 0 of 62 got 429; no notice |
  | 0.7 CPU | p50 396 ms, max 700 ms (44 requests) | 280 ms per character | 3 of 44 got 429; the notice appeared during typing; the next keystroke recovered, final preview current |
  | 0.25 CPU | p50 2.75 s, max 3.37 s (62 requests) | 280 and 350 ms per character | 38 of 62 got 429; after typing stopped the pane stayed `failed` for the 6 s I waited and the last typed text was not in the pages until "Try again" |

- AC reading, answering the question asked: this is not a violation of AC-10.7 as written (a notice, the last pages stay, nothing
  blocks typing or saving, no dialog: all seen). It does not break AC-10.4's timing at normal render speed (the 0.25 CPU case is
  already past the AC's own 2 s). It is a defect against design F13 and against the intent of both ACs: the person sees "The preview
  could not be updated" while typing at an ordinary pace, for a condition the app imposed on itself and that clears in one second.
  I would not ship it as is; if the owner accepts it, it should be accepted explicitly.
- Underlying inconsistency for the architect: AC-10.4 allows a preview to take up to 2 s (p95); with a cap of 2 slots and a
  250 ms debounce the wizard stays quiet only while a preview takes under about 500 ms. Either the cap or the slot accounting
  (release a slot when the browser aborts, and cancel the service call) has to change, or the wizard has to treat 429 as busy.
- Suggested fix: `askingAgain` also returns a `LatestResultBusyError` for `429` + `preview_busy` (Retry-After 1 s), with a test
  next to the 503 one; and crm-api releases the slot of an aborted request (pass `c.req.raw.signal` to the service call).

**D2 (low, dev). A letterheads-ui test races the preview request.** `letterheads-ui/src/pages/ConfiguratorPage.test.tsx:112-118`
asserts the three URLs fetched right after the form appears, without waiting for the preview call, so it fails when the machine is
busy. Seen once in 4 full runs, the failing one while 6 other jobs ran in parallel (`expected [2 urls] to deeply equal [3 urls]`, the missing one is
`/v1/letterheads/welld_it/preview`); the other 3 full runs passed. Fix: `await waitFor` the third call.

**D3 (low, dev/devops). Changesets cover 2 of the 9 changed packages.** `.changeset/` holds only `letterhead-api-scaffold.md` and
`letterheads-ui-scaffold.md`; the diff also changes crm-api, crm-ui, auth, shell, operai-ui, activities-api and meetings-api
(the last two by one line in `problem.ts`). `scripts/check-changeset.mjs --base=932de77a --head=HEAD` exits OK because it asks
for any changeset, not one per package. Their CHANGELOGs and versions will not move at the release.

**D4 (low, devops). No advisory scan covers the Rust tree** (security-review F8, still open). I looked the 507 locked crates up
on OSV (network, not offline): no critical. Two advisories of high availability impact: RUSTSEC-2026-0194 and RUSTSEC-2026-0195
(quick-xml 0.38.4, CVSS 3.1 `AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:H`), reached only through typst-library, hayagriva and citationberg
(bibliography parsing, which the service never feeds); plus unmaintained notices for yaml-rust, paste, unsafe-libyaml, bincode,
ttf-parser, rustybuzz and a libsqlite3-sys advisory (`RUSTSEC-2026-0459`, no use of sqlite found in the service's own tree:
`cargo tree -i libsqlite3-sys` prints nothing). A scan step in `.github/workflows/letterhead-api.yml` would have shown these.

**D5 (info, pre-existing). `crm-api/src/entity-profiles/letterheadUse.test.ts` "holds at most LETTERHEAD_MEMO_LIMIT keys" takes
4.7 s alone against a 5 s limit.** It timed out once in the first full crm-api run while a Rust build ran beside it, then passed in
two later full runs (and alone). The file is unchanged from main (932de77a); not caused by this feature.

**D6 (info). One shell vitest run failed (1 file) and I did not capture which test.** The 5 other full runs after the installs of E1 passed 639/639. Unattributed; no evidence it is the feature.

**Observation (not an AC).** `POST /v1/render/pdf` ignores `Content-Type`: `text/plain` with a JSON body is read as JSON (the probe
got 422 `unsupported_content_version` for `{}`, not 415). Harmless; mentioned for the contract.

## Environment faults (not defects)

- **E1** `shell` test `remoteVersionExposes.integration` failed on the first runs: it builds every remote and `estimai-ui` (and
  others) had no `node_modules` in the fresh worktree. Fixed by `pnpm install --frozen-lockfile` in each app; then 42/42 files green.
- **E2** Linux container, first attempts: `include_str!("../../../../docs/fixtures/entity-scope.json")` not found because I
  mounted only `letterhead-api/` (fixed by mounting the repo); then the linker was killed (signal 9) by the Docker VM's 7.65 GiB
  (fixed with `CARGO_BUILD_JOBS=2`). Nothing to do with the code.
- **E3** Linux container: `residue_nothing_of_a_document_is_kept_anywhere` and `residue_no_exporter_is_configured_and_none_is_contacted`
  fail with "LETTERHEAD_S3_ENDPOINT host host.docker.internal does not match ... (127.0.0.1, localhost)": the test starts the
  service with its own loopback allowlist while my MinIO is reached as `host.docker.internal`. The residue test passes on the host
  (macOS, 4/4, with real `pg_dump` 17 through `docker exec`). Checked on the integrated tree: the guard working as designed.
  Not covered here: the Linux-only "write-denied" mode of the residue test (CI runs it on ubuntu).
- **E4** crm-api first full run: one failure (D5's test) and the "Unhandled error between tests" that follows from it, while
  `cargo test` was using the CPUs. The rerun was 2106 pass / 0 fail.
- **E5** `bun run db:release` in `auth` needs the generated Prisma client and the service env; I ran `db:generate` and set the
  env of `auth/src/lib/env.ts`. The `ENABLE_TEST_AUTH` server ran with placeholder OAuth values (never used).

## 1. Rust service (letterhead-api)

- `cargo fmt --all --check`: rc 0. `cargo clippy --workspace --all-targets --locked -- -D warnings`: rc 0.
- `cargo test --workspace --locked -- --skip conformance::` with `LETTERHEAD_REQUIRE_DB_TESTS=1` and the S3 variables:
  api unit 142, `preview` 17, `read` 15, `render` 31, `render_migrate` 5, `residue` 4 (+1 ignored), `write` 23, engine unit 350,
  corpus 24 (golden, layout pinning, injection property and fuzz). 611 passed, 0 failed.
- Conformance table (limit 0.5 %): breaks 0.3395, clusters-stretches 0.2768, every-block 0.1556, glyphs 0.1329, inject 0.1890,
  offer-en 0.3394, offer-it-background 0.2155, offer-it-novariants 0.2428, offer-it 0.3396, one-page 0.1306. The 1 pt controls
  (down, right) differ by 0.5721 % to 3.2589 % wherever they apply, so the control would fail the check as required.
  Margin 0.1604 points: worth watching, not a failure.
- Live probes on a container built from this worktree (service token from `auth`): no credential 401 `unauthorized`; bad JSON
  422 `malformed_json`; unknown entity 422 `unknown_entity`; `contentVersion` 2 422 `unsupported_content_version`; GET on a render
  route 405; a service token on a person route 401; `?pages=abc` 422 `invalid_pages`; a valid PDF 200 with
  `cache-control: no-store`, `letterhead-version`, `page-count`, `unprintable-characters`, `missing-placeholders` headers.

## 2. Rapid typing (item 6)

See D1. In short: the wizard shows the failure notice (`state: failed`, "The preview could not be updated. The pages shown are from
your last successful preview.", with "Try again"), keeps the previous pages, never retries by itself, and recovers on the next
edit. T34's own spec passes because it stops the service, which is a 503, not a 429.

## 3. Design.md checks (UI)

- Screens and states walked by the e2e runs: empty entity (S2), read-only (S5), version view (S6), history (S8), conflict, refused
  values, the preview pane (S7/S9) in loading, updating, failed-first, failed-with-pages and not-configured states, Settings
  without the upload card (S10), "Try the wizard" (F15): all present (letterheads e2e 19/19; T34 e2e 8/8).
- Accessibility: labelled controls and keyboard-only flow (AC-8.3 e2e), axe checks in letterheads-ui, polite non-modal notices,
  page text as the figure's text alternative (AC-10.5): present.
- Component reuse: the 13 NEW components of the inventory exist (`PagePreview`, `ZoneEditor`, `AssetField`, `ColourInput`,
  `CheckboxField`, `ErrorSummary`, `HistoryPanel`, `TextsHelp`, `LetterheadsShell`, `ServicePreview`, `useServicePreview`,
  `LetterheadNotice`, `useLatestResult`). Not in the inventory, all compositions of listed parts: `PreviewPane`, `SaveBar`,
  `VariantCard`, `LoadState`, `PermissionDenied`. No library component duplicated.
- F13 busy retry for the 429 path: missing (D1).

## 4. Tasks that can be ticked on this evidence

T26 (19/19 e2e passed here against an image of this tree) and T34's e2e (8/8 passed here). T35, T40 and T36 are the owner's
or the closing stage's.

## 5. Owner-pending items

AC-1.9 and AC-1.10 on the deployed service (local figures above are supporting only), the deployed-stack p95 of AC-8.4 and AC-10.4
(`letterhead-api/perf/preview-edits.ts`), the region of the deployed service (`.railway/railway.ts` declares the bucket in `ams`;
the service's own region was not checked on Railway), and T35's sign-off of the three real offers (AC-10.1).

## 6. Security floor

- Secret scan of `git diff 932de77a...HEAD` (126 188 diff lines, 343 files added, 75 modified). gitleaks, trufflehog and
  osv-scanner are not installed, so I used my own pattern scan: AWS keys, PEM blocks, GitHub/Slack/Stripe/Google tokens, JWTs,
  URLs with credentials, `password|secret|token|key = "..."` assignments and 64-hex strings. Hits are all test fixtures and checksums:
  `db-pass-7f3a` and `caller-secret` / `crm-secret` (tests that assert secrets are never echoed), `SECRET-SERVICE-TOKEN`
  (a script test), 534 SHA-256 values (Cargo.lock, font and pdfium pins, golden locks, sign-off hashes). No added file has a
  key, certificate, dump or `.env` extension (the `*.env.example` and `tools/env-doctor/templates/production/*.env` files hold only
  Railway references `${{...}}`, 1Password references `${OP:...}`, public hosts and `minioadmin` local defaults).
  The e-mail addresses in added lines are placeholders (`example.*`, `welld.example`, `.invalid`), `info@welld.it`, `info@welld.ch` and `consultant@welld.ch` (letterhead and profile fixtures), and `@operai.test` e2e users.
- Dependencies: `pnpm audit --audit-level=critical`: letterheads-ui 0; crm-ui 1 moderate; operai-ui 2 moderate; shell 26
  (1 low, 8 moderate, 17 high), none critical. `bun audit`: crm-api and auth have high advisories (deepmerge-ts, mysql2, fast-uri)
  and no critical; none comes from a package this feature added (`package.json` changes: new letterheads-ui, a shim, one line in
  operai-ui). Cargo.lock via OSV: see D4. These checks needed the network; there is no offline database on this machine.
- Recommended: an `owasp-reviewer` pass limited to what changed after the review: T48 (fit check in the pool, reserved PDF slot,
  SVG `<style>`, https auth URLs, CORS with credentials) and T49 (per-person cap, retirement script). Their tests pass here and
  the browser contract e2e shows the shell origin allowed with credentials and no other, but they were not re-reviewed.

## 7. AC coverage (79 ACs)

Suites that ran here and that the rows cite: **RU** engine unit (350), **RA** api unit (142), **RI** api integration (render 31,
preview 17, read 15, write 23, render_migrate 5, residue 4), **RG** golden corpus (24), **RC** conformance (2), **RW** worst-case
on Linux (69), **BI** crm-api (2109), **CT** contract (6/510), **AU** auth (922), **UI** operai-ui 245, letterheads-ui 517,
crm-ui 1607, shell 639, **EL** letterheads e2e (19), **EC** T34 e2e (8), **PL** local perf. Test choice per AC is plan § Test
strategy (and its additions); every cited level ran green here unless stated. PEND = pending owner.

| AC | Result | Proof that ran here |
|---|---|---|
| 1.1 | PASS | RI render (PDF of the test caller), RC, CT |
| 1.2 | PASS | RI render and preview (893x1263, `pages=`), EC |
| 1.3 | PASS | RC max 0.3396 %, control; CT page text equality |
| 1.4 | PASS | RG second render identical, RU, CT repeat |
| 1.5 | PASS | RG every-block |
| 1.6 | PASS | RG breaks, RU rules |
| 1.7 | PASS | RU, RI `unknown_style` |
| 1.8 | PASS | RU, RG layout pinning |
| 1.9 | PEND | deployed p95 not measured; PL 165 ms locally |
| 1.10 | PEND | deployed p95 not measured; PL 89 ms locally |
| 2.1 | PASS | RG injection property and fuzz |
| 2.2 | PASS | RU world log, RI pool and worker tests (no network, no file) |
| 2.3 | PASS | RU, RI image `url`/`path` refusal |
| 2.4 | PASS | RG |
| 3.1 | PASS | RI six 401 cases byte-identical |
| 3.2 | PASS | RI log test |
| 3.3 | PASS | RI refusals (413, 422, 301 pages), RW |
| 3.4 | PASS | RI/pool: looping render 504, worker gone, next served |
| 3.5 | PASS | RI/pool: 429 `busy`, caller B served, reserved PDF slot, RW |
| 3.6 | PASS | RI 20 of 25 problems, no echo |
| 3.7 | PASS | residue 4/4 with real `pg_dump` 17; Linux write-denied variant not run (E3) |
| 3.8 | PASS, PEND (deployed region) | `no-store` seen live, RI residency guard tests, `.railway/railway.ts` bucket `ams` |
| 4.1 | PASS | RI write, UI save, EL |
| 4.2 | PASS | RI restore, EL versions |
| 4.3 | PASS | RI router table, trigger refusals on real Postgres |
| 4.4 | PASS | RI read and render versions |
| 4.5 | PASS | RG layout pinning (dummy layout 2) |
| 4.6 | PASS | RI/render_migrate triggers, TRUNCATE refused |
| 4.7 | PASS | RI change rows, UPDATE/DELETE refused |
| 4.8 | PASS | RI `version_conflict`, UI conflict, EL |
| 4.9 | PASS | RI `unknown_entity` on every route |
| 5.1 | PASS | RU bounds, RG, RI write |
| 5.2 | PASS | RU bounds (4 lines, look, valign) |
| 5.3 | PASS | RI/RU `footer_overflow` |
| 5.4 | PASS | RG first-page variant |
| 5.5 | PASS | RG last-page variant |
| 5.6 | PASS | RU, RG rule |
| 5.7 | PASS | RG "Pagina {page} di {pages}" |
| 5.8 | PASS | RG it/en, RI missing language 422, save refusal |
| 5.9 | PASS | RU, RG look options |
| 6.1 | PASS | RU, RI catalog |
| 6.2 | PASS | RU escapes |
| 6.3 | PASS | RI no entityData, residue |
| 6.4 | PASS | RU `missingPlaceholders` |
| 6.5 | PASS | RU address join |
| 6.6 | PASS | RU segments, `unbalanced_bracket` |
| 7.1 | PASS | RU sniffing, RI upload |
| 7.2 | PASS | RU SVG corpus, RI, `<style>` refusal (T48) |
| 7.3 | PASS | RU size and decoded-size limits |
| 7.4 | PASS | RG logos, RI bucket |
| 7.5 | PASS | RU 13 pinned fonts, coverage string |
| 7.6 | PASS | RU, RC glyph rule (A6) |
| 7.7 | PASS | RG background |
| 8.1 | PASS | AU, UI router, EL access |
| 8.2 | PASS | RI 403 and `out_of_scope`, EL access |
| 8.3 | PASS | UI (axe, summary), EL keyboard flow |
| 8.4 | PASS, PEND (deployed 2 s p95) | EL preview follows an edit without save; `preview-edits.ts` not run |
| 8.5 | PASS | RI no outbound call, UI "(SAMPLE)", EL |
| 8.6 | PASS | operai-ui PagePreview and useLatestResult tests, letterheads-ui PreviewPane tests |
| 8.7 | PASS | UI history, EL versions |
| 8.8 | PASS | UI guard and key parity, EL |
| 8.9 | PASS | AU seed, EL access |
| 9.1 | PASS | RI expense table, PDF and preview, `welld_ch` |
| 9.2 | PASS | RU schema-name test |
| 9.3 | PASS | RI "service names no caller in its code" |
| 10.1 | PASS, PEND (T35 sign-off) | BI, CT, EC |
| 10.2 | PASS | BI, CT (letterhead v1 read back) |
| 10.3 | PASS | CT (6 offers, 2 more edits, texts equal), EC |
| 10.4 | PASS, PEND (deployed 2 s p95); see D1 | BI, UI, EC (previous pages kept, never blank, missing field drawn) |
| 10.5 | PASS | UI, EC |
| 10.6 | PASS | BI, UI, EC (service stopped on Generate: nothing created) |
| 10.7 | PASS on its letter; see D1 | BI, UI, EC (503 path); 429 path shows the notice |
| 10.8 | PASS | BI, UI, EC (link only for holders of access) |
| 10.9 | PASS | BI, CT (pre-switch bytes and snapshot identical) |
| 10.10 | PASS | BI, CT |
| 10.11 | PASS | BI 410, UI Settings |
| 10.12 | PASS | BI script tests (switch check, retirement), env-doctor |
| 10.13 | PASS | crm-ui and shell parity tests |
| 10.14 | PASS | BI, UI, EC "Try the wizard" |

## 8. What I changed

Nothing in product code. No test was added: the throwaway hook test and the throwaway Playwright probe for D1 were deleted
(`git status` is clean apart from this file). The built image `letterhead-api:lh-qe` is left for reproduction; my containers and
servers are stopped. The probe's logs are under the session scratchpad, not committed.

## 9. Recommendation

Fix D1 (crm-ui `askingAgain` plus a test, and crm-api releasing the slot of an aborted request), decide the cap against the
2 s preview allowance (architect), then re-run `useServicePreview.test.tsx` and T34's spec. D2 to D4 can go in the same round.
Run the T40 measurements and the T35 sign-off, then `/wellforge:done`.

## Round 2 (2026-11-17)

Worktree `lh/qe2` at `af331fbb` ("tick T52"), the feature HEAD. Fixes under test: T51 (`e0c6c593`, the wizard waits out
429 `preview_busy`; ConfiguratorPage test race), T52 (`929d97d6`, a changeset per package; the `advisories` job), T50
(`678500f6`, the over-long section) and T34 (`ebad4e9d`, e2e), which landed during round 1, plus the OWASP delta review
appended to `security-review.md`. Everything below ran in this worktree after a fresh `pnpm install --frozen-lockfile` /
`bun install --frozen-lockfile` in every app, against my own containers, databases and ports (letterhead-api image
`letterhead-api:lh-qe2` built from this tree; services on 3101, 18484, 18487, 18541, 18542, 18089, 18240; frontends on
5473 and 5575-5584; databases `letterhead_svc_lh_qe`, `letterhead_e2e2_lh_qe`, `letterhead_e2e3_lh_qe`, `crm_lh_qe`,
`crm_lh_qe2_unit`, `auth_lh_qe`, `auth_lh_qe2_unit`, `activities_lh_qe`). No database was dropped (three were created),
no compose up/down. `git status` is clean apart from this file; the throwaway probes (two Playwright specs) were deleted
(copies are in the session scratchpad, not committed). My containers and servers are stopped.

### Verdict: PASS

All six round-1 defects are closed or were never defects of the feature (D5, D6 info). No new defect. AC-1.9, AC-1.10, the
deployed parts of AC-3.8, AC-8.4 and AC-10.4 and the real-offer sign-off of AC-10.1 stay **pending owner** (T40, T35);
the PASS is for everything that can be verified before them.

### Defect status

| Id | Round 1 | Round 2 | Evidence (this section's numbers) |
|---|---|---|---|
| D1 (medium) 429 `preview_busy`: failure notice, no retry | open | **CLOSED** | real stack at 0.7 and 0.25 CPU: no notice at any time, pane `ready` with the latest text; persistent busy: notice after the 4th attempt (see 1) |
| D2 (low) ConfiguratorPage test races the preview call | open | **CLOSED** | `pnpm -C letterheads-ui test`: 517/517 three times in a row, plus twice more with 14 busy loops on a 24-core machine (see 2) |
| D3 (low) changesets cover 2 of 9 packages | open | **CLOSED** | 9 of 9 changed packages have an added changeset; `changeset status --since=932de77a` lists all nine (see 3) |
| D4 (low) no Rust advisory scan in CI | open | **CLOSED** | the `advisories` job's commands run locally: rc 0 with the three documented ignores, rc 1 without them; the two reachability guards pass (see 3) |
| D5 (info) `letterheadUse.test.ts` 4.7 s against a 5 s limit | open (pre-existing) | no action | crm-api full run 2109 pass / 0 fail in 42 s on an idle machine; the file is still unchanged from main |
| D6 (info) one unattributed shell vitest failure | open | no action | shell 639/639 on the full run of round 2 (the `remoteVersionExposes` integration included); no evidence it was the feature |

### 1. D1 on the real stack

Stack: shell and the ten frontends built from this tree and served (`vite preview`), `auth` (ENABLE_TEST_AUTH), activities-api,
crm-api with `LETTERHEAD_SERVICE_ENABLED=true` calling the letterhead-api container directly (`--cpus` set per run), a
160-paragraph Italian template (17 pages), the admin typing a 30-character subject into "Project subject" with the 250 ms
debounce, Playwright driving Chromium. The probe records every preview request (status, time, aborted), whether the failure
notice (`crm-wizard-service-preview-failed`) is ever added to the DOM (a MutationObserver), and, after typing, the pane's
`data-state` and whether a page's text holds the whole typed string.

| Service CPU | Typing | Previews answered (200 / 429) | Browser-aborted | Notice ever shown | End state | Latest text on pages | Time from last key to ready |
|---|---|---|---|---|---|---|---|
| none (smoke) | 300 ms/char | 2 / 0 | 29 | no | ready | yes | 0.5 s |
| 0.7 | 280 ms/char | 2 / 8 | 21 | no | ready | yes | 0.8 s |
| 0.7 | 280 ms/char | 2 / 9 | 21 | no | ready | yes | 1.6 s |
| 0.7 | 350 ms/char | 2 / 3 | 26 | no | ready | yes | 0.8 s |
| 0.25 | 280 ms/char | 2 / 25 | 6 | no | ready | yes | 5.0 s |
| 0.25 | 350 ms/char | 2 / 23 | 7 | no | ready | yes | 4.2 s |
| 0.25 | 280 ms/char | 2 / 25 | 6 | no | ready | yes | 5.8 s |

(The 200s are the first load and the final preview; at 0.25 CPU a preview takes 3.0 to 3.7 s.) Round 1, same rig: 0.7 CPU
showed the notice during typing; 0.25 CPU stayed `failed` for the 6 s I waited with the typed text missing. Now 429 is absorbed
quietly (up to 25 of 27 asks at 0.25 CPU, which is a lot of retrying but invisible), and the pane recovers by itself.

**Persistent busy.** The probe held both of the person's two slots for 14 s from the test (two loops calling the same preview
route as the same user, on the 0.25 CPU container), then typed "Portale". Timeline in ms from page load: typing ended at
4164; preview asks at 4377, 5386, 6406 and 7417, each answered 429 in 0 to 12 ms (about 1 s apart, the `Retry-After`); the notice
was added to the DOM 3255 ms after the end of typing, which is 7419 ms: **immediately after the 4th attempt and not before**.
The pane ends `failed` with the last pages kept, as designed (`Try again` or the next edit starts a fresh budget; the reset is
in the hook and in its test, I did not drive "Try again" in the browser). The T51 hook tests that back this (five, in
`useServicePreview.test.tsx`) pass in the crm-ui run below.

Observation, not a defect: crm-api still holds a person's slot for a request the browser aborted until the service answers
(`contentSchema.ts`, near the `finally`), and the cap stays at 2 (T51: "orchestrator decision, owner to confirm"). The UI now
hides the effect, but at 0.25 CPU the wizard sends about 25 retried asks per 30 keystrokes. If the owner wants less traffic,
the fix is the one round 1 named (release the slot on abort, pass the request's signal to the service call); it is not needed
for the ACs.

### 2. D2: letterheads-ui

`pnpm -C letterheads-ui test` three runs in a row: 24 files, 517 tests, 0 failed each time. Two more runs while 14 `yes`
processes loaded the machine: 517/517 both. The fix is the `waitFor` at `ConfiguratorPage.test.tsx:112`.

### 3. D3 and D4

- Changed packages against `932de77a...HEAD`: activities-api, auth, crm-api, crm-ui, letterhead-api, letterheads-ui,
  meetings-api, operai-ui (`@operai/ui`), shell: nine. Changesets added on the branch: `auth-letterheads-catalog` (auth,
  minor), `crm-api-letterhead-service` (minor), `crm-ui-letterhead-service` (minor), `letterhead-api-scaffold` (minor),
  `letterheads-shell-wiring` (shell, minor), `letterheads-ui-scaffold` (minor), `operai-ui-page-preview` (`@operai/ui`,
  minor), `problem-title-410` (activities-api and meetings-api, patch). Package names match each `package.json`.
  `pnpm exec changeset status --since=932de77a` (real Changesets, root `pnpm install`) lists patch: activities-api,
  meetings-api; minor: auth, crm-api, crm-ui, letterhead-api, shell, letterheads-ui, `@operai/ui`; no major.
  `node scripts/check-changeset.mjs --base=932de77a --head=HEAD` rc 0; `node --test scripts/check-changeset.test.mjs`
  7 pass. The summaries read accurately against the diffs (crm-api's mentions the over-long-section refusal of T50).
- `advisories` job, commands as in `.github/workflows/letterhead-api.yml`, cargo-audit 0.23.0, fresh RustSec database
  (1509 advisories) over `letterhead-api/Cargo.lock` (509 crates):
  `cargo audit --file letterhead-api/Cargo.lock --deny unsound --deny yanked --ignore RUSTSEC-2026-0194 --ignore RUSTSEC-2026-0195 --ignore RUSTSEC-2026-0459`
  gives **rc 0**: no vulnerability, 6 unmaintained warnings (bincode, paste, rustybuzz, ttf-parser, unsafe-libyaml, yaml-rust),
  printed and not failing. The same command **without** the ignores gives **rc 1** and names exactly those three
  (RUSTSEC-2026-0194 and -0195 quick-xml 0.38.4, severity 7.5; RUSTSEC-2026-0459 libsqlite3-sys 0.37.0, 6.8), so the ignores are
  needed and no more than those. The reachability step: `cargo tree --locked --target all -i libsqlite3-sys` prints nothing
  ("nothing to print"), and the quick-xml 0.38.4 parent list is exactly `citationberg`: both guards pass. `actionlint`
  on the workflow rc 0; the file parses (jobs `letterhead-api`, `advisories`; triggers push, pull_request, schedule
  `17 5 * * 1`, dispatch); the first job is skipped on `schedule`. Observation (info): the sqlite guard runs
  `cargo tree ... 2>/dev/null || true`, so if `cargo tree` itself failed for another reason the guard would read empty and
  pass; the quick-xml guard fails closed (`set -euo pipefail`). Not worth a change request on its own.

### 4. T50: an over-long section

A template with a 90-paragraph section (about 24 000 characters), through crm-api on the real stack:

| Route | Result |
|---|---|
| `POST /deals/{id}/offer-draft/preview` | 422 `section_too_long`, `sections: [{name: "section:SEZIONE TROPPO LUNGA#0", label: "SEZIONE TROPPO LUNGA"}]`, 9 ms (no service call), no text of the section echoed; the same with `?pages=1` |
| `POST /offer-templates/{id}/try-preview` | 422 `section_too_long` with the same `sections`, no text echoed |
| `POST /deals/{id}/offer-draft/generate` (control) | 422 `offer_incomplete` with `invalid: [{... code: "section_too_long"}]`: preview and generate now agree |
| a normal template, draft preview (control) | 200, pages drawn |

Wizard, in Chromium: a template with two long-text fields in one section, first drawn normally (`ready`), then both fields filled with about 10 800 characters each: `data-state` goes to `blocked`, the
`crm-wizard-service-preview-too-long` notice reads "The section "AMBITO DEL LAVORO" is longer than 20 000 characters, so the
preview cannot be updated. The pages shown are from your last preview. Shorten the text and the preview will follow."
(`aria-live=polite`), the pages and their text are the same ones as before (same image sources), no generic failure notice, no
dialog; shortening one field gives `ready`, the notice gone and the new text on the pages. Preview statuses seen: 200, 422, 200.

### 5. Regression

| Suite / gate | Round 1 | Round 2 | Result |
|---|---|---|---|
| letterhead-api `cargo fmt --check`, `clippy --workspace --all-targets --locked -D warnings` | clean | clean (rc 0 both) | ✓ |
| letterhead-api `cargo test --workspace --locked -- --skip conformance::` (DB and S3 required, `LETTERHEAD_REQUIRE_DB_TESTS=1`) | 611 passed, 1 ignored | 611 passed, 0 failed, 1 ignored (142 + 17 + 15 + 31 + 5 + 4 + 23 + 350 + 24) | ✓ |
| Conformance, pdfium 8125 pinned and fetched, `LETTERHEAD_REQUIRE_PDFIUM=1` | max 0.3396 % | max 0.3396 % (limit 0.5 %, margin 0.1604), 2 tests pass | ✓ |
| Worst-case (Linux container), residue with real `pg_dump` | green | not re-run: `git diff d3f46ab8 HEAD -- letterhead-api` shows only `perf/` files; the image build was a full cache hit (1.4 s); round 1's results stand | ✓ (unchanged inputs) |
| crm-api `bun test` (own database `crm_lh_qe2_unit`; the suite truncates its tables) | 2109 pass, 2 skip | 2109 pass, 2 skip, 0 fail, 127 767 expects, 107 files | ✓ |
| crm-api `tsc --noEmit`; shared-copies | clean; 33 groups, 28 tests | clean; 33 groups in sync, 28 pass | ✓ |
| Contract test against my container (`LETTERHEAD_REQUIRE_CONTRACT=1`) | 6 pass, 510 expects | 6 pass, 0 fail, 510 expects | ✓ |
| auth `bun test`, tsc | 922 pass | 922 pass, 0 fail; tsc clean (no `auth/` file changed since round 1) | ✓ |
| operai-ui test / typecheck / lint / build-storybook | 245 pass | 245 pass; all rc 0 | ✓ |
| letterheads-ui test / `tsc -b` / lint / build | 517 pass | 517 pass (5 runs); others rc 0 | ✓ |
| crm-ui test / `tsc -b` / lint / build | 1607 pass (80 files) | 1612 pass (80 files; the 5 new are T51's and T50's); others rc 0 | ✓ |
| shell test / `tsc -b` / lint / build | 639 pass (42 files) | 639 pass (42 files); tsc, lint rc 0; build rc 0 (the shell build of the stack, with the e2e environment) | ✓ |
| `check-react-skew.mjs`; `check-changeset.test.mjs` | OK; 7 pass | OK (11 frontends, react 19.2.7); 7 pass | ✓ |
| `bun test tools/env-doctor/` | 232 pass, 1 fail (same on main) | 232 pass, 1 fail: notify-api web push env, the same test, pre-existing on main | ✓ (pre-existing) |
| T26 configurator e2e (4 spec files), image built from this tree, fresh database | 19 passed | 19 passed (39 s) | ✓ |
| T34 CRM service e2e, relay on, `letterhead_e2e2_lh_qe` (welld_it has no letterhead, so the "no letterhead" journey ran) | 8 passed | 8 passed (24.9 s), none skipped | ✓ |
| Rapid typing with the per-person cap (item 1) | failure notice, no retry | quiet, ready with latest text | ✓ |

### Environment faults (round 2, not defects)

- **E6** First T26 run: 5 failures with "TypeError: fetch failed" or a CORS read: the service container was started on the
  new, empty database `letterhead_e2e3_lh_qe` and logged "2 migration(s) are not applied: run `letterhead-api migrate` first
  (serve never migrates)". Checked on the integrated tree: serve refusing to start on an unmigrated database is the design.
  After `letterhead-api migrate` in a one-off container, all 19 passed.
- **E7** The first crm-api `bun test` of round 2 ran against the default `crm` database that does not exist here: 633 failures
  that are all prisma connection errors. The suite truncates its tables, so I pointed it at a new database
  (`crm_lh_qe2_unit`) rather than at the one the stack uses; 0 failures.
- **E8** One `pnpm -C crm-ui run lint` call failed with rc 254 and "Command crm-ui not found": a quoting mistake of my own loop
  (`pnpm -C <app> <words>`), not the app. Run directly, `pnpm run lint` is rc 0.
- Pre-existing, unchanged: E1 (fresh worktree needs the installs of each app, done), E5 (auth Prisma client generated first).

### AC changes since round 1

AC-10.7 is now PASS on its letter and in its intent (the 429 path no longer shows the notice during ordinary typing; the
notice appears only after four busy answers in a row). AC-10.4 is PASS locally (the pane never blank, previous pages kept) and
keeps its deployed-p95 part pending. AC-10.3 and AC-10.14 gain T50's refusal of an over-long section, on both preview routes
(section 4). The other 74 rows of section 7 are unchanged, and every suite that backs them reran green above.

### Design.md checks, round 2

F13 is met on both paths: one automatic retry for a 503 `busy`, three for a 429 `preview_busy` (previous pages kept in
`updating`, the latest answers re-asked, the notice after the 4th attempt). The new T50 notice is polite, names the section,
keeps the pages, and has English and Italian strings. No new component was built (the notice is the existing `Banner`).

### Security

The OWASP delta review in `security-review.md` closes F2, F3 and F4, bounds F1 (N1, low), and finds no new medium or higher
finding; it ran before T50 to T52, which add no new input surface (T50's 422 echoes only the engine's section name and the
template heading, both written by an authorised author; T51 changes client retry timing only; T52 is CI). Nothing new here to
recommend a further `owasp-reviewer` pass; the owner decisions F5 to F9 and F11 to F14 listed there are still open and
are not QE's to close.

### Remaining

- **Defects:** none.
- **Pending owner (unchanged):** T40 (AC-1.9 and AC-1.10 on the deployed service, the deployed-stack p95 of AC-8.4 and AC-10.4
  with `letterhead-api/perf/preview-edits.ts`, the region of the deployed service), T35 (sign-off of three real offers,
  AC-10.1). T36 (`/wellforge:done`) waits for those two and for the eval report.
- **Owner to confirm (from T51):** the per-person cap of 2 previews in flight.
- **Observations, not defects:** the `POST /v1/render/pdf` Content-Type remark of round 1; the fail-open reading of the sqlite
  guard in the `advisories` job (section 3); an aborted preview still holds its slot at crm-api until the service answers
  (section 1).

## Round 3 (2026-12-21)

Revision `0982424275fa71601a1d96fd20f3773e2ad61deb` (main, short `09824242`), scope **full**, rigor production. Run on macOS arm64
(Rust 1.100.0, bun 1.4.5, node 24.22.1, Playwright 1.61.1) against my own stack; nothing from round 2 was reused. Own Postgres 17 and
MinIO containers (`lh-qe3-pg` :5493, `lh-qe3-minio` :9093), databases `letterhead_test`, `letterhead_svc_lh_qe3`,
`letterhead_svc_lh_qe3b`, `auth_lh_qe3`, `crm_lh_qe3`, `activities_lh_qe3`, buckets `letterhead`, `letterhead-test-qe3`, `crm-qe3`,
`activities-qe3`; services on 13001 (auth), 18084 (crm-api), 18087 (activities-api), 18088 (letterhead-api, a release binary built from
this tree), 15173 / 15181 / 15186 (shell, crm-ui, letterheads-ui previews), 18240 (the T34 relay). Everything was stopped afterwards
(both containers removed, which removes my databases and buckets; every process I started stopped; no compose up or down). The one
untracked file I made, `shell/playwright.qe3.config.ts`, was deleted. No tracked file was changed except this one; nothing committed.
Blocked checks: none.

### Verdict: FAIL

Three rows are red and each is deterministic: the Rust advisory scan (D7), the JavaScript dependency audit (D8) and one crm-api test
(D10). Two more failures are tests, not product behaviour (D9, D11). The feature itself behaves: every functional suite is green, T34's
9 CRM e2e journeys pass, the configurator e2e passes (one spec by an adapted copy, see D9), the contract test passes against the real
service, and all 79 ACs have an executed check. AC-1.9, AC-1.10 and the deployed parts of AC-3.8, AC-8.4 and AC-10.4 stay pending the
owner (T40, not done). AC-10.1's real-offer sign-off is **no longer pending**: T35 is ticked and `signoff/README.md` records the owner's
approval dated 2026-11-17.

| Check | Threshold | Actual | Result |
|---|---|---|---|
| AC coverage | 79/79 with an executed check | 79/79 (table below) | ✓ |
| AC results | no failing AC | 0 FAIL; 74 PASS; 3 PASS with a deployed part pending T40 (3.8, 8.4, 10.4); 2 pending T40 (1.9, 1.10) | ✓ |
| letterhead-api `cargo fmt --all --check` | clean | rc 0 | ✓ |
| letterhead-api `cargo clippy --workspace --all-targets --locked -D warnings` | 0 | rc 0 | ✓ |
| letterhead-api `cargo test --workspace --locked -- --skip conformance::` (DB and S3 required, `LETTERHEAD_REQUIRE_DB_TESTS=1`, real pg_dump 17 through `docker exec`, `LETTERHEAD_RESIDUE_REQUIRE_PG_DUMP=1`) | all green | quiet run with `--no-fail-fast`: 753 passed, 0 failed, 1 ignored (manual script), rc 0. The first run, made while crm-api, auth and four frontend suites ran beside it, failed one test (`write_two_saves_on_the_same_base_cannot_both_win`); it passed alone three times and in the quiet run | ✓ (O1) |
| Conformance with pdfium 8125 (`LETTERHEAD_REQUIRE_PDFIUM=1`) | pixel diff <= 0.5 %, text equal, 1 pt control fails | max 0.3396 % (margin 0.1604); smallest 1 pt control difference 0.5721 %; 10 fixtures; 2 tests pass | ✓ |
| Worst-case tests in release (`LETTERHEAD_WORST_CASE_TESTS=1`, `--test pool --test render`, one at a time), run here on macOS | green | two timing-bound tests fail here (D11): pool 37 of 38, render 40 of 41; the worst-case table tests themselves pass. The same CI step passed on Linux at `3fbc8719`, whose letterhead-api sources equal HEAD's (diff: CHANGELOG and package.json only) | ✗ here (D11); ✓ Linux CI at identical sources |
| Advisory scan (the `advisories` job's commands: cargo-audit 0.23.0, fresh RustSec database, the same three ignores) | rc 0 | **rc 1**: 4 vulnerabilities and 4 yanked crates (D7). That job's last four scheduled runs are red (2026-11-23, 11-30, 12-07, 12-14: runs 45212334933, 46468286085, 47874950742, 49412694326) | ✗ |
| CI on the judged commit (`gh run list --commit 0982424...`) | green | one workflow ran, `letterhead-api` (run 50635118543): `changed paths` success, both heavy jobs skipped (that commit changed no letterhead path). No heavy-job run exists for HEAD itself; the evidence is the run at `3fbc8719` (run 47350745630, job `fmt, clippy, tests, golden corpus, conformance`: success, every step including the release worst-case and conformance steps, on ubuntu with pg_dump 17). Its `advisories` job was red | ✓ for the heavy job by identical sources; advisories ✗ (D7) |
| Secret scan (betterleaks, the repo's allowlist) | 0 real secrets | `betterleaks dir` over letterhead-api, letterheads-ui, crm-api/src, crm-ui/src, auth/src, shell/src, operai-ui/src, .github: 0 findings. `betterleaks git 932de77a..HEAD` (whole suite; history fingerprints are not in the staged-scan allowlist): 56 hits, all placeholders (compose, mise and workflow `postgres:postgres` URLs, test database URLs, example-file URLs, spec text) | ✓ |
| Dependency audit, JavaScript (`pnpm audit --audit-level=critical`, `bun audit`) | 0 critical | **critical advisories**: vite GHSA-p4f5-76q4-ffq7 in crm-ui (8.3.3), operai-ui (8.3.5), shell (8.1.4); cross-spawn GHSA-ghv9-86vm-4v8m (7.0.6, through eslint) in letterheads-ui, crm-ui, operai-ui, shell, crm-api, auth. letterheads-ui alone: 1 critical, 3 high, 1 low (D8) | ✗ |
| crm-api `tsc --noEmit`; shared copies (`bun scripts/check-shared-copies.ts` and its test) | clean | clean; 38 groups in sync; 33 tests pass | ✓ |
| crm-api `bun test` (own database `crm_lh_qe3`) | all green | 2406 pass, 4 skip, 2 fail: D10 (`letterheadUse.test.ts`, 5.01 s against a 5 s timeout, 4 of 4 runs) and an environment-dependent one (E9) | ✗ (D10) |
| Contract test against my letterhead-api (`LETTERHEAD_REQUIRE_CONTRACT=1`, service token minted at my auth) | green | 7 pass, 0 fail, 570 expects, after both entities carried an IBAN and contacts in my registry (E10) | ✓ |
| auth `bun test`; `tsc --noEmit` | green | 1779 pass, 36 skip, 0 fail; clean | ✓ |
| operai-ui lint / `tsc -b` / tests | green | rc 0 / rc 0 / 431 pass (35 files) | ✓ |
| letterheads-ui lint / `tsc -b` / tests | green | rc 0 / rc 0 / 566 pass (25 files) | ✓ |
| crm-ui lint / `tsc -b` / tests | green | rc 0 / rc 0 / 1876 pass (101 files) | ✓ |
| shell lint / `tsc -b` / tests | green | rc 0 / rc 0 / 770 pass (48 files) | ✓ |
| `check-react-skew.mjs`; `check-changeset.test.mjs`; `check-changeset.mjs` | OK | OK (13 frontends, one react); 7 pass; "no app-code changes ... nothing to gate" | ✓ |
| `bun test tools/env-doctor/` | green | 310 pass, 0 fail (round 2's notify-api failure is gone) | ✓ |
| Shell e2e, letterheads (4 spec files: configurator, access, versions, browser contract) | green | 17 passed, 1 failed: `letterheads-access.spec.ts:84` (D9, a stale test); an adapted copy of that spec passes 6 of 6 | ✗ (D9) |
| Shell e2e, T34 `crm-offer-wizard-service.spec.ts` (fresh service database, switch on, relay; the "no letterhead" journey ran) | green | 9 passed, 0 skipped (46 s) | ✓ |
| design.md: states, a11y, reuse | all designed states present | walked by the e2e runs (empty entity, read-only, versions, history, conflict, refused values, preview-pane states, F13 retries, `section_too_long`, not configured, Try the wizard for a saved template, a never-saved one and a read-only viewer); unit axe checks green; no new component duplicates a library one | ✓ |
| Exploratory UI pass | designed flows walked | the 27 Playwright journeys are the pass (real Chromium, real shell and services); no separate manual session | ✓ |
| Mutation (changed lines) | production: the gate's threshold | `ADVISORY - not run`: the feature is merged, so the merge-base diff of HEAD is empty; against the pre-feature base `932de77a` the "change" is four whole packages; cargo-mutants is not installed here; Stryker over 566 + 1876 tests was not started. No survivors triaged | ADVISORY |
| Local latency, 10 pages (supporting only: host release binary, no CPU limit) | preview p95 < 1 s, PDF p95 < 3 s | preview p50 110 / p95 112 ms, PDF p50 51 / p95 52 ms (50 each, `render-perf.ts`) | ✓ (supporting; AC-1.9 and 1.10 are T40) |
| Deployed measurements (AC-1.9, AC-1.10, the deployed p95 of AC-8.4 and AC-10.4, the service's region) | owner's step | not run | pending owner (T40) |

### Defects

Severity and proposed owner. The feature's fix-round cap is exhausted, so all go to the owner to route.

1. **D7 (high; owner: dev for the lockfile, devops for the job). The Rust advisory scan fails.**
   `cargo audit --file letterhead-api/Cargo.lock --deny unsound --deny yanked` with the workflow's three ignores exits 1:
   **serde_json 1.0.154** (RUSTSEC-2026-0650 "Parsing Value from untrusted input can overflow stack", RUSTSEC-2026-0649 "Deserializing
   RawValue from Map skips JSON validation", RUSTSEC-2026-0659; fixed in >= 1.0.157 and >= 1.0.156), **url 2.5.8** (RUSTSEC-2026-0592,
   stack overflow in `Url::origin()` on nested `blob:` URLs; fixed in >= 2.5.9) and four yanked crates (serde 1.0.229, serde_core 1.0.229,
   serde_derive 1.0.229, pin-project-lite 0.2.17). The lockfile has not changed since 2026-11-17 (`f2b83fd6`); the advisories are newer.
   A JSON parser fed by callers is the service's main input, so treat RUSTSEC-2026-0650 as reachable until shown otherwise (I did not
   test exploitability). The weekly job caught it and has been red four weeks running without anyone acting: that is the second part
   of the defect. Fix: bump those six crates within their semver range, re-run the job and the corpus. The three existing ignores
   (RUSTSEC-2026-0194, -0195, -0459) are unaffected; I did not re-run the job's reachability step.
2. **D8 (medium; owner: devops; not introduced by this feature). Critical JavaScript advisories in the feature's apps.** vite
   GHSA-p4f5-76q4-ffq7 (a development server open on the network permits remote code execution; dev server only, never shipped):
   installed vite 8.3.3 in crm-ui, 8.3.5 in operai-ui, 8.1.4 in shell (fixed from 8.3.7 and 8.1.7; package.json says `^8.0.0`, so
   `pnpm update vite` in each does it). cross-spawn GHSA-ghv9-86vm-4v8m is flagged critical on 7.0.6 (a Windows-only command injection;
   the advisory's range is `>=7.0.0 <7.1.0`), through eslint, in six apps. Round 2 had 0 critical; the advisories are newer.
3. **D9 (low; owner: dev, frontend). `shell/e2e/letterheads-access.spec.ts:84` is stale.** Commit `32db6846` moved Letterheads into a
   collapsed "Settings" group of the sidebar; the test still looks for the link at the top level and times out at 30 s (2 of 2 runs). The
   product is right: a copy of the spec that first presses the Settings button passes 6 of 6. **Missed since that commit**, not new
   since a fix. Other placements of the same locator: `toolLink` is used only in this file; the configurator, versions, browser-contract
   and T34 specs reach `/letterheads` by URL and pass.
4. **D10 (low; owner: dev). `crm-api/src/entity-profiles/letterheadUse.test.ts` "holds at most LETTERHEAD_MEMO_LIMIT keys" fails.**
   5 012 to 5 016 ms against the 5 s default timeout, 4 of 4 runs here, alone and idle too. It took 4.7 s in round 1 (D5, info) and is
   now past the line. The test does 2 x LETTERHEAD_MEMO_LIMIT store-and-link calls; give it its own timeout or fewer keys. A test
   problem, not a product failure.
5. **D11 (low to medium; owner: dev). Two timing-bound tests fail in release on macOS arm64.** (a) `tests/pool.rs`
   `pool_replaces_a_worker_killed_while_idle` fails 5 of 5 in release (`served: WorkerFailed`) and passes 3 of 3 in debug: after `kill -9`
   of the idle worker the next render is sent to it before the pool has noticed it is dead. AC-3.4 says the next request is served;
   this reads like a race in how an idle worker's death is seen, which a production out-of-memory kill would also meet. (b)
   `tests/render.rs` `busy::render_a_caller_that_goes_away_leaves_its_line_and_frees_the_worker` panics "the heavy render takes longer
   than that": the render is faster than the test assumes. Neither failed on Linux CI at `3fbc8719` (identical sources), so I do not
   call (a) a proven product defect; I had no Linux release run of my own in this pass.
6. **D12 (info; eval round-2 finding still open). An aborted preview still holds its slot at crm-api** until the service answers
   (`crm-api/src/offers/contentSchema.ts` still says "a disconnect does not cancel the request"); the per-person cap is still 2.
   T51's three quiet client retries are what keeps ordinary typing quiet.

### Eval round-2 findings, status at this revision (reported, not fixed)

| Finding | Status |
|---|---|
| The T34 e2e still asserted the pre-T53 Try the wizard (red) | **Closed**: T54 landed; the spec covers saved, never-saved (id-less route) and read-only viewer; 9 of 9 pass here |
| Stale `out_of_scope` unit test and `crmApi.ts` comment | **Closed**: no `out_of_scope` left in `TryWizardView.service.test.tsx`; `crmApi.ts` documents the id-less route |
| QE not run after T53 | **Closed by this round** |
| crm-api preview slot not released on abort | **Open** (D12) |
| CI has never run the heavy job | **Closed in part**: it ran green at `3fbc8719` (2026-12-04, Linux); the `advisories` job beside it was red then and since (D7) |
| T9's 1 pt mutation never recorded | **Closed in effect**: the 1 pt controls differ by 0.5721 % to 3.2589 % (limit 0.5 %), so the control fails the check as required; the conformance test asserts it, here and in CI |
| No mutation evidence (cargo-mutants, Stryker) | **Open** (ADVISORY, not run) |
| Owner-to-confirm decisions (A6, plan batches 2 and 3, design amendments, ADR amendments, T46 / T51 / T53 decisions) | **Open**; not QE's to close |
| Trace corrections, T9 untick, security findings F5 to F14 | not checked by QE |

### Environment faults and one isolation incident (not defects)

- **E9** `crm-api/src/offer-drafts/offerDrafts.preview.test.ts` "refuses to start with the switch on and no URL or no service client"
  fails here (exit 0 where 1 is expected): its child process runs in `crm-api/`, where bun loads the developer's local environment
  file, which holds `SERVICE_CLIENT_ID`, so the "no service client" case boots. Established by reading `boot()` and the file's variable
  names; I did not produce a passing run. A clean checkout has no such file, so the test is not hermetic against a developer's setup.
- **E10** The contract test needs an issuer with an IBAN and contacts. My registry, built the way the shell's global setup builds it (an
  import of an empty CRM, then fixture details with empty `contacts`), had none, so 2 of its 7 tests failed until I saved a version of
  each entity with both; then 7 of 7.
- **Isolation incident, disclosed.** My first Playwright attempt exported no `DATABASE_URL`. The shell fixture `grantRole` runs
  `bun scripts/e2e-invite-fixtures.ts grant-role <email> admin` in `auth/`; it failed on the incomplete environment and fell back to
  `direnv exec . bun ...`, which is **auth's dev database**: one idempotent `grant-role le-e2e-admin@operai.test admin` call to an
  `@operai.test` e2e account. I could not see its result and did not look at the dev database. From the second attempt on I exported my
  own auth environment and put a `direnv` stub first on `PATH`, so no later call could reach it. If that account does not exist in the
  dev database, the call failed and changed nothing.

### Observations (not defects)

- **O1** `write_two_saves_on_the_same_base_cannot_both_win` failed once, in the first run, with seven other jobs on the machine;
  three reruns alone and the quiet full run passed. Load sensitivity of one concurrency test; unattributed beyond that.
- **O2** The conformance margin is 0.1604 points (0.3396 % against 0.5 %), unchanged since round 2.
- **O3** `betterleaks git` without the repo's staged-scan fingerprints reports 56 historical placeholders across the suite.

### AC results (79)

The mapping of each AC to its test level (section 7 above) is unchanged; every level it cites ran green here except where a defect
above says otherwise. Suites: RU engine unit and corpus (414 + 24), RA api unit (152), RI api integration (render, preview, read, write,
registry, render_migrate, residue with real pg_dump 17, pool), RC conformance (2), RW worst-case (release, macOS: D11), BI crm-api,
CT contract (7 / 570), AU auth, UI vitest of operai-ui, letterheads-ui, crm-ui and shell, EL letterheads e2e, EC T34 e2e.

| AC | Result | Proof that ran here |
|---|---|---|
| 1.1 to 1.8 | PASS | RI render and preview, RC (max 0.3396 %), golden second render identical, layout pinning, CT |
| 1.9 | PEND (T40) | deployed p95 not measured; local release binary p95 112 ms (supporting) |
| 1.10 | PEND (T40) | deployed p95 not measured; local p95 52 ms (supporting) |
| 2.1 to 2.4 | PASS | golden injection property and fuzz, engine world log, worker tests, image `url` / `path` refusal |
| 3.1 to 3.6 | PASS | six byte-identical 401s, log test, refusals (413, 422, 301 pages), the worst-case table tests (pass; D11 is two other tests), reserved PDF slot, 20 of 25 problems |
| 3.7 | PASS | residue 4 of 4 with real pg_dump 17 here; the Linux write-denied variant ran green in CI at `3fbc8719` |
| 3.8 | PASS, deployed region PEND (T40) | `no-store` seen live, residency guard tests, bucket declared in `ams` |
| 4.1 to 4.9 | PASS | write, restore, router table, trigger refusals on real Postgres, TRUNCATE refused, change rows, `version_conflict`, `unknown_entity`, layout pinning |
| 5.1 to 5.9 | PASS | bounds, first and last page variants, rule, "Pagina {page} di {pages}", it / en, look options, `footer_overflow` |
| 6.1 to 6.6 | PASS | catalog, escapes, `missingPlaceholders`, address join, bracket segments; no `entityData`, residue |
| 7.1 to 7.7 | PASS | sniffing, SVG corpus including `<style>`, size limits, 13 pinned fonts, glyph rule, background |
| 8.1 | PASS | auth seed; e2e access (the shell moved the link into Settings: D9 is the test, not the AC; the adapted spec passes) |
| 8.2, 8.3, 8.5 to 8.9 | PASS | 403 and `out_of_scope`, keyboard flow and labels, no outbound call and "(SAMPLE)", PagePreview and `useLatestResult` tests, history, leave guard and Italian, auth seed |
| 8.4 | PASS, deployed p95 PEND (T40) | EL: the preview follows an edit without saving |
| 9.1 to 9.3 | PASS | expense table for `welld_ch`, schema-name test, the service names no caller |
| 10.1 | PASS | BI, CT, EC; T35 sign-off recorded (`signoff/README.md`, owner, 2026-11-17) |
| 10.2, 10.3, 10.5, 10.6, 10.8 to 10.13 | PASS | BI, CT (letterhead v1 read back; 6 offers, texts equal; pre-switch bytes identical), UI, EC (nothing created when the service is down on Generate; the link only for holders of access), parity tests |
| 10.4 | PASS, deployed p95 PEND (T40) | BI, UI, EC (previous pages kept, never blank, a missing field drawn highlighted) |
| 10.7 | PASS | BI, UI, EC (service stopped mid-session: notice, pages stay, Try again works); the 429 path is retried quietly (T51) |
| 10.14 | PASS | BI (id-less and saved routes, read guard), UI, EC (saved, never saved and read-only viewer: service pages, no note, nothing stored) |

### Remaining

- **Defects:** D7 (high), D8 (medium), D9, D10, D11 (low), D12 (info). FAIL because of D7, D8 and D10. D9 and D11 are failing tests;
  D11 (a) may hide a race.
- **Pending owner:** T40 (AC-1.9 and AC-1.10 on the deployed service, the deployed p95 of AC-8.4 and AC-10.4 with
  `letterhead-api/perf/preview-edits.ts`, the service's region) and the owner-to-confirm decisions above. T36 waits for these and for a
  passing QE.
- **Security:** an OWASP review ran beside this round (`security-report.md`, untracked when I finished; not mine, not read). D7 is its
  natural input.
- **Tests added by me:** none. Two throwaway artefacts (an adapted access spec and a Playwright config keeping three web servers) were
  deleted.


## Round 4 (2026-12-21)

Revision `cefbb886c43d1f5025ba990596134d0bbf63c4c8` (main, short `cefbb886`), scope **full**, rigor production, run after fix round 3 (D7 `7ceed859`,
D8 `1bc7fa40`, D9 to D11 `8b468148`). Same host as round 3 (macOS arm64, Rust 1.100.0, bun 1.4.5, node 24.22.1, Playwright 1.61.1). My own stack:
containers `lh-qe4-pg` (Postgres 17, :5494) and `lh-qe4-minio` (:9094), databases `letterhead_test`, `letterhead_svc_lh_qe4`,
`letterhead_svc_lh_qe4b`, `auth_lh_qe4`, `auth_test_lh_qe4`, `crm_lh_qe4`, `crm_test_lh_qe4`, `activities_lh_qe4`, buckets `letterhead`, `letterhead-test-qe4`,
`crm-qe4`, `activities-qe4`; services on 13001 (auth), 18084 (crm-api), 18087 (activities-api), 18088 (letterhead-api, a release binary of this tree), previews on
15173 / 15181 / 15186. Every Playwright run had my own auth and CRM database URLs exported and a `direnv` stub first on `PATH` (a shell script in the scratchpad
that runs the command with the caller's environment and loads nothing), so no fixture could reach a dev database. Everything was stopped and both containers
removed afterwards (which removes my databases and buckets); the one untracked file I made, `shell/playwright.qe4.config.ts`, was deleted. I changed no tracked
file except this one and committed nothing. (`security-report.md` shows as modified in `git status` at the end: not by me; it was clean when I started.)

### Verdict: FAIL

One deterministic red row remains: the dependency audit still reports one **critical** advisory (cross-spawn GHSA-ghv9-86vm-4v8m, 7.0.6) in the two Bun backends
`crm-api` and `auth` (D13). D8's own scope, the frontends, is closed: `pnpm audit --audit-level=critical` is clean in all 13. D7, D9, D10 and D11 are closed with
executed checks. Everything functional is green, all 79 ACs have an executed check, and CI at the judged commit is green. AC-1.9, AC-1.10 and the deployed parts of
AC-3.8, AC-8.4 and AC-10.4 stay pending the owner (T40).

| Check | Threshold | Actual | Result |
|---|---|---|---|
| AC coverage | 79/79 with an executed check | 79/79 (table below) | ✓ |
| AC results | no failing AC | 0 FAIL; 74 PASS; 3 PASS with a deployed part pending T40 (3.8, 8.4, 10.4); 2 pending T40 (1.9, 1.10) | ✓ |
| letterhead-api `cargo fmt --all --check` | clean | rc 0 | ✓ |
| letterhead-api `cargo clippy --workspace --all-targets --locked -D warnings` | 0 | rc 0 | ✓ |
| letterhead-api `cargo test --workspace --locked --no-fail-fast -- --skip conformance::` (DB and S3 required, `LETTERHEAD_REQUIRE_DB_TESTS=1`, real pg_dump 17 through `docker exec`, `LETTERHEAD_RESIDUE_REQUIRE_PG_DUMP=1`) | all green | 753 passed, 0 failed, 1 ignored (manual script). In the first full run `preview_makes_no_outbound_call_but_the_one_to_auth` failed once with "cannot listen on 0.0.0.0:<port>: address in use" (a free-port race of the test harness, see O4); it passed 3 of 3 alone and the whole `preview` file passed 21 of 21 on rerun | ✓ (O4) |
| Conformance with pdfium 8125 | pixel diff <= 0.5 %, text equal, 1 pt control fails | max 0.3396 % (margin 0.1604, unchanged); 2 tests pass | ✓ |
| Worst-case tests in release, the CI step's own command (`LETTERHEAD_WORST_CASE_TESTS=1 cargo test --release -p letterhead-api --locked --test pool --test render -- --test-threads=1`) | green | pool 38 of 38, render 41 of 41, rc 0. The two tests of D11 on their own: `pool_replaces_a_worker_killed_while_idle` 5 of 5, `render_a_caller_that_goes_away_leaves_its_line_and_frees_the_worker` 3 of 3 | ✓ (D11 closed) |
| Advisory scan (the `advisories` job's own command: cargo-audit 0.23.0, fresh RustSec database of 1 667 advisories, the same three ignores, `--deny unsound --deny yanked`) | rc 0 | rc 0; only the 7 allowed "unmaintained" warnings. Ignore-facts step run by hand: `cargo tree -i libsqlite3-sys` prints nothing; quick-xml 0.38.4 parent is `citationberg` only. Lockfile: serde_json 1.0.157, url 2.5.9, serde / serde_core / serde_derive 1.0.230, pin-project-lite 0.2.19 | ✓ (D7 closed) |
| CI on the judged commit (`gh run`, commit `cefbb886`) | green | `letterhead-api` run 50839712718: `changed paths` success, `advisory scan (cargo-audit, Cargo.lock)` success, `fmt, clippy, tests, golden corpus, conformance` success (includes the release worst-case and conformance steps, on ubuntu with pg_dump 17); `changeset-check` run 50839712651 success. Note: at `7ceed859` the same heavy job was red on `pool_replaces_a_worker_killed_while_idle` (run 50825438531, `pool.rs:1084`), which is D11a failing on Linux too, now fixed | ✓ |
| Secret scan (betterleaks, the repo's allowlist) | 0 real secrets | `betterleaks git 0982424..HEAD` (the three fix-round commits): no leaks. `betterleaks dir` over a `git archive` of the tracked content of letterhead-api, letterheads-ui, crm-api/src, crm-ui/src, auth/src, shell/src, operai-ui/src, .github: 16 hits, all placeholders (compose / test database URLs, `PASSWORD: postgres` and `minioadmin` service containers in the workflow, fake credentials inside tests); no real secret. A scan of the working tree directly also lists build output (`target/`, `dist/`) that is not tracked | ✓ |
| Dependency audit, JavaScript, 13 frontends (`pnpm audit --audit-level=critical`, plus the JSON severity count) | 0 critical | 0 critical in every frontend (shell, estimai-ui, refund-ui, admin-ui, notify-ui, inventory-ui, crm-ui, meetings-ui, projects-ui, letterheads-ui, accounting-ui, hours-ui, operai-ui). High and moderate remain (for example letterheads-ui: 1 high, 1 low), as before | ✓ (D8 closed) |
| Dependency audit, Bun backends (`bun audit` in crm-api and auth, as round 3) | 0 critical | **1 critical in each**: cross-spawn 7.0.6, GHSA-ghv9-86vm-4v8m (crm-api: through `prisma > @prisma/dev > foreground-child`, 8 advisories in all: 1 critical, 5 high, 2 moderate; auth: 20 in all: 1 critical, 13 high, 4 moderate, 2 low) | ✗ (D13) |
| crm-api `tsc --noEmit`; shared copies (`bun scripts/check-shared-copies.ts` and its test) | clean | clean; 38 groups in sync; 33 tests pass | ✓ |
| crm-api `bun test` (own database `crm_test_lh_qe4`) | all green | 2407 pass, 4 skip, 1 fail: E9 only (environment-dependent, unchanged from round 3). `letterheadUse.test.ts` 19 of 19, 3 of 3 runs, and the memo test alone passes (D10 closed) | ✓ (E9) |
| Contract test against my letterhead-api (`LETTERHEAD_REQUIRE_CONTRACT=1`, service token minted at my auth) | green | 7 pass, 0 fail, 570 expects (against the service database that has an active letterhead for both entities; a first attempt against the fresh one used for T34 correctly failed "no active letterhead for welld_it", E11) | ✓ |
| auth `bun test` (own database `auth_test_lh_qe4`); `tsc --noEmit` | green | 1779 pass, 36 skip, 0 fail; clean | ✓ |
| operai-ui lint / `tsc -b` / tests | green | rc 0 / rc 0 / 431 pass (35 files) | ✓ |
| letterheads-ui lint / `tsc -b` / tests | green | rc 0 / rc 0 / 566 pass (25 files) | ✓ |
| crm-ui lint / `tsc -b` / tests | green | rc 0 / rc 0 / 1876 pass (101 files) | ✓ |
| shell lint / `tsc -b` / tests | green | rc 0 / rc 0 / 770 pass (48 files) | ✓ |
| `check-react-skew.mjs` and its test; `check-changeset.test.mjs`; `check-changeset.mjs` | OK | OK; 7 pass; "no app-code changes under the tracked package dirs, nothing to gate" | ✓ |
| `bun test tools/env-doctor/` | green | 310 pass, 0 fail | ✓ |
| Shell e2e, letterheads (access, browser contract, versions, configurator) | green | **22 passed, 0 failed** (2.5 min), including `letterheads-access.spec.ts:84`'s journey (D9: the file alone: 6 of 6 in 33.7 s) | ✓ (D9 closed) |
| Shell e2e, T34 `crm-offer-wizard-service.spec.ts` (fresh service database, switch on, relay; the "no letterhead" journey ran, not skipped) | green | 9 passed, 0 skipped (44.7 s) | ✓ |
| design.md: states, a11y, reuse | all designed states present | walked by the e2e runs above (empty entity, read-only, versions, history, conflict, refused values, preview-pane states, retries, not configured, Try the wizard); unit axe checks green; no new component duplicates a library one | ✓ |
| Exploratory UI pass | designed flows walked | the 31 Playwright journeys are the pass (real Chromium, real shell and services); no separate manual session | ✓ |
| Mutation (changed lines) | production: the gate's threshold | `ADVISORY - not run`, for the round-3 reason: the feature is merged (the merge-base diff of HEAD is empty), cargo-mutants is not installed, Stryker over 566 + 1876 tests was not started. No survivors triaged | ADVISORY |
| Local latency, 10 pages (supporting only: host release binary, no CPU limit, `render-perf.ts`) | preview p95 < 1 s, PDF p95 < 3 s | preview p50 89 / p95 93 ms, PDF p50 40 / p95 41 ms (50 each, 10 pages, document sha256 4dc2f6e1...) | ✓ (supporting; AC-1.9 and 1.10 are T40) |
| Deployed measurements (AC-1.9, AC-1.10, the deployed p95 of AC-8.4 and AC-10.4, the service's region) | owner's step | not run | pending owner (T40) |

### Closure of D7 to D11 (each by an executed check)

| Defect | Fix | Check run here | Result |
|---|---|---|---|
| D7 Rust advisories (high) | `7ceed859`: serde_json 1.0.157, url 2.5.9, serde / serde_core / serde_derive 1.0.230, pin-project-lite 0.2.19 | cargo-audit 0.23.0, the job's command with its three ignores, fresh database: rc 0, no vulnerability, no yanked crate; the ignore-facts commands: sqlite absent, quick-xml 0.38.4 only under citationberg; CI `advisory scan` job green on `cefbb886` (run 50839712718) | **Closed** |
| D8 critical JS advisories (medium) | `1bc7fa40`: vite 8.3.8 where older, cross-spawn 7.1.2, operai-ui postcss deduped, in the lockfiles of 13 frontends | `pnpm audit --audit-level=critical`: 0 critical in all 13 frontends (rc 0, JSON severity count 0 in shell, crm-ui, letterheads-ui, operai-ui). The same advisory is still open in the **Bun backends** crm-api and auth, which the fix did not touch: D13 | **Closed for the frontends; the backends are D13** |
| D9 stale access e2e (low) | `8b468148`: the spec opens the sidebar Settings group first | `letterheads-access.spec.ts`: 6 of 6 (33.7 s); whole letterheads set 22 of 22 | **Closed** |
| D10 crm-api memo test timeout (low) | `8b468148`: a 20 s timeout on the test | `letterheadUse.test.ts` 19 of 19 in 3 of 3 runs; the memo test alone passes; whole crm-api suite: only E9 fails | **Closed** |
| D11 timing-bound release tests (low to medium) | `8b468148`: (a) the pool test waits for the killed worker to exit before the next job; (b) the walk-away test uses a 1 600-row table | CI release step: pool 38 / 38 and render 41 / 41 (rc 0); (a) 5 of 5 alone, (b) 3 of 3 alone. Also: CI on `7ceed859` had failed (a) on Linux (run 50825438531), so (a) was a real failure on Linux, not only a macOS one; CI at `cefbb886` is green | **Closed** |
| D12 (info) | none | `crm-api/src/offers/contentSchema.ts:67` still says "a disconnect does not cancel the request"; per-person cap still 2 | **Open, unchanged** |

### Defects

1. **D13 (medium; owner: devops / dev; the remainder of D8, found by this round). A critical advisory is still in the two Bun backends.**
   `bun audit` reports **cross-spawn 7.0.6, GHSA-ghv9-86vm-4v8m** ("command injection on Windows when spawning batch files", range `>=7.0.0 <7.1.0`) as critical in
   `crm-api` (path `prisma > @prisma/dev > foreground-child > cross-spawn`) and in `auth` (8 and 20 advisories in all; the rest are high or lower and not new).
   D8's fix updated only the 13 pnpm lockfiles; round 3's D8 had named crm-api and auth among the six apps. Not reachable on Linux or macOS, which is what the
   services run on (the advisory is Windows-only), and it is a dev-time dependency chain of Prisma, so the real risk is low; but the production gate's rule is "0
   critical" and the row is red, deterministic, and I do not downgrade it. Fix: raise cross-spawn to 7.1.x in both lockfiles (a `bun update cross-spawn`, or an
   `overrides` entry if Prisma pins the old one) and re-run `bun audit`. Missed in the D8 fix; not new since it.

### Eval round-2 findings, status

Unchanged from round 3 except where the table above says so: the crm-api preview slot is still held until the service answers (D12, open); the owner-to-confirm decisions
stay open and are not QE's to close; no mutation evidence (ADVISORY, not run).

### Environment faults and notes (not defects)

- **E9** (unchanged) `crm-api/src/offer-drafts/offerDrafts.preview.test.ts` "refuses to start with the switch on and no URL or no service client" fails here: its child
  process runs in `crm-api/`, where bun loads the developer's local environment file, which holds a service client id. It is the one failing test of the crm-api suite. A
  clean checkout has no such file.
- **E11** The contract test needs a letterhead-api database in which both entities have an active letterhead. After T34's journeys (which need welld_it to have none)
  the service database is not one; I ran the contract test against the other service database. Order of use, not a defect.
- **Isolation incident: none.** Every database, bucket, container and port was my own; the `direnv` stub was first on `PATH` for every Playwright run; the auth and
  crm-api test databases were set explicitly (auth's tests default to `localhost:5432/test`, which is not even this project's Postgres, so I never relied on it).
  I started no process I did not stop and dropped no database I did not create.

### Observations (not defects)

- **O4** `preview_makes_no_outbound_call_but_the_one_to_auth` failed once in the first full workspace run with "address in use": the harness picks a free port and
  starts the service on it; another test's listener took it in between. It passed 3 of 3 alone, the file 21 of 21 on rerun, and the CI run at `cefbb886`. It is a race
  of the same kind as round 3's O1; not product behaviour.
- **O2** The conformance margin is 0.1604 points (0.3396 % against 0.5 %), unchanged.

### AC results (79)

Unchanged from round 3 and re-run: every level the table of round 3 cites ran green here. The two things that moved are AC-8.1 (its e2e journey is green in the access
spec now, D9) and the lint-level proof of AC-3.1 to 3.6 (the advisories no longer open a reachable parser issue, D7).

| AC | Result | Proof that ran here |
|---|---|---|
| 1.1 to 1.8 | PASS | api integration (render, preview), conformance (max 0.3396 %), golden second render identical, layout pinning, contract test |
| 1.9 | PEND (T40) | deployed p95 not measured; local release binary p95 93 ms (supporting) |
| 1.10 | PEND (T40) | deployed p95 not measured; local p95 41 ms (supporting) |
| 2.1 to 2.4 | PASS | golden injection property and fuzz, engine world log, worker tests, image `url` / `path` refusal |
| 3.1 to 3.6 | PASS | byte-identical 401s, log test, refusals (413, 422, 301 pages), worst-case table tests (release, pool 38 / 38), reserved PDF slot, killed idle worker replaced (AC-3.4) |
| 3.7 | PASS | residue 4 of 4 with real pg_dump 17 |
| 3.8 | PASS, deployed region PEND (T40) | residency guard tests, `no-store` seen live, bucket declared in `ams` |
| 4.1 to 4.9 | PASS | write, restore, router table, trigger refusals on real Postgres, TRUNCATE refused, change rows, `version_conflict`, `unknown_entity`, layout pinning |
| 5.1 to 5.9 | PASS | bounds, first and last page variants, rule, "Pagina {page} di {pages}", it / en, look options, `footer_overflow` |
| 6.1 to 6.6 | PASS | catalog, escapes, `missingPlaceholders`, address join, bracket segments; no `entityData`, residue |
| 7.1 to 7.7 | PASS | sniffing, SVG corpus, size limits, 13 pinned fonts, glyph rule, background |
| 8.1 | PASS | auth seed; access e2e 6 of 6 (link in Settings group) |
| 8.2, 8.3, 8.5 to 8.9 | PASS | 403 and `out_of_scope`, keyboard flow and labels, "(SAMPLE)" and registry details, PagePreview and `useLatestResult` tests, history, leave guard and Italian, auth seed |
| 8.4 | PASS, deployed p95 PEND (T40) | configurator e2e: the preview follows an edit without saving |
| 9.1 to 9.3 | PASS | expense table for `welld_ch`, schema-name test, the service names no caller |
| 10.1 | PASS | crm-api tests, contract test, T34 e2e; T35 sign-off recorded (`signoff/README.md`, owner, 2026-11-17) |
| 10.2, 10.3, 10.5, 10.6, 10.8 to 10.13 | PASS | crm-api tests, contract test (7 / 570), UI tests, T34 e2e |
| 10.4 | PASS, deployed p95 PEND (T40) | crm-api, UI, T34 e2e |
| 10.7 | PASS | crm-api, UI, T34 e2e (service stopped mid-session: notice, pages stay, Try again works) |
| 10.14 | PASS | crm-api, UI, T34 e2e (saved, never saved and read-only viewer) |

Counts: 79 ACs, 79 with an executed check, 0 FAIL, 74 PASS, 3 PASS with a deployed part pending T40 (3.8, 8.4, 10.4), 2 pending T40 (1.9, 1.10).

### Remaining

- **Defects:** D13 (medium, FAIL because of it), D12 (info, open).
- **Pending owner:** T40 and the owner-to-confirm decisions (as in round 3).
- **Tests added by me:** none. Two throwaway artefacts (a Playwright config keeping three web servers, a `direnv` stub) were not committed and are gone / outside the tree.

## Round 5 (2026-12-21)

Revision `3b1d5ff685f1659b8fc121b0c87e5e292fd22c1a` (main = origin/main, short `3b1d5ff6`), scope **full**, rigor production, run after `753fa5dd` (T40 done, AC-8.4 and
AC-10.4 evidence amended by the owner), `677bbe32` (D13 fix: cross-spawn 7.1.2 in `auth/bun.lock` and `crm-api/bun.lock`) and `3b1d5ff6` (a run trace). Between `cefbb886`
(round 4) and this revision no file under `letterhead-api/`, `letterheads-ui/`, `crm-ui/`, `crm-api/src`, `auth/src`, `shell/`, `operai-ui/` or `.github/` changed
(`git diff --stat cefbb886 HEAD` over those paths is empty), so round 4's product results are re-run here, not assumed. Same host as round 4 (macOS arm64, Rust 1.100.0,
bun 1.4.5, node 24.22.1, Playwright 1.61.1). My own stack: containers `lh-qe5-pg` (Postgres 17, :5495) and `lh-qe5-minio` (:9095); databases `letterhead_test`,
`letterhead_svc_lh_qe5`, `letterhead_svc_lh_qe5b`, `auth_lh_qe5`, `auth_test_lh_qe5`, `crm_lh_qe5`, `crm_test_lh_qe5`, `activities_lh_qe5`; buckets `letterhead`,
`letterhead-test-qe5`, `crm-qe5`, `activities-qe5`; services on 13001 (auth), 18084 (crm-api), 18087 (activities-api), 18088 (letterhead-api, a release binary of this
tree), previews on 15173 / 15181 / 15186. Every Playwright run had my own auth and CRM database URLs exported, a `direnv` stub first on `PATH` and a throwaway config
`shell/playwright.qe5.config.ts` (the repo's config with the web-server list cut to the shell, crm-ui and letterheads-ui), deleted afterwards.

### Verdict: PASS

D13 is closed by an executed check and nothing it touched broke. All 79 ACs have an executed check or, for the five that waited on T40, a recorded deployed
measurement that I judged and could not reproduce (I cannot reach production and did not call it). Every production gate is green. CI at the judged commit is green
(with a note on what it did and did not run). One new observation (a clock-boundary flake in a crm-api test, O5) and the standing E9 and D12.

| Check | Threshold | Actual | Result |
|---|---|---|---|
| D13: dependency audit, Bun backends (`bun audit` in `auth` and `crm-api`) | 0 critical | **0 critical in both.** auth: 17 vulnerabilities (11 high, 4 moderate, 2 low; was 20 with 1 critical); crm-api: 5 (3 high, 2 moderate; was 8 with 1 critical). The lockfile diff of `677bbe32` is exactly cross-spawn 7.0.6 to 7.1.2 in both files, nothing else | ✓ (D13 closed) |
| auth `tsc --noEmit`; `bun test` (own database `auth_test_lh_qe5`) | clean / all green | clean; 1 779 pass, 36 skip, 0 fail (same as round 4) | ✓ |
| crm-api `tsc --noEmit`; shared copies (`bun scripts/check-shared-copies.ts` at the repo root, and its test) | clean | clean; 38 groups in sync; 33 tests pass | ✓ |
| crm-api `bun test` (own database `crm_test_lh_qe5`) | all green | first full run: 2 406 pass, 4 skip, 2 fail (E9 and O5, below); second full run: **2 407 pass, 4 skip, 1 fail (E9 only)**, identical to round 4. O5's test passes 3 of 3 alone (48 of 48 in its file) | ✓ (E9, O5) |
| Contract test against my letterhead-api (`LETTERHEAD_REQUIRE_CONTRACT=1`, a service token minted at my auth, service database with an active letterhead for both entities) | green | 7 pass, 0 fail, 570 expects | ✓ |
| letterhead-api `cargo fmt --all --check` | clean | rc 0 | ✓ |
| letterhead-api `cargo clippy --workspace --all-targets --locked -D warnings` | 0 | rc 0 | ✓ |
| letterhead-api `cargo test --workspace --locked --no-fail-fast -- --skip conformance::` (DB and S3 required, `LETTERHEAD_REQUIRE_DB_TESTS=1`, real pg_dump 17 through `docker exec`, `LETTERHEAD_RESIDUE_REQUIRE_PG_DUMP=1`, `LETTERHEAD_REQUIRE_PDFIUM=1`) | all green | rc 0: 753 passed, 0 failed, 1 ignored (the manual script). No O4 race this time | ✓ |
| Conformance with pdfium 8125 | pixel diff <= 0.5 %, text equal, 1 pt control fails | max 0.3396 % (margin 0.1604, unchanged); 2 tests pass | ✓ |
| Worst-case tests in release, the CI step's own command (`LETTERHEAD_WORST_CASE_TESTS=1 cargo test --release -p letterhead-api --locked --test pool --test render -- --test-threads=1`) | green | pool 38 of 38, render 41 of 41, rc 0 | ✓ |
| Advisory scan (the `advisories` job's own command: cargo-audit 0.23.0, advisory database refreshed to 1 673 advisories, the same three ignores, `--deny unsound --deny yanked`) | rc 0 | rc 0; only the 7 allowed "unmaintained" warnings (bincode, paste, rustybuzz, ttf-parser, unsafe-libyaml, yaml-rust and one chrono notice). Ignore-facts: `cargo tree -i libsqlite3-sys` prints nothing; the only parent of quick-xml 0.38.4 is `citationberg` | ✓ |
| CI on the judged commit (`gh run list`, `3b1d5ff6`) | green | `letterhead-api` run 50885989728: `changed paths` success; `fmt, clippy, tests, golden corpus, conformance` **skipped** and `advisory scan` **skipped** (the workflow's path filter: this commit changed no file under `letterhead-api/` or the workflow); `changeset-check` run 50885989800 success. No other workflow ran (nothing pending, nothing red). The heavy jobs last ran, green, at `cefbb886` (run 50839712718), whose letterhead-api tree is byte-identical to this revision's; I re-ran all of their commands locally (rows above). `meetings-eval-live` run 50783440091 (commit `0982424`) is an old pending run of an unrelated workflow | ✓ (heavy jobs skipped by design, evidence at `cefbb886` plus the local re-run) |
| Secret scan (betterleaks, the repo's allowlist) | 0 real secrets | `betterleaks git` over `cefbb886..HEAD` (the three new commits): no leaks. `betterleaks dir` over a `git archive` of the tracked content of letterhead-api, letterheads-ui, crm-ui/src, crm-api/src, auth/src, shell/src, operai-ui/src, .github: 16 hits, the same count as round 4 and the same content (no file under those paths changed), all placeholders (compose / test database URLs, service-container passwords in the workflow, fake credentials inside tests) | ✓ |
| Dependency audit, JavaScript, 13 frontends (`pnpm audit --audit-level=critical`, plus the JSON critical count) | 0 critical | rc 0 and 0 critical in every one (shell, estimai-ui, refund-ui, admin-ui, notify-ui, inventory-ui, crm-ui, meetings-ui, projects-ui, letterheads-ui, accounting-ui, hours-ui, operai-ui) | ✓ |
| operai-ui lint / `tsc -b` / tests | green | rc 0 / rc 0 / 431 pass (35 files) | ✓ |
| letterheads-ui lint / `tsc -b` / tests | green | rc 0 / rc 0 / 566 pass (25 files) | ✓ |
| crm-ui lint / `tsc -b` / tests | green | rc 0 / rc 0 / 1 876 pass (101 files) | ✓ |
| shell lint / `tsc -b` / tests | green | rc 0 / rc 0 / 770 pass (48 files) | ✓ |
| `check-react-skew.mjs`; `check-changeset.test.mjs`; `check-changeset.mjs` (CI mode, `cefbb886..3b1d5ff6`) | OK | OK; 7 pass, 0 fail; "app code changed under auth, crm-api, matched changeset(s): .changeset/bun-services-cross-spawn-d13.md" | ✓ |
| `bun test tools/env-doctor/` | green | 310 pass, 0 fail | ✓ |
| Shell e2e, letterheads (access, browser contract, versions, configurator), real Chromium through the shell | green | **22 passed, 0 failed** (2.5 min) | ✓ |
| Shell e2e, T34 `crm-offer-wizard-service.spec.ts` (fresh service database `..._qe5b`, switch on, the spec's own relay; the "no letterhead" journey ran) | green | 9 passed, 0 skipped (43.7 s) | ✓ |
| design.md: states, a11y, reuse | all designed states present | walked by the 31 journeys above (empty entity, read-only, versions, history, conflict, refused values, preview-pane states, retries, not configured, Try the wizard); unit axe checks green; no new component duplicates a library one | ✓ |
| Exploratory UI pass | designed flows walked | the 31 Playwright journeys are the pass (real shell, real services); no separate manual session | ✓ |
| Mutation (changed lines) | production: the gate's threshold | `ADVISORY - not run`, as in rounds 3 and 4: the feature is merged (the merge-base diff of HEAD is empty), cargo-mutants is not installed, Stryker over 566 + 1 876 tests was not started. No survivors triaged | ADVISORY |
| Local latency, 10 pages (supporting; round 4's run, nothing under `letterhead-api/` changed) | preview p95 < 1 s, PDF p95 < 3 s | not re-measured here; round 4: preview p95 93 ms, PDF p95 41 ms. The deployed record below is what counts | supporting |
| Deployed measurements and regions (AC-1.9, AC-1.10, AC-3.8; AC-8.4 and AC-10.4 by the amended T40) | the owner's record meets the ACs | judged from `spike.md` § Measured on the deployed service (T40) and `tasks.md` T40, below; **not reproduced by me, I cannot reach production and called nothing** | ✓ (record judged) |

### The five ACs that waited on T40, judged against the record

What I read: `tasks.md` T40 (amended 2026-12-21 by the owner, Done 2026-12-21) and `spike.md` § "Measured on the deployed service (T40, 2026-12-21)" and § Not measured.

| AC | Requirement (spec.md) | Recorded evidence | Judgement |
|---|---|---|---|
| AC-1.9 | 10-page preview reply < 1 s at p95, on the deployed service, one caller at a time | 50 renders of a 10-page, 127-block document (`offer-it` x 2.35, 23 889 bytes) against `https://letterhead-api.operai.welld.io`: client p95 **662 ms** (p50 515, cold 589, max 755), the service's own `ms=` p95 **324 ms**; run 2026-12-21 16:33 UTC from a laptop in Switzerland, so the client figure includes the network and a 0.86 MB answer | **PASS** on the record (two measures agree, 662 ms is 34 % under the limit; server margin 3x) |
| AC-1.10 | 10-page PDF reply < 3 s at p95, same measure | 50 renders: client p95 **622 ms** (max 1 286 ms, one outlier; server max 218 ms), server p95 **206 ms** | **PASS** on the record (a 4.8x margin client side) |
| AC-3.8 | EU region, `no-store` on every render answer | service `letterhead-api` and its Postgres in `europe-west4-drams3a`, bucket `letterhead` in `ams` (both EU); `no-store` seen live in earlier rounds and re-run in the integration tests here (753 green); residency guard tests green | **PASS** (region from the record, header and guard from executed tests) |
| AC-8.4 | the configurator preview follows an edit within 2 s at p95 (the AC does not say "deployed") | owner decision recorded in T40: the local end-to-end proxy of T34 is the evidence, worst p95 **1.33 s** (configurator 4 pages: 466 / 476 ms); the configurator e2e journey ("the preview follows an edit without saving", keyboard-only) ran green here | **PASS** on the amended T40; the AC text does not require a deployed run, so no spec amendment is needed |
| AC-10.4 | the wizard preview follows the draft within 2 s at p95 | same record: 10 pages 524 / 546 ms, the 25-page worst case **1 323 / 1 330 ms**; `crm-offer-wizard-service` journeys (9) green here, the "previous pages stay, never blank" ones included | **PASS** on the amended T40, with the note below |

Note on AC-10.4 (not a defect): `spike.md` itself says the deployed service is about 2x slower server-side than the local proxy, so the 25-page worst case (1.33 s locally,
908 / 987 ms of it the service's own time) could approach or pass 2 s deployed. The owner accepted this on 2026-12-21 and left the CRM switch off (`LETTERHEAD_SERVICE_ENABLED`
still off in production), so no user sees it; the record asks for it to be timed by hand when the switch is turned on. I leave that as an open owner follow-up (O6), not a QE row.

### Closure

| Defect | Fix | Check run here | Result |
|---|---|---|---|
| D13 critical cross-spawn advisory in auth and crm-api (medium) | `677bbe32`: cross-spawn 7.1.2 in both `bun.lock` | `bun audit`: 0 critical in both (above); lockfile diff is that one line per file; auth `tsc` clean and 1 779 pass; crm-api `tsc` clean, 2 407 pass, only E9; shared copies and contract test green; CI `changeset-check` green with the new changeset | **Closed** |
| D12 (info) | none | `crm-api/src/offers/contentSchema.ts` still says "a disconnect does not cancel the request"; the per-person cap is still 2 | **Open, unchanged** |

### Defects

None open that fails a gate. D12 (info) stays open: the crm-api preview slot is held until the service answers, and `contentSchema.ts:67` words it as above.

### Environment faults and notes (not defects)

- **E9** (unchanged) `crm-api/src/offer-drafts/offerDrafts.preview.test.ts` "refuses to start with the switch on and no URL or no service client to reach it" fails here with
  `Expected: 1, Received: 0` on the "no service client" case: the child process runs in `crm-api/`, where bun loads the developer's local environment file, which holds a
  service client id. It is the one failing test of the crm-api suite, as in rounds 3 and 4. A clean checkout has no such file.
- **O5 (new, observation, test flake, not product).** In the first full crm-api run `generation.letterhead.test.ts` "with the switch on > takes the pages from the service: its
  bytes are the offer's PDF ..." failed at line 236 (`expect(Buffer.from(stored).equals(Buffer.from(await servicePdf()))).toBe(true)`); it passed in the second full run and 3 of 3
  alone (48 of 48). Root cause, shown with a script: the test builds the fake service's PDF twice (once when the fake answers, once for the comparison) with `pdf-lib`, whose
  `PDFDocument.create()` stamps CreationDate and ModDate from `new Date()` at one-second resolution; two documents made back to back are byte-equal, two made across a second
  boundary are not (script result: equal across 1.1 s: false; equal back to back: true). So the test fails whenever the clock second ticks between the two calls, a small chance
  per run (the test took 70 ms). It is not new in this commit range (the file is unchanged) and the product is unaffected; it is a latent flake that could redden CI once. Fix
  for a dev agent, not me: pass `{ updateMetadata: false }` / set the dates in `servicePdf()`, or build the expected PDF once and reuse its bytes.
- **E11** (unchanged) the contract test needs a letterhead-api database in which both entities have an active letterhead; after T34's journeys welld_it has none in the fresh
  database, so I ran the contract test against the other service database (the one the configurator e2e saved both letterheads into).
- **Isolation incident: none.** One slip, caught before any effect: my first Playwright start sourced a stale copy of my own stack script that still named round 4's
  database port 5494, where nothing listens, so the fixture failed with ECONNREFUSED at once and wrote nowhere; I fixed the script and re-ran. No dev database, bucket or
  production service was touched.

### Observations (not defects)

- **O2** The conformance margin is 0.1604 points (0.3396 % against 0.5 %), unchanged.
- **O6** (owner follow-up) Time the 25-page wizard preview by hand when crm-api's `LETTERHEAD_SERVICE_ENABLED` is turned on (see the note under AC-10.4).
- The heavy CI jobs were skipped at `3b1d5ff6` by the workflow's path filter, so the last CI run of the Rust service is `cefbb886`'s. That is correct behaviour; anyone reading "green" for this
  commit should read it as "nothing to run", backed by the identical tree.

### AC results (79)

| AC | Result | Proof that ran here |
|---|---|---|
| 1.1 to 1.8 | PASS | api integration (render, preview), conformance (max 0.3396 %), golden second render identical, layout pinning, contract test (7 / 570) |
| 1.9 | PASS | deployed p95 662 ms client / 324 ms server, from the T40 record (judged, not reproduced) |
| 1.10 | PASS | deployed p95 622 ms client / 206 ms server, from the T40 record (judged, not reproduced) |
| 2.1 to 2.4 | PASS | golden injection property and fuzz, engine world log, worker tests, image `url` / `path` refusal |
| 3.1 to 3.6 | PASS | byte-identical 401s, log test, refusals (413, 422, 301 pages), worst-case table tests (release, pool 38 / 38, render 41 / 41), reserved PDF slot, killed idle worker replaced (AC-3.4) |
| 3.7 | PASS | residue test with real pg_dump 17 |
| 3.8 | PASS | residency guard tests, `no-store` in the render tests, regions `europe-west4-drams3a` and `ams` from the T40 record |
| 4.1 to 4.9 | PASS | write, restore, router table, trigger refusals on real Postgres, TRUNCATE refused, change rows, `version_conflict`, `unknown_entity`, layout pinning |
| 5.1 to 5.9 | PASS | bounds, first and last page variants, rule, "Pagina {page} di {pages}", it / en, look options, `footer_overflow` |
| 6.1 to 6.6 | PASS | catalog, escapes, `missingPlaceholders`, address join, bracket segments; no `entityData`, residue |
| 7.1 to 7.7 | PASS | sniffing, SVG corpus, size limits, 13 pinned fonts, glyph rule, background |
| 8.1 | PASS | auth seed; access e2e 6 of 6 (link in the Settings group) |
| 8.2, 8.3, 8.5 to 8.9 | PASS | 403 and `out_of_scope`, keyboard flow and labels, "(SAMPLE)" and registry details, PagePreview and `useLatestResult` tests, history, leave guard and Italian, auth seed |
| 8.4 | PASS | configurator e2e (preview follows an edit without saving, keyboard only); p95 per the amended T40 (T34 proxy, worst 1.33 s; configurator 476 ms) |
| 9.1 to 9.3 | PASS | expense table for `welld_ch`, schema-name test, the service names no caller |
| 10.1 | PASS | crm-api tests (generation.letterhead 48 of 48 alone), contract test, T34 e2e; T35 sign-off recorded (`signoff/README.md`, owner, 2026-11-17) |
| 10.2, 10.3, 10.5, 10.6, 10.8 to 10.13 | PASS | crm-api tests, contract test (7 / 570), UI tests, T34 e2e |
| 10.4 | PASS | crm-api, UI, T34 e2e; p95 per the amended T40 (T34 proxy, worst 1.33 s) |
| 10.7 | PASS | crm-api, UI, T34 e2e (service stopped mid-session: notice, pages stay, Try again works) |
| 10.14 | PASS | crm-api, UI, T34 e2e (saved, never saved and read-only viewer) |

Counts: 79 ACs, 79 with an executed check or a judged record, **79 PASS, 0 FAIL, 0 waiting**.

### Remaining

- **Defects:** none that fails a gate. D12 (info, open).
- **Owner follow-ups:** O6 (time the 25-page preview when the CRM switch goes on), the owner-to-confirm decisions of round 3, and, for a dev agent, the O5 test flake (low).
- **Mutation:** ADVISORY, not run, for the standing reason.
- **Tests added by me:** none. Throwaway artefacts (a Playwright wrapper config, a `direnv` stub, a two-line pdf-lib script) were not committed; the config is deleted, the stub and script live in the session scratchpad.
- **Isolation and cleanup:** services on 13001, 18084, 18087, 18088 and the three previews were stopped (no listener left on any of those ports); containers `lh-qe5-pg` and `lh-qe5-minio` were removed, which removed all my databases and buckets; `shell/playwright.qe5.config.ts` deleted. I changed no tracked file except this one and committed nothing. `git status` at the end shows `specs/20261116-letterhead-service/security-report.md` as modified: not by me (the parallel security run).


## Round 6 (2026-12-22)

Revision `e50f1ec7eb7b63ae1937aff8cfeb051290fb1571` (main = origin/main, short `e50f1ec7`), scope **full**, rigor production. Since round 5 (`3b1d5ff6`): reports and run traces
(`7c3ab997`, `c2030f6f`), the owner's amendment A7-A10 in spec, plan, design and an ADR (`8ec0fceb`), test-only fixes from eval round 3 (`f6d70382`) and a tasks re-sync stamp
(`e50f1ec7`). `git diff --stat 3b1d5ff6..HEAD` over product code shows exactly: `letterhead-api/api/src/pool/job.rs` (+3) and `testing.rs` (+1), both the `Vanish` test layout under
`#[cfg(any(test, feature = "test-slow"))]`, `letterhead-api/api/tests/pool.rs` (+34), and two crm-api test files. No engine, letterheads-ui, crm-ui, shell or operai-ui source changed, so A7-A10
describe behaviour that was already in the tree at round 5; I verified it by reading the code and running its tests, not by assuming. Same host as round 5 (macOS arm64, Rust 1.100.0, bun 1.4.5, node 24.22.1,
Playwright 1.61.1). My own stack: containers `lh-qe6-pg` (Postgres 17, :5496) and `lh-qe6-minio` (:9096); databases `letterhead_test`, `letterhead_svc_lh_qe6`, `letterhead_svc_lh_qe6b`, `auth_lh_qe6`,
`auth_test_lh_qe6`, `crm_lh_qe6`, `crm_test_lh_qe6`, `activities_lh_qe6`; buckets `letterhead`, `letterhead-test-qe6`, `crm-qe6`, `activities-qe6`; services on 13001 (auth), 18084 (crm-api),
18087 (activities-api), 18088 (letterhead-api, a release binary of this tree), previews on 15173 / 15181 / 15186. Every Playwright run had my own auth and CRM database URLs exported, a `direnv`
stub first on `PATH` and a throwaway config `shell/playwright.qe6.config.ts` (the repo's config with the web-server list cut to the shell, crm-ui and letterheads-ui), deleted afterwards.

### Verdict: PASS

All 79 ACs have an executed check (or, for the five that waited on T40, the owner's recorded deployed measurement judged in round 5, unchanged). A7-A10 match the code, and each clause has an executed
check. O5 and E9 are closed, the D11a gap has its test (debug and release), the Vanish layout is not in the production binary. Every production gate is green and the heavy CI jobs ran green on this commit.
No defect open. Everything that could run ran; nothing is blocked. Mutation testing is ADVISORY, not run (reason below).

| Check | Threshold | Actual | Result |
|---|---|---|---|
| CI on the judged commit (`gh run list --commit e50f1ec7...`) | green | `letterhead-api` run 50918378067: `changed paths` success, **`fmt, clippy, tests, golden corpus, conformance` success** (it ran this time: the commit changed `letterhead-api/`), `advisory scan (cargo-audit, Cargo.lock)` success; `changeset-check` run 50918377942 success. Nothing pending or red | ✓ |
| letterhead-api `cargo fmt --all --check` | clean | rc 0 | ✓ |
| letterhead-api `cargo clippy --workspace --all-targets --locked -D warnings` | 0 | rc 0 | ✓ |
| letterhead-api `cargo test --workspace --locked --no-fail-fast -- --skip conformance::` (DB and S3 required, `LETTERHEAD_REQUIRE_DB_TESTS=1`, real pg_dump 17 through `docker exec`, `LETTERHEAD_RESIDUE_REQUIRE_PG_DUMP=1`, `LETTERHEAD_REQUIRE_PDFIUM=1`) | all green | rc 0: 753 passed, 0 failed (engine unit + golden corpus included). Note: the pool binary has a custom harness that treats `--skip conformance::` as a name filter, so it reports "0 tests, 39 filtered out" in this command (as in round 5); it is run on its own in the next rows | ✓ |
| Pool tests in debug, on their own (`cargo test -p letterhead-api --locked --test pool`) | green incl. the new D11a test | 39 passed, 0 failed, 0 filtered out; `pool_answers_worker_failed_when_the_worker_dies_under_the_job_and_serves_the_next` ok (0.1 s); `real_worker_refuses_a_test_layout` ok (2.9 s) | ✓ |
| Worst-case tests in release, the CI step's own command (`LETTERHEAD_WORST_CASE_TESTS=1 cargo test --release -p letterhead-api --locked --test pool --test render -- --test-threads=1`) | green | pool **39 of 39** (the new test ok), render 41 of 41, rc 0 | ✓ |
| Vanish layout unreachable in production | not in the image | `TestLayout` and `pool::testing` are `#[cfg(any(test, feature = "test-slow"))]` (job.rs:404, mod.rs:35); `Dockerfile` builds `cargo build --release --locked -p letterhead-api` with no features; a fresh release build of exactly that command: `strings` finds no `vanish`, `marker-4711` or `"hog"` in the binary; `real_worker_refuses_a_test_layout` (the real binary refuses a `loop` job with `Failed` and ends) passes | ✓ |
| Conformance with pdfium 8125 | pixel diff <= 0.5 %, text equal, 1 pt control fails | max 0.3396 % (margin 0.1604, unchanged); rc 0 | ✓ |
| Advisory scan (the CI job's command: cargo-audit, advisory database 1 673 advisories, the same three ignores, `--deny unsound --deny yanked`) | rc 0 | rc 0; only the 7 allowed "unmaintained" warnings (bincode, chrono, paste, rustybuzz, ttf-parser, unsafe-libyaml, yaml-rust). `cargo tree -i libsqlite3-sys` prints nothing; the only parent of quick-xml 0.38.4 is `citationberg`. The CI `advisory scan` job is also green | ✓ |
| Dependency audit, Bun backends (`bun audit` in `auth` and `crm-api`) | 0 critical | **0 critical in both.** auth 18 (12 high, 4 moderate, 2 low), crm-api 6 (4 high, 2 moderate): one more high in each than round 5 with **unchanged lockfiles** (`git diff 3b1d5ff6..HEAD -- bun.lock` empty), i.e. advisories published since. The crm-api highs: deepmerge-ts (Prisma tooling), effect <= 3.22.0 ReDoS in `Schema.TemplateLiteral` (crm-api never uses `Schema.TemplateLiteral`: grep finds no use), mysql2 x2 and valibot (all reached only through the `prisma` dev CLI, not a runtime path; the services use `pg`). None is in the feature's reachable code | ✓ (O7) |
| Dependency audit, JavaScript, 13 frontends (`pnpm audit --audit-level=critical`, plus the JSON critical count) | 0 critical | rc 0 and 0 critical in every one (shell, estimai-ui, refund-ui, admin-ui, notify-ui, inventory-ui, crm-ui, meetings-ui, projects-ui, letterheads-ui, accounting-ui, hours-ui, operai-ui) | ✓ |
| Secret scan (betterleaks, the repo's allowlist) | 0 real secrets | `betterleaks git` over `3b1d5ff6..HEAD`: no leaks. `betterleaks dir` over a `git archive` of letterhead-api, letterheads-ui, crm-ui/src, crm-api/src, auth/src, shell/src, operai-ui/src, .github: 16 hits, the same count as rounds 4 and 5, placeholders only | ✓ |
| auth `tsc --noEmit`; `bun test` (own database `auth_test_lh_qe6`) | clean / all green | clean; 1 779 pass, 36 skip, 0 fail | ✓ |
| crm-api `tsc --noEmit`; `bun test` (own database `crm_test_lh_qe6`) | clean / all green | clean; **2 408 pass, 4 skip, 0 fail** (round 5: 2 407 pass and E9 failing: E9 is gone) | ✓ |
| O5 closed: `generation.letterhead.test.ts` repeated | stable | 6 of 6 runs 48 pass, 0 fail, plus the full run above. The fix (`f6d70382`) pins both PDF dates (`setCreationDate`, `setModificationDate`) so a build across a second boundary no longer differs | ✓ (O5 closed) |
| E9 closed: `offerDrafts.preview.test.ts` | green | 32 pass, 0 fail; the boot child now runs with `--no-env-file`, so the "no service client" case sees only the test's own environment | ✓ (E9 closed) |
| Shared copies (`bun scripts/check-shared-copies.ts`, and its test) | in sync | 38 groups in sync; 33 pass, 0 fail | ✓ |
| Contract test against my letterhead-api (`LETTERHEAD_REQUIRE_CONTRACT=1`, a service token minted at my auth, a database with an active letterhead for both entities) | green | 7 pass, 0 fail, 570 expects | ✓ |
| operai-ui / letterheads-ui / crm-ui / shell: lint, `tsc -b`, tests | green | all rc 0; 431 (35 files) / 566 (25) / 1 876 (101) / 770 (48) pass, 0 fail | ✓ |
| `check-react-skew.mjs`; `check-changeset.test.mjs`; `bun test tools/env-doctor/` | OK | OK; 7 pass; 310 pass, 0 fail. CI `changeset-check` on this commit success | ✓ |
| Shell e2e, letterheads (access, browser contract, versions, configurator) through the shell | green | **22 passed, 0 failed** (2.5 min); frontends built by the config's own `build && preview` | ✓ |
| Shell e2e, T34 `crm-offer-wizard-service.spec.ts` (fresh service database `..._qe6b`, switch on, the spec's own relay) | green | 9 passed, 0 skipped (43.5 s) | ✓ |
| A7-A9 controls, user-visible, through the real shell (a throwaway spec of mine, deleted, not committed: see below) | controls exist, reach the preview request, persist | passed: two "Distance from the body (mm)" inputs, the "Document title" group, `Inter` among the body font options; a preview request carried `look.title.size = 28`, `fonts.body = "Inter"` and `variants.default.header.gapMm = 12.5` and answered 200; 41 mm refused at save; 12.5 saved, and version n+1 read back from the service holds `gapMm` 12.5, `look.title.size` 28, `fonts.body` "Inter" | ✓ |
| design.md (incl. Amendment 9): states, a11y, reuse | all designed states present | walked by the 31 journeys above plus the A7-A9 spec; the configurator e2e "every control has a visible label and a name, and is reached by Tab (AC-8.3)" passes with the new inputs in the form; unit axe checks green; no new component duplicates a library one | ✓ |
| Exploratory UI pass | designed flows walked | the 32 Playwright journeys are the pass (real shell, real services); no separate manual session | ✓ |
| Mutation (changed lines) | production: the gate's threshold | `ADVISORY - not run`. Feature merged, so the merge-base diff is empty; cargo-mutants is not installed (and the engine suite is 750+ tests with a Typst world, hours per run). I did attempt Stryker on the A8/A9 files of letterheads-ui (`run-mutation.sh letterheads-ui --mutate src/components/VariantCard.tsx --mutate src/lib/formState.ts --install`): it exited 2 before mutating, "Failed to resolve import `@operai/ui`" in the Stryker sandbox (the library is a `link:../operai-ui` devDependency, which the sandbox copy does not carry). Fixing that means a Stryker config for the repo, which is not mine to add. package.json and lockfile were restored byte for byte, `.stryker-tmp` removed. No survivors triaged | ADVISORY |
| Deployed measurements and regions (AC-1.9, AC-1.10, AC-3.8; AC-8.4 and AC-10.4 by the amended T40) | the owner's record meets the ACs | unchanged since round 5 (`spike.md` § Measured on the deployed service, `tasks.md` T40); not reproduced, I cannot reach production and called nothing | ✓ (record judged) |

### A7-A10 against the code (the new and changed ACs)

I read the amendment text and compared each number, default and placement with the code, and ran or read the check that covers each clause.

| Amendment / AC | Document says | Code says | Executed check | Result |
|---|---|---|---|---|
| A7 / AC-7.5: Inter in the closed list, SIL OFL, 15 font files | Inter joins DM Sans, DM Mono, Syne, Ubuntu, Noto Serif; 15 files | `engine/fonts/` holds 15 `.ttf` (DM Mono 3, DM Sans 2, Inter 2 variable, Noto Serif 2, Syne 1, Ubuntu 5) and `Inter-OFL.txt`; `Font::Inter` | `layout/tests.rs`: `LAYOUT_1_FONTS.len() == 15`, one face per file, Inter prints (`family == "Inter"`, accents), the pinned-font hashes; `config/tests.rs`: `"Inter"` accepted, `"inter"`, `"INTER"`, `"Inter Tight"`, `"Inter Display"` refused; letterheads-ui catalog fixtures and the three font selects list `Inter`; my A7 e2e check | ✓ |
| A8 / AC-5.2: `gapMm` 0-40 mm per header and footer, default 3, counted in the fit check; "after the vertical alignment" | bounds 0-40, default 3 | `bounds::GAP_MM = 0..=40`, `DEFAULT_GAP_MM = 3.0`, `#[serde(default = "default_gap_mm")]`, validated at `/variants/*/header|footer/gapMm`; layout passes `gap` to the frame; the field order is `valign, gapMm, rule` (`validate.rs` FRAME) | `config/tests.rs`: range edges at all four pointers, a stored config without `gapMm` reads as 3 and re-serialises with 3, explicit values 12.5 and 0 kept; `layout/frame/tests.rs`: header or footer moves exactly by the distance (7 mm, 3 mm, 14 mm checked to 0.05 pt) and the body does not move, a stored-without config draws byte-identically to an explicit 3, AC-5.3 overflow at 17 mm ok / 18 mm refused in a 25 mm margin, save-time `check_fit` uses the distance; `VariantCard.test.tsx` (input, pointer, value, refusal); e2e (above) | ✓ |
| A9 / AC-5.9: document title 8-36 pt, weight, colour, default 20 pt bold black, heading font | bounds and default as stated | `TITLE_SIZE_PT = 8..=36`, defaults 20 / bold / `000000`, `Look.title` serde default, "drawn in the heading font" | `config/tests.rs`: size bounds, set beside the headings, absent member gets the default (validate and read-back), colour lower-cased, bad title names its member, a title problem does not hide others; `fieldPath.test.tsx` (names, "use a number between 8 and 36 pt", order after Heading 3 and before Body); `ConfiguratorPage.save.test.tsx` (group after Heading 3 and before Body text, save, stored-without default `{20, true, 000000}`, refusal); e2e (above) | ✓ |
| A10 / AC-1.5: `Paragraph.checkbox` | optional boolean, drawn once before the text as a square outline; older letterhead-api refuses it | optional, serialised only when true | `content/tests.rs`: a non-boolean is `wrong_type` at the member; layout tests draw it (golden corpus byte-identical, `layout.lock` re-recorded, per the ADR amendment); crm-api option-line tests and the T34 e2e | ✓ |
| ADR amendment, plan amendment, design Amendment 9, tasks stamp | match the above | the plan's "fit = margin - 5 mm - gapMm - rule thickness" matches the AC-5.3 test arithmetic (25 - 5 - 3 = 17 mm of room at gap 3 with an 8 pt line; 17 ok, 18 not) | read and compared | ✓ |

Mismatches found between documents and code: none. One wording point, not a defect: the ADR's older bullet says "fit = margin - 8 mm"; the amendment under it correctly marks the 3 mm as the default of `gapMm`, so the line stays true only at the default gap. The design's Amendment 9 says the gap input comes "after the vertical alignment and before the rule", which is the order of the validator's member list. There is no e2e journey of the repo that exercises the three new controls (the committed e2e only reaches them in the all-controls label journey); the unit and component tests cover them, and my throwaway spec proved them end to end. A permanent journey would be a cheap addition for a dev agent (observation O8, not a gap in any AC).

### Closure of round 5's open items

| Item | Check run here | Result |
|---|---|---|
| O5 (generation.letterhead.test.ts flake, low) | `f6d70382` fixes the PDF dates; 7 runs green | **Closed** |
| E9 (preview boot test reads a developer's local environment file) | `f6d70382` adds `--no-env-file`; 32 of 32 and the full crm-api suite 0 fail | **Closed** |
| D11a (no test for a worker dying under a job, from eval round 3) | `pool_answers_worker_failed_when_the_worker_dies_under_the_job_and_serves_the_next`: answers 503 `worker_failed` (PoolError::WorkerFailed) in under 10 s, the dead pid is gone, the next job is served by another worker; passes in debug (39 of 39) and release (39 of 39) | **Closed** |
| D12 (info) | `crm-api/src/offers/contentSchema.ts` wording and the per-person cap of 2 unchanged | **Open, info** |

I did not break the new test to see it fail: `Vanish` makes the worker `exit(9)` on receipt, so the assertion `error == WorkerFailed` can only hold if the pool's pipe-closed path runs; a pool that hung would fail the 10 s bound and one that panicked would abort the harness.

### AC results (79)

| AC | Result | Proof that ran here |
|---|---|---|
| 1.1 to 1.8 | PASS | api integration (render, preview), conformance (max 0.3396 %), golden second render identical, layout pinning, contract test (7 / 570); 1.5 includes `checkbox` (A10) |
| 1.9, 1.10 | PASS | deployed p95 662 / 622 ms client from the T40 record (judged, not reproduced) |
| 2.1 to 2.4 | PASS | golden injection property and fuzz, engine world log, worker tests, image `url` / `path` refusal |
| 3.1 to 3.6 | PASS | byte-identical 401s, log test, refusals (413, 422, 301 pages), worst-case table tests (release, pool 39 of 39, render 41 of 41), reserved PDF slot, killed idle worker replaced (AC-3.4), worker dying under a job (new) |
| 3.7 | PASS | residue test with real pg_dump 17 |
| 3.8 | PASS | residency guard tests, `no-store` in the render tests, regions from the T40 record |
| 4.1 to 4.9 | PASS | write, restore, router table, trigger refusals on real Postgres, TRUNCATE refused, change rows, `version_conflict`, `unknown_entity`, layout pinning |
| 5.1 to 5.9 | PASS | bounds, first and last variants, rule, page-number text, it / en, look options; 5.2 `gapMm` and 5.9 `look.title` per the table above; `footer_overflow` / `header_overflow` with a distance |
| 6.1 to 6.6 | PASS | catalog, escapes, `missingPlaceholders`, address join, bracket segments; no `entityData`, residue |
| 7.1 to 7.7 | PASS | sniffing, SVG corpus, size limits, 15 pinned font files incl. Inter, glyph rule, background |
| 8.1 to 8.9 | PASS | auth seed, access e2e, keyboard flow and labels, preview states, history, leave guard and Italian, versions; 8.4 p95 per the amended T40 plus the configurator e2e |
| 9.1 to 9.3 | PASS | expense table for `welld_ch`, schema-name test, the service names no caller |
| 10.1 to 10.14 | PASS | crm-api tests (2 408, 0 fail), contract test (7 / 570), UI tests, T34 e2e 9 of 9 (service stopped mid-session, no letterhead, Try the wizard, read-only viewer) |

Counts: 79 ACs, 79 with an executed check or a judged record, **79 PASS, 0 FAIL, 0 waiting**.

### Defects

None open that fails a gate. D12 (info) stays open.

### Environment faults and notes (not defects)

- **E11** (unchanged) the contract test needs a letterhead-api database in which both entities have an active letterhead; after T34's journeys welld_it has none in the fresh `..._qe6b` database, so I ran the contract test against the other service database (both entities saved there by the configurator e2e).
- **E12** (new, tooling) Stryker cannot run on letterheads-ui because its sandbox does not resolve the `link:../operai-ui` dependency. It needs a repo Stryker config; not run, ADVISORY.
- **Isolation incident: none.** One of my own commands (`pkill -f target/release/letterhead-api`) is pattern-based; it matched only my own release binary, and no developer process was running on that path (checked by the ports I listened on and the containers present). I used PIDs and port-owner kills for everything else.

### Observations (not defects)

- **O2** The conformance margin is 0.1604 points (0.3396 % against 0.5 %), unchanged.
- **O6** (owner follow-up) Time the 25-page wizard preview by hand when crm-api's `LETTERHEAD_SERVICE_ENABLED` is turned on (see round 5).
- **O7** `bun audit` counts moved by one high each in auth (17 to 18) and crm-api (5 to 6) with identical lockfiles: new advisories, all in Prisma-tooling or unused-API paths. Watch, no critical.
- **O8** Add one committed e2e journey for the gap, document title and Inter controls (my throwaway spec is a model); the controls are unit-tested and e2e-proven only by my uncommitted run.
- **O9** Round 5 wrote "13 pinned fonts" in AC 7.1 to 7.7; the engine pins 15 font files (Inter's two included) and `layout/tests.rs` asserts 15. A reporting slip of mine, not a code change.

### Remaining

- **Defects:** none that fails a gate. D12 (info, open).
- **Owner follow-ups:** O6, and the owner-to-confirm decisions of round 3.
- **Mutation:** ADVISORY, not run (reason in the table).
- **Tests added by me:** none committed. A throwaway Playwright spec for A7-A9 (`shell/e2e/zz-qe6-amendments.spec.ts`) passed once and was deleted; the throwaway config, scripts and stub live in the session scratchpad.
- **Isolation and cleanup:** services on 13001, 18084, 18087, 18088 and the three previews were stopped (no listener left on any of those ports or on 5496 / 9096); containers `lh-qe6-pg` and `lh-qe6-minio` removed (all my databases and buckets with them); `shell/playwright.qe6.config.ts` and `letterheads-ui/.stryker-tmp` deleted. No dev database, bucket, container or production service was touched. I changed no tracked file except this one and committed nothing; `git status` shows `security-report.md` as modified, not by me (the parallel security run).

## Round 7 (2026-12-22)

Revision `a72438ebb6b868b5d0e6d3890f804e4d86e6c4f5` (main = origin/main, short `a72438eb`), scope **full**, rigor production. Verdict: **PASS**.

**Code identity.** `git diff --stat e50f1ec7 a72438eb -- . ':!specs' ':!docs' ':!.forge'` is empty: no code, test, lockfile or config changed since round 6. The only changes are `583c9bb1` (reports, run trace) and `a72438eb` (wording: "owner to confirm" to "owner confirmed 2026-12-22" in spec, plan, design, tasks and five ADRs, plus one new spec amendment entry). The gates below were re-run anyway, on this tree.

**Isolation.** Containers `lh-qe7-pg` (Postgres 17, :5497) and `lh-qe7-minio` (:9097); databases `letterhead_test`-style `letterhead_svc_lh_qe7`, `..._qe7b`, `auth_lh_qe7`, `auth_test_lh_qe7`, `crm_lh_qe7`, `crm_test_lh_qe7`, `activities_lh_qe7` and a Rust test database; buckets `letterhead`, `letterhead-test-qe7`, `crm-qe7`, `activities-qe7`; services 13001/18084/18087/18088, previews 15173/15181/15186 (all checked free first). Every Playwright run had my own auth and CRM database URLs exported and a `direnv` stub first on `PATH`. No dev database, container or production service was touched.

| Check | Threshold | Actual | Result |
|---|---|---|---|
| CI on a72438eb (`gh run list --commit`) | green | run 51001440939 `letterhead-api`: `changed paths` success; `fmt, clippy, tests, golden corpus, conformance` and `advisory scan` **skipped** by the path filter (docs-only commit). The same jobs ran green on the identical code at e50f1ec7 (run 50918378067). Local runs below are the evidence for this tree | ✓ |
| `cargo fmt --all --check`; `cargo clippy --workspace --all-targets --locked -D warnings` | clean | rc 0; rc 0 | ✓ |
| `cargo test --workspace --locked --no-fail-fast -- --skip conformance::` (DB+S3, real pg_dump 17, pdfium required) | green | 753 passed, 0 failed | ✓ |
| Pool tests on their own, debug | green | 39 of 39, incl. `pool_answers_worker_failed_when_the_worker_dies_under_the_job_and_serves_the_next` | ✓ |
| Worst-case release tests (CI step's command) | green | pool 39 of 39, render 41 of 41 | ✓ |
| Vanish test layout absent from the production binary | none | fresh `cargo build --release --locked -p letterhead-api`; `strings` finds no `vanish` / `marker-4711` | ✓ |
| Conformance (pdfium) | <= 0.5 %, 1 pt control fails | max 0.3396 % (margin 0.1604), unchanged | ✓ |
| cargo-audit 0.23.0, the CI command (1 673 advisories, 3 ignores, deny unsound/yanked) | rc 0 | rc 0; 7 allowed "unmaintained" warnings; `cargo tree -i libsqlite3-sys` empty; quick-xml 0.38.4 parent only `citationberg` | ✓ |
| `bun audit` auth / crm-api | 0 critical | 0 critical; auth 18 (12 high), crm-api 6 (4 high): identical to round 6 | ✓ (O7) |
| `pnpm audit --audit-level=critical`, 13 frontends | 0 critical | rc 0 and 0 critical in all 13 | ✓ |
| auth `tsc`; `bun test` (own DB, clean environment) | clean / green | clean; 1 779 pass, 36 skip, 0 fail | ✓ |
| crm-api `tsc`; `bun test` (own DB, clean environment) | clean / green | clean; 2 408 pass, 4 skip, 0 fail | ✓ |
| Contract test vs my letterhead-api (`LETTERHEAD_REQUIRE_CONTRACT=1`, service token from my auth) | green | 7 pass, 570 expects | ✓ |
| Shared copies; its test | in sync | 38 groups in sync; 33 pass | ✓ |
| operai-ui / letterheads-ui / crm-ui / shell: lint, `tsc -b`, tests | green | all rc 0; 431 / 566 / 1 876 / 770 pass, 0 fail | ✓ |
| react skew; changeset test; env-doctor | OK | OK; 7 pass; 310 pass, 0 fail | ✓ |
| Shell e2e, letterheads (access, browser contract, versions, configurator) | green | 22 passed, 0 failed (2.5 min) | ✓ |
| Shell e2e, `crm-offer-wizard-service.spec.ts` (fresh service DB) | green | 9 passed (45 s) | ✓ |
| design.md states, a11y, reuse | present | walked by the 31 journeys above; unchanged code since round 6 | ✓ |
| Mutation (changed lines) | production: gate threshold | `ADVISORY - not run`: feature merged (empty merge-base diff), no cargo-mutants, Stryker cannot resolve `link:../operai-ui` (round 6, E12); no config of mine can fix it | ADVISORY |
| Deployed measurements (AC-1.9, 1.10, 3.8, 8.4, 10.4) | owner record meets ACs | unchanged `spike.md` / `tasks.md` T40 record; not reproduced | ✓ (record judged) |

**Newly approved text against the code.** I read the a72438eb diff in full: every change is a marker word, one new spec amendment entry, and plan batch 3's sentence "where it and the sections above disagree, this section is the approved text". I re-checked each place batch 3 says it overrides, against the code:
- Worker RSS cap 2 GiB (`DEFAULT_RSS_CAP_MB = 2048`, pool/mod.rs:71), not the older 1 GiB; container 5 GB / 2 vCPU (`.railway/railway.ts:134`), not 1 GiB workers.
- Error-code tables: 10 asset reasons (`Reason::ALL: [Reason; 10]`), CORS on person routes only with credentials, `Retry-After` exposed and max-age 600 (routes/mod.rs), crm-api `MAX_PREVIEWS_IN_FLIGHT_PER_PERSON = 2`. Covered by the 753 Rust and 2 408 crm-api tests above.
- Pool: reserved PDF slot, fit check as a pool job (so a save can answer 429/503/504): pool tests and render tests above.
- T53 (try-preview always on the service path): wizard e2e AC-10.14 test passes.
No AC reads differently now than at round 6: the amendments were already the behaviour I verified against, and the stale sections batch 3 lists are exactly the ones the tests contradict.
- **AC-1.3 under A6.** The A6 rule (PDF text may omit characters the font lacks, no more than reported) is what the conformance test asserts (text equal, unprintable characters reported); passes with the corpus's unprintable fixture.
- **Documentation inconsistency (info, not a code defect).** The approval did not reach two places in spec.md: AC-1.3's inline note still says "amendment A6, orchestrator-proposed — owner to confirm", and the A6 body's last sentence still says "Not owner-approved". Only A6's heading was changed. A reader of AC-1.3 will see "to confirm" beside an approved amendment. Wording only; for the spec owner to tidy (I do not edit spec.md).

**AC results.** 79 ACs, same mapping as round 6, each with an executed check or the judged T40 record: **79 PASS, 0 FAIL**.

**Defects:** none. **Environment notes:** (a) my first `bun test` of auth ran with the stack's exported rate-limit environment and failed 15 tests (rate-limit and service-audience cases); re-run in a clean environment (`env -i`, own `DATABASE_URL`) it is 0 fail. That is my environment, not a defect; (b) D12 (info) stays open; E11 and E12 as in round 6.

**Observations.** O6 (time the 25-page wizard preview by hand when `LETTERHEAD_SERVICE_ENABLED` is turned on), O7, O8 (a committed e2e journey for gap, document title and Inter controls) unchanged. New O10: the two stale "to confirm" notes in spec.md above.

**Cleanup.** All my service processes stopped (no listener on 13001/18084/18087/18088/15173/15181/15186); containers `lh-qe7-pg` and `lh-qe7-minio` removed with their databases and buckets; throwaway `shell/playwright.qe7.config.ts` deleted. I changed no tracked file except this one and committed nothing; `security-report.md` shows modified, not by me (the parallel security run).

## Round 8 (2026-12-22)

Revision `082462c9a08b091461f20659577df6105f673be9` (main = origin/main, short `082462c9`), scope **full**, rigor production. Verdict: **PASS** (round 8, 2026-12-22).

**Code identity.** `git diff --stat a72438eb 082462c9 -- . ':!specs' ':!docs' ':!.forge'` is empty: the only changes are `291aeb4b` (reports, run trace) and `082462c9` (spec.md wording, 6 lines). No code, test, lockfile or config changed since round 7. The gates below were re-run on this tree anyway.

**O10 closed.** spec.md AC-1.3's inline note now reads "amendment A6, orchestrator-proposed, owner confirmed 2026-12-22" and the A6 entry ends "Owner-approved 2026-12-22; the scope is unchanged." A grep for "owner to confirm" and "Not owner-approved" over spec.md finds nothing. ("orchestrator-proposed" stays, as history of who proposed it.)

**Isolation.** Containers `lh-qe8-pg` (Postgres 17, :5498) and `lh-qe8-minio` (:9098); databases `letterhead_test`, `letterhead_svc_lh_qe8`, `..._qe8b`, `auth_lh_qe8`, `auth_test_lh_qe8`, `crm_lh_qe8`, `crm_test_lh_qe8`, `activities_lh_qe8`; buckets `letterhead`, `letterhead-test-qe8`, `crm-qe8`, `activities-qe8`; services 13001 / 18084 / 18087 / 18088, previews 15173 / 15181 / 15186 (all checked free first; notify's URL pointed at the unused 18981, because 18081 belongs to another process). Every Playwright run had my own auth and CRM database URLs exported and the `direnv` stub first on `PATH`. No dev database, container or production service was touched; I read no dotenv file.

| Check | Threshold | Actual | Result |
|---|---|---|---|
| CI on 082462c9 (`gh run list --commit`) | green | run 51006537045 `letterhead-api`: `changed paths` success; `fmt, clippy, tests, golden corpus, conformance` and `advisory scan` **skipped** by the path filter (docs-only commit). The same jobs ran green on the identical code at e50f1ec7 (run 50918378067). Local runs below are the evidence for this tree | ✓ |
| `cargo fmt --all --check`; `cargo clippy --workspace --all-targets --locked -D warnings` | clean | rc 0; rc 0 | ✓ |
| `cargo test --workspace --locked --no-fail-fast -- --skip conformance::` (DB+S3, real pg_dump 17, pdfium required) | green | 753 passed, 0 failed | ✓ |
| Worst-case release tests (CI step's command) | green | pool 39 of 39, render 41 of 41 | ✓ |
| Vanish test layout absent from the production binary | none | `cargo build --release --locked -p letterhead-api` (up to date); `strings` finds no `vanish` / `marker-4711` | ✓ |
| Conformance (pdfium) | <= 0.5 %, 1 pt control fails | 2 passed; max 0.3396 % (margin 0.1604), unchanged | ✓ |
| cargo-audit 0.23.0, the CI command (1 673 advisories, 3 ignores, deny unsound/yanked) | rc 0 | rc 0; 7 allowed "unmaintained" warnings; `cargo tree -i libsqlite3-sys` empty; quick-xml 0.38.4 parent only `citationberg` | ✓ |
| `bun audit` auth / crm-api | 0 critical | 0 critical; auth 18 (12 high), crm-api 6 (4 high): identical to rounds 6 and 7 | ✓ (O7) |
| `pnpm audit --audit-level=critical`, 13 frontends | 0 critical | rc 0 and 0 critical in all 13 | ✓ |
| auth `tsc`; `bun test` (own DB, clean `env -i`) | clean / green | clean; 1 779 pass, 36 skip, 0 fail | ✓ |
| crm-api `tsc`; `bun test` (own DB, clean `env -i`) | clean / green | clean; 2 408 pass, 4 skip, 0 fail | ✓ |
| Shared copies; its test | in sync | 38 groups in sync; 33 pass | ✓ |
| operai-ui / letterheads-ui / crm-ui / shell: lint, `tsc`, tests | green | all rc 0; 431 / 566 / 1 876 / 770 pass, 0 fail | ✓ |
| react skew; changeset test; env-doctor | OK | OK (13 frontends); 7 pass; all checks passed, 310 pass 0 fail | ✓ |
| Shell e2e, letterheads (access, browser contract, versions, configurator) | green | 22 passed, 0 failed (2.5 min) | ✓ |
| Shell e2e, `crm-offer-wizard-service.spec.ts` (fresh service DB) | green | 9 passed (45 s) | ✓ |
| Contract test vs a running letterhead-api | green | not re-run separately this round: the contract is exercised by the 22 + 9 e2e journeys and the 753 Rust tests; round 7's run (7 pass, 570 expects) was on identical code | ✓ (carried, code identical) |
| design.md states, a11y, reuse | present | walked by the 31 journeys above; unchanged code | ✓ |
| Mutation (changed lines) | production: gate threshold | `ADVISORY - not run`: feature merged (empty merge-base diff), no cargo-mutants, Stryker cannot resolve `link:../operai-ui` (round 6, E12) | ADVISORY |
| Deployed measurements (AC-1.9, 1.10, 3.8, 8.4, 10.4) | owner record meets ACs | unchanged `spike.md` / `tasks.md` T40 record; not reproduced | ✓ (record judged) |

**AC results.** 79 ACs, same mapping as rounds 6 and 7, each with an executed check or the judged T40 record: **79 PASS, 0 FAIL**. AC-1.3 under A6 is the conformance test above (text equal, unprintable characters reported), and its spec text is now consistent with the amendment.

**Defects:** none. **Environment notes:** (a) auth `bun test` run in a clean environment as in round 7; (b) D12 (info), E11, E12 as in round 6.

**Observations.** O6 (time the 25-page wizard preview by hand when `LETTERHEAD_SERVICE_ENABLED` is turned on), O7, O8 unchanged. O10 closed.

**Cleanup.** All service processes I started were stopped by listening pid (no listener on 13001 / 18084 / 18087 / 18088 / 15173 / 15181 / 15186); containers `lh-qe8-pg` and `lh-qe8-minio` removed with their databases and buckets; throwaway `shell/playwright.qe8.config.ts` deleted. I changed no tracked file except this one and committed nothing; `security-report.md` shows modified, not by me (the parallel security run).
