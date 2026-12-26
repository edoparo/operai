---
spec: 20261222-postforge
status: draft
---

# Design: Postforge — social accounts and Instagram metrics (`social-ui`, `/social`)

Inputs read: `spec.md` (re-approved, 88 AC: AC-7.12 new; AC-2.4, 5.3, 5.4 and 7.6 changed), `plan.md` (approved, amended R-D17…R-D23; API
contracts of § API contracts are the only data source of every screen below), `ledger.md` (D17–D23), `operai-ui/docs/building-pages.md` +
`design-system.md` + `src/index.ts`, `accounting-ui/src` (the model: `AccountingShell`, `LoadState`, `PermissionDenied`, `EntitySwitch`,
`statusMeaning`, `strings`), and the prototype's `public/metriche.html` (functions kept: KPIs, type filter, diagnosis table, detail panel with
views chart, sync line; its look, its Italian-only copy, its `toLocaleString`, its CDN thumbnails and its `innerHTML` rendering are all replaced).

Amended 2026-12-23 to ledger D17–D23; each change is marked `(D17)`…`(D23)` where it lands. The plan's R-D21, R-D22 and R-D23 are final and
this design follows them: the three `not_measured` reasons (`story_ended_unread`, `outside_tracking_window`, `no_platform_data`, AC-7.6) with
`no_platform_data` covering both an ended story and a media past the tracking window whose last snapshot holds neither views nor reach (D22), and
no per-row mark for a media past the window, only the static table footnote (D23). Every string is keyed by the reason.

Library in use: **`@operai/ui`** (Tailwind 4 token utilities, one styling dialect, ADR 20261031). Not Mantine. Budget **(D17)**: one library
change (spec envelope `library_changes: 1`, raised from 0 by the user): the four page helpers `Loading`, `LoadFailure`, `PermissionDenied`
and `Saved` move into `@operai/ui` (plan R-D17) and social-ui uses them; every other missing piece below is `social-ui`-local, built from
tokens and library parts.

The run state rule used throughout: a run's `outcome` (`running` / `ok` / `failed` / `interrupted`) and `account.sync.runningRunId`
are **read, never derived in the browser**. `running` and `interrupted` are the server's lease-derived states (AC-4.10); the UI
holds no 30-minute rule and no clock for them. Only the 5-minute throttle is compared with the browser clock, and the server stays
the authority (§ Sync now).

## Flows

Tool frame: `ToolLayout` (title "Postforge", `width="wide"`: the media table is data-dense, as EstimAI's and Hours') with a
`TabNav` **Metrics | Accounts**. Routes (basepath `/social`, per-mount router as accounting-ui): `/` → `/metrics`;
`/metrics?account=<id>&period=30|60|90|365` (D18, AC-7.12); `/accounts`; `/connect/instagram` (OAuth return, not a tab); anything else → not-found panel.

