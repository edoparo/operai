---
"@operai/meetings-api": patch
---

The calendar webhook's per-source rate limit now keys on the real client address: behind Railway's edge it took the last `X-Forwarded-For` entry, an internal hop that changes on every request, so the limit never applied.
