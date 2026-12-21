---
"@operai/shell": patch
"@operai/estimai-ui": patch
"@operai/refund-ui": patch
"@operai/admin-ui": patch
"@operai/notify-ui": patch
"@operai/inventory-ui": patch
"@operai/crm-ui": patch
"@operai/meetings-ui": patch
"@operai/projects-ui": patch
"@operai/letterheads-ui": patch
"@operai/accounting-ui": patch
"@operai/hours-ui": patch
"@operai/ui": patch
---

Dependency security update (lockfiles only, dev tooling): vite 8.3.8 where it was older (GHSA-p4f5-76q4-ffq7, dev-server remote code execution) and cross-spawn 7.1.2 everywhere (GHSA-ghv9-86vm-4v8m); operai-ui deduplicated to one postcss. No shipped code changes.
