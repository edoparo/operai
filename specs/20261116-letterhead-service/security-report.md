---
spec: 20261116
stage: security
date: 2026-12-22
revision: 082462c9a08b091461f20659577df6105f673be9
scope: full
verdict: PASS WITH NOTES
trace_verdict: PASS
rounds: round 2 at 0982424 (PASS WITH NOTES), round 3 at cefbb886 (PASS WITH NOTES), round 4 at 3b1d5ff6 (PASS WITH NOTES), round 5 at e50f1ec7 (PASS WITH NOTES), round 6 at a72438eb (PASS WITH NOTES), round 7 at 082462c9 (PASS WITH NOTES, below; supersedes rounds 2 to 6)
supersedes: security-review.md (2026-11, REVIEW REQUIRED)
---

# Security review, round 2: letterhead-service (OWASP Top 10, 2021)

Re-review at `0982424` (main), run beside QE round 3 on the same revision. It re-checks every finding of
[security-review.md](security-review.md) (the 2026-11 review and its two delta reviews) and looks for new ones.

**Method and limits:** static read only; no build, test, database or write. `cargo-audit`, `cargo-deny` and `osv-scanner`
are not installed on the reviewing machine, so no advisory was looked up locally; the `advisories` job of
`.github/workflows/letterhead-api.yml` (pinned cargo-audit 0.23.0, weekly and on change, unsound and yanked denied, three
ignores each proven unreachable and re-checked by the next step) covers it in CI. Whether that job is green was not confirmed.

**Verdict: PASS WITH NOTES.** No critical, high or medium finding open; no new finding of low severity or above.

| Severity | Count | Items |
|---|---|---|
| critical | 0 | |
| high | 0 | |
| medium | 0 | |
| low | 8 | F1 residual (= N1, N6), F5, F6, F7, F9 residual, F10 residual (= N3), F11 |
| info | 4 | F12, F13, F14, N4 |

F11 and F13 are owner or acceptance decisions rather than defects.

## Status of F1–F15

| ID | Was | Status at `0982424` | Evidence |
|---|---|---|---|
| F1 | medium | Mostly fixed, low residual | PDF has a reserved worker slot (`letterhead-api/api/src/pool/sched.rs:87`); previews capped per person in crm-api (`crm-api/src/offers/contentSchema.ts:76,111`, `MAX_PREVIEWS_IN_FLIGHT_PER_PERSON = 2`). Residual: N1/N6 below; render-before-transaction not done |
| F2 | medium | Fixed | No `spawn_blocking(check_fit)` or `Semaphore` left in `routes/`; the fit check is a pool job (deadline, RSS cap, kill). Remaining `spawn_blocking`: `routes/write.rs:134`, `routes/render.rs:190` (N4, by design) |
| F3 | low | Fixed | `engine/src/assets/svg.rs:508-513`: `element_open` returns `SvgNotAllowed` while `in_style` |
| F4 | low | Fixed | `api/src/env.rs:182-183`, `:273-285`: `http` only to loopback, private, link-local or `*.internal` |
| F5 | low | Open | No Landlock, seccomp, uid drop or rlimit in `api/src`; worker is the same uid with a cleared environment |
| F6 | low | Open | `main.rs:158-174` one listener for both route sets; `.railway/railway.ts:132` exposes 8088 publicly; no header-read timeout |
| F7 | low | Open | `routes/write.rs:152-170`: `storage.put` before `insert_asset`, no cleanup if the insert fails |
| F8 | low | Fixed | `advisories` job in `.github/workflows/letterhead-api.yml` |
| F9 | low | Partly fixed | Advisories and changes jobs pin actions by SHA (lines 92, 198, 360, 373); `actions/checkout@v4` (185) and `actions/cache@v4` (218) still by tag (main test job, `contents: read`, no secrets); Dockerfile `FROM` (7, 34) and the postgres/minio images by tag |
| F10 | low | Partly fixed | Render pre-check in `crm-api/scripts/retire-uploaded-letterheads.ts:~100-120`; the script still trusts its own `switchOn`, the recoverable copy is a runbook step (N3) |
| F11 | low | Open, acceptable | `auth/service.rs:57-59`, `auth/person.rs:44-46` (`MAX_AGE` 10 min, `STALE_MAX` 60 min), as the other resource servers. Recommend recording as accepted |
| F12 | info | Open (owner decision) | Read routes not entity-scoped; only `canManage` uses scope (`routes/read.rs:123-131`) |
| F13 | info | Open (owner decision) | `routes/write.rs:101-108` falls back to the person's email as `actor_name` |
| F14 | info | Open | Non-AWS bucket residency is an operator-declared allowlist; confirm `ams` in the console before go-live |
| F15 | info | Still holds | Registry client `Policy::none()` and bounded reads (`registry/http.rs:200,34,156`); pin refresh bounded per process (`registry/cache.rs`); crm-api `$executeRaw`/`$queryRaw` are tagged templates; no `dangerouslySetInnerHTML`, `eval` or `sql.raw` in the scoped UI code; `unsafe_code = "forbid"` |

