---
"@operai/activities-api": minor
---

A project task can be a ticket: it may carry the immutable mark of its owner, a guest of the project's service desk (specs/20261221-service-desk). `POST /activities` takes `ticketOwnerGuestId`, `GET /tasks` and `GET /activities` take `ticket=only`, and every activity view says its ticket owner; the lookup by id answers the owner's id and state only. Operators: migration `20261221120000_desk_tickets`; deploy before projects-api (infra/README.md § Service desk release).
