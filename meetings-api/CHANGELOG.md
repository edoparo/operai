# @operai/meetings-api

## 0.7.0

### Minor Changes

- c1eaac6: The hours of a meeting are recorded automatically for the people who took part (specs/20261112-meeting-hours, ADR 20261124-meeting-hours-facts-pushed-by-their-owner-as-a-versioned-state-built-at-send-time-through-an-until-delivered-outbox-and-applied-by-hours-api-only-when-not-older, ADR 20261124-a-system-written-time-entry-follows-its-source-fact-only-until-its-person-changes-it-and-is-never-written-again-after-the-person-removed-it, ADR 20261124-a-duration-a-client-reports-is-replaced-by-the-one-the-server-measures-when-they-differ-by-more-than-the-larger-of-30-seconds-and-10-percent). Once a meeting recorded or uploaded in Meetings has a duration, its creator and each Operai participant get an entry on the meeting, on its day, for its duration rounded to the nearest 30 minutes, with no suggestion and no confirmation. It is the person's own entry from the start (My hours, the totals, the filters, the export and the deal's figures count it) and is marked "From meeting" ("Da riunione") wherever entries are listed one by one, for as long as it is recorded on a meeting. Until its person changes it, it follows its meeting: a new date or duration, the person taken off the meeting, the meeting deleted. Once changed it is left alone, once deleted it is never recorded again, and a person who already had an entry on the meeting gets none. A typed or pasted meeting (no duration), a CRM activity, a meeting that started before the release day and a day that has not come yet record nothing, and nobody is notified.

  - **auth:** the service scope `meeting-hours-notices.send`, held by the `meetings-api` client only (`notifications.push host-notices.send users.status.read task-meetings.write meeting-hours-notices.send`). The scope is a deliberate addition to the allowlist, so in production it is added to the `meetings-api` entry of `SERVICE_CLIENTS` only after this version of auth is live; an unknown scope stops auth at startup.
  - **hours-api:** the new route `POST /system/meeting-hours/v1/notices`, its first that takes a service credential (scope `meeting-hours-notices.send`, `sub` `system:meetings-api` only, `aud` = `SERVICE_AUDIENCE`, one identical 401 for everything else, strict body). A time entry gains `origin` (`person` or `meeting`), and `TimeEntryView` returns it. A person's edit of an automatic entry stops it following its meeting, and deleting one blocks it from coming back. One migration, which also stamps the release day: a meeting that started before it records nothing.
  - **meetings-api:** each change to a meeting's start, duration or Operai participants (and its deletion) is recorded, in the same transaction, in a content-free outbox and delivered to hours-api until it is accepted (30 s, 2 min, 10 min, then every 30 min), the body built when it is sent: no title, no content, no external participant. One migration, which also enqueues the facts of every meeting with a duration that started in the last 14 days. New variable `HOURS_API_URL`, required in production. The duration a meeting holds is no longer taken on the client's word: when processing has measured the audio of a recording or an upload, the meeting's duration becomes the measured one if the two differ by more than the larger of 30 seconds and 10 % of the held duration (shorter or longer), while the meeting is still `processing`, so an open Meetings page shows it on its next poll and an untouched automatic entry follows it. Within the margin, or when the audio cannot be read, the held duration stays. A replaced duration is logged once for the operators as `[prepare_audio] duration_corrected` (the meeting id and two integers, no user id, no title). The measured duration adds no variable, scope or migration.
  - **hours-ui:** the "From meeting" mark in the List, in a cell's entries and in Everyone's hours, shown only while the entry is recorded on a meeting (one predicate for every screen): an automatic entry moved to a project, a deal or other work shows no mark, and moved back onto a meeting it shows it again. A sentence in the delete confirmation of an automatic entry saying Operai will not record it again, which stays for a moved entry. English and Italian.
  - **Operators:** set `HOURS_API_URL` on `meetings-api` before the merge, deploy `auth` first and add the scope to the `meetings-api` entry only once it is live, deploy `hours-api` and `meetings-api` in the same release, and before the merge check in development that honest recordings log no `duration_corrected` line (infra/README.md § Meeting hours release, § The measured duration). Until the scope is added, notices wait and are delivered once it is there: late, never lost. Informing employees about the hours recorded about them is a go-live sign-off owned by management / HR (specs/20261112-meeting-hours O3).

## 0.6.6

### Patch Changes