## Notes (low; A04/A05 hardening, none exploitable for data exposure)

- **F1 residual (N1, N6), A04, `letterhead-api/api/src/pool/sched.rs:101-104`.** Every CRM user reaches the service as
  `system:crm-api`, so the queue (4) and per-caller share (2) are shared by previews and PDFs and the reserved slot does not
  cover them: two active people holding previews can leave the next `generate` with 429, then 503. N6 widened the audience
  (try-preview is open to any `deal:financials` holder). crm-api has a per-person cap only, no global one.
  *Recommendation:* count waiting places per (caller, class) and reserve one queue place for PDFs; add a global in-flight
  preview cap in crm-api below `LH_WORKERS`. Before the switch is on for the whole sales team.
- **F5, A05.** Confine the worker (Landlock/seccomp or a distinct uid); matters only after a dependency bug.
- **F6, A05.** Private listener for `/v1/render/*` and `/v1/letterheads/status`; header-read and idle timeouts on the public one.
- **F7, A04.** Best-effort `delete_object` when `insert_asset` fails; cap the `read_body` pre-allocation and concurrent uploads.
- **F9 residual, A08.** Pin `actions/checkout@v4` (185) and `actions/cache@v4` (218) to SHAs; pin Dockerfile `FROM` to `@sha256:` digests.
- **N3 (rest of F10), A04, `crm-api/scripts/retire-uploaded-letterheads.ts:~96-101`.** `--apply` trusts the script's own
  `LETTERHEAD_SERVICE_ENABLED`, with no confirmation flag or archive copy; the runbook's `railway run --service crm-api`
  closes it in practice. *Recommendation:* `--i-have-a-copy`, or copy to an `archive/` key before the delete.

## Info

- **N4:** upload and image ingestion run in the supervisor with no deadline; they only read headers and rebuild SVG, and
  the F3 fix removed the known panic. Keep the SVG fuzz test.
- **N2:** CORS with credentials is correct while auth is header-only; re-review if a cookie or session is ever added.
- **N5:** `LH_WORKERS=2` serialises interactive work onto one worker: capacity, not a vulnerability.
- **N7:** stale `out_of_scope` comment at `crm-ui/src/lib/crmApi.ts:495-496`.
- **N8:** the `{id}` try-preview route answers 404 before body validation; reveals nothing beyond `GET /offer-templates/{id}`.

## Round 3 (2026-12-21, at `cefbb886`)

Re-review after fix round 3 (QE D7–D11), run beside QE round 4 on the same revision. Static read; no build, test, write or
database. **This time the dependency audits were run.**

**Verdict: PASS WITH NOTES.** 0 critical, 0 high, 0 medium, 8 low, 4 info: the open items of round 2, nothing new.

**What changed since `0982424`** (lockfiles, specs, `.forge` and changesets aside): four test files
(`crm-api/src/entity-profiles/letterheadUse.test.ts`, `letterhead-api/api/tests/pool.rs`, `letterhead-api/api/tests/render.rs`,
`shell/e2e/letterheads-access.spec.ts`), no production path; `letterhead-api/Cargo.lock` patch bumps (serde_json 1.0.157, url 2.5.9,
form_urlencoded 1.2.3, serde/serde_core/serde_derive 1.0.230, pin-project-lite 0.2.19); the 13 frontend lockfiles (vite 8.3.8,
cross-spawn 7.1.2, operai-ui postcss dedupe). Nothing under `letterhead-api/api/src`, `letterhead-api/engine`, `letterheads-ui/src`,
`.github/workflows/letterhead-api.yml` or the scoped TypeScript files changed, so round 2's findings and evidence stand.

**Dependency audits**

