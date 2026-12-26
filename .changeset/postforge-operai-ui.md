---
"@operai/ui": minor
---

Page states in the library: `Loading`, `LoadFailure`, `PermissionDenied` and `Saved` (`LoadState.tsx`), the four helpers several tools had copied. Every string and test id is a prop and none knows an app's `ApiError`, so an app keeps only a thin adapter. Additive: nothing is renamed or removed, and no tool is migrated by this change. A remote uses them once the shell that provides the library is live.