- b05ba20: My meetings is retired (owner, 2026-12-18): meetings-ui no longer exposes `./MyMeetings`, and the shell's `/my-meetings/<rest>` only redirects to `/meetings/<rest>`, so links already given keep working. Every meeting link the suite generates (notifications, calendar event descriptions, activities, hours labels, the CRM, Projects and the host panel) now points at `/meetings/m/<id>`. A person who can open a meeting but does not hold `meetings:access` no longer has a page for it (ADR 20261104-meetings-tool-shape-visibility-by-participation, amendment; specs/20261104-meetings AC-10.1, AC-10.4, AC-10.6).

## 0.6.5

### Patch Changes

- 4e56867: Scheduling a meeting from a task works: the origin-task check read `GET /activities/{id}`, a route activities-api does not have (its 404 made every task "not found"), and now reads activities-api's list by ids (`GET /activities?ids=<id>`), which leaves out a task the caller may not read exactly as a missing one.

## 0.6.4

### Patch Changes

- 75ff5d2: The calendar webhook's per-source rate limit keys on `X-Real-IP`, the client address Railway's edge sets: the edge does not append to `X-Forwarded-For`, so the previous key changed on every request and the limit never applied.

## 0.6.3

### Patch Changes

- 1a101c0: The calendar webhook's per-source rate limit now keys on the real client address: behind Railway's edge it took the last `X-Forwarded-For` entry, an internal hop that changes on every request, so the limit never applied.

## 0.6.2

### Patch Changes

- a8f457f: The recording notice in calendar invitations reads better: "Questo incontro potrà essere registrato e trascritto da wellD per redigerne gli appunti e un riepilogo." / "This meeting may be recorded and transcribed by wellD to prepare its notes and a summary." Events already scheduled get it at their next change from Operai.

## 0.6.1

### Patch Changes

- 6224242: Transcription no longer refuses a whole part of a recording because one person spoke for a long time: a transcribed segment may now hold up to 10 000 characters (it was 4 000, shorter than the five minutes a segment may last). When Gemini's reply is still refused, the log says which rule it broke, with sizes only.

## 0.6.0

### Minor Changes

- 98199f3: Calendar scheduling is configured by environment and ships dark: `MEETINGS_CALENDAR` (`off` by default and in the production template), `MEETINGS_CALENDAR_PROVIDER` (`fake` refused in production), `MEETINGS_CALENDAR_SA_KEY` (secret, set on Railway only), `MEETINGS_CALENDAR_SCOPES`, `MEETINGS_CALENDAR_DOMAINS`, `MEETINGS_CALENDAR_WEBHOOK_URL`, `MEETINGS_CALENDAR_WEBHOOK_HOSTS`, `SUITE_PUBLIC_URL` and `ACTIVITIES_API_URL`. The service client `meetings-api` at auth now needs the scopes `notifications.push host-notices.send users.status.read task-meetings.write`; the env-doctor manifest and production templates check both sides.

### Patch Changes

- 00733b1: A summary no longer fails when the model leaves out a section's "not discussed" flag or writes it as text: absent reads as "the section is empty", "true"/"false" as the booleans. Any other wrong member is still refused, now with a precise code in the log (`section_extra_member`, `section_missing_member`, `body_not_string`, `not_discussed_not_boolean`).
- 5d51aee: A summary reply refused by the validator is logged with its closed reason and its shape in numbers (`[summaries] invalid_output id=… sample=… reason=… expected=… sections=… longestBody=…`), never the model's words, so a summary that fails twice can be diagnosed.

## 0.5.1

### Patch Changes

- 8653331: Inner deadlines now fit inside their callers' (specs/20261126-teams R13). The host routes of projects-api and crm-api (`/activity-host/v1/resolve`, `/meeting-host/v1/resolve`) wait at most 500 ms for a permission check they have not cached, then answer the usual 503 `authz_unavailable`; the check is single flight per person, is not aborted, and fills its 30 s cache for the retry. hours-api waits 6 s, not 2 s, for activities-api's lists and the meetings list, which ask a host themselves; activities-api waits at most 800 ms for the names on a list, and meetings-api's list makes no permission call (it never read the answer) and waits at most 800 ms for its creators' names. A name not known in time reads as unknown and is known on the next load. No wire contract changes.
- 8653331: A U+0000 in any input is a 400, never a 500. Postgres text (and the text inside jsonb) cannot hold it; every backend's global error handler now answers the database's refusal (Postgres 22021 / 22P05, Prisma P2039 / P2010) with a 400 `validation_failed` (hours-api: `invalid_request`) that names no value and none of the database's words, so a route nobody remembered is still not a 500. In auth a guard in front of the whole app refuses a NUL in the path, the query or a JSON body before any route runs (`GET /admin/users?q=%00`, `POST /admin/departments`, roles, invitations, legal entities, …). In projects-api the shared text helpers (`requiredText`, `optionalText`, a new `searchText`) refuse it, which covers `GET /projects?q=`, a project's name, a T&M position's profile, the Bexio order id and `GET /system/purchase-orders?dealIds=`.
- 8653331: The safety net that answers 400 when Postgres refuses a U+0000 now leaves one log line, `[nul] database refused U+0000 or invalid text` and the Prisma and SQLSTATE codes (`P2039/22021`), so a value built by the server with bad bytes is no longer blamed on the client without a trace (security review A09). The line carries only codes taken from the two closed sets the detector already knows: no message, value, argument, request or person. No wire contract changes.