- `cargo-audit` 0.23.0, the CI job's command (`--deny unsound --deny yanked`, ignores RUSTSEC-2026-0194, -0195, -0459): **exit 0**,
  509 crates, no vulnerability, unsound or yanked crate. 7 allowed "unmaintained" warnings (bincode RUSTSEC-2025-0141, chrono
  RUSTSEC-2026-0543, paste RUSTSEC-2024-0436, rustybuzz RUSTSEC-2026-0206, ttf-parser RUSTSEC-2026-0192, unsafe-libyaml
  RUSTSEC-2024-0449, yaml-rust RUSTSEC-2024-0320): hygiene, no exploit path found. QE's D7 fixes are in the lockfile.
- `pnpm audit`: no critical in letterheads-ui, crm-ui, operai-ui or shell. Highs, none reachable from shipped code:

| App | High | Which | Reachable in production |
|---|---|---|---|
| letterheads-ui | 1 | `ws` via `@module-federation/vite` › dts-plugin | No: build/dev tooling |
| crm-ui | 1 | the same `ws` | No |
| operai-ui | 1 | `ws` via Storybook | No: Storybook only |
| shell | 17 | brace-expansion, js-yaml, nanoid, postcss, browserslist, source-map-js (eslint, typescript-eslint, postcss, autoprefixer, tailwind) and the same `ws` | No: lint and build time; none is in the browser bundle or a runtime server |

  Hygiene follow-up (not blocking): bump the dev-tool chains (eslint, postcss, `@module-federation/vite`) when convenient.

**F1–F15 / N1–N8 at `cefbb886`:** unchanged from round 2 (files unchanged): F2, F3, F4, F8 fixed (F8's command now reproduced
locally, clean); F1 low residual (= N1, N6); F5, F6, F7 open low; F9 and F10 (= N3) partly fixed, low; F11 open, acceptable (record
as accepted); F12, F13 owner decisions; F14 confirm `ams` in the console before go-live; F15 holds; N2, N4, N5, N7, N8 info. The
recommendations of round 2's notes stand as written. Not checked: whether CI's `advisories` job is green on `cefbb886`.

## Round 4 (2026-12-21, at `3b1d5ff6`)

Re-review after fix round 4 (D13) and T40. Static read plus dependency audits and a CI check; no build, test, write or database.

**Verdict: PASS WITH NOTES.** 0 critical, 0 high, 0 medium, 8 low, 4 info: the open items of rounds 2 and 3, nothing new.

**What changed since `cefbb886`:** `git diff --stat cefbb886..3b1d5ff6 -- letterhead-api letterheads-ui crm-api/src crm-ui/src auth/src shell/src operai-ui/src .github .railway` prints nothing, so the feature's code, workflow and IaC are unchanged and round 3's conclusions stand. The commits touched `auth/bun.lock` and `crm-api/bun.lock` (cross-spawn 7.0.6 to 7.1.2, one line each, with a changeset), two `.forge/runs` traces, and the spec docs (`spike.md`, `tasks.md`, QE and security reports).

**Dependency audits**
- `cargo-audit` 0.23.0, the CI job's command (`--deny unsound --deny yanked`, ignores RUSTSEC-2026-0194, -0195, -0459) on `letterhead-api/Cargo.lock`: **exit 0**, no vulnerability, unsound or yanked crate; the same 7 allowed "unmaintained" warnings as round 3.
- `bun audit`: **auth** exit 1, 17 (11 high, 4 moderate, 2 low), **0 critical**; **crm-api** exit 1, 5 (3 high, 2 moderate), **0 critical**. The critical cross-spawn advisory (GHSA-ghv9-86vm-4v8m) is gone (D13 fixed). The highs are fast-uri, mysql2, deepmerge-ts and effect in the Prisma-dev and OpenAPI chains, not feature code; neither service uses MySQL.
- `pnpm audit`: **0 critical** in letterheads-ui (1 high), crm-ui (1), operai-ui (1) and shell (17), all exit 1 because of highs. The `ws` DoS comes from `@module-federation/vite` dts-plugin or Storybook; the shell's 17 are eslint, postcss, tailwind and similar tooling. None is in the browser bundle or a production server.

**CI on `3b1d5ff6`:** the `letterhead-api` run (50885989728) is success, but only `changed paths` ran; the test and `advisory scan` jobs were skipped (no letterhead path changed). The last run that ran `advisory scan` is `cefbb886` (50839712718): success, with the same `Cargo.lock`, and the local run above agrees.

