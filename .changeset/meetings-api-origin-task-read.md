---
"@operai/meetings-api": patch
---

Scheduling a meeting from a task works: the origin-task check read `GET /activities/{id}`, a route activities-api does not have (its 404 made every task "not found"), and now reads activities-api's list by ids (`GET /activities?ids=<id>`), which leaves out a task the caller may not read exactly as a missing one.