## 0.5.0

### Minor Changes

- 2b3d2fe: `GET /meetings` accepts `ids` (at most 25, comma-separated): among those meetings, only the ones the caller created or was added to as an Operai participant come back, so a meeting readable only through its host and one that does not exist look the same. Time tracking uses it to check that a person may record hours on a meeting.
- 2b3d2fe: New service-only route `GET /system/meetings/hosts` (`?ids=` up to 100, or `?dealId=`): which deal each meeting is currently linked to, answering the link and nothing else, to the time-tracking service behind the new scope `meetings.hosts.read`. It needs the new variable `SERVICE_AUDIENCE`; without it the route answers 401 to everyone.
- 1071511: A meeting can be started from a project or a project task: Projects is a meeting host (a project's Meetings card, "Start a meeting" on a task, linked to the task's project with its title), and the creator may let the project's team read it.

## 0.4.0

### Minor Changes

- 6e831ec: A long recording is no longer lost because the transcription model refuses one half hour of it. When the model refuses a part for its content (a safety, prohibited-content, blocklist, personal-data or recitation filter, or a blocked request), the other parts are kept and the refused stretch is shown as a possible gap: the transcript says "Speech may be missing between …", with markers in the text and the same caveat on summaries and answers as any other gap. The meeting still fails when every part is refused, or when a part fails for any other reason.

### Patch Changes

- 675d753: A recording is no longer refused by the transcription model's content filters. A long meeting could fail every time on the same half hour because Gemini's default harm filters blocked part of the transcript (a word, a joke or a sensitive topic), and one blocked part failed the whole meeting. The transcription request now turns the configurable filters off: a transcript records what was said. A meeting that failed this way can be retried from its page.

## 0.3.0

### Minor Changes

- 526fdfe: Meetings: attach files (agenda, slides, notes, documents) and links to a meeting. PDF, images and text give the AI context for the transcription, summaries and questions; Office files are kept for people only; links are never opened. Files are deleted 29 days after upload, like the audio, and deleting the recording keeps them.
- b2b93b1: Meetings: "Suggest with AI" in Edit details proposes a title from the transcript (and the agenda), so a meeting no longer has to stay "Call with <name>". The suggestion fills the title field and is saved only with Save.

### Patch Changes

- 080a1fb: Migration logs on Railway no longer show as errors: `bun run` no longer echoes the command on stderr (`[run] silent = true`) and `db:deploy` sends Prisma's informational stderr to stdout. A failing migration still exits non-zero and fails the deploy.

## 0.2.1

### Patch Changes

