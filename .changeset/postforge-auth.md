---
"@operai/auth": minor
---

Postforge permissions: the seed registers the `social` catalog (`social:access`, `content:manage`, `account:manage`, all global), gives `admin` all three, and creates the `social-editor` system role holding `social:access` and `content:manage` (not `account:manage`). `employee` gets none of them. Deploy auth before social-api.
