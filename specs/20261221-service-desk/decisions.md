# Decisions — Service desk base (desks and tickets on a project)

Choices the agents made that the spec, plan and tasks did not dictate. Disagree with one?
It is drift: amend the spec/plan and re-sync tasks — do not quietly edit the code.

## T1 · backend-dev · 2026-12-22
- default: routine — test fixture shapes, the rollback transaction trick for isolating the non-task case (2)
- default: schema.prisma carries the column only; the partial index and trigger live in the migration SQL because Prisma cannot express them (comment added in the schema) — where: `activities-api/prisma/schema.prisma`