**Temporary `letterhead-perf` client (`753fa5dd`):** scope `letterhead:render` only, in `SERVICE_CLIENTS` about 3 minutes (16:31-16:34 UTC), secret a Railway variable on auth, never printed or committed. The repo holds only the client id, scope and variable name, no secret. Residue: `caller=system:letterhead-perf` lines in Railway logs, harmless. The reviewer could not verify removal; the main loop did (2026-12-21, after the run): `railway variables --service auth` lists no `LETTERHEAD_PERF_CLIENT_SECRET`, `SERVICE_CLIENTS` holds no `letterhead-perf` entry, and auth's `/health` answers 200. The reviewer also asked whether the run left letterhead rows: `perf/render-perf.ts` calls only `POST /v1/render/preview` and `POST /v1/render/pdf`, which render a request body and store nothing, so no row was written.

**Findings at `3b1d5ff6`:** F2, F3, F4, F8 fixed; F1 residual (N1, N6), F5, F6, F7 open (low); F9 and F10 partly fixed (low); F11 open, recommend recording as accepted; F12 and F13 owner decisions; F14 `ams` now recorded in `spike.md`; F15 holds; N2, N4, N5, N7, N8 info. The recommendations in round 2's notes stand as written. Process note: the temporary-client procedure in `infra/README.md` could add one line, "remove the client entry first, then the variable, and confirm both".

## Round 5 — 2026-12-21, at e50f1ec7 (diff 3b1d5ff6..e50f1ec7)

**Verdict: PASS WITH NOTES.** 0 critical, 0 high, 0 medium; the 8 low and 4 info findings of round 4 carry over unchanged
(no source file they concern was touched); nothing new. Read-only review by the OWASP reviewer, written here by the main loop.

- **A7–A10 (8ec0fceb) match the code's validation.** `Font` is a closed enum with `Inter` and the config structs deny
  unknown fields; `gapMm` is the closed range 0–40 (`bounds::GAP_MM`, `validate.rs:525`, NaN and non-numbers refused),
  default 3 mm when absent; `look.title` 8–36 pt through the headings' `heading_look` path (`validate.rs:313`), default
  20 pt black; `Paragraph.checkbox` boolean only (`WrongType` otherwise), member list closed; crm-api emits only
  `checkbox: true` on option lines. Problems carry a path and a code, never request text (AC-3.6 holds).
- **`TestLayout::Vanish` (f6d70382) is not reachable in production.** `TestLayout` and its handling are under
  `cfg(any(test, feature = "test-slow"))`; the Dockerfile builds `--release --locked -p letterhead-api` with no features and
  nothing else enables `test-slow`; in a release build the variant does not exist, so neither the HTTP validation nor the
  worker's decoder can name it.
- **crm-api test changes** (`--no-env-file` on a test child, fixed PDF dates): tests only, narrower exposure. No finding.

**Audits:** `cargo audit` with the workflow's exact command (0.23.0): exit 0, no vulnerability, 7 allowed unmaintained
warnings. `bun audit`: auth 18 (12 high), crm-api 6 (4 high), all through the Prisma CLI's dev chain (`@prisma/config`,
`@prisma/dev`; mysql2 is never loaded, the services run `@prisma/adapter-pg`); auth's highs not enumerated one by one.
`pnpm audit --prod`: letterheads-ui, crm-ui, operai-ui none; shell 3 (source-map-js high, parse5 high, semver moderate),
all on the path `better-auth > vitest > (@vitest/coverage-v8 | jsdom)` — checked by the main loop: test tooling the
shell's browser bundle does not import, so not reachable in production.

**CI on e50f1ec7:** `changeset-check` success; the `letterhead-api` workflow was still running at review time.

