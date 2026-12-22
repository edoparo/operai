# Decisions — Service desk base (desks and tickets on a project)

Choices the agents made that the spec, plan and tasks did not dictate. Disagree with one?
It is drift: amend the spec/plan and re-sync tasks — do not quietly edit the code.

## T1 · backend-dev · 2026-12-22
- default: routine — test fixture shapes, the rollback transaction trick for isolating the non-task case (2)
- default: schema.prisma carries the column only; the partial index and trigger live in the migration SQL because Prisma cannot express them (comment added in the schema) — where: `activities-api/prisma/schema.prisma`

## T5 · backend-dev · 2026-12-22
- scope: edited `projects-api/src/migration.purchaseOrder.test.ts`, outside T5's `touch:` list, to pin 5 migration directories (adding `[4] = 20261221120000_service_desk`) — why: it asserted exactly 4, so the full suite could not stay green otherwise; mechanical, mirrors how the previous migration was added — where: `projects-api/src/migration.purchaseOrder.test.ts`
- default: `desk_guest_email_shape` enforces `email = lower(btrim(email))` and length 3 to 254 as in the plan; `btrim` strips spaces only, not tabs or newlines, so any further normalisation stays in application code — where: the migration
- default: routine — scratch-schema rolled-back-transaction test pattern from `migration.attachedTeam.test.ts`, savepoint helper, fixture shapes (3)
