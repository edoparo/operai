---
id: 20261222
slug: editorial-calendar
status: draft
rigor: production
created: 2026-12-22
depends_on: 20261222-postforge
---

# Postforge: editorial calendar

Decision ledger: `../20261222-postforge/ledger.md` (decisions D1 to D16)

This is spec B of two. It is built after spec A, `specs/20261222-postforge` ("Postforge: social accounts and Instagram metrics"), and uses what A provides: brands and social accounts, the three permissions and the `social-editor` role, the stored media with their thumbnails, and the sync that records them. B waits for its own approval gate; it is not built together with A.

## Problem

wellD plans its social content, for Bytes With Benefits and for the profile @welldsagl, in the Postforge prototype. The calendar's contents live in the page's source and their statuses and moves live in each person's own browser (`public/index.html:270-276`), so two people never see the same calendar and a status changed on one laptop does not exist on the next. The meetup day and the visible date range are hard-coded. What a post needs to go out (caption, story frames, preview images, files) is scattered across the page, a folder of JPGs and the team's memory, and nothing ties a planned post to the Instagram post it became, so planning and results are never read together. wellD wants one calendar in the database, shared by the team inside Operai, where a planned content can be moved, completed, and tied to its published media and numbers. The prototype can be switched off only when this calendar and its history are in Operai.

## Domain language

Terms new to this spec. `brand`, `social account`, `media`, `snapshot`, `sync run`, `token state` and `social-editor` are defined in spec A and used here as defined there.

| Term | Meaning |
|---|---|
| `content` | One planned or published post on the editorial calendar, belonging to one social account. Not an `activity`. |
| `format` | A content's kind: reel, carousel, post, story or profile action. A profile action (e.g. change the link in bio) is never published as media and has no metrics. |
| `status` | One of to do, scheduled, published, to confirm, skipped. |
| `preview image` | A file a person uploads to a content to show what it will look like; not a media thumbnail. |
| `media link` | The confirmed pairing of one content with one media. |
| `link proposal` | A suggested pairing made by the service; it is nothing until a person confirms it. |
| `source id` | The prototype's own identifier of a calendar item (e.g. `r7`), kept on an imported content. |

## User stories

### US-1: Contents
As a social media planner, I want the calendar kept in the database, shared by the whole team, so that everyone sees the same plan.

**Acceptance criteria:**
- AC-1.1: Given a holder of `content:manage`, when they create a content with an account, a date and a title, then it appears on that day for every `social:access` holder; optional fields are time, format, status, caption, slides, links, preview images and notes. A new content defaults to format post and status to do when none is chosen.
- AC-1.2: Given a content, then its format is exactly one of reel, carousel, post, story, profile action and its status exactly one of to do, scheduled, published, to confirm, skipped; any other value is refused as invalid.
- AC-1.3: Given a content with no time, then it is shown as "during the day" and sorted after the timed contents of its day; timed contents sort by time, ties by creation order.
- AC-1.4: Given a story, then it can carry an ordered list of slide texts (add, edit, remove, reorder); a content of another format cannot, and a request that adds slides to it is refused as invalid.
- AC-1.5: Given a profile action, then it can never be linked to a media (AC-4.6), shows no metrics, and is otherwise a normal content.
- AC-1.6: Given the calendar page, then it shows a month grid (Monday first, today marked, previous and next month) and a list grouped by day; a legend filters by format and at least one format always stays on; counts of published, scheduled, to do and to confirm contents for what is shown are displayed.
- AC-1.7: Given a content, when a `content:manage` holder edits any field, then the change is visible to everyone at their next load; a write made from a version older than the stored one (someone else saved meanwhile) is refused as a conflict, nothing is overwritten, and the editor is told to reload.
- AC-1.8: Given a content, when a `content:manage` holder deletes it after confirming, then it disappears, its uploaded preview images are deleted (the stored objects first; a storage failure refuses the delete and leaves the content intact), and a linked media stays and becomes unlinked.
- AC-1.9: Given a title is empty, a date is not a real calendar date, or the account does not exist, then the write is refused with a problem answer naming the field and nothing is saved.
- AC-1.10: Given a content, then its date and time mean the wall-clock in Europe/Zurich and are never shifted by the viewer's own time zone.

### US-2: Moving and the detail panel
As a social media planner, I want to drag a content to another day and edit it in a panel, so that re-planning takes seconds.

