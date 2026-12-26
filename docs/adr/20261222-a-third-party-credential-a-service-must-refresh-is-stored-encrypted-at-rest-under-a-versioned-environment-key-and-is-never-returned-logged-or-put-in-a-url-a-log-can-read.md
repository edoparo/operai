# 20261222 — A third-party credential a service must refresh is stored encrypted at rest under a versioned environment key, and is never returned, logged or put in a URL a log can read

**Date:** 2026-12-22  
**Status:** Accepted — approved by the product owner on 2026-12-22 with the Postforge plan (specs/20261222-postforge, decisions D3 and D4, ledger R1; plan § Architecture "The credential (US-3; ADR candidate R1)" and § Security)  
**Deciders:** Product owner (approval of the Postforge plan); architect (plan ADR candidate R1)  
**Project:** Operai — Postforge (`social-api`)  
**Relates to:** ADR 20260607-jwt-in-memory-never-web-storage (the suite's rule that secrets of a person's session never reach web storage), ADR 20261104-audio-retention-bucket-lifecycle-verified-at-startup (the "verified at startup, exit 1 naming the rule, never the value" posture), ADR 20261112-system-endpoints-limited-per-verified-service (a credential's failures answer one identical body), ADR 20261118-monthly-exchange-rates-are-fetched-on-demand-from-the-federal-source-recorded-once-and-corrected-only-by-an-admin-never-by-a-scheduler-and-the-outbound-fetch-is-hardened (the outbound rules a token-carrying call follows).

---

## Context

Postforge holds, for each connected Instagram account, a 60-day token that reads a company account's insights, and it refreshes that token itself, on a schedule, with no person present. The prototype kept the refreshed token in plain text in a key-value table, and no application-level encryption exists anywhere in the suite today, so this is the first third-party secret a Bun service must store and use on its own. The token is a live credential: whoever holds it reads the account's insights until it expires or the app is removed in Instagram's settings, and Instagram offers no revoke endpoint. The owner accepted the caption and name exposure of the same data (ledger D14); the token itself is the thing that must not leak.

## Decision

We will store each refreshed third-party credential in its own row, encrypted with AES-256-GCM under a key that is one entry of a versioned environment variable (`SOCIAL_TOKEN_KEYS`, the highest version current), with the account id and the key version as additional authenticated data. The plaintext exists only inside a redacted in-memory secret wrapper, between a decrypt and an outbound call or between an exchange answer and its encryption, and it is never a database parameter, a log line, an answer, an error body, an OpenAPI example or a URL a log can read.

The mechanism is detailed in the plan (§ The credential, §§ The Instagram client, Security); this record decides the rule and the shape of the failure it prevents.

## Failure shape

**A secret a service holds to act for someone else travels to a place it was never meant to be read from: stored where a query can read it, returned where an answer can carry it, written where a log or an error formats it, or placed in an address that a proxy or a browser history records.** Encryption at rest stops the first; the other three are stopped only by never letting the value leave the wrapper, so a rule about storage alone does not transfer.

The same shape appears in every position where the value crosses a boundary, not only the one that stores it:

- **Write and read of the same row.** A ciphertext moved onto another account's row (or an old key version kept after rotation) must not decrypt; a decrypt that fails must not reveal which part failed. The mirror of "stored safely" is "restored or copied unsafely".
- **Inbound and outbound.** The secret arrives in an exchange answer and leaves in a request. Both legs are places it can be echoed: an upstream error body, a pagination link that carries the token back, a retry that logs the request it sent.
- **Serialise and deserialise.** A wrapper that is printed, JSON-encoded, inspected by a debugger or put into a thrown message is a leak even though no one wrote a log line on purpose.
- **Query string and header.** A token in a query parameter is copied into every access log and proxy trace on the path; a header is not. Where the API takes only the query, the URL is redacted before anything could log it.
- **Key material, not only the token.** The app secret and the encryption keys follow the same rule: a configuration error reports the variable's name and the rule, never its value.

Recognise a new instance by asking: does a new field, column, parameter, answer or log line hold a third-party secret or a key; does any path turn it into a string outside the wrapper; does a stored value remain decryptable by a row or a key it does not belong to?

## Options considered

### Option A — Versioned environment key, AES-256-GCM, AAD = account id + key version, redacted wrapper (chosen)

**Pros:**
- Uses only `node:crypto` (no new dependency); AES-GCM gives integrity, so a changed row fails to decrypt rather than yielding a wrong token
- AAD binds each ciphertext to its row and its key version; a copy onto another account fails
- Rotation is additive: a new version is added beside the old, new writes use it, and a credential moves to it at its next refresh
- The key lives where the suite already keeps secrets (Railway variables, 1Password), not in the database

**Cons:**
- The key is a single point of failure: losing every configured version makes every stored credential unusable (state `key_unavailable`, the accounts must be reconnected)
- No hardware-backed key: a process that can read the environment can decrypt
- Random 96-bit IVs bound the number of encryptions per key; at this volume (one refresh per account per 7 days) the bound is far away, but it is a limit to remember if volume grows

### Option B — Plain text in the database (rejected)

This is the prototype's behaviour (the refreshed token in a `kv` row).

**Pros:**
- Simplest; no key to manage and no rotation

**Cons:**
- Any database read, backup, support export or statement log yields a live token that reads company insights for up to 60 days
- The suite's first third-party secret would set the precedent that secrets may sit beside ordinary data

### Option C — An external secret manager holding each token (rejected)

**Pros:**
- Keys and tokens outside our database; managed rotation and audit

**Cons:**
- A new provider, a new credential and a hard runtime dependency on it for every refresh and every scheduled run, for one token per account
- The refreshed token is written back by us on every refresh, so the manager becomes a write path the scheduler depends on, not only a vault

### Option D — `pgcrypto` inside Postgres (rejected)

**Pros:**
- Encryption in the database, one `pgp_sym_encrypt` call

**Cons:**
- The key travels to the database inside each statement, so it appears in statement logs and `pg_stat_statements` and in any query a support user runs
- The database would decrypt, so a read of the table through a reporting role yields tokens

### Option E — A token pasted by a person and kept as given (rejected)

**Pros:**
- No OAuth flow

**Cons:**
- The token expires in 60 days and must be refreshed by a service; a pasted token cannot be refreshed by a person on a schedule (ledger D3; the connect flow is ADR 20261222-a-third-party-account-is-connected-through-its-oauth-flow-completed-by-the-signed-in-person-on-a-shell-route-against-a-single-use-person-bound-state)

## Consequences

**Positive:**
- A database read, backup or query yields ciphertext only; the plaintext exists in one wrapper type that refuses to print itself
- Every token-carrying outbound call has one place to be redacted, and a test can prove that no answer, log or error contains a token, a code or a key (plan AC-3.1 to AC-3.6)
- The scheme is reusable: the next third-party secret in the suite copies the wrapper, the cipher and the AAD rule rather than inventing one

**Negative / trade-offs:**
- Key rotation is an operational step (add version N+1, let refreshes move credentials, then remove N after `credentials:key-versions` shows zero rows under it); a missing version disconnects accounts rather than crashing the service
- Losing the key set means reconnecting every account; the key is kept in 1Password and generated by a person, never passed through a conversation or a commit
- Startup refuses a missing or malformed `SOCIAL_TOKEN_KEYS` (exit 1 naming the variable), so a deploy without it fails loudly rather than running without encryption

**Risks:**
- **Token sent in a query string.** Instagram's documentation shows `access_token` as a query parameter for some endpoints. Mitigation: data reads send it in the `Authorization` header where the API accepts it (to be verified live before release); where it does not, the query form is used and the URL is redacted before anything could log it. The token upgrade and refresh, which only accept the query, are confined to the client and redacted.
- **Plaintext outside the wrapper through a new code path.** Mitigation: `Secret` returns `[redacted]` from every serialisation hook, `reveal()` is called in two places only, and the security review names the cipher and the redaction as surfaces to review at the frontier tier.
- **Refresh reads and writes the same credential as a reconnect.** Mitigation: the refresh writes with a compare-and-set on `generation`; a reconnect in between wins and the run ends `credential_replaced`.

## Compliance notes

- GDPR / data-protection impact: **medium** — the credential does not carry personal data of its own, but it reads a company account's insights and the captions and names that come with them (ledger D14, accepted by the owner). Encryption at rest and the no-echo rules limit what a database or log reader obtains.
- Data residency: compliant with the suite's EU rule; the database is EU (Railway `europe-west4`), and the key is a Railway variable in the same environment. Meta's servers receive the token, which is the integration itself.
- Audit trail: not required for the credential itself; a refresh or a disconnect records its outcome on the account (the run, the disconnect code), never the token.

---

*This ADR was generated during a WellForge spec-driven session. Review and amend before committing.*
