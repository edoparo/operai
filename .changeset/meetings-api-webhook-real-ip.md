---
"@operai/meetings-api": patch
---

The calendar webhook's per-source rate limit keys on `X-Real-IP`, the client address Railway's edge sets: the edge does not append to `X-Forwarded-For`, so the previous key changed on every request and the limit never applied.
