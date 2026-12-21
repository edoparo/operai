---
spec: 20261116
stage: security
date: 2026-12-21
revision: 0982424275fa71601a1d96fd20f3773e2ad61deb
scope: full
verdict: PASS WITH NOTES
trace_verdict: PASS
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