- 8d5ed71: Pins `hono` to 4.13.16 in every backend (it was a `^4.6.16` range that had resolved to 4.12.12 through 4.13.16 depending on the service), closing the hono advisories reported by `bun audit`, among them the CORS wildcard-origin reflection with credentials (GHSA-88fw-hqm2-52qc), the `bodyLimit()` bypass for chunked bodies (GHSA-9vqf-7f2p-gf9v), the CORS preflight ReDoS (GHSA-8j4g-w8fx-2239), the `mount()` prefix bypass (GHSA-4m76-xfj5-7975) and the RegExpRouter wildcard-middleware skip (GHSA-h7mg-cq63-vhpq). `@hono/node-server`, which only reaches the services through `prisma > @prisma/dev` (pinned there to 1.19.11, used by `prisma dev` and never at runtime), is overridden to 2.1.6 in each `package.json`, closing four path-handling advisories (GHSA-92pp-h63x-v22m, GHSA-frvp-7c67-39w9, GHSA-rmxm-3fg6-px4f, GHSA-jpvv-r467-5p4w). No route, status code or response changes.
- 0febce8: Test-only: two flaky tests are made deterministic, with no change to the service. The long-recording transcription test now answers each request with the reply of the part it carries instead of the next reply in line (the parts run concurrently, so the order of the requests is not fixed), and the real-ffmpeg byte-cap test builds a smaller input that still exceeds the cap and no longer fails on a loaded machine.
- fcbc6b7: Moves meetings-api to zod 4 (4.6.7) and `@hono/zod-openapi` 1.6.3, and `@scalar/hono-api-reference` to 0.12.17, closing the zod memory-exhaustion advisory (GHSA-mrhx-c7xc-m3w5, zod before 4.6.6, no 3.x fix); the Scalar bump is needed because the old one pulled a second, vulnerable zod. Every rejected request keeps its Problem document (422 with `field` and `errors`), but zod's own wording of the messages changes (for example `Required` for a missing member becomes `Invalid input: expected string, received undefined`). A JSON body sent with another Content-Type, or none, now answers 415 instead of 422. A date-time without seconds or with an offset written `+0200` (meeting `startsAt`) is now refused with 422. The OpenAPI document differs only in that the pass-through response and note-document members now state `additionalProperties` (any value), which they always allowed, and in one duplicated `nullable` entry of the speaker-label request body being listed once. Model output and transcription replies are validated by hand-written code, not zod, and behave exactly as before (the injection evals produce byte-identical results). Startup environment checks, exit codes and the refusal of `MEETINGS_AI_PROVIDER=fake` in production are unchanged; only zod's default wording in the startup error text changes. The `/docs` page loads Scalar through a different script.
- 4b6e43e: Add `410: "Gone"` to the problem-title table of `src/lib/problem.ts`, the file these services keep as a copy of the shared one (specs/20261116-letterhead-service). A 410 problem response now carries the title `Gone` instead of falling back to the generic title.
- fcdb417: The validation hook's issue path type accepts any property key (zod 4 may report symbols), so it type-checks under both zod 3 and zod 4. Responses are unchanged.

## 0.2.0

### Minor Changes

- 04e83a0: Personal meeting folders: each person can create folders, file each meeting they see in one of them, and filter the meetings list by folder (or by "Not in a folder"). Folders are private to their owner (ADR 20261113-personal-meeting-folders).
- 49aa7ec: Meetings get an agenda: an ordered list of points (a title and an optional note, up to 30) that the creator and the Operai participants with Meetings access write, reorder and tick as covered, also from the recorder widget during a recording; everyone who can open the meeting reads it. A summary can follow it: the new built-in template "By agenda" has one section per point plus "Other topics", and any other template can "Follow the agenda". The agenda is quoted data to the AI, never instructions, and a summary keeps the agenda it was made from.
- 6f49453: A possible gap in a transcript is now marked only when at least 60 seconds of sound have no words (was 20), and the creator can mark a range "No speech here" after listening to it: the warning disappears from the transcript, and summaries and answers stop saying the transcript may be incomplete because of it.
- ac0103a: Meetings are transcribed by Gemini on Vertex AI (EU): a meeting up to 30 minutes goes in one request, so the same person keeps one speaker label for the whole meeting instead of a new one every 10 minutes. The reply is accepted only in the expected structure, request logging for the model is checked off at startup, and Chirp 3 stays available with `MEETINGS_TRANSCRIBER=chirp`.
- c30a110: Meetings moves its AI providers to Google Cloud, EU only (specs/20261104-meetings amendment 2026-11-05, ADR 20261105-meetings-ai-providers-google-cloud-eu). Transcription is Cloud Speech-to-Text v2 Chirp 3 batch through a transient EU bucket, and summaries and Q&A are Claude on Vertex AI in the EU, replacing Azure Speech and Bedrock. Transcripts now keep their parts (with per-part speakers) and the transcript endpoint returns them. The consent notice moves to version 2026-11-05 and discloses transcript retention. Deleting a meeting or its recording also empties the transient transcription prefix first.
  - **Operators:** meetings-api needs the Google project, location and a Workload Identity Federation credential file, plus the transient bucket (`infra/meetings-gcs-transient-policy.sh --check`). It refuses to start when a startup check fails (wrong region, bucket lifecycle, soft delete, retention or caching settings). The Azure and Bedrock variables are gone; `tools/env-doctor` (not a versioned package) carries the new contract.
  - **meetings-ui:** shows transcript parts and the updated consent text.
