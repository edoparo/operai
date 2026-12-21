---
"@operai/auth": patch
"@operai/crm-api": patch
---

Dependency security update: cross-spawn 7.0.6 → 7.1.2 (GHSA-ghv9-86vm-4v8m, critical, Windows-only), reached through Prisma's dev tooling (`prisma > @prisma/dev > foreground-child`). Lockfile only, no `package.json` or code change; `bun audit` reports no critical in either service.
