---
"@operai/social-ui": minor
---

Add social-ui (specs/20261222-postforge), the Postforge remote: a Metrics page per Instagram account (period, filter, key figures, a chart and a detail panel per post), an Accounts page where people holding `account:manage` connect, reconnect, sync and disconnect an account, and the return page of the Instagram OAuth flow, all in English and Italian. It is mounted by the shell at `/social` for people holding `social:access`.

- **Operators:** a Vercel project for `social-ui` (custom domain `social.operai.welld.io`), then the shell with `SOCIAL_REMOTE_URL` and `VITE_SOCIAL_API_URL` set, **built from the same commit as social-ui**: the shell emits the suite's one Tailwind sheet and finds social-ui's utilities through its `@source` line, so a shell built from an older commit renders social-ui without them. Release order: `infra/README.md` § Postforge release runbook.