- 4e06a46: Personal meeting notes: everyone who can open a meeting has their own notes on it, private to them (not the meeting's creator, not the AI, not the logs), written in a WYSIWYG editor (bold, italic, a heading, bulleted, numbered and check lists) and saved by themselves a moment after typing stops, when leaving the editor or the page; a save from a stale tab asks to reload instead of overwriting. The design system gains `RichTextEditor` in its own entry, `@operai/ui/rich-text` (TipTap, installed only by the apps that use it), and six formatting icons.
- c30a110: Add Meetings (specs/20261104-meetings, ADR 20261104-meetings-tool-shape-visibility-by-participation to ADR 20261104-default-employee-grant-meetings-access): record, transcribe, summarise and question meetings from anywhere in Operai. New services `meetings-api` and `meetings-ui`.
  - **Capture:** record in the browser (microphone, plus the audio of a shared tab where the browser allows it), upload a recording, or paste text. The person who records attests consent, and that attestation is stored on the meeting.
  - **Transcripts and summaries:** meetings are transcribed in Italian or English, summarised from shared or personal templates, and can be questioned one at a time, with answers citing transcript passages. Questions and answers are private to the asker. Audio is kept for 30 days; transcripts and summaries live until the meeting is deleted. AI providers run in the EU with zero retention.
  - **Visibility:** a meeting is visible to its creator and its Operai participants. The creator can optionally open it to everyone who can open the host record. A meeting whose creator is deactivated is frozen, not orphaned.
  - **auth:** new `meetings` catalog (`meetings:access`, `template:manage`, `meeting:erase`). `employee` now holds `meetings:access` by default, the first default grant on that role, and `admin` holds the other two. `meetings:access` also opens the user directory for the participant picker (ADR 20261104-user-directory-gate-meetings-access). New service client `meetings-api` and scope `host-notices.send`.
  - **shell:** the gated tool at `/meetings` and the ungated "My meetings" page at `/my-meetings`, so a participant without tool access can still read what was captured about them. Adds the host-extension seam that lets another remote embed a Meetings panel, and the meetings-api origin for the session.
  - **Operators:** `meetings-api` needs its own database, an EU bucket for audio and the env contract in `tools/env-doctor`.
- c30a110: Meetings no longer trusts a transcript to be complete, and says so when it may not be (specs/20261104-meetings A7, plan amendment 2). Long recordings are transcribed in overlapping parts that are stitched back together; each part is checked for completeness (gaps, early end), and a part with probable gaps marks the transcript possibly incomplete, with the gaps shown where they are. A part is not retried: the provider returns the same result for the same audio (specs/20261104-meetings A8). Speaker labels from different parts are joined by text only, never by audio, and a "Separate by part" action splits a joined speaker back into one per part (names are copied across). Summaries and answers written from a possibly incomplete transcript carry a service-written caveat that the model cannot drop or alter. Claude on Vertex now runs with one unforced tool, and the evals gain channels for completeness and caveats.
  - **meetings-api:** the transcript endpoint returns part ends, segment parts, gaps, the default speaker index and the possibly-incomplete notice; new `POST transcript/speakers/:key/separate`; a summary keeps a snapshot of the gaps it was written with.
  - **meetings-ui:** shows the possibly-incomplete notice and the caveats on summaries and answers, and offers "Separate by part" on joined speakers.

### Patch Changes

- 1f09e79: Long recordings no longer fail to transcribe: each 30-minute part is now streamed from Gemini on Vertex AI (`streamGenerateContent`), so a reply that takes more than five minutes is no longer lost on the way back, and at most two parts run at once, which keeps Vertex's shared capacity from refusing them with 429. Every request now logs one content-free line (part, outcome, HTTP status, finish reason, duration, bytes), so the cause of a failed transcription is visible.
- 50fac62: Where two parts of a long recording overlap, the same speech no longer appears twice under two speaker names when the two parts heard a few words differently: the overlap is aligned word by word (near-equal and differently heard words pair up when their times are close) instead of needing 8 identical words in a row. Speech found in only one part is still kept.
- 3055c7e: Long recordings no longer split the same person into a new speaker label at every part: a label is joined to the previous part's when at least 80 % of the words both parts transcribed agree in both directions (it needed 100 %), and a silence where the parts overlap no longer prevents it. Refusals are logged by cause.
- c75b9eb: Tests only: the env-group test no longer picks up a local dotenv file, and the ogg probe fixture uses ffmpeg's built-in Vorbis encoder instead of the optional libvorbis.
