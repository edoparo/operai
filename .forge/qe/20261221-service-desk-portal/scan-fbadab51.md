# Secret scan and SAST on fbadab51

Run on this machine by the orchestrating agent, not by a CI and not by a person. The repository has no workflow that runs these two
checks. On 2026-12-28 the user, told of this and of the limits below, accepted this run as the evidence for the row, as in the earlier specs.

- Secrets: betterleaks 1.9.0 with WellForge's gate configuration, commits a7182369..fbadab51.
- Unsafe patterns: semgrep 1.173.0 with WellForge's rules, p/typescript and p/owasp-top-ten, on every code file the range changes, tests
  included.
- Limits: this feature's change only, not the whole repository. Five test files are read in part. Line coverage is not measured.
- Both warnings are on lines older than the feature, in a workflow file it touches.

Output:

```
1/2 secrets, commits a7182369..fbadab51
2:11PM INF scanned ~2360759 bytes (2.36 MB) in 207ms
2:11PM INF no leaks found
2/2 unsafe code patterns, 342 files, tests included
  WARNING github-actions-mutable-action-tag .github/workflows/changeset-check.yml:90
  WARNING github-actions-mutable-action-tag .github/workflows/changeset-check.yml:97
  not fully read: admin-ui/src/pages/LegalEntitiesPage.a11y.test.tsx
  not fully read: desk-portal/src/components/EditTicketForm.test.tsx
  not fully read: desk-portal/src/components/TicketFiles.test.tsx
  not fully read: desk-portal/src/lib/boundaries.test.ts
  not fully read: desk-portal/src/pages/TicketPage.test.tsx
files read 342, findings 2, high 0, scan errors 0, files not fully read 5
RESULT: both checks passed on fbadab51 (2026-12-28 14:11)
```