**Not checked:** `tests/pool.rs` beyond the change summary; no fresh run of the Rust or crm-api tests (QE's round 6 does).

## Round 6 — 2026-12-22, at a72438eb (diff e50f1ec7..a72438eb)

**Verdict: PASS WITH NOTES.** 0 critical, 0 high, 0 medium, 8 low, 4 info: the open items of rounds 2 to 5, nothing new.
Trace value `verdicts.security = "PASS"`, the 8 lows in `security.notes[]`. Read-only review.

**What changed.** `git diff --stat e50f1ec7 a72438eb -- . ':!specs' ':!docs' ':!.forge'` is empty: no code, workflow, IaC or
lockfile changed. The diff is the owner's confirmation of every 2026-11-17 amendment as built (wording) plus reports and a trace.

**The confirmed amendments, checked against the code.** None needs a new finding; approval does not close the recommendations below.
- **T53 try-preview** (`POST /offer-templates/{id}/try-preview`, `POST /offer-templates/try-preview`): the `reading` guard
  (`requireCapability(DEAL_FINANCIALS)`, `offerTemplates.routes.ts:86`), not `writing`; nothing saved; same `previewThroughService`;
  `previewCap` 2 in flight per person shared with the deal preview (`contentSchema.ts:76,111`). No new data is reachable (letterhead reads are
  not entity-scoped, F12; the registry is readable by any signed-in person). Approval widens the shared render pool's audience to every
  `deal:financials` holder: the N6 widening already under F1, still low. The unsaved route has no `{id}`, so N8 is not made worse.
- **Worker/memory ADR** (RSS cap 2 GiB, container 5 GB, one worker reserved for PDFs): `LH_WORKER_RSS_MB` default 2048 (`api/src/env.rs:31`,
  range 64–16384); `.railway/railway.ts:134` `memoryBytes: 5000000000`, 2 vCPU, one replica. A worker over the cap is killed (503
  `render_memory_exceeded`), the service stays up. The reserved slot protects the service-side PDF path, not CRM previews sharing the one
  `system:crm-api` caller: the F1 residual, unchanged. The env upper bound above the container is operator-set: hygiene, not a finding.
- **Rust-service ADR auth details:** verification unchanged (F4, F11); caches `MAX_AGE` 10 min, `STALE_MAX` 60 min (`auth/service.rs:57-59`,
  `auth/person.rs:44-46`).
- **Immutability ADR TRUNCATE:** `migrations/20261117000001_refuse_truncate.sql`, statement-level BEFORE TRUNCATE on all four permanent
  tables (a CASCADE from any is refused); dropping a table and a trigger-disabling superuser remain the accepted Tier 1 residual.
- **A6 and the preview/retirement decisions:** wording only; N3 unchanged.

**Carried findings at a72438eb.**

| ID | Sev | Status |
|---|---|---|
| F1 residual (N1, N6) | low | Open. One `system:crm-api` caller for previews and PDFs; crm-api has a per-person cap only; T53 widened the preview audience. Before the switch is on for the whole sales team: count waiting places per (caller, class) with a queue place reserved for PDFs, and a global in-flight preview cap in crm-api below `LH_WORKERS` |
| F2 | was medium | Fixed |
| F3, F4 | was low | Fixed |
| F5 | low | Open: no Landlock / seccomp / separate uid for the worker |
| F6 | low | Open: one public listener for render and status routes, no header-read timeout |
| F7 | low | Open: `storage.put` before `insert_asset`, no cleanup on insert failure |
| F8 | was low | Fixed (advisories job; reproduced clean locally) |
| F9 residual | low | Partly fixed: `actions/checkout@v4`, `actions/cache@v4` and the Dockerfile `FROM` lines pinned by tag |
| F10 residual (= N3) | low | Partly fixed: the retire script's `--apply` trusts its own switch, no archive copy or confirmation flag |
| F11 | low | Open, acceptable: recommend the owner record it as accepted |
| F12 | info | Owner decision: reads not entity-scoped; T53 relies on it by design |
| F13 | info | Owner decision: `actor_name` falls back to the email |
| F14 | info | `ams` recorded in `spike.md`; confirm in the console before go-live |
| F15 | info | Holds |
| N2, N4, N5, N7, N8 | info | Unchanged |

Lows: F1 residual, F5, F6, F7, F9 residual, F10 residual, F11, N3.

**Dependencies.** `cargo audit` 0.23.0 with the workflow's command: exit 0 (7 allowed "unmaintained" notices: bincode, chrono, paste,
rustybuzz, ttf-parser, unsafe-libyaml, yaml-rust). `bun audit`: auth 12 high / 4 moderate / 2 low, crm-api 4 high / 2 moderate, no
critical, all the Prisma CLI dev chain. `pnpm audit --prod`: letterheads-ui none; crm-ui 1 high (parse5) and shell 2 high / 1 moderate,
both via `better-auth > vitest`, test tooling not in the bundle; operai-ui not re-run (round 5: none). No critical anywhere.