**Acceptance criteria:**
- AC-2.1: Given a `content:manage` holder drags a content chip onto another day, then its date changes to that day, its time and everything else stay, and the new place is stored and seen by everyone.
- AC-2.2: Given the drag's write is refused or fails (permission, conflict, network), then the chip returns to its original day and a message says why; nothing is stored.
- AC-2.3: Given a holder of `social:access` without `content:manage`, then chips are not draggable, and the panel's controls are read only.
- AC-2.4: Given the detail panel (opens on a chip, closes with the button or Escape, focus moves into it and back), then it shows format, date and time, status (five buttons), slides, caption with a **Copy caption** button, links, preview images, notes, and the linked media with its metrics when there is one; and for `content:manage` holders it lets every field be changed, including the date and time (a field for the date, one for the time, and a way to clear the time).
- AC-2.5: Given **Copy caption**, then the caption text is placed on the clipboard exactly as stored and the button confirms it; when the clipboard is unavailable, it says to select the text and copy it.
- AC-2.6: Given a status is chosen in the panel, then it is saved at once and counted in the totals of AC-1.6.
- AC-2.7: Given a keyboard-only person, then a content can be moved through the panel's date and time fields without dragging.

### US-3: Links, preview images and notes on a content
As a social media planner, I want a content to carry its working files, so that everything needed to publish it is in one place.

**Acceptance criteria:**
- AC-3.1: Given a content, then it can carry any number of links, each a label and an address; only `https` addresses without credentials are accepted, anything else is refused as invalid; links are shown as links that open in a new tab, and the server never fetches them. A Drive folder link is a link like any other (no Google integration).
- AC-3.2: Given a `content:manage` holder uploads a preview image (png, jpeg, gif or webp, up to 10 MiB, up to 20 per content), then it is stored in social-api's own EU bucket and shown as a thumbnail in the panel; a file of another type, over the size, or beyond the twentieth is refused and nothing is stored.
- AC-3.3: Given a preview image, then it is delivered through a short-lived link to `social:access` holders only, and can be removed by a `content:manage` holder (the stored object is deleted first).
- AC-3.4: Given an upload that was never attached to a content, then it leaves nothing reachable.
- AC-3.5: Given a content, then it carries notes as an ordered list of texts (add, edit, remove) shown in the panel.
- AC-3.6: Given a caption, slide, note, link label or title containing HTML or script markup, then it is displayed as literal text and nothing runs.

### US-4: Linking a content to its Instagram media
As a social media planner, I want a published content tied to its Instagram post, so that its numbers show on the calendar, without anyone risking a wrong link.

**Acceptance criteria:**
- AC-4.1: Given a sync of an account (spec A) has completed, then for each unlinked content of that account that is not skipped, is not a profile action and has a planned time (or day), the service may record a link proposal for one unlinked media of the same account whose format is compatible (reel with reels; story with stories; carousel with carousel albums; post with other feed media) and that was published within 6 hours of the planned time (for a content with no time: on the same Europe/Zurich day).
- AC-4.2: Given several candidates for one content, or several contents for one media, then the proposal is the pair whose captions are most similar, and where that does not separate them the one closest in time; a media is proposed to at most one content and a content gets at most one proposal.
- AC-4.3: Given a proposal, then no link exists and the content's status is unchanged until a `content:manage` holder confirms it; the panel shows the proposed media (thumbnail, date, caption) with **Confirm** and **Dismiss**.
- AC-4.4: Given a proposal is confirmed, then the content and the media are linked, the content's status becomes published, and the media's metrics appear in the panel and on the chip (views, reach, saves, shares, comments, last measured).
- AC-4.5: Given a proposal is dismissed, then it is not proposed again for that pair; the content can still be linked by hand.
- AC-4.6: Given a `content:manage` holder picks a media by hand from the list of that account's unlinked media (newest first, the list of spec A's AC-4.15), then it is linked as in AC-4.4; a media of another account, a media already linked to another content, a content already linked, or a profile action is refused (conflict, or invalid for a profile action) and nothing changes.
- AC-4.7: Given two people confirm different links for the same media at the same time, then exactly one succeeds and the other is refused as a conflict.
- AC-4.8: Given a `content:manage` holder removes a link, then the pair is unlinked, the content's status is not changed, and the media is offered again.
- AC-4.9: Given nobody confirms, then no link is ever made by the system; a content with no link shows no metrics.
- AC-4.10: Given a holder of `social:access` only, then proposals and linked metrics are visible, and Confirm, Dismiss, hand-picking and unlinking are not offered and are refused if requested.

### US-5: What `content:manage` lets a person do
As the administrator, I want the calendar's writes to need one permission that the editors' role holds, so that the people who plan can plan without being able to touch the accounts.

