# Manual smoke M (T63): calendar scheduling against the real Workspace

- **When:** 2026-12-08 to 2026-12-16.
- **Where:** production (operai 0.17.0, then 0.18.1), with the owner's choice of smoke in production with test users. `MEETINGS_CALENDAR=on` was set on
  2026-12-08 for the smoke.
- **Who:** the owner, as the disposable Workspace user `operai-test@welld.ch`. The second account was the owner's own, and the external invitee was a
  personal address.
- **Granted scopes** (Admin console, reduced after the T1 spike): `https://www.googleapis.com/auth/calendar.events`,
  `https://www.googleapis.com/auth/calendar.events.freebusy`. These match the default pair in `meetings-api/src/lib/env.ts` (T60).

## Defect found and fixed during the smoke

| # | Defect | Fix |
|---|---|---|
| D-M1 | A scheduled meeting's page crashed (`formatDateTimeRange: expected an ISO date or a Date, got undefined`). meetings-ui read `plannedStart`/`plannedEnd` at the top level of the detail view, but the API carries them only inside `schedule`. The UI type inherited the fields from the list row, and the fake API answered the same wrong shape. For the same reason, the delete dialog opened from that page lost its calendar line without any error. | `99e1f723`, released as operai 0.18.1 (meetings-ui 0.5.1) on 2026-12-16. The `Meeting` type omits the row-only fields, the fake API answers the server's shape, and a test pins it. |

Items 1, 2 and 5 to 10 were run or re-run after the fix.

## Checklist

| # | Item | Result |
|---|---|---|
| M1 | Online meeting scheduled from a deal, with a colleague and an external address: the event is in the organiser's calendar with a Meet link, the invitations arrive, the description carries the notice and the link, and the meeting is a draft linked to the deal. | pass (meeting page re-checked after D-M1) |
| M2 | In-person meeting from a company or project task: no Meet link, and the task shows the planned-meeting line. | **partial (corrected 2026-12-17)**: the in-person meeting without a Meet link passed, but it was not scheduled from a task. Scheduling from a task could not work before meetings-api 0.6.5 (qe-report § Live e2e, D-E1), so the task line was never observed live. Re-check in production: one meeting from a CRM task and one from a project task. |
| M3 | Colleague's availability in the form: busy slots only, no event details. | pass |
| M4 | Move from a phone in Google Calendar: Operai shows the new time. | pass. **Observed push latency: about 30 seconds**, within the 5-minute limit. |
| M5 | Answer from another account: the participant's answer becomes "accepted". | pass |
| M6 | Cancel in Google: the Operai meeting becomes `cancelled` and the host or task shows it. | pass |
| M7 | Change, cancel and delete from Operai: Google follows, and the invitees are told. | pass |
| M8 | "My calendar" page: own Google events shown, Operai events highlighted and linked, keyboard paging works. | pass |
| M9 | Deactivating the test user in Operai: the future event is cancelled in Google and the meeting is `cancelled`. | pass |
| M10 | Open point: do the invitees' answers reset when the time is moved? | **Yes.** Google resets them on a time change, and Operai shows the reset answers. The owner observed this and accepts it as the expected Google behaviour. |

## Follow-up from the smoke

- **Recording notice reworded (owner, 2026-12-16; spec O1 amendment), commit `a8f457f2`.**
  - IT: "Questo incontro potrà essere registrato e trascritto da wellD per redigerne gli appunti e un riepilogo."
  - EN: "This meeting may be recorded and transcribed by wellD to prepare its notes and a summary."
- **Client address behind Railway (QE observation 4, OWASP I5), checked on production 2026-12-16:** the webhook's per-source
  limit never applied: 130 unsigned POSTs from one address in 13 s all answered 204, with a limit of 120 per minute. Railway's HTTP
  log showed a single source address, so the edge does not append to `X-Forwarded-For`. It sets `X-Real-IP` and overwrites it.
  Fixed in meetings-api 0.6.4: the key is `X-Real-IP`, with `X-Forwarded-For` as a fallback.
  Re-check on production: 130 requests gave 120 × 204 and 10 × 429, both without headers and with spoofed `X-Real-IP` and
  `X-Forwarded-For`. 0.6.3 (rightmost non-internal `X-Forwarded-For` entry) did not fix it.

## Go

All M items pass. **Owner's go, 2026-12-16:** "lascia MEETINGS_CALENDAR acceso". The owner also accepted the open decisions:
- A7 `refused` on deactivation is treated as `not_available`;
- the ghost event after a detached series is deleted in Google;
- ADRs C1 to C7.
