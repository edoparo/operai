---
id: 20261222
slug: postforge
status: done
done: 2026-12-26
approved: 2026-12-22
rigor: production
risk: critical
envelope:
  preauthorized:
    - read-only fetches of developers.facebook.com documentation (re-verify version and metric names)
    - package installs from the npm registry at versions already pinned in hours-api / activities-api / accounting-ui
    - "local docker compose: postgres, minio, minio-createbucket, social-createdb; creating social and social_test locally"
    - running the fake Instagram server on localhost:4999 and social-api in SOCIAL_INSTAGRAM_MODE=fake
    - local commits on main (repo convention); the person pushes
  budgets: { fix_rounds: 2, review_rounds: 1, shell_e2e_full_runs: 3, new_dependencies: 0, library_changes: 1 }
created: 2026-12-22
---

# Postforge: social accounts and Instagram metrics

Decision ledger: `ledger.md`

This is spec A of two. The editorial calendar is spec B (`specs/20261222-editorial-calendar`), which depends on this one. A is useful on its own.

## Problem

wellD measures its social content in a prototype that lives outside Operai (Postforge, used today for Bytes With Benefits, wellD's monthly tech meetup, on the Instagram account @welldsagl). Its pain is concrete. The prototype is not behind Operai's login (a shared password, not Operai roles). It holds the Instagram token in plain text in its own database and refreshes it there (`src/sync.ts:26-30`), and it sends the token inside every request URL (`src/instagram.ts:51`). Its scheduler is an in-memory flag, so two running copies would sync twice (`src/sync.ts:9`, `:61`). Its metrics page loads thumbnails straight from Instagram's CDN in the browser (`public/metriche.html:176`). It serves one account only, and its copy is Italian only. wellD wants one place, inside Operai, with Operai's people and permissions, where the team connects its social accounts, sees how each post performed, and which can later serve wellD's own profile and other platforms. The editorial calendar that the prototype also holds is a separate spec (B) built after this one.

Postforge is for Operai users only: the brief's "external collaborator invited by us" was withdrawn in the interview (ledger D1). The sign-in gate refuses an outside-domain email even with an invitation (`auth/src/signup/signupGate.ts:68`) and that stays as it is.

## Domain language

Terms new to this spec (the glossary file is not edited by this spec; see the return note).

| Term | Meaning |
|---|---|
| `Postforge` | The tool's name in the suite, at `/social` (delegated, ledger D15). The service and the permission catalog are called `social`. |
| `brand` | A label for whose voice a social account speaks (Bytes With Benefits, wellD). Not a legal entity (Operai's "entity" is that). |
| `social account` | One profile on one platform (v1: `instagram` only) with exactly one brand. |
| `media` | A published item as Instagram reports it (reel, feed post or carousel, story). |
| `snapshot` | One timestamped measurement of a media's metrics, or of an account's counters. Snapshots are kept, never overwritten. |
| `sync run` | One pass that reads an account from the platform and records what it found. |
| `token state` | `connected`, `expiring` (expires within 7 days) or `disconnected`; the only thing about the credential that is ever shown. |
| `tester` | An Instagram account added as a tester of the Meta app on Meta for Developers; while the app is in development mode only testers can complete **Connect Instagram** (ledger D13). |
| `social-editor` | A role the seed creates, holding `social:access` and `content:manage` (ledger D12). |
| `content` | A planned post on the editorial calendar. Defined and built in spec B; this spec only names it (the permission `content:manage`). |

## User stories

### US-1: Brands and social accounts
As an account manager, I want to keep brands and the social accounts they own, so that the metrics are always about the right profile.

**Acceptance criteria:**
- AC-1.1: Given a holder of `account:manage`, when they create a brand with a name, then it is listed; a name already used by a non-archived brand (ignoring case and surrounding spaces) is refused as a conflict and nothing is created.
- AC-1.2: Given a brand, when an `account:manage` holder renames or archives it, then the new name or the archived mark shows everywhere the brand is shown; a brand is never deleted; an archived brand is not offered when connecting an account, and its accounts and metrics stay visible.
- AC-1.3: Given an account, then every listing of it shows its brand, its platform, its username as the platform reports it and its token state; an account has exactly one brand and one platform.
- AC-1.4: Given a request to create or connect an account for any platform other than `instagram`, then it is refused as unprocessable (code `platform_not_supported`) and nothing is created. Platform appears in every account answer, so a second platform adds a value, not a new shape.
- AC-1.5: Given an `account:manage` holder, when they change an account's brand to a non-archived brand, then everything stored for the account follows the new brand and nothing else changes.

### US-2: Connect an Instagram account
As an account manager, I want to connect an Instagram account through Instagram's own sign-in, so that Operai can read its insights without anyone handling a token by hand.

**Acceptance criteria:**
- AC-2.1: Given an `account:manage` holder and a non-archived brand, when they choose **Connect Instagram**, then the browser is sent to Instagram's authorization page asking for exactly two permissions, `instagram_business_basic` and `instagram_business_manage_insights`, and nothing else.
- AC-2.2: Given the person consents at Instagram, when they are returned to Operai, then an account exists with the Instagram username, the Instagram account id, the chosen brand, token state `connected` and the token's expiry date (about 60 days ahead), and the person sees a confirmation on the Accounts page.
- AC-2.3: Given an Instagram account that is already an Operai account, when a person connects it again (from **Connect Instagram** or **Reconnect**), then no second account is created: the existing account gets a fresh token, becomes `connected`, and keeps its history, its brand and everything else stored for it.
- AC-2.4: Given **Reconnect** started on account X, when the person signs in at Instagram as a different Instagram account, then it is refused (code `account_mismatch`), X is unchanged and no account is created for the other; the refusal names the Instagram username of X, the account the person was reconnecting, so that the page can say which account to sign in as (only an `account:manage` holder can start Reconnect, so only they see it).
- AC-2.5: Given the person refuses consent or cancels at Instagram, when they are returned to Operai, then nothing is stored and the page says the account was not connected.
- AC-2.6: Given the Meta app is in development mode (ledger D13) and a person signs in at Instagram with an account that is not a tester, when Instagram refuses it (an error answer on the return or on the code exchange), then nothing is stored, no account is created or changed, and the page shows a failed connect with the reason code `instagram_refused` and a sentence saying that the Instagram account may need to be added as a tester of the Meta app; if Instagram stops the person on its own page and does not return them, nothing happens in Operai and nothing is stored. Adding a tester is a step of the release runbook, not something Operai does.
- AC-2.7: Given a return from Instagram whose authorization state is unknown, expired (older than 10 minutes), already used, or started by a different person, then it is refused, nothing is stored and no call is made to Instagram's token endpoint.
- AC-2.8: Given Instagram refuses the code exchange or the token upgrade for a reason other than AC-2.6, then nothing is stored, the person sees a generic failure with an error code, and no part of the code or a token appears in what they see.
- AC-2.9: Given the Meta app's credentials are not configured, then **Connect Instagram** is disabled with an explanation and the start request answers 503 `oauth_not_configured`.
- AC-2.10: Given any `social:access` holder, then each account shows its token state, the expiry date, the time of the last refresh and the last error code, and never the token.
- AC-2.11: Given a sync in which Instagram answers that the token is invalid, expired or revoked, then the account becomes `disconnected`, the error code is recorded, no further call is made to Instagram for it until it is reconnected, and its stored data stays visible.
- AC-2.12: Given a network failure, a 5xx or a rate-limit answer from Instagram, then the account's token state does not change; the run is recorded as failed and the next one tries again.
- AC-2.13: Given a token whose last refresh is more than 7 days old, when a sync runs, then it is refreshed before anything is read, the new expiry date and refresh time are recorded, and a failed refresh is recorded as the last error code (and as `disconnected` when Instagram says the token is invalid).
- AC-2.14: Given an account that is `expiring` or `disconnected`, then every `social:access` holder sees a banner on the metrics page and the Accounts page; only an `account:manage` holder is offered **Reconnect**.
- AC-2.15: Given an `account:manage` holder disconnects an account on purpose, then its stored credential is erased, it shows `disconnected`, no sync runs for it, and its history stays; it can be reconnected (AC-2.3).

### US-3: The Instagram token is never exposed
As the person responsible for wellD's accounts, I want the access token to be unreadable everywhere except in the call that uses it, so that a log, a screenshot or an error report can never leak it.

**Acceptance criteria:**
- AC-3.1: Given a fake Instagram that issues a known token value, when every route of social-api (and its published API description with its examples) is called after connecting, refreshing and syncing, then no answer, success or error, contains the token, the authorization code, the Meta app secret or the encryption key.
- AC-3.2: Given the same run, then no log line contains those values, including the lines written when an outbound call fails and its URL or message carries the token (any URL carrying it is redacted before it is logged).
- AC-3.3: Given a sync that fails because of an Instagram error whose message echoes the request URL, then the sync run records an error code and a message with the secret removed, never the original text.
- AC-3.4: Given a stored credential, then reading the database column directly does not reveal the token, and it cannot be recovered without the key.
- AC-3.5: Given a new key version is configured while the previous one is still configured, then credentials encrypted under the previous version still work and are re-encrypted under the new one at their next refresh; a credential whose key version is no longer configured shows `disconnected` with a code, never a crash.
- AC-3.6: Given the encryption key is missing or malformed, then social-api refuses to start and names the variable, never its value.
- AC-3.7: Given the account answer, then it carries the token state fields of AC-2.10 and no field that is the token, a prefix or a suffix of it.

### US-4: Periodic and manual sync
As a social media planner, I want the numbers to be kept up to date by themselves, so that I never have to remember to collect them (stories in particular disappear from the platform after a day).

**Acceptance criteria:**
- AC-4.1: Given a `connected` account, then it is synced about every 60 minutes without anyone asking; a `disconnected` account is not synced and records no run.
- AC-4.2: Given a run, then it records a snapshot of the account's followers, follows and media counts; reads the media published in the last 60 days and every story still online; upserts each media (type, product type, caption, permalink, publish time; the caption and permalink follow edits made at Instagram, the first-seen time is kept); and records one snapshot per media that returned at least one value.
- AC-4.3: Given a media measured in several runs, then each run adds a new timestamped snapshot; earlier snapshots are not changed or removed.
- AC-4.4: Given a media for which Instagram returns no like or comment insight but its own counters (e.g. a carousel), then those counters are recorded as its likes and comments.
- AC-4.5: Given two or more instances of social-api running at once, then for any account at most one run is in progress at any time and in each scheduled period the account is read once; a second attempt while a run is in progress starts nothing.
- AC-4.6: Given a run, then it records when it started and ended, whether it was scheduled or manual, its outcome (`ok`, `failed` or `interrupted`), the number of media seen, stories seen and snapshots written, the number of media skipped, and on failure an error code.
- AC-4.7: Given a run that fails halfway, then what it already wrote stays, the run is recorded `failed` with an error code, and the next scheduled run tries again.
- AC-4.8: Given Instagram refuses the insights of one media with a client error (4xx), then that media is skipped and counted, and the run continues and can end `ok`.
- AC-4.9: Given the live stories cannot be listed, then the run still records the account and the media, ends `ok` with a warning code, and shows zero stories.
- AC-4.10: Given a run that has no end and is older than 30 minutes (its instance died), then it reads as `interrupted`, never as running, and it does not stop a new run from starting.
- AC-4.11: Given one account's run fails or is slow, then another account's run is unaffected.
- AC-4.12: Given a `social:access` holder chooses **Sync now** on a `connected` account with no run in progress and no run started in the last 5 minutes, then a manual run starts; the person sees its result.
- AC-4.13: Given **Sync now** while a run is in progress for that account, then no second run starts and the answer names the running one (conflict); given within 5 minutes of the last run's start, then it is refused as too many requests and says when it is next possible; given a `disconnected` account, then it is refused as a conflict (`account_disconnected`).
- AC-4.14: Given an account, then its 20 most recent runs can be listed, newest first.
- AC-4.15: Given an account, then the list of its stored media can be read by `social:access` holders, newest first, each with the account, type, product type, publish time, caption, permalink, whether a thumbnail is stored, and its latest measurement; the list can be limited to media that have no content linked to them, so that spec B can offer them for hand-picking.

### US-5: What the numbers mean (platform facts the user must see)
As a social media planner, I want the page to tell me what the figures can and cannot say, so that I do not over-read an incomplete number.

**Acceptance criteria:**
- AC-5.1: Given Instagram refuses a metric for a product type, then the sync drops it, remembers it for that account and product type, and does not ask for it again; the media shows a dash (never zero) for it.
- AC-5.2: Given any media, then the page shows when it was last measured and states that Instagram can update its data with up to 48 hours of delay; a media published less than 48 hours ago is marked as "figures may still change".
- AC-5.3: Given a media published more than 60 days ago (the tracking window, P7), then it receives no new snapshots, keeps its existing ones and its last figures, and stays stored; the metrics page shows it, with its last measurement, whenever the chosen period (AC-7.12) reaches back to its publish time.
- AC-5.4: Given a story, then it is measured by every run while it is online; once it has ended no new snapshot is added, its last snapshot is shown marked as final, and a story that ended before any run could read it shows "not measured" with the reason "it ended before it could be read", and never "awaiting the first measurement".
- AC-5.5: Given a carousel, then it is one row with the figures of the whole carousel, and its detail says individual slides have no figures.
- AC-5.6: Given an account with remembered refused metrics (AC-5.1), when it is reconnected (AC-2.3), then that memory is cleared and the next sync asks for those metrics again (delegated — ledger D16).

### US-6: Thumbnails
As a social media planner, I want to see what each media looks like, without anyone's browser contacting Meta, so that the suite's residency promise holds and thumbnails still show after Instagram's links expire.

**Acceptance criteria:**
- AC-6.1: Given a media with no stored thumbnail, when a run lists it, then its image is fetched by social-api and stored in social-api's own EU bucket, and it is shown on the metrics page.
- AC-6.2: Given a thumbnail whose source host is not an Instagram or Facebook CDN host from the allowlist, whose content is not an image of an allowed type, or that is larger than the size cap, then nothing is stored, the media shows a neutral placeholder, and the run is not failed.
- AC-6.3: Given a media whose copy failed or never happened (including media brought in by the history import, US-9), then the next run that lists it tries again until one copy succeeds; a media that already has a copy is not fetched again.
- AC-6.4: Given the metrics page is used end to end, then the browser makes no request to any Meta or Instagram host (verified in a real-browser journey).
- AC-6.5: Given a stored thumbnail, then it is delivered through a short-lived link issued only to a `social:access` holder; anyone else is refused, and the image still shows after the original Instagram URL has expired.

### US-7: Metrics page
As a social media planner, I want one page that shows how an account is doing and which media fell short, so that I know what to change.

**Acceptance criteria:**
- AC-7.1: Given two or more accounts, then the page offers an account picker and the chosen account is in the address; given one, no picker; given none, an empty state (with **Connect Instagram** for an `account:manage` holder and an explanation for others). Every figure on the page, the diagnosis included, is about the chosen account only.
- AC-7.2: Given the latest account snapshot, then the first KPI shows its follower count, and, when a snapshot at least 7 days old exists, the difference between the two (signed, colored and worded as up or down); otherwise it says the trend is available after 7 days.
- AC-7.3: Given the media published in the last 7 days, then the second KPI sums their latest `views` and says how many media it counts; the third sums their `saved` plus `shares`; a media with no measurement counts as 0 and still counts toward the number of media.
- AC-7.4: Given the type filter **All / Reels / Posts and carousels / Stories**, then the table shows only that type (a carousel is a post); the KPIs and the diagnosis do not change with the filter.
- AC-7.5: Given the table, then each row (newest first) shows the thumbnail, publish date, type, first caption line, views with the change since the snapshot at least 20 hours before the latest one, reach, saves, shares, comments and the diagnosis; saves and shares show their rate over reach (over views when reach is absent), comments show a count; an unmeasured metric shows a dash.
- AC-7.6: Given a media with a measurement, then its diagnosis compares it with the other media of the same type and account published in the chosen period (AC-7.12), itself included, that have a measurement; with fewer than 3 such media it says at least 3 of the same type are needed. Given a media with no usable measurement, then its diagnosis is the first of these that applies, and only the last says "awaiting the first measurement": (1) a story that ended before any run could read it says "not measured" with the reason "it ended before it could be read" (AC-5.4); (2) any media no run will measure again, that is an ended story or a media published more than 60 days ago (past the tracking window, AC-5.3), whose last snapshot holds neither views nor reach says "not measured" with the reason "Instagram returned no data" (code `no_platform_data`); (3) any other media published more than 60 days ago (past the tracking window, AC-5.3) that has no snapshot at all says "not measured" with the reason "too old to be measured" (code `outside_tracking_window`); (4) any other media, that is one still inside the tracking window with no snapshot yet or whose last snapshot holds neither views nor reach, or a story still online, says it awaits its first measurement. None of the three "not measured" cases ever reads "awaiting the first measurement", and each shows its own reason text.
- AC-7.7: Given enough peers, then five rules apply: views as an absolute value; saves, comments, likes and shares as a rate over reach (over views when reach is absent, never dividing by less than 1); for each rule the reference is the median of the peers' values (for an even number the upper of the two middle values) and a rule with a median of 0 is ignored; a rule is flagged when the media's value is below 0.6 times the median; of the flagged rules only the one with the lowest ratio is shown, with its advice text; if none is flagged it says the media is in line or above.
- AC-7.8: Given a row is chosen, then a detail panel opens (focus moves into it, Escape and the close button dismiss it) showing the caption, a link that opens the post on Instagram, every metric measured (labelled in the user's language; average watch time in seconds with one decimal, total watch time in minutes), the time of the last measurement, the notes of AC-5.2 and AC-5.5, and a chart of the media's views over time.
- AC-7.9: Given a media with fewer than two measurements of views, then the chart is replaced by the text "at least two measurements are needed".
- AC-7.10: Given the account's runs, then the page shows the last run's outcome and time; a failed last run shows its error code; a button **Sync now** (AC-4.12) is disabled with the reason while one is running, throttled or the account is `disconnected`; the recent runs can be opened as a list.
- AC-7.11: Given every string on the page, then it exists in English and Italian (US-10), and the page, the panel and the chart have text alternatives and are usable by keyboard.
- AC-7.12: Given the metrics page, then a person chooses the period among 30, 60, 90 and 365 days, and it is 60 days when nothing is chosen; the chosen period is kept in the address with the account (AC-7.1). The media table, the type filter (AC-7.4) and the peers of the diagnosis (AC-7.6) use only the media published within the chosen period, counted back from now. The three KPIs (AC-7.2, AC-7.3) keep their fixed meaning whatever the period: the followers difference against a snapshot at least 7 days old, and the views and the saves plus shares of the media published in the last 7 days. A media older than the chosen period is only left out of the page: it stays stored with all its snapshots and is shown again when a longer period is chosen. A media published more than 60 days ago (past the tracking window, AC-5.3) that the chosen period reaches is shown with its last measurement, and that figure does not change from one visit to the next because no run adds a snapshot to it.

### US-8: The tool and its permissions
As the administrator, I want three clear permissions and a role for the people who work on social content, so that people can read, plan, or run the accounts as their job requires.

**Acceptance criteria:**
- AC-8.1: Given the `social` catalog in auth, then it has exactly `social:access`, `content:manage` and `account:manage`, each global (no condition), grantable in Admin like any other. All three are created by this spec so that the seed is complete; `content:manage` is used by spec B.
- AC-8.2: Given the seed has run (ledger D12), then `admin` holds all three permissions, a role `social-editor` exists holding `social:access` and `content:manage` and not `account:manage`, `account:manage` is held by `admin` only, and `employee` holds none of the three.
- AC-8.3: Given a person holding `social:access`, then the suite offers the tool named Postforge at `/social` (delegated — ledger D15); given a person without it, the tool is not offered, and its address shows the same not-allowed behaviour as any gated tool.
- AC-8.4: Given a person without `social:access`, then every route of social-api answers 403 (401 without a valid sign-in).
- AC-8.5: Given `social:access`, then the person sees the metrics of every account, token states, runs and thumbnails, and may use **Sync now**; they cannot change anything else.
- AC-8.6: Given `account:manage`, then the person can create brands, connect, reconnect and disconnect accounts and change an account's brand; the same writes without it answer 403 and change nothing.
- AC-8.7: Given `content:manage` in this spec, then it can be granted and revoked like any permission, and no route of social-api in this spec requires it: holding it adds nothing to what `social:access` gives.
- AC-8.8: Given the three permissions are independent, then holding `content:manage` or `account:manage` without `social:access` gives no access to the tool (every route 403).
- AC-8.9: Given a permission is revoked, then the next request of that person is refused; no grant is remembered across requests, and when the authorization service cannot answer, the request is refused (503), never allowed.
- AC-8.10: Given a refused request, then the answer is a problem answer with a stable code and does not reveal whether the record asked for exists beyond what the person may see.
- AC-8.11: Given every account, then there is no per-brand visibility: all `social:access` holders see all of them.

### US-9: Import the prototype's metrics history
As the person doing the cut-over, I want the prototype's measurements moved into Operai, so that the history is not lost.

**Acceptance criteria:**
- AC-9.1: Given the prototype's database (read only) and a target Operai account, when the history script runs, then by default it only reports what it would do (counts found, to add, already present, per table) and writes nothing; it writes only when told to apply.
- AC-9.2: Given apply, then the prototype's `ig_media`, `ig_media_snapshot`, `ig_account_snapshot` and `sync_run` rows are added to the target account; running it again when the prototype has nothing new adds nothing and reports every row as already present.
- AC-9.3: Given a media that already exists in Operai (synced after the cut-over started), then its row is not changed and only the snapshots it lacks are added; snapshots taken by both systems while they overlap are all kept.
- AC-9.4: Given the target account does not exist, then the script refuses and writes nothing; given the prototype's username differs from the account's, then it warns in the report.
- AC-9.5: Given the report, then it shows found against present counts after an apply, and an error reads the source rows without quoting their content.
- AC-9.6: Given a prototype database that contains a `kv` table holding a token, then the script never reads `kv`, and the token appears nowhere in the Operai database, in its output or in its logs.
- AC-9.7: Given the source database address, then it is never printed or logged.
- AC-9.8: Given imported media, then they show on the metrics page like any other and with the placeholder thumbnail until AC-6.3 gives them a copy.
- AC-9.9: Given the prototype kept measuring after an earlier apply, when the script is applied again, then exactly the rows measured since are added and every row already present is left unchanged, so that the history can be brought up to date again just before the prototype is switched off (the cut-over order is in spec B).

### US-10: Language
As a colleague who reads English or Italian, I want all of Postforge in my language.

**Acceptance criteria:**
- AC-10.1: Given the UI language the suite sets, then every user-visible string of this spec's screens (labels, errors, empty states, diagnosis advice, metric names) exists in English and Italian, and the two catalogs have exactly the same keys.
- AC-10.2: Given a problem answer from social-api, then its code is stable and language-independent and the UI shows it in the user's language.
- AC-10.3: Given any date, time or number shown, then it uses the suite's formatters, never a locale chosen by the tool.

## Constraints

Stated by the caller and recorded verbatim; not elaborated here.
- social-api on OperAI's stack: Bun, Hono + zod-openapi, Prisma, a dedicated database. The scheduler must work with one active instance and never sync twice at once.
- social-ui is a federated remote loaded by the shell, built with `@operai/ui`, with the repository's conventions.
- Instagram access through the Instagram API with Instagram Login; permissions `instagram_business_basic` and `instagram_business_manage_insights`; Standard Access is enough for our own account.
- The Meta app runs in development mode with testers: only Instagram accounts added as testers can complete **Connect Instagram**; adding an account as a tester is a runbook step (ledger D13).
- The access token is stored encrypted (AES-256-GCM) with a key held in a Railway variable and a key version for rotation; the Meta app secret stays a Railway variable (ledger D4).
- Thumbnails live in social-api's own EU bucket and are served by presigned GET (ledger D8).
- Facts the user verified about the Instagram API (to be re-verified by the architect for versions): the metric `views` replaced `plays`; story insights exist only for 24 hours; the `story_insights` webhook exists only with Facebook Login; data can arrive up to 48 hours late; individual carousel slides have no insights; the long-lived token lasts 60 days and is renewed with `refresh_access_token`.
- The prototype's `src/auth.ts` is not ported.

## Assumptions

From the interview (ledger, A1 to A8, those that belong to this spec); each can be struck by the user.
- A1: UI copy is bilingual en/it per repository convention (the prototype is Italian only).
- A2: Snapshots are kept indefinitely (small volume).
- A5: A brand is a label managed by `account:manage` holders, not a legal entity; an account has one brand and one platform (`instagram` the only value in v1).
- A6: Manual **Sync now** is open to `social:access` holders, per account, throttled to once per 5 minutes; every run is recorded.
- A7: The metrics page is per account; the diagnosis compares only within one account.

Added by this spec (product-owner assumptions, not decided by the user; strike any that is wrong).
- P5: The thumbnail copy accepts png, jpeg, gif and webp, up to 10 MiB, as the activities-api pattern does for its images.
- P6: The OAuth authorization state is valid for 10 minutes (AC-2.7); a run older than 30 minutes without an end is interrupted (AC-4.10); "expiring" means expiry within 7 days (AC-2.10).
- P7: A media is tracked for 60 days after publication (the prototype's `TRACK_DAYS` default); the metrics page's default period is the same 60 days, and the person can choose another (AC-7.12, ledger D18).
- P8: Saves, shares, comments, likes and views are counts as Instagram reports them; no comment text, follower identity or audience data is stored.
- P9: The history script is dry-run by default like the calendar script, although the ledger states this only for the calendar (D10).

## Where the prototype and this spec differ (the ledger wins)

- Access: the prototype has one shared password; Postforge in Operai uses Operai sign-in and three permissions (D1, D2, D12).
- Token: the prototype's token comes from an environment variable and is refreshed into a plain-text `kv` row; here it is obtained by OAuth, stored encrypted and never shown (D3, D4). `kv` is never imported (D9).
- Thumbnails: the prototype's browser loads them from Instagram's CDN; here they are copied and served from Operai's bucket (D8).
- Language and accounts: the prototype is Italian only and single-account (A1, brief item 2).

## Non-goals

- The editorial calendar (contents, drag and drop, preview images, links between a content and a media, the calendar import and the cut-over order that closes with it): that is spec B, `specs/20261222-editorial-calendar`. Until B ships the prototype keeps serving the calendar and is not switched off.
- External collaborators and outside-domain invitations: the brief's "external collaborator invited by us" is withdrawn by the user (ledger D1); the sign-in gate (ADR 20261105-access-only-by-invitation-waiting-list) is unchanged and Postforge touches nothing in it.
- Publishing or scheduling content to Instagram from the tool: it plans and measures only.
- LinkedIn and any platform other than Instagram: only the data model leaves room (AC-1.4).
- Facebook Login and the story webhooks (`story_insights`): stories are read by the periodic sync only.
- Notifications through notify-api (for example an account disconnected): the page's banners are the only signal in v1. This is not trivial with what exists: notify-api's origins are bound per caller and a scheduled, per-person reminder needs its own claimed scheduler and recipient rules.
- Per-brand permissions: one global set of three in v1 (D2).
- Importing the prototype's token, or any use of its `kv` table (D9).
- Insights of individual carousel slides (the platform has none), comment text, audience or follower identities.
- Deleting an account together with its data (an account is disconnected, never erased in v1) and deleting a brand.
- The prototype's followers-by-day curve is read by its API but not drawn by its page, so it is not part of v1.
- Making Operai add a tester to the Meta app, or taking the Meta app live: the app stays in development mode (D13).
- A second language beyond English and Italian.

## Future ideas

- Notifications through notify-api around expiring accounts and stories (see Non-goals for why it is not trivial).
- Per-brand scoping through a condition on the permissions once there is more than one brand with different teams.
- LinkedIn and other platforms on the same account model.

## ADR candidates

For the architect; offered, not decided here. Each came out of a rejected alternative in the interview.
- R1: A third party's credential that a service must refresh is stored by that service encrypted at rest (AES-256-GCM, versioned key in the environment) and never returned, logged or placed where a log can see it; rejected: plain text in the database, an external secret manager. First stored third-party secret in the suite.
- R2: A social account is connected by the platform's OAuth flow run by social-api for an `account:manage` holder; rejected: a pasted token, one environment variable per account.
- R3: Periodic collection of an external time series its source deletes (story insights live 24 hours) runs as an in-process tick claimed so that one instance syncs at a time, and must state why ADR 20261118 (monthly exchange rates: on demand, "never by a scheduler", and "any new external reference data follows the same rules") does not apply; rejected: on-demand fetching only, an unclaimed interval.
- R4 (thumbnail half): social-api reads bytes it did not author (third-party CDN thumbnails) into its own EU bucket; the server-side fetch of an allowlisted third-party host is new in the suite; rejected: the browser fetching the CDN, no thumbnails (lineage 20260908, 20261104, 20261113, 20261117). The uploaded-preview half is in spec B.

## Open questions

None. The questions of the first draft were answered at gate 1 (ledger D11 to D16).