**Not checked.** CI on a72438eb (no letterhead path changed, so its jobs are path-skipped); Rust and crm-api tests (QE's); operai-ui
`pnpm audit`; auth's individual advisories; live Railway limits (read from `.railway/railway.ts`).

## Round 7 — 2026-12-22, at 082462c9 (diff a72438eb..082462c9)

**Verdict: PASS WITH NOTES.** 0 critical, 0 high, 0 medium, 8 low, 4 info: the open items of rounds 2 to 6, nothing new, nothing
closed or made worse. Trace value `verdicts.security = "PASS"`, the 8 lows in `security.notes[]`. Read-only review.

**What changed.** `git diff --stat a72438eb 082462c9 -- . ':!specs' ':!docs' ':!.forge'` is empty: no code, workflow, IaC or lockfile
changed. `spec.md` changed in two places: AC-1.3's inline note and the A6 body now say A6 is owner-confirmed (2026-12-22).

**Does confirming A6 have security bearing? No.** It records behaviour already built.
- A PDF's extracted text may leave out characters the font lacks (pdfium cannot extract a `.notdef` glyph), only when the answer reports
  unprintable characters, at most as many as reported, never changed, added or reordered.
- The count is wired end to end: the engine counts them (`engine/src/render.rs:199-211`, `layout::inspect::unprintable_characters`), the
  service sets the `Unprintable-Characters` header (`api/src/routes/render.rs:448`) and `unprintableCharacters` in the preview JSON (`:480`),
  crm-api reads both and refuses an answer without the count (`lib/letterheadClient.ts:194-204`, `:343-367`), and passes it on
  (`offers/contentSchema.ts:212`).
- No concealment path: the omission is in text extraction only; the page is drawn from the same compile, so a missing character shows as the
  font's visible missing-glyph mark in the PDF and the preview; a signer reads the pixels, whose comparison and page count AC-1.3 keeps; a
  caller cannot choose which characters drop. `blocks.ts:459` avoids U+25A1, so the checkbox never counts as unprintable.
- Observation, info only (N3 / F12 territory, not a finding): no crm-api generate or send path was found that refuses a PDF with a non-zero
  `unprintableCharacters`, so search or copy-paste of a contract PDF can see fewer characters than are drawn. A refusal or confirmation at
  generate when the count is above 0 would make it a hard guarantee. Not every generate call site was traced.

**Carried findings at 082462c9.**

| ID | Sev | Status |
|---|---|---|
| F1 residual (N1, N6) | low | Open. One `system:crm-api` caller for previews and PDFs, a per-person preview cap only. Before the switch is on for the whole sales team: waiting places per (caller, class) with one reserved for PDFs, and a global in-flight preview cap in crm-api below `LH_WORKERS` |
| F2 | was medium | Fixed |
| F3, F4 | was low | Fixed |
| F5 | low | Open: no Landlock / seccomp / separate uid for the worker |
| F6 | low | Open: one public listener for render and status routes, no header-read timeout |
| F7 | low | Open: `storage.put` before `insert_asset`, no cleanup on insert failure |
| F8 | was low | Fixed (advisories job) |
| F9 residual | low | Partly fixed: `actions/checkout`, `actions/cache` and the Dockerfile `FROM` lines pinned by tag |
| F10 residual (= N3) | low | Partly fixed: the retire script's `--apply` trusts its own switch, no archive copy or confirmation flag |
| F11 | low | Open, acceptable: recommend the owner record it as accepted |
| F12 | info | Owner decision: reads not entity-scoped |
| F13 | info | Owner decision: `actor_name` falls back to the email |
| F14 | info | `ams` recorded in `spike.md`; confirm in the Railway console before go-live |
| F15 | info | Holds |
| N2, N4, N5, N7, N8 | info | Unchanged |

Lows: F1 residual, F5, F6, F7, F9 residual, F10 residual, F11, N3.

**Dependencies.** `cargo audit` with the workflow's command and ignores: no error, 7 allowed "unmaintained" notices (same set as round 6);
`cargo tree -i libsqlite3-sys` empty, so the RUSTSEC-2026-0459 ignore still holds. `bun audit`: auth 12 high / 4 moderate / 2 low, crm-api
4 high / 2 moderate, 0 critical (identical to round 6). `pnpm audit --prod`: letterheads-ui and operai-ui none; crm-ui 1 high (parse5) and
shell 2 high / 1 moderate, both via `better-auth > vitest`, test tooling not in the bundle. No critical anywhere.

**Not checked.** CI on 082462c9 (path-skipped); Rust and crm-api tests (QE's); auth and crm-api advisories one by one; the full crm-api
generate and send call graph for a refusal on a non-zero count; live Railway limits and production.
