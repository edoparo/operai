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
| M2 | In-person meeting from a company or project task: no Meet link, and the task shows the planned-meeting line. | pass |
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
- **X-Forwarded-For on Railway:** not verified from the logs during this smoke. It stays open for T64.

## Go

All M items pass. The owner's written go for keeping `MEETINGS_CALENDAR=on` is still pending; it is recorded at T64.