### F1 — Open the tool (US-8: AC-8.3, 8.4, 8.5, 8.9)
Shell offers Postforge only with `social:access`; without it `/social` shows the shell's not-allowed page (shell, not social-ui).
Inside the remote the frame reads `GET /v1/me` and `GET /v1/accounts` once and shares them (context). Ladder: loading → 403
`PermissionDenied` (tab nav left out; the ladder is `@operai/ui`'s `Loading` / `LoadFailure` / `PermissionDenied`, D17) → 503 `authz_unavailable` warning banner with Retry → other failure warning banner with Retry →
loaded. The UI decides every control from `/v1/me.manageAccounts` and `instagramConnect.configured`, never from `usePermissions()`.

### F2 — Brands (US-1: AC-1.1, 1.2) — `account:manage` only; others see the table read-only
Accounts page → Brands card → **New brand** → `FormDialog` (name, 1–80, trimmed) → `POST /v1/brands` → table updates in place and a
compact success banner confirms. `409 brand_name_taken` is a **field** error ("A brand with this name already exists."), dialog
stays open with the typed value. **Rename** (`FormDialog`, `PATCH`, `If-Match`; offered on **active brands only**, D20) and **Archive** (`ConfirmDialog danger`: irreversible
in v1, "no un-archive") the same way. An archived brand stays in the table flagged "Archived" with no action at all (D20: nothing is left to rename or archive), is not offered in any picker, and its
accounts and metrics stay visible (AC-1.2). `409 version_conflict` / `428` → inline dialog error "Changed by someone else. The list
was reloaded; check and try again", the list reloads behind the dialog. The table is in the server's order, never re-sorted in the browser: active brands first, then by name ignoring case (D19, D20). Exit: dialog closes, focus returns to the trigger (library).

### F3 — Connect an Instagram account (US-2: AC-2.1, 2.2, 2.3, 2.9)
Entry points: Accounts page header (primary) and the Metrics empty state (manager). → **Connect Instagram** → `FormDialog`:
brand `select` (non-archived only; AC-1.2) + one paragraph saying what will happen and which two permissions are requested (AC-2.1,
copy in plain words: "basic profile information" and "insights"), plus the tester sentence up front (AC-2.6) → **Continue to
Instagram** → `POST /v1/connections {platform:"instagram", brandId}` → the UI checks `authorizeUrl` starts with
`https://www.instagram.com/oauth/authorize?` (else generic error, no navigation) → `window.location.assign(url)` (top-level
navigation; the dialog stays busy). On `pageshow` with `persisted` (Back from Instagram) the busy state is reset.
Refusals inline in the dialog: `oauth_not_configured` 503 (also pre-empted by F3a), `brand_archived` / `brand_not_found` 422,
`platform_not_supported` (cannot happen from this UI; has its string for the test of AC-10.2), `authz_unavailable`, generic.
- **F3a not configured (AC-2.9):** `instagramConnect.configured === false` → every Connect/Reconnect button is `aria-disabled="true"`
  (reachable) and described by a visible `Banner tone="info" live="off"` on the Accounts page: "Connecting Instagram is not set up
  in this environment. Ask an administrator to add the Meta app credentials." Clicking does nothing.
- **F3b no brand yet:** the page's primary action is **New brand** until one non-archived brand exists, then **Connect Instagram**
  (one primary per view). The Metrics empty state's Connect button, with no non-archived brand, opens the dialog in its "no brand"
  form: a short sentence and a link **Go to Accounts** (no inline brand creation: nothing in the spec asks for it).

### F4 — The OAuth return `/social/connect/instagram` (AC-2.2–2.8)
Instagram redirects the browser here with `?code&state` or `?error&error_reason&state`. Sequence, one page, no tab selected:
1. First render reads `window.location.search` once (state held in a ref), and the first effect calls the router's
   `navigate({ replace: true })` to the same path **without any query** (the route's `validateSearch` returns `{}`, so the router
   never keeps `code`/`state`). The page never prints, logs or stores any query value (AC-2.8).
2. No `state` or neither `code` nor `error` → the **invalid link** panel at once, **no request** (a reload after step 1 lands here).
3. Otherwise `POST /v1/connections/complete {state, code}` or `{state, error, errorReason}` with the signed-in person's Bearer JWT.
   The call is **made once per state value** (a module-level memo keyed by the state hash input) so React StrictMode's double
   effect or a remount cannot send a second request: the state is single-use and a second call would show a false failure after a
   success.
4. Loading panel while it runs (`StatePanel role="status"` + `Spinner`: "Connecting your Instagram account…", up to three Instagram
   calls). No Cancel, no Retry.
5. Success → in-memory **flash** (`lib/flash.ts`, consumed once, never in the URL or storage) and `navigate('/accounts', replace)`;
   the Accounts page shows the confirmation (below). `replace` so Back does not re-enter this route.
6. Any refusal → a `StatePanel role="alert" focusOnMount headingLevel={2}` with title, one sentence, the **reason code in
   monospace** (AC-2.6, AC-2.8: "reason code"/"error code") and one action **Back to Accounts** (`Link`, secondary). Nothing was
   stored in every one of them. Map:

| Result (problem code) | Title | Sentence (en; it in § Copy) | AC |
|---|---|---|---|
| 422 `connect_cancelled` | Instagram account not connected | You cancelled or refused access at Instagram, so nothing was saved. | 2.5 |
| 422 `instagram_refused` | Instagram refused the sign-in | Nothing was saved. While the Meta app is in development mode, only Instagram accounts added as testers can connect: the account may need to be added as a tester of the Meta app. Ask an administrator, then try again. | 2.6 |
| 409 `oauth_state_invalid` and 400 `invalid_request` and the no-state case | This sign-in link is not valid | It is unknown, older than 10 minutes, already used or started by someone else. Nothing was saved. Start again from Accounts. | 2.7 |
| 409 `account_mismatch` `{ expectedUsername }` (D19) | Wrong Instagram account | You signed in as a different Instagram account than the one you are reconnecting. Nothing changed. Try again and sign in as **@expectedUsername**. (Without the extra, or when it does not look like an Instagram username, the sentence ends "sign in as the account you are reconnecting".) | 2.4 |
| 422 `scope_missing` | Permissions missing | Instagram did not grant access to insights. Try again and allow both permissions. | 2.8 |
| 502 `instagram_exchange_failed`, 502 `instagram_token_upgrade_failed` | Instagram did not complete the connection | Nothing was saved. Try again; if it keeps failing, tell an administrator the code below. | 2.8 |
| 503 `instagram_unavailable` | Instagram is not available | Nothing was saved. Try again later. | 2.8 |
| 422 `brand_archived` | The brand was archived | The brand was archived while you were connecting. Choose another brand and start again. | 1.2 |
| 403 `account_manage_required` / `forbidden` | No permission to connect accounts | Only account managers can connect accounts. | 8.6 |
| 503 `authz_unavailable` | Authorization service unavailable | We cannot verify your access right now. Nothing was changed. | 8.9 |
| network error, timeout, unreadable answer | Could not confirm the result | Check Accounts to see whether the account was connected before you try again. (No Retry: the state is already consumed.) | 2.8 |

**(D19, AC-2.4)** `expectedUsername` is the username of the account being reconnected (X), read from the problem body, never from the query string, so
AC-2.8's "the page never prints a query value" still holds. It is rendered as React text in `font-mono` after "@", and only when it matches
`^[A-Za-z0-9._]{1,30}$` (else the sentence without a name). Only an `account:manage` holder starts Reconnect, so only they reach this panel. The
username of the *other* Instagram account is in no answer, so the page cannot print it and no string asks for it.

The "cancel at Instagram", "tester refused" and "another account" cases are the three the e2e fake Instagram offers as buttons.

### F5 — Reconnect and Disconnect (US-2: AC-2.3, 2.4, 2.14, 2.15)
Account card (managers only) → **Reconnect** → `ConfirmDialog tone="primary"` ("You will be sent to Instagram. Sign in as
@username; any other Instagram account is refused.") → `POST /v1/connections {accountId}` → same navigation and return as F3/F4.
Success flash says "Reconnected @x. Brand, history and settings are kept." **Connect on an account that already exists** (AC-2.3)
answers `brandKept: true`: the flash says so explicitly, because the brand the person picked was **not** applied: "This Instagram
account was already connected. Its access was renewed and it keeps its brand B and its history. To change the brand use Change brand."
**Disconnect** → `ConfirmDialog tone="danger"`: "Disconnect @x? Postforge stops syncing it and erases the stored access. Its history stays and
you can reconnect later. Instagram keeps the access valid until it expires, up to 60 days, unless the account owner removes the app in
Instagram's settings." → `POST …/disconnect` with `If-Match` → card updates in place, compact success banner. Errors inline
(`version_conflict`, 404, 403 → see F9).

### F6 — Change an account's brand (AC-1.5) — managers
Account card → **Change brand** → `FormDialog` (brand `select`, non-archived plus, if the current brand is archived, the current one first
and marked "(archived)"; Save disabled until the choice differs) → `PATCH /v1/accounts/{id}` `If-Match` → card updates; confirmation
banner. 422 `brand_archived` / `brand_not_found` inline.

### F7 — Read the metrics (US-7, US-5: AC-7.1–7.9, 7.12, 5.1–5.5; D18)
Metrics page. Account from `?account=` (else the first account; an id not in the list falls back to the first with a dismissible info
banner "That account is not available. Showing @x", `replace` in the address). One account: no picker. Two or more: a labelled native
`select` "Account" (option text `@username · Brand`, in the server's order: brand name, then username; the first is the default, D19) in the header actions, writing `?account=` with `replace` (accounting's
`EntitySwitch` shape), one polite status "Showing @x" after a change. The page below is **keyed by account id**, so a late answer of
the previous account can never paint (every figure is about the chosen account, AC-7.1). Then in order: token banners of every account needing attention (F8, D20), the Sync card
(F9), the three KPI tiles, the media card (filter + table + footnote). A row's date button opens the detail drawer (F7a).
- **F7a Detail:** `Drawer`, opened by the row's date button (`aria-haspopup="dialog"`); focus moves to its heading, Escape/×/backdrop
  close, focus returns to that button (library behaviour). Content top to bottom: thumbnail + full caption (plain text, `whitespace-pre-line`);
  **Open on Instagram** link; the notes; **Figures** (`FactList`); **Views over time** (chart). `GET /v1/media/{id}/series?metric=views`
  runs when it opens (the row already carries everything else).
- **F7b Type filter** is a selection over the answer already loaded: KPIs and every diagnosis are computed by the server and cannot move
  (AC-7.4); a hint under the filter says so. It selects only within the chosen period (the answer holds only that period's media) and keeps its
  choice when the period changes (D18).
- **F7c Period (AC-7.12, AC-5.3, D18).** A labelled native `select` "Period" with four options, "Last 30 / 60 / 90 / 365 days", inside the
  **Media card**, left of the type filter, **not** in the page header: the KPI tiles sit above the card, so the control visibly does not govern
  them. The value is read from `?period=`: absent reads 60 (no rewrite); any other value (`45`, `060`, a repeated parameter) reads 60 and is
  corrected with `replace` before any request, so the API never receives a value the UI did not offer. Choosing one writes `period` beside
  `account` with `replace` (a shareable address; reload keeps it; changing the account keeps the period) and reads
  `GET /v1/accounts/{id}/metrics?periodDays=n`. The read starts after 250 ms without a further change, because a closed native `select`
  fires `change` on every arrow key in Chromium and Firefox and would otherwise read each value passed over; the address follows at once. A
  response paints only when its (account, `periodDays`) is the current request's, so a late answer never paints (the account rule of F7,
  extended). The page is **not** remounted by a period change: type filter, banners, Sync card and the KPI tiles stay. Media older than 60 days
  appear when the period reaches their publish time, as ordinary rows with their last measurement; they get no extra mark, only the table footnote (D23).
  **The KPIs are 7-day figures whatever the period, and the page says so three times:** each tile's own title ("last 7 days"; the followers
  line "since D"), one sentence beside "Figures as of …" (`kpi.fixedNote`), and the period control's hint.
  (AC-7.4); a hint under the filter says so.

### F8 — Token states (US-2: AC-2.10, 2.11, 2.14; D20)
Both pages show one `Banner` per account that is `expiring` (warning) or `disconnected` (danger), `live="off"` with an `aria-label`
(persistent, read in place), not dismissible, naming the account (`@username`, brand). Managers get **Reconnect** in the banner's `actions`; others
get the sentence "Ask an account manager to reconnect it." and no button (AC-2.14). **(D20)** On the Metrics page banners of **every** account
needing attention are shown, never only the chosen one's: the **chosen account's first** (from the `/metrics` answer's `account`, the freshest
read; the frame's account list until that answer arrives), then the others in the order of `GET /v1/accounts` (brand name, then username, D19). An
account needing nothing has no banner, and nothing is dismissible, so the number of banners is the number of accounts needing attention. Banners are
not figures, so AC-7.1's "every figure is about the chosen account" does not narrow them. On the Accounts page the same banners, in the same
order, without a "chosen" account. Body by reason: `token_invalid` ("Instagram no longer accepts the access"), `token_expired`, `key_unavailable`
("The stored access can no longer be read"), `not_connected`, `disconnected_by_user` ("Disconnected on purpose"); `expiring`: "The access expires on
D. Syncs are not renewing it." plus, when present, "Last error: code". Stored data stays visible beneath (AC-2.11).

### F9 — Sync status, Sync now, runs (US-4, US-7: AC-4.12–4.14, 7.10)
Sync card on the Metrics page: last run (`StatusBadge` + `formatDateTime`), counts, "Postforge reads this account about every hour."
(static, from AC-4.1), failed last run → the error code in words and in mono (AC-7.10), `warningCode stories_unavailable` → an info line.
- **Sync now** (`secondary`, `busy` while its POST is in flight). It is `aria-disabled="true"` (reachable, never `disabled`) with a visible
  reason line it is described by, for: a run in progress (`sync.runningRunId` non-null: "A sync is already running."), throttled
  (`sync.nextManualAt` in the future: "Available again at 14:10."), account `disconnected` ("The account is disconnected. Reconnect it to sync."), and
  while the POST is in flight. Every `social:access` holder sees it (AC-8.5).
- Click → `POST …/sync` → 202 `{run}`. **Polling is driven by `account.sync.runningRunId`**, not by the click: whenever it is non-null
  (this person's run, another person's or the scheduler's at page load) the page polls `GET /v1/runs/{id}` every 3 s until the outcome
  is not `running`, announces "Sync started" and then "Sync finished: completed / failed" in a polite region, then re-reads the accounts and
  `/metrics` with the current period (KPIs and rows refresh; thumbnail links are new). A poll that fails 3 times in a row stops with a warning banner + Retry
  ("Could not check the sync's progress"); after 25 minutes still running it stops and points to Recent runs.
- Refusals are not errors: `409 sync_in_progress {runId}` → start polling that run, no banner; `429 sync_throttled {nextPossibleAt}` →
  set the throttle from the answer and show the reason line; `409 account_disconnected` → re-read accounts (banner appears).
  The throttle re-enables the button at `nextManualAt` by a single timeout against the browser clock; a skewed clock can only cost a
  refused click (then the 429 sets the true time) or a slightly late re-enable, never a double sync (the server decides).
- **Recent runs** (`secondary`, `sm`, `aria-haspopup="dialog"`) → `Drawer` with the last 20 runs (`GET /v1/accounts/{id}/runs`), a
  `DataTable`: Started, Trigger (Scheduled / Manual / Imported), Outcome badge, Duration, Media, Stories, Snapshots, Skipped, Problem
  (error code + warning code). `requestedBy` is never shown.

### F10 — Thumbnails (US-6: AC-6.4, 6.5)
Every `<img>` has a `src` that is a presigned bucket link from the API (`thumbnail.url`); social-ui never holds, builds or requests any
Meta/Instagram URL (the only Instagram addresses in the DOM are the permalinks, which are links the person follows, and the
authorize navigation of F3). `MediaThumb` has `loading="lazy"`, `referrerPolicy="no-referrer"`, fixed width/height; on `onError` it
asks `GET /v1/media/{id}/thumbnail` **once** for a new link (links live 15 minutes), and on a second failure or `thumbnail_not_stored`
404 it shows the placeholder for the rest of the mount. `thumbnail: null` is the placeholder from the start (AC-6.2, AC-9.8).

### F11 — Language (US-10)
Every string from `src/strings.ts`, `en` + `it: typeof en` via `selectStrings`; problem and run error codes map to strings by code
(AC-10.2); dates, times, numbers only through `formatDate`, `formatDateTime`, `formatNumber`, `formatDuration` (AC-10.3).

### AC with no UI surface (not designed)
AC-1.4 (the UI offers Instagram only; the code has a string), AC-2.12, 2.13 (visible only as token facts and a failed run), AC-3.1–3.6 (the UI's
part: it renders only `TokenView`; a test asserts no token/code ever reaches the DOM), AC-4.1–4.11 and 4.15 (backend; 4.15's list route is for spec B), 5.6,
6.1–6.3, 8.1, 8.2, 8.4, 8.7–8.11, 9.1–9.9 (script).

### UI in this design that no AC asks for (kept small, flagged)
- Re-asking for an expired thumbnail link on image error (F10): needed to make AC-6.5's 15-minute link usable on a long-open page.
- Polling a run another person or the scheduler started (F9): the consequence of AC-7.10 ("disabled while one is running").
- The no-request "invalid link" case after a reload of the return page (F4): a consequence of AC-2.7.
- A 250 ms settle before the read that follows a period change (F7c, D18): a consequence of how native `select` fires `change`.
- One static sentence in the table footnote saying that media older than 60 days keep their last figures (S3): AC-5.3 and AC-7.12 say the figure does
  not change and the page has nowhere else to say why; it holds no rule (the browser computes nothing from it). Flagged, kept small.
- Not designed on purpose: a "View metrics" link on account cards, a brands-per-account count, a persistent type filter in the address, per-media
  last-measured in the table (it is in the detail), inline brand creation in the Connect dialog, a per-row mark for media past the tracking window
  (it would need a contract field; D23 rejected both), a period remembered across visits (the address is the only memory).

## Screens & states

Common ladder (`@operai/ui`'s `LoadFailure` and `Loading`, D17; accounting-ui is the behaviour they keep): **403** `PermissionDenied` (alert, focus, no retry) → **503** warning banner titled
"Authorization service unavailable" with Retry → **other failure** warning banner with the Problem `detail`-free card sentence and Retry →
**loading** `SkeletonRows` + polite "Loading …" line. A 404 on a list re-reads accounts (stale id). Exactly one state at a time.

### S0 Frame — `SocialShell`
| State | Render |
|---|---|
| loading (`/v1/me` or accounts) | title + tab nav, skeleton rows, polite "Loading Postforge…" |
| 403 | `PermissionDenied` "No access to Postforge"; nav left out |
| 503 / other | warning banner + Retry (re-reads both) |
| loaded | nav + `<Outlet/>` under the shared context (`me`, `accounts`, `reloadAccounts`) |

### S1 Accounts page (`/accounts`)
```
Accounts                                   [ Connect Instagram ]   <- primary (manager); "New brand" while no brand exists
(banner per account that is expiring / disconnected, with Reconnect for managers)
(banner info "not set up" when configured=false and manager)
(success flash)
┌ @welldsagl ─────────────────────────────────────────┐   Card per account, h3
│ Platform  Instagram     Brand  Bytes With Benefits   │   FactList
│ Token     [✓ Connected]  Expires 20.02.2027          │
│ Last refresh 22.12.2026 14:05   Last error  –        │
│ Last sync [✓ Completed] 22.12.2026 14:05             │
│ [Reconnect] [Change brand] [Disconnect]   (managers) │
└──────────────────────────────────────────────────────┘
┌ Brands ─────────────────────────── [New brand] ──────┐   DataTable: Name | Status | (Rename, Archive for managers, on active rows only, D20)
```
| State | Render |
|---|---|
| loading | skeleton (frame already has accounts; brands load in the page) |
| empty: no brands and no accounts | one `StatePanel` "No accounts yet". Manager: "Create a brand, then connect its Instagram account to start collecting metrics." + **New brand**. Others: "An account manager connects Instagram accounts. Ask one to connect yours." No Brands card (no double empty state) |
| brands, no accounts | `StatePanel` "No accounts yet" (+ **Connect Instagram** for managers) and the Brands card |
| brands load failed | warning banner + Retry inside the Brands card only; account cards unaffected |
| loaded | account cards (brand name, then username, D19), Brands card (active brands first, then by name, D19) |
| brand archived (D20) | its row says "Archived" and has no actions: no Rename, no second Archive. The actions cell holds a `VisuallyHidden` "No actions available" so it is not an empty cell for a screen reader |
| refused write (403 `account_manage_required`) | dialog keeps its input, inline error "You no longer have permission to manage accounts", frame re-reads `/v1/me`; the controls then leave the DOM and a one-time info banner says access changed |

Token fact rows: **Token** `StatusBadge` — `connected → active`, `expiring → attention`, `disconnected → failed`
(`disconnected_by_user → voided`), label plus (for disconnected) the reason sentence; **Expires** `formatDate`; **Last refresh**
`formatDateTime`; **Last error** the code in mono with its sentence and `formatDateTime`, or a dash; **Last sync** run badge + time. There is no
field that could hold a token (AC-2.10, AC-3.7). Account with an archived brand: brand name followed by a `StatusBadge voided` "Archived".
Confirmation flash (AC-2.2): `Banner tone="success" compact autoDismiss` "Connected @welldsagl under Bytes With Benefits." / "Reconnected …" /
"already connected" variant (F5).

Dialogs (each mounted **beside** the page's content, never inside a form: ADR 20261118 dialog-beside-form):
`NewBrandDialog`/`RenameBrandDialog` (`FormDialog`, one `Field`), `ArchiveBrandDialog` (`ConfirmDialog danger`), `ConnectInstagramDialog`
(`FormDialog`), `ReconnectDialog` (`ConfirmDialog primary`), `DisconnectDialog` (`ConfirmDialog danger`), `ChangeBrandDialog` (`FormDialog`).
All keep input and show the failure inline; busy labels "Saving…", "Opening Instagram…", "Disconnecting…".

### S2 OAuth return — see F4 (states: loading, success→redirect, 11 refusal panels, invalid link).

### S3 Metrics page (`/metrics`)
```
Metrics                                         Account [@welldsagl · Bytes With Benefits ▾]   (≥2 accounts)
@welldsagl · Bytes With Benefits · 23 media in the last 60 days
(token banners: the chosen account's first, then every other account needing attention, D20)
┌ Synchronisation ───────────────────────────────────────────────┐
│ [✓ Completed] 22.12.2026 14:05 · 23 media, 2 stories, 25 snapshots     [Sync now] [Recent runs] │
│ reason line when Sync now is unavailable · "about every hour"                                  │
└────────────────────────────────────────────────────────────────┘
┌ Followers ────┐ ┌ Views, last 7 days ─┐ ┌ Saves and shares, last 7 days ┐   three Cards, 3 columns ≥ 48rem, 1 column below
│ 1,234         │ │ 5,610               │ │ 212                           │   figure: font-mono text-2xl
│ Up 12 since   │ │ from 5 media        │ │ same 5 media: the strongest   │
│ 14.12.2026    │ │ published in 7 days │ │ signal                        │
└───────────────┘ └─────────────────────┘ └───────────────────────────────┘
Figures as of 22.12.2026 14:05 (server time `asOf`). The followers trend and the 7-day figures do not change with the period.   <- (D18)
┌ Media ──────────────────────────────────────────────────────────┐
│ Period [Last 60 days ▾]    Type (•)All ( )Reels ( )Posts and carousels ( )Stories      (D18: period first, it sets the rows)   │
│ hint (period): Sets which media are listed and compared. The figures above always cover the last 7 days.                      │
│ hint (type): The figures above and the comparison do not change with the filter.                                              │
│ Media | Caption | Views | Reach | Saves | Shares | Comments | What is missing                                │
│ [thumb] 22.12.2026 [Reel] [May still change] ...                                                           │
│ footnote (change, rates, 48 hours, media older than 60 days)                                                │
└────────────────────────────────────────────────────────────────┘
```
| State | Render |
|---|---|
| no accounts (AC-7.1) | `StatePanel` "No Instagram account connected". Manager: body + **Connect Instagram** (F3/F3b). Others: "An account manager connects Instagram accounts. Ask one to connect it." |
| loading `/metrics` | skeleton + polite line (header, banners, picker are already there) |
| 403 / 503 / other failure | the common ladder, Retry re-reads `/metrics` |
| 404 `account_not_found` | re-read accounts, fall back to the first (info banner), as above |
| account never synced (`lastRun: null`, no media, `followers.latest: null`) | KPIs show a dash and "No measurement yet"; media card shows `StatePanel` "No measurements yet": "The first sync starts within a few minutes of connecting. You can start it with Sync now." Sync card: "Not synced yet." |
| disconnected | banner; KPIs, table, detail stay (AC-2.11); Sync now `aria-disabled` with the reason |
| period changing (D18) | the answer held is for another period: KPI tiles, Sync card and banners stay (the KPIs are identical for every period); the Media card shows `aria-busy="true"`, keeps its filter and period controls and replaces table and footnote with `SkeletonRows`; the lead line reads "Loading the last 90 days…". The old rows are never left under the new label (a click would open a media the new period may not hold). The control stays usable; the last choice wins |
| period read failed, an earlier answer exists (D18) | warning banner + Retry **inside the Media card only** ("Could not load this period."); the control keeps the choice, the KPIs stay. With no answer at all the common ladder applies instead |
| loaded, no media in the period (a run exists, D18) | inside the Media card: `StatePanel` "No media in the last 30 days" + "Choose a longer period to see older media." (at 365: "No media was published in the last 365 days."). Not the "never synced" panel |
| loaded, filter empty | inside the media card, under the filter: `StatePanel` "No reels in the last 60 days" (per type, naming the answer's period, D18); the filter stays usable |
| loaded | as drawn |

**KPI tiles** (AC-7.2, 7.3; D18: the tiles read only the answer's `kpis`, which are identical for every period, so a period change never moves them): *Followers*: `formatNumber(latest)`; trend line `Up N since D` (`text-grn-text`), `Down N since D`
(`text-red-text`), `No change since D` (`text-soft`), with the sign (+/−) in the text so colour is never the only signal; no baseline →
"Trend available after 7 days"; no latest → dash + "No measurement yet". *Views, last 7 days* and *Saves and shares, last 7 days*: the sum and
"from N media published in the last 7 days" (singular for 1; "No media published in the last 7 days" for 0; unmeasured media count 0
and still count in N, AC-7.3).

**Media table** (`DataTable`, caption "Media published in the last N days" with N from the **answer's** `periodDays`, never from the control (D18), newest first as the server sends, not sortable, no paging: bounded by the period (at most 365 days; a few hundred rows a year, plan R-16); `MediaThumb` is lazy, so a long period loads only the thumbnails scrolled to; revisit above ~500 rows). Columns:
1. *Media* (row header): `MediaThumb` 48 px (`alt=""`: the caption cell beside it carries the meaning), a `button.link` with `formatDate(publishedAt)` that opens the drawer
   (accessible name from strings: "Open details: 22.12.2026, Reel, <first caption line>"), a neutral `Badge` with the type label
   (Reel / Post / Carousel / Story from `mediaType`+`productType`, else the `typeGroup` word), and at most one mark under it:
   story `live` → `StatusBadge progress` "Live"; story ended `final` → `settled` "Final figures"; else `mayStillChange` → `pending`
   "Figures may still change". (AC-5.2, 5.4)
2. *Caption*: first line, two-line clamp, or "No caption" in `text-soft`.
3. *Views* (numeric): value; under it the signed change `+120` / `−3` (`text-xs text-soft`) with an `aria-label` "up 120 since D T"; none when `viewsChange` is null.
4. *Reach*, 5. *Saves*, 6. *Shares*, 7. *Comments* (numeric). Saves and shares carry a second line "1.2% of reach" / "1.2% of views" from
   `rates` (`formatNumber(tenths/1000, {style:'percent', minimumFractionDigits:1, maximumFractionDigits:1})`), absent when the rate or
   the base is null. A missing metric is "–" (`aria-hidden`) + `VisuallyHidden` "Not measured": **never 0** (AC-5.1, 7.5).
8. *What is missing* (diagnosis, AC-7.6/7.7): `flagged` → `StatusBadge attention` with the rule's short label ("Few views", "Few saves", …) and the advice text;
   `in_line` → `StatusBadge active` "In line or above"; `too_few_peers` → `text-soft` sentence "At least 3 media of the same type are needed to compare";
   `awaiting` → `StatusBadge pending` "Awaiting the first measurement" (**D21, D22**: the server answers `awaiting` only for a media a run will still measure,
   that is one inside the tracking window or a story still online, so this text is never forever; an ended story or a media past the window never reads it; the UI computes nothing to decide it). **(D19, D21) `not_measured`** → `StatusBadge voided` "Not measured" and, on the
   next line in `text-xs text-soft`, the sentence of its **reason**: `story_ended_unread` "It ended before it could be read." (AC-5.4),
   `outside_tracking_window` "Postforge no longer reads a media this old, and this one was never read.", `no_platform_data` (**D22**: an ended story or a media past the window whose last snapshot holds neither views nor reach, so the sentence names neither stories nor age) "Instagram returned neither
   views nor reach for it."; a reason this UI does not know (an older or newer server) reads "No measurement is available." The diagnosis cell renders
   `diagnosis.kind` and `reason` **alone**: the earlier override from `notes.story.endedUnread` is withdrawn (D19), so no note ever replaces a diagnosis.
   `notes.story` still drives only the mark under the thumbnail and the drawer.

Footnote under the table (visible, `text-xs text-soft`, the page-level statement of AC-5.2): "Instagram can update its data with up to 48 hours of delay.
The change under views compares with the measurement taken at least 20 hours earlier. Rates are over reach, or over views when reach is not available.
Postforge reads a media for 60 days after it is published; older media keep their last figures." (last sentence: AC-5.3, flagged in § UI no AC asks for)

### S4 Media detail drawer
Title `Reel · 22.12.2026 14:05` (type label + `formatDateTime`), description "Last measured 22.12.2026 14:05"; with no measurement, "Not measured yet" for an `awaiting` row and "Not measured. <reason sentence>" for a `not_measured` row (D19, D21; the drawer is opened from a table row, so it holds the row's diagnosis) (AC-7.8).
| Part | Content / state |
|---|---|
| Caption | full text, plain; empty → "No caption" |
| Link | `<a class="link" target="_blank" rel="noopener noreferrer">Open on Instagram <Icon external/><VisuallyHidden>(opens in a new tab)</VisuallyHidden></a>`, rendered only when `permalink` starts with `https://www.instagram.com/` (defence in depth against a stored `javascript:`), else omitted |
| Notes | always: "Instagram can update its data with up to 48 hours of delay." (`text-xs`); conditional `Banner tone="info" compact live="off"`: figures may still change (<48 h), carousel "This carousel is one item with the figures of the whole carousel; individual slides have no figures." (AC-5.5), story live ("Measured on every sync while it is online"), story final ("Final measurement: the story has ended"); the ended-unread case is said once, in the description above (D19) |
| Figures | `FactList` of every metric the latest snapshot holds, in a fixed order (views, reach, likes, comments, saved, shares, total interactions, average watch time, total watch time, replies, navigation parts, follows, profile visits, then any unknown key by name in mono); labels from strings; counts `formatNumber`; average watch time `v/1000` seconds with one decimal; total watch time `round(v/60000)` minutes (one `lib/metricFormat.ts`, units to be confirmed by T-live); metrics Instagram did not return are simply not listed, one line says so. No snapshot → the same text as the description |
| Views over time | h3 + `ViewsChart` (below). Loading: skeleton; 404 `media_not_found`: inline "This media is no longer available" (the drawer stays); other failure: warning banner + Retry; fewer than two points: the sentence "At least two measurements are needed." (AC-7.9) instead of the chart |
| Row vanished | if a sync moves the media out of the chosen period while the drawer is open, the drawer keeps the row it was opened with |

**`ViewsChart`** (local, no library chart): wrapper `div role="img"` with an `aria-label` summary ("Views rose from 120 on 20.12.2026 to 4,380 on
22.12.2026 over 38 measurements"), holding an `svg` (`aria-hidden`, `viewBox="0 0 100 100"`, `preserveAspectRatio="none"`, one `polyline`
with `vector-effect="non-scaling-stroke"`, class `stroke-acc fill-none`, gridlines `stroke-rule`) so it reflows to any width and no text
is ever scaled below the 11 px floor; the **axis labels are HTML** around it (`text-2xs font-mono text-soft`: maximum and 0 on the left, first and last
time below, the last value `text-text`). X is proportional to time. Point markers (`size-2 rounded-full bg-acc`, absolutely positioned
by percentage: runtime values only) are drawn only up to 48 points, beyond that the line alone (a reel measured hourly has ~1,400). Directly labelled single series: no legend.
Below it a ghost button **Show measurements** (`aria-expanded`, `aria-controls`) mounts a `DataTable` of the points (newest first, in
its scroll region) so the data is available as text without a 1,400-row hidden table in the DOM.

### S5 Recent runs drawer — loading (skeleton), empty (`StatePanel` "No runs yet"), failure (warning banner + Retry), loaded (`DataTable`, 20 rows).
Outcome → `StatusBadge`: `ok → active` "Completed", `failed → failed` "Failed", `interrupted → attention` "Interrupted" with the row
sentence "The instance running it stopped", `running → progress` "Running". Error and warning codes are shown in mono with their sentence.

### S6 Not found — `StatePanel` (focus on heading) for any unknown path, with a link to Metrics.

## Who sees what

| | `social:access` only (and `+ content:manage`: it changes nothing in this spec, AC-8.7) | `+ account:manage` | `account:manage` / `content:manage` without `social:access` |
|---|---|---|---|
| Tool in the sidebar | yes | yes | no; `/social` shows the shell's not-allowed page; a remote that loads anyway shows `PermissionDenied` |
| Metrics, detail, runs, thumbnails | yes, every account (AC-8.11) | yes | none |
| **Sync now**, Recent runs | yes (AC-8.5) | yes | none |
| Accounts page: accounts, brands, token facts, banners | read-only | yes | none |
| Connect Instagram, Reconnect, Change brand, Disconnect, New brand, Rename (active brands only), Archive | **not in the DOM** (no disabled copy; a banner says "Ask an account manager") | yes | none |
| Metrics empty state | explanation only | + **Connect Instagram** | none |

Controls follow `/v1/me.manageAccounts`. A grant revoked in a live session surfaces on the next write as 403 (F2/F5, S1).

## Component inventory

Library in use: **`@operai/ui`** (`operai-ui/src/index.ts`), per `accounting-ui` as the model. One library change (D17): the four page helpers, below.

| Element | Reuse | Where |
|---|---|---|
| Tool frame, tabs | `ToolLayout width="wide"`, `TabNav` + `tabLinkClassName`, `PageHeader` (one h2 per page, `titleId`) | `@operai/ui` |
| Cards, facts | `Card` (h3), `FactList` | `@operai/ui` |
| Media, runs and brands tables, series points | `DataTable` (caption, row header) | `@operai/ui` |
| Messages | `Banner` (tones, `live`, `actions`, `onRetry`, `autoDismiss`), `StatePanel`, `SkeletonRows`, `Spinner`, `VisuallyHidden` | `@operai/ui` |
| **(D17)** Page states | `Loading`, `LoadFailure`, `PermissionDenied`, `Saved` (`LoadState.tsx`, exported from `src/index.ts`; the one library change, plan R-D17) | `@operai/ui` (**new in the library**, built from `Banner`, `StatePanel`, `SkeletonRows`, `VisuallyHidden`) |
| Badges | `StatusBadge` (token, run, diagnosis, story, may-change), `Badge` (type, platform, archived) | `@operai/ui` |
| Buttons, links | `Button`, `buttonClassName`, `.link`, `Icon` (`external`, `image`, `arrow-left`) | `@operai/ui` |
| Dialogs | `FormDialog`, `ConfirmDialog`, `Drawer` (detail and runs: reference content read beside the page, not a form) | `@operai/ui` |
| Fields | `Field` (brand `select`, name, account `select`), `RadioGroupField` (type filter: native radios, wrapping row) | `@operai/ui` |
| Formatting, copy | `formatDate`, `formatDateTime`, `formatNumber`, `formatDuration`, `selectStrings`, `catalogGaps`, `cx` | `@operai/ui` |

`social-ui`-local, with the reason each is not a library part:

| Local item | Kind | Why nothing fits |
|---|---|---|
| `KpiTile` | **NEW** (visual) | the library has no headline-figure tile; it is a `Card` + `text-2xl font-mono` figure + sub-line, tokens only. (Plan said "Card + FactList": a `<dl>` cannot carry a display figure, so the tile uses the Card with typography) |
| `ViewsChart` | **NEW** (visual) | the library has no chart; one SVG line in token classes, HTML labels, disclosure table (the consumption bar of projects-ui is the precedent for an app-local drawing) |
| `MediaThumb` | **NEW** (visual) | no image component with a placeholder and an expired-link retry |
| `SocialShell`, `AccountSwitch` (select + status), `TokenBanners`, `SyncCard`, `RunsDrawer`, `MediaCard` (filter + table + footnote), `DiagnosisCell`, `MediaDetailDrawer`, `AccountCard`, `BrandsCard`, six dialogs, `ConnectInstagramDialog`, `ConnectReturnPage` | composition | built only from the library rows above; no new primitive |
| `src/components/LoadState.tsx` **(D17)** | thin adapter, not a copy | binds `strings.common`, the `social-*` test ids and `statusOf(error)` / `errorMessage(error)` (`src/lib/errors.ts`) to the four library helpers; no markup of its own (operai-ui README § Adopting, point 5). Replaces the earlier "third copy" |
| `lib/statusMeaning.ts` (token, run, diagnosis, story → `StatusMeaning`), `lib/metricFormat.ts`, `lib/typeLabel.ts`, `lib/problemText.ts` (code → string), `lib/flash.ts` | helpers | domain mappings, one place each |

Ratio: ~22 library components reused, plus the four page helpers now in the library (D17); 3 net-new visual components; ~14 local compositions; no helper copy (D17: one adapter over the library's four). No `NEW` duplicates an
existing one.

## Copy keys (`src/strings.ts`; `en` first, `it: typeof en`; function where a value sits in a sentence)

Italian is the impersonal form of accounting-ui; the diagnosis advice and metric names are the prototype's Italian, kept. "Postforge" is a
proper noun in both catalogs. Dates/numbers via formatters, never in the catalog. Every code of `social-api/src/lib/problemCodes.ts` and every
`RunErrorCode` has a key under `problem.*` / `runError.*`; every `TokenReason` under `token.reason.*` (cross-package test, AC-10.2).

| Key | en | it |
|---|---|---|
| appTitle | Postforge | Postforge |
| nav.landmark / metrics / accounts / loading | Postforge sections / Metrics / Accounts / Loading Postforge… | Sezioni di Postforge / Metriche / Account / Caricamento di Postforge… |
| common.retry / dismiss / cancel / close / back | Retry / Dismiss / Cancel / Close / Back to Accounts | Riprova / Chiudi avviso / Annulla / Chiudi / Torna agli account |
| common.denied.heading / body | No access to Postforge / Ask an administrator to give you access. | Nessun accesso a Postforge / Chiedere a un amministratore di abilitare l'accesso. |
| common.authUnavailable.heading / body | Authorization service unavailable / We cannot verify your access right now. Nothing was changed. | Servizio di autorizzazione non disponibile / Impossibile verificare l'accesso in questo momento. Nulla è stato modificato. |
| common.loadError | Could not load this page. | Impossibile caricare la pagina. |
| common.notMeasured / dash | Not measured / – | Non misurato / – |
| common.opensNewTab | (opens in a new tab) | (si apre in una nuova scheda) |
| common.accessChanged | Your access changed. | L'accesso è cambiato. |
| metrics.heading / lead(n,d) | Metrics / n media in the last d days | Metriche / n contenuti negli ultimi d giorni |
| metrics.account.label / showing(a) | Account / Showing a | Account / Account mostrato: a |
| metrics.account.unavailable(a) | That account is not available. Showing a. | Quell'account non è disponibile. Mostrato: a. |
| metrics.empty.title / manager / other | No Instagram account connected / Connect an Instagram account to see how its posts perform. / An account manager connects Instagram accounts. Ask one to connect it. | Nessun account Instagram collegato / Collegare un account Instagram per vedere come vanno i contenuti. / Gli account Instagram vengono collegati da chi gestisce gli account. Chiedere a una di queste persone di collegarlo. |
| metrics.noData.title / body | No measurements yet / The first sync starts within a few minutes of connecting. You can start it with Sync now. | Nessuna misura ancora / La prima sincronizzazione parte entro pochi minuti dal collegamento. Si può avviare con Aggiorna ora. |
| kpi.followers / views / savesShares | Followers / Views, last 7 days / Saves and shares, last 7 days | Follower / Visualizzazioni, ultimi 7 giorni / Salvataggi e condivisioni, ultimi 7 giorni |
| kpi.up(n,d) / down(n,d) / flat(d) | Up n since d / Down n since d / No change since d | In aumento di n dal d / In calo di n dal d / Nessuna variazione dal d |
| kpi.trendLater / noMeasure | Trend available after 7 days / No measurement yet | Andamento disponibile dopo 7 giorni / Nessuna misura ancora |
| kpi.fromMedia(n) / noMedia | from n media published in the last 7 days / No media published in the last 7 days | dai n contenuti degli ultimi 7 giorni / Nessun contenuto negli ultimi 7 giorni |
| kpi.sameMedia(n) | the same n media: the strongest signal | gli stessi n contenuti: il segnale più forte |
| kpi.asOf(t) | Figures as of t | Dati aggiornati al t |
| kpi.fixedNote **(D18)** | The followers trend and the 7-day figures do not change with the period. | L'andamento dei follower e i dati degli ultimi 7 giorni non cambiano con il periodo. |
| period.label / hint **(D18)** | Period / Sets which media are listed and compared. The figures above always cover the last 7 days. | Periodo / Stabilisce quali contenuti sono elencati e confrontati. I dati sopra riguardano sempre gli ultimi 7 giorni. |
| period.option(n) | Last n days | Ultimi n giorni |
| period.loading(n) / showing(m,n) | Loading the last n days… / Showing m media from the last n days | Caricamento degli ultimi n giorni… / Mostrati m contenuti degli ultimi n giorni |
| period.loadError | Could not load this period. | Impossibile caricare questo periodo. |
| period.empty.title(n) / longer / none(n) | No media in the last n days / Choose a longer period to see older media. / No media was published in the last n days. | Nessun contenuto negli ultimi n giorni / Scegliere un periodo più lungo per vedere i contenuti più vecchi. / Nessun contenuto pubblicato negli ultimi n giorni. |
| filter.label / hint | Type / The figures above and the comparison do not change with the filter. | Tipo / I dati sopra e il confronto non cambiano con il filtro. |
| filter.all / reels / posts / stories | All / Reels / Posts and carousels / Stories | Tutti / Reel / Post e caroselli / Storie |
| filter.shown(n,t) / empty(t,d) | Showing n t / No t in the last d days | Mostrati n t / Nessun contenuto di tipo t negli ultimi d giorni |
| table.caption(d) | Media published in the last d days | Contenuti pubblicati negli ultimi d giorni |
| table.media / caption / views / reach / saves / shares / comments / diagnosis | Media / Caption / Views / Reach / Saves / Shares / Comments / What is missing | Contenuto / Didascalia / Visualizzazioni / Copertura / Salvataggi / Condivisioni / Commenti / Cosa manca |
| table.open(date,type,cap) | Open details: date, type, cap | Apri i dettagli: date, type, cap |
| table.noCaption | No caption | Senza didascalia |
| table.changeUp(n,t) / changeDown(n,t) | up n since t / down n since t | in aumento di n dal t / in calo di n dal t |
| table.rateOfReach(p) / rateOfViews(p) | p of reach / p of views | p della copertura / p delle visualizzazioni |
| table.footnote | Instagram can update its data with up to 48 hours of delay. The change under views compares with the measurement taken at least 20 hours earlier. Rates are over reach, or over views when reach is not available. Postforge reads a media for 60 days after it is published; older media keep their last figures. | Instagram può aggiornare i dati con fino a 48 ore di ritardo. La variazione sotto le visualizzazioni confronta con la misura di almeno 20 ore prima. Le percentuali sono sulla copertura, o sulle visualizzazioni se la copertura non è disponibile. Postforge legge un contenuto per 60 giorni dalla pubblicazione; quelli più vecchi mantengono gli ultimi dati. |
| type.reel / post / carousel / story | Reel / Post / Carousel / Story | Reel / Post / Carosello / Storia |
| mark.live / final / mayChange | Live / Final figures / Figures may still change | In corso / Dati finali / I dati possono ancora cambiare |
| diag.awaiting / tooFew / inLine | Awaiting the first measurement / At least 3 media of the same type are needed to compare. / In line or above | In attesa della prima misura / Servono almeno 3 contenuti dello stesso tipo per confrontare. / In linea o sopra la media dei contenuti simili |
| diag.reason.story_ended_unread / outside_tracking_window / no_platform_data / generic **(D19, D21, D22)** | It ended before it could be read. / Postforge no longer reads a media this old, and this one was never read. / Instagram returned neither views nor reach for it. / No measurement is available. | È terminata prima di poter essere letta. / Postforge non legge più un contenuto così vecchio e questo non è mai stato letto. / Instagram non ha fornito né visualizzazioni né copertura. / Nessuna misura disponibile. |
(`diag.awaiting` is read only for a media a run will still measure (D21, D22); `diag.reason.no_platform_data` is worded for both an ended story and an old media, so it names neither. The badge of a `not_measured` row is `common.notMeasured`, "Not measured" / "Non misurato"; one key per `reason`, a cross-package test checks every reason of the plan's type has an en and an it string, AC-10.2.)
| diag.label.views / saved / comments / likes / shares | Few views / Few saves / Few comments / Few likes / Few shares | Poche visualizzazioni / Pochi salvataggi / Pochi commenti / Pochi like / Poche condivisioni |
| diag.advice.views | Weak opening. Promise something interesting right away. | L'inizio è debole. Prometti subito qualcosa di interessante. |
| diag.advice.saved | Little worth keeping. Teach something or make a collection. | Poco valore da conservare. Insegna qualcosa o fai una raccolta. |
| diag.advice.comments | No reason to write. Make a clear statement or ask for a keyword. | Nessun motivo per scrivere. Un'affermazione netta o una parola chiave. |
| diag.advice.likes | It does not resonate. Say it another way or widen the topic. | Non risuona. Dillo in un altro modo o allarga il tema. |
| diag.advice.shares | People do not see themselves in it. Make them feel understood, or useful to friends. | Non ci si riconosce. Fai sentire capiti o utili agli amici. |
| detail.close / lastMeasured(t) / neverMeasured / notMeasured(r) | Close / Last measured t / Not measured yet / Not measured. r | Chiudi / Ultima misura: t / Non ancora misurato / Non misurato. r |
| detail.openInstagram | Open on Instagram | Apri su Instagram |
| detail.delay48 | Instagram can update its data with up to 48 hours of delay. | Instagram può aggiornare i dati con fino a 48 ore di ritardo. |
| detail.mayChange / carousel / storyLive / storyFinal | Published less than 48 hours ago: figures may still change. / This carousel is one item with the figures of the whole carousel; individual slides have no figures. / This story is online and is measured on every sync. / Final measurement: the story has ended. | Pubblicato da meno di 48 ore: i dati possono ancora cambiare. / Il carosello è un solo contenuto con i dati dell'intero carosello; le singole slide non hanno dati. / La storia è online e viene misurata a ogni sincronizzazione. / Misura finale: la storia è terminata. |
| detail.figures / figuresHint | Figures / Metrics Instagram does not provide for this media are not listed. | Dati / Le metriche che Instagram non fornisce per questo contenuto non sono elencate. |
| metric.views / reach / likes / comments / saved / shares / total_interactions | Views / Reach / Likes / Comments / Saves / Shares / Interactions | Visualizzazioni / Copertura / Like / Commenti / Salvataggi / Condivisioni / Interazioni |
| metric.ig_reels_avg_watch_time / ig_reels_video_view_total_time | Average watch time / Total watch time | Visione media / Tempo di visione totale |
| metric.replies / navigation / follows / profile_visits | Replies / Navigation / Follows / Profile visits | Risposte / Navigazione / Follow / Visite al profilo |
| metric.navigationPart.tap_forward / tap_back / tap_exit / swipe_forward | Tapped forward / Tapped back / Exited / Swiped forward | Avanti con un tocco / Indietro con un tocco / Uscita / Avanti con scorrimento |
| metric.seconds(n) / minutes(n) | n s / n min | n s / n min |
| chart.title / summary(a,da,b,db,n) / tooFew | Views over time / Views rose from a on da to b on db over n measurements / At least two measurements are needed. | Visualizzazioni nel tempo / Visualizzazioni da a il da a b il db in n misure / Servono almeno due misure. |
| chart.show / hide / tableCaption / colTime / colViews | Show measurements / Hide measurements / Views measurements / Measured / Views | Mostra le misure / Nascondi le misure / Misure delle visualizzazioni / Misurato / Visualizzazioni |
| chart.loadError / unavailable | Could not load the measurements. / This media is no longer available. | Impossibile caricare le misure. / Questo contenuto non è più disponibile. |
| sync.title / hint | Synchronisation / Postforge reads this account about every hour. | Sincronizzazione / Postforge legge questo account circa ogni ora. |
| sync.never / last(t) / counts(m,s,n) | Not synced yet. / Last run t / m media, s stories, n snapshots | Mai sincronizzato. / Ultima esecuzione: t / m contenuti, s storie, n misure |
| sync.now / busy | Sync now / Syncing… | Aggiorna ora / Sincronizzazione… |
| sync.reason.running / throttled(t) / disconnected | A sync is already running. / Available again at t. / The account is disconnected. Reconnect it to sync. | Una sincronizzazione è già in corso. / Di nuovo disponibile alle t. / L'account è scollegato. Ricollegarlo per sincronizzare. |
| sync.started / finishedOk / finishedFailed / stale | Sync started. / Sync finished. / Sync failed. / Still running after 25 minutes. See Recent runs. | Sincronizzazione avviata. / Sincronizzazione terminata. / Sincronizzazione non riuscita. / Ancora in corso dopo 25 minuti. Vedere Esecuzioni recenti. |
| sync.pollFailed | Could not check the sync's progress. | Impossibile controllare l'avanzamento. |
| sync.warning.stories_unavailable | Stories could not be listed in the last run. | Non è stato possibile elencare le storie nell'ultima esecuzione. |
| sync.failedLast(code) | The last run failed (code). | L'ultima esecuzione non è riuscita (code). |
| runs.open / title / caption / empty | Recent runs / Recent runs of @name / Last 20 runs, newest first / No runs yet | Esecuzioni recenti / Esecuzioni recenti di @name / Ultime 20 esecuzioni, dalla più recente / Nessuna esecuzione |
| runs.col.started / trigger / outcome / duration / media / stories / snapshots / skipped / problem | Started / Trigger / Outcome / Duration / Media / Stories / Snapshots / Skipped / Problem | Avvio / Origine / Esito / Durata / Contenuti / Storie / Misure / Saltati / Problema |
| runs.trigger.scheduled / manual / import | Scheduled / Manual / Imported | Pianificata / Manuale / Importata |
| runs.outcome.running / ok / failed / interrupted | Running / Completed / Failed / Interrupted | In corso / Completata / Non riuscita / Interrotta |
| runs.interruptedNote | The instance running it stopped. | L'istanza che la eseguiva si è fermata. |
| token.state.connected / expiring / disconnected | Connected / Expiring / Disconnected | Collegato / In scadenza / Scollegato |
| token.reason.not_connected / token_invalid / token_expired / key_unavailable / disconnected_by_user | Not connected / Instagram no longer accepts the access / The access has expired / The stored access can no longer be read / Disconnected on purpose | Non collegato / Instagram non accetta più l'accesso / L'accesso è scaduto / L'accesso memorizzato non è più leggibile / Scollegato di proposito |
| token.banner.expiring(a,d) / disconnected(a,why) | a: the access expires on d. Syncs are not renewing it. / a is disconnected: why. | a: l'accesso scade il d e le sincronizzazioni non lo rinnovano. / a è scollegato: why. |
| token.banner.lastError(c) / askManager | Last error: c. / Ask an account manager to reconnect it. | Ultimo errore: c. / Chiedere a chi gestisce gli account di ricollegarlo. |
| token.banner.label(a) | Access state of a | Stato dell'accesso di a |
| accounts.heading / empty.title | Accounts / No accounts yet | Account / Nessun account |
| accounts.empty.noBrand / hasBrand / other | Create a brand, then connect its Instagram account to start collecting metrics. / Connect an Instagram account to start collecting metrics. / An account manager connects Instagram accounts. Ask one to connect yours. | Creare un marchio, poi collegare il suo account Instagram per iniziare a raccogliere metriche. / Collegare un account Instagram per iniziare a raccogliere metriche. / Gli account Instagram vengono collegati da chi gestisce gli account. Chiedere a una di queste persone di collegare il proprio. |
| accounts.fact.platform / brand / token / expires / refreshed / lastError / lastSync | Platform / Brand / Token / Expires / Last refresh / Last error / Last sync | Piattaforma / Marchio / Accesso / Scadenza / Ultimo rinnovo / Ultimo errore / Ultima sincronizzazione |
| accounts.platform.instagram / archivedBrand | Instagram / Archived | Instagram / Archiviato |
| accounts.connect / reconnect / changeBrand / disconnect | Connect Instagram / Reconnect / Change brand / Disconnect | Collega Instagram / Ricollega / Cambia marchio / Scollega |
| accounts.notConfigured | Connecting Instagram is not set up in this environment. Ask an administrator to add the Meta app credentials. | Il collegamento a Instagram non è configurato in questo ambiente. Chiedere a un amministratore di aggiungere le credenziali dell'app Meta. |
| connect.title / brand / noBrand / noBrandLink | Connect Instagram / Brand / Create a brand in Accounts first. / Go to Accounts | Collega Instagram / Marchio / Creare prima un marchio in Account. / Vai agli account |
| connect.body | You will be sent to Instagram to sign in and allow two permissions: basic profile information and insights. Sign in with the Instagram account you want to connect. While the Meta app is in development mode, only accounts added as testers can connect. | Si verrà inviati a Instagram per accedere e consentire due permessi: informazioni di base del profilo e statistiche. Accedere con l'account Instagram da collegare. Finché l'app Meta è in modalità sviluppo, possono collegarsi solo gli account aggiunti come tester. |
| connect.submit / busy | Continue to Instagram / Opening Instagram… | Continua su Instagram / Apertura di Instagram… |
| reconnect.title(a) / body / confirm | Reconnect a? / You will be sent to Instagram. Sign in as a; any other Instagram account is refused. / Continue to Instagram | Ricollegare a? / Si verrà inviati a Instagram. Accedere come a; qualsiasi altro account Instagram viene rifiutato. / Continua su Instagram |
| disconnect.title(a) / body / confirm / busy | Disconnect a? / Postforge stops syncing it and erases the stored access. Its history stays and you can reconnect later. Instagram keeps the access valid until it expires, up to 60 days, unless the account owner removes the app in Instagram's settings. / Disconnect / Disconnecting… | Scollegare a? / Postforge smette di sincronizzarlo e cancella l'accesso memorizzato. Lo storico resta e si può ricollegare in seguito. Instagram mantiene valido l'accesso fino alla scadenza, al massimo 60 giorni, a meno che il titolare non rimuova l'app dalle impostazioni di Instagram. / Scollega / Scollegamento… |
| changeBrand.title(a) / save / saving | Change the brand of a / Save / Saving… | Cambia il marchio di a / Salva / Salvataggio… |
| flash.connected(a,b) / reconnected(a) / already(a,b) / disconnected(a) / brandChanged(a,b) | Connected a under b. / Reconnected a. Brand, history and settings are kept. / a was already connected. Its access was renewed and it keeps its brand b and its history. To change the brand use Change brand. / Disconnected a. Its history stays. / a now belongs to b. | Collegato a sotto b. / Ricollegato a. Marchio, storico e impostazioni restano. / a era già collegato. L'accesso è stato rinnovato e resta nel marchio b con il suo storico. Per cambiare marchio usare Cambia marchio. / Scollegato a. Lo storico resta. / a ora appartiene a b. |
| brands.title / name / status / active / archived / none | Brands / Name / Status / Active / Archived / No brands yet. | Marchi / Nome / Stato / Attivo / Archiviato / Nessun marchio. |
| brands.new / rename / archive / saving | New brand / Rename / Archive / Saving… | Nuovo marchio / Rinomina / Archivia / Salvataggio… |
| brands.noActions **(D20)** | No actions available (visually hidden, archived rows) | Nessuna azione disponibile (solo per screen reader, righe archiviate) |
| brands.nameLabel / nameRequired / nameTaken | Name / Enter a name. / A brand with this name already exists. | Nome / Inserire un nome. / Esiste già un marchio con questo nome. |
| brands.archive.title(b) / body | Archive b? / It will not be offered when connecting accounts. Its accounts and metrics stay visible. This cannot be undone in this version. | Archiviare b? / Non sarà più proposto quando si collegano account. I suoi account e le metriche restano visibili. In questa versione non si può annullare. |
| brands.conflict | Changed by someone else. The list was reloaded; check and try again. | Modificato da qualcun altro. L'elenco è stato ricaricato; controllare e riprovare. |
| return.loading.title / body | Connecting your Instagram account… / This takes a few seconds. Do not close this page. | Collegamento dell'account Instagram… / Servono pochi secondi. Non chiudere la pagina. |
| return.code(c) | Reason code: c | Codice: c |
| return.account_mismatch.body(u) / bodyNoName **(D19)** | You signed in as a different Instagram account than the one you are reconnecting. Nothing changed. Try again and sign in as @u. / …Try again and sign in as the account you are reconnecting. | Si è acceduti con un account Instagram diverso da quello che si sta ricollegando. Nulla è cambiato. Riprovare accedendo come @u. / …Riprovare accedendo con l'account che si sta ricollegando. |
| return.\<code\>.title / body | the eleven rows of F4's table (`account_mismatch` has the two keys above instead) | le undici righe della tabella F4 (traduzione in italiano nello stesso registro) |
| problem.\<code\> | one sentence per code of `problemCodes.ts` (e.g. `sync_throttled`: "Sync was started recently. Try again later." / "La sincronizzazione è partita da poco. Riprovare più tardi.") | idem |
| runError.\<code\> | one short phrase per `RunErrorCode`: `token_invalid` "Instagram rejected the access", `rate_limited` "Instagram is limiting requests", `instagram_unavailable` "Instagram did not answer", `run_timeout` "The run took too long", … | `token_invalid` "Instagram ha rifiutato l'accesso", `rate_limited` "Instagram sta limitando le richieste", `instagram_unavailable` "Instagram non ha risposto", `run_timeout` "L'esecuzione ha impiegato troppo tempo", … |
| notFound.title / body / link | Page not found / This address is not part of Postforge. / Go to Metrics | Pagina non trovata / Questo indirizzo non fa parte di Postforge. / Vai alle metriche |

(`kpi.fromMedia` is a function: it writes the singular itself, "from 1 media item".)
The it column of the eleven F4 refusal panels, the per-code `problem.*`/`runError.*` sentences and the remaining dialog-busy labels are written by
frontend-dev in the same registers; `strings.test.ts` (`catalogGaps(en, it) === []`) and the hardcoded-copy scan hold the parity (AC-10.1).

## Accessibility

Common (every screen): one h1 (`ToolLayout`), one h2 per page (`PageHeader`), cards h3, never a skipped level; focus ring is the library's
(`--focus-ring`); no colour is ever the only signal (every state is badge glyph + text, every trend carries a sign and a word); all colour via
token utilities (`text-grn-text`, `text-red-text`, `text-soft`, `stroke-acc`), never `--muted` for text; no motion beyond the library's;
all strings en/it; `<html lang>` from the shell. Width: the shell keeps a 64 px rail, so content is ~296 px at 360 px and a card's
inner width ~205–250 px: tiles stack to one column below 48 rem, button rows `flex-wrap`, `FactList` auto-fits, header actions wrap, the radio row wraps,
the chart is `w-full`. The tables scroll sideways inside `DataTable`'s keyboard-reachable region (data tables are exempt from reflow); the media
table is **not pinned** (its first cell holds a button, library note D-69).

- **Frame/pages.** Loading: polite "Loading …" line + skeleton. 403: `PermissionDenied` takes focus on its heading. Errors: banners are `alert`; persistent token banners are `live="off"` with an `aria-label` and are in the DOM at load, not announced late; with several accounts needing attention there is one banner each in F8's order, and each names its account in its label, so the list reads unambiguously (D20). The four state helpers are the library's (D17): `Loading`'s hidden status line is polite, `PermissionDenied` takes focus on its heading, `LoadFailure`'s banner is an alert with Retry.
- **Metrics.** Account `select` is a labelled native control, focus stays on it after a change, one polite status. **(D18) Period `select`:** a labelled native
  control ("Period") with the four options as visible text ("Last 90 days", never a bare number); its hint is its `aria-describedby`, the type filter's hint is the filter's, so
  each control says what it does and does not move; focus stays on it after a change; the read follows 250 ms after the last change so holding an arrow key does not read
  every value; while it runs the Media card is `aria-busy="true"` with skeleton rows, and when it settles **one** polite status says "Showing 41 media from the last 90
  days" (nothing is announced for the skeleton, nothing for the address write). Failure is an alert banner with Retry inside the card, focus untouched. Type filter is a `radiogroup` (arrow keys select; a polite status "Showing 12 reels" after a change); its hint is `aria-describedby`. The table has a caption naming the answer's period, `scope` headers and a row header; one tab stop per row (the date button); "–" cells read "Not measured"; a not-measured diagnosis reads "Not measured. It ended before it could be read."; a figure change reads "up 120 since …". Marks are text, not hover. Sync now is `aria-disabled` + `aria-describedby` the visible reason, never `disabled`; progress and result go to one polite live region; the throttle re-enable is not announced (no surprise).
- **Detail drawer.** Opener `aria-haspopup="dialog"`; focus to the heading on open, Tab trapped, Escape/×/backdrop close, focus returns to the row's button (library `useDialogBehavior`). The external link names itself and says it opens a new tab. Caption is text only: no HTML, no auto-linking. The chart: `role="img"` + a summary `aria-label`, inner SVG `aria-hidden`; the full data is the **Show measurements** disclosure (`aria-expanded`/`aria-controls`) into a real table, so nothing depends on seeing the line. Line `stroke-acc` has ≥3:1 on `--ink-soft` as a graphic, every number is real text ≥ 11 px (labels are HTML, so a 205 px chart never shrinks them).
- **Runs drawer.** Same dialog contract; table caption names it; outcome is a badge with text; codes are mono text.
- **Accounts.** Each dialog: focus on first field (`FormDialog`) or Cancel (`ConfirmDialog`), Enter submits forms, errors `role="alert"` inline, field error `aria-invalid`+described on the name field; the not-configured banner is the description of the disabled Connect/Reconnect (`aria-describedby`); the success flash is a polite `status`. Destructive Disconnect/Archive are `danger` with focus on Cancel. Unconfigured/permission-less controls are `aria-disabled` or absent as stated, never styled-disabled-but-focusable without a reason.
- **OAuth return.** Loading panel is `role="status"`; every refusal is a `StatePanel role="alert" focusOnMount` (focus on its h2), then one link. No timeouts, no auto-redirect on failure. The page prints no query value.
- **Keyboard-only journey** (also e2e, AC-7.11): Tab to a row's date button → Enter opens → Tab through link, **Show measurements** → Escape closes and returns to the same button. Connect, Disconnect and Change brand are reachable and completable without a pointer.
- **No Meta host in the browser (AC-6.4):** a test `page.on('request')` asserts no host matching `instagram|facebook|fbcdn|cdninstagram` is contacted on Metrics, the filter, the drawer and Sync now; the only exceptions are the user's own navigations (the permalink click, the Connect navigation), which the journey does not perform.

## Open questions

None. The two questions of the earlier draft are closed: a media past the tracking window (or an ended story) whose latest snapshot holds neither views nor reach is `not_measured` / `no_platform_data` (D22, plan R-D22); a media past the window carries no per-row mark, only `table.footnote` (D23, plan R-D23).

## Gaps and notes for the caller

1. **Plan delta (cosmetic):** KPI tiles are `Card` + typography (a `FactList` cannot carry a display figure); no API or library change.
2. The shell's TOOLS entry (icon, label "Postforge") is the shell task; nothing in social-ui depends on the icon chosen.
3. Closed by the 2026-12-22 decisions and no longer open: the helper copies (D17: library helpers), the AC-5.3 unreachable-media question (D18: period choice), the unread-story override and the account-mismatch username (D19, D21), list orders and the banner scope (D19, D20), Rename on archived brands (D20: active only in the UI; the API still accepts it, plan R-D20), the diagnosis of a media with no usable measurement past the window (D22) and the per-row mark for such media (D23).
