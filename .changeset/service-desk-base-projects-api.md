---
"@operai/projects-api": minor
---

A project with a client company can have a service desk: a list of client email addresses (guests) let in, a default assignee and tickets among its tasks (specs/20261221-service-desk, ADR 20261221-a-guests-identity-lives-only-in-projects-api-and-other-services-hold-an-opaque-guest-id). New routes `GET`, `POST` and `PATCH /projects/{id}/desk`, `POST /projects/{id}/desk/guests` and `DELETE /projects/{id}/desk/guests/{guestId}`; an address on one of Operai's own domains is refused; a closed project takes no desk change but a deactivation; the resolve answers a desk's guests to activities-api. Operators: migration `20261221120000_service_desk`; `ALLOWED_SIGNUP_DOMAINS` is now required, with auth's value, before this deploys (infra/README.md § Service desk release).