**Acceptance criteria:**
- AC-5.1: Given a person with the `social-editor` role (spec A's seed, ledger D12), then they can create, edit, move and delete contents and their links, preview images and notes, and confirm, dismiss, pick and remove media links, and see everything a `social:access` holder sees.
- AC-5.2: Given any write of this spec (contents, their links, images and notes, media links) by a person without `content:manage`, then it answers 403 and changes nothing.
- AC-5.3: Given a person with `content:manage` but without `social:access`, then every route of social-api answers 403 (the permissions are independent, as in spec A's AC-8.8).
- AC-5.4: Given a person with only the `social-editor` role, then connecting, reconnecting and disconnecting an account and creating or changing a brand are refused (403, spec A's AC-8.6) and the calendar's controls that need them are not offered.
- AC-5.5: Given `content:manage` is revoked, then the next write of that person is refused; no grant is remembered across requests, and when the authorization service cannot answer the write is refused (503), never allowed.
- AC-5.6: Given every content, then there is no per-brand visibility: all `social:access` holders see all of them.

### US-6: Import the prototype's calendar
As the person doing the cut-over, I want the existing calendar loaded into Operai, so that nobody retypes it.

**Acceptance criteria:**
- AC-6.1: Given the prototype's `public/index.html` and a target account, when the calendar script runs, then by default it reports per content what it would create, skip or flag and writes nothing; it writes only when told to apply.
- AC-6.2: Given the target account does not exist, then the script refuses and writes nothing.
- AC-6.3: Given an `ITEMS` row, then the content gets its source id (e.g. `r7`), its date, title and default status; the formats map `post` to post, `car` to carousel, `reel` to reel, `story` to story and `prof` to profile action; the statuses `todo`, `sched`, `done`, `check`, `skip` map to to do, scheduled, published, to confirm, skipped.
- AC-6.4: Given a time that is not a clock time (such as "sera"), then the content has no time and a note carries the original word; a clock time is kept as the Europe/Zurich time.
- AC-6.5: Given a row's `cap` key, then the content's caption is the text of that key in `CAP`; a key missing from `CAP` is reported and leaves the caption empty.
- AC-6.6: Given `frames`, then they become the story's slides in order; `notes` become notes in order; each `files` entry that is an `https` address becomes a link, and any other entry becomes a note starting "File:" with the text as written.
- AC-6.7: Given `imgs`, then each existing image file is uploaded as a preview image of the content; a missing or unsupported file is reported and the content is still imported.
- AC-6.8: Given the script is run again, then it creates only what is missing by source id and never changes a content that exists, including one edited in Operai; the report shows created, already present and flagged counts.
- AC-6.9: Given an entry that cannot be read (unknown type, invalid date), then it is reported by source id and skipped; the others are imported.
- AC-6.10: Given a JSON file exported from the browser holding the keys `bwb-cal` (statuses by source id) and `bwb-cal-moves` (date and time by source id), when the script applies it, then each status and move is applied to the content with that source id only if nobody changed that content in Operai; the others are reported "skipped: changed".
- AC-6.11: Given a content the JSON applied to, then what the script itself wrote does not count as a change, so a second run reports the same values as already applied and changes nothing.
- AC-6.12: Given a source id that does not exist in Operai, an invalid status or an invalid move, then it is reported and skipped, never fatal.
- AC-6.13: Given the JSON, then values are accepted whether the two keys hold objects or the JSON text of objects, as `localStorage` stores them.
- AC-6.14: Given a dry run of the JSON, then it reports what it would apply and writes nothing.

### US-7: Cut-over order
As the person doing the cut-over, I want a fixed order and a clear picture of what is true while only spec A has shipped, so that nothing is lost or duplicated and the prototype is not switched off too early.

**Acceptance criteria:**
- AC-7.1: Given the release, then the documented order is: (0) the Instagram account is added as a tester of the Meta app (ledger D13); (1) an `account:manage` holder connects @welldsagl through **Connect Instagram** and chooses the brand Bytes With Benefits; (2) the history import (spec A's US-9) onto that account; (3) the calendar import (US-6, contents first, then the browser JSON); (4) the history import is applied once more, to bring in what the prototype measured meanwhile; (5) the prototype is switched off. Steps 0 to 2 are done at spec A's release; steps 3 to 5 close the cut-over after this spec ships.
- AC-7.2: Given spec A has shipped and this spec has not, then the prototype keeps serving the calendar and its own sync may keep running, Operai changes nothing in the prototype and does not depend on it running, and the prototype is not switched off.
- AC-7.3: Given the prototype is still running during the overlap, then both systems read Instagram independently, the snapshots of both are kept (spec A's AC-9.3), and each re-run of the history import adds only the rows measured since the last one and nothing already present (spec A's AC-9.9).
- AC-7.4: Given the calendar import has been applied, then the prototype is switched off only when its report shows every readable `ITEMS` row as created or already present and the browser JSON as applied or reported.
- AC-7.5: Given the steps are done out of order, then the history script run before step 1 refuses (spec A's AC-9.4), and the browser JSON applied before the calendar import reports every id as unknown and changes nothing (AC-6.12).
- AC-7.6: Given the prototype's Instagram token, then it never enters Operai at any step.

### US-8: Language
As a colleague who reads English or Italian, I want the calendar in my language.

**Acceptance criteria:**
- AC-8.1: Given the UI language the suite sets, then every user-visible string of the calendar screens (labels, errors, empty states, status and format names) exists in English and Italian, and the two catalogs have exactly the same keys.
- AC-8.2: Given a problem answer from social-api for the calendar, then its code is stable and language-independent and the UI shows it in the user's language.
- AC-8.3: Given any date, time or number shown on the calendar, then it uses the suite's formatters, never a locale chosen by the tool.

## Constraints

Stated by the caller and recorded verbatim; not elaborated here.
- Built on social-api and social-ui as spec A leaves them: Bun, Hono + zod-openapi, Prisma, a dedicated database; social-ui a federated remote built with `@operai/ui`, with the repository's conventions.
- Uploads live in social-api's own EU bucket; they use presigned POST with a type allowlist and a size cap (the activities-api pattern) and are served by presigned GET (ledger D6).
- The prototype's `src/auth.ts` is not ported.

## Assumptions

From the interview (ledger, those that belong to this spec); each can be struck by the user.
- A1: UI copy is bilingual en/it per repository convention (the prototype is Italian only).
- A3: Statuses are the prototype's five: to do, scheduled, published, to confirm, skipped.
- A4: A story's slides are an ordered list of texts on the content.
- A8: A content belongs to one account, so linking only offers that account's media.

Added by this spec (product-owner assumptions, not decided by the user; strike any that is wrong).
- P1: Calendar days and times, and "the same day" for the link window, are Europe/Zurich (wellD's two entities are in Switzerland and Italy; the two are on the same clock).
- P2: The link window of AC-4.1 is 6 hours either side of the planned time ("a few hours" in the ledger needed a number).
- P3: A link proposal can be dismissed, and a dismissed pair is not proposed again (AC-4.5); removing a link does not change the content's status (AC-4.8).
- P4: The prototype's "back to the original date" button and the "moved" marker are not carried: in Operai a content has one date and the change is its stored state.
- P5 (preview-image half): Preview-image limits follow the activities-api pattern: png, jpeg, gif and webp, up to 10 MiB, 20 per content.

## Where the prototype and this spec differ (the ledger wins)

- Calendar data: held in the page source and the browser's storage in the prototype; here in the database, shared by the team (brief item 4).
- Formats and times: the prototype has four formats plus a profile type and a mandatory time with free text such as "sera"; here the time is optional (D5).
- Files: the prototype's `files` are names, not links; here links, uploaded preview images and notes (D6).
- Status of a published content: the prototype sets it by hand only; here a confirmed link also sets it (D7).
- Hard-coded range and meetup day: the prototype's date limits (2026-11-23 to 2026-12-27) and `EVENT` marker are not carried (see Non-goals).

## Non-goals

- Publishing or scheduling content to Instagram from the tool: it plans and measures only.
- Notifications through notify-api (for example "the story expires in 2 hours", "today at 12:30 the reel goes out"): the calendar is the only signal in v1. This is not trivial with what exists: notify-api's origins are bound per caller and a scheduled, per-person reminder needs its own claimed scheduler and recipient rules.
- Automatic linking of a content to its media, without a person (D7).
- Per-brand permissions: one global set of three in v1 (D2).
- Platforms other than Instagram, and contents for them.
- Importing the prototype's token, or any use of its `kv` table (D9).
- The prototype's meetup-day marker and hard-coded date range, and per-browser statuses and moves after the one import.
- Linking speakers, rooms or partners of an event to the CRM (see Future ideas).
- Insights of individual carousel slides, comment text, audience or follower identities (as in spec A).
- External collaborators (ledger D1).
- Switching off the prototype before this spec ships (AC-7.2, AC-7.4).
- A second language beyond English and Italian.

## Future ideas

- Link speakers, rooms and meetup partners of a Bytes With Benefits event to the CRM (companies, contacts) from a content.
- Notifications through notify-api around scheduled contents and expiring stories (see Non-goals for why it is not trivial).
- LinkedIn and other platforms on the same account model.

## ADR candidates

For the architect; offered, not decided here.
- R4 (uploaded-preview half): social-api reads bytes it did not author (uploaded previews) into its own EU bucket (presigned POST, type allowlist, size cap); rejected: links only (ledger D6; lineage 20260908, 20261104, 20261113, 20261117). The third-party CDN thumbnail half is in spec A.

## Open questions

No open questions. One accepted risk, recorded so that nobody reopens it by mistake:
- Accepted risk (ledger D14): a content's caption, slides and notes may name people (speakers, partners, participants), and no management or HR go-live sign-off is required for it, because the texts are meant for publication. — owner: Matteo Codogno, accepted 2026-12-22
