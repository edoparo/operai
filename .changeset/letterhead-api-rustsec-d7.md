---
"@operai/letterhead-api": patch
---

Dependency security update: serde_json 1.0.157 (RUSTSEC-2026-0649, -0650, -0659), url 2.5.9 (RUSTSEC-2026-0592), and the yanked serde, serde_core, serde_derive and pin-project-lite replaced by their current releases. No code change; `cargo audit` with the CI's ignores is clean again.
