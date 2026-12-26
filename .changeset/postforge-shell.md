---
"@operai/shell": minor
---

Postforge in the shell: a gated `social` tool entry (`apps ∋ social`, `/social/$`, which also carries the Instagram OAuth return `/social/connect/instagram`), the `social` federated remote (`SOCIAL_REMOTE_URL`, runtime-config key, dev port 5188), `getSocialApiBaseUrl()` and `VITE_SOCIAL_API_URL` as a trusted origin only when set, the CSP naming exactly `social` and `social-api`, and the `@source` line for social-ui's utilities. Build the shell from the same commit as social-ui and set `SOCIAL_REMOTE_URL` and `VITE_SOCIAL_API_URL` before redeploying it.
