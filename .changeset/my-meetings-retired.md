---
"@operai/shell": minor
"@operai/meetings-ui": minor
"@operai/meetings-api": patch
"@operai/activities-api": patch
"@operai/hours-api": patch
"@operai/crm-ui": patch
"@operai/projects-ui": patch
"@operai/hours-ui": patch
---

My meetings is retired (owner, 2026-12-18): meetings-ui no longer exposes `./MyMeetings`, and the shell's `/my-meetings/<rest>` only redirects to `/meetings/<rest>`, so links already given keep working. Every meeting link the suite generates (notifications, calendar event descriptions, activities, hours labels, the CRM, Projects and the host panel) now points at `/meetings/m/<id>`. A person who can open a meeting but does not hold `meetings:access` no longer has a page for it (ADR 20261104-meetings-tool-shape-visibility-by-participation, amendment; specs/20261104-meetings AC-10.1, AC-10.4, AC-10.6).
