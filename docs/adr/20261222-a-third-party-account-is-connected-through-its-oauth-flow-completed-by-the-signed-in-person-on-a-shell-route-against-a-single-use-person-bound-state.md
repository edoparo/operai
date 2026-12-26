# 20261222 — A third-party account is connected through its OAuth flow, completed by the signed-in person on a shell route against a single-use, person-bound state

**Date:** 2026-12-22  
**Status:** Accepted — approved by the product owner on 2026-12-22 with the Postforge plan (specs/20261222-postforge, decision D3, ledger R2; plan § Architecture "Connect an Instagram account (US-2; ADR candidate R2)")  
**Deciders:** Product owner (approval of the Postforge plan); architect (plan ADR candidate R2)  
**Project:** Operai — Postforge (`social-api`, `social-ui`)  
**Relates to:** ADR 20260607-jwt-in-memory-never-web-storage (the JWT lives in the shell's memory, so a navigation to a resource server arrives unauthenticated), ADR 20260709-suite-frontend-module-federation (the shell owns the session and the routes a remote does not), ADR 20261222-a-third-party-credential-a-service-must-refresh-is-stored-encrypted-at-rest-under-a-versioned-environment-key-and-is-never-returned-logged-or-put-in-a-url-a-log-can-read (the credential the flow produces).

---

## Context

A Postforge account is a company's Instagram professional account, and the only way to read its insights for a long time is a token that Meta issues after the account owner approves the app. The suite has never connected an external account, and the token must never pass through a person's clipboard or a shared environment variable (ledger D3). The flow therefore has to carry an authorisation code from Instagram's redirect back to our service, and the one party that can say "this code belongs to the person who started the connect" is the person's own signed-in session. The shell holds that session in memory, and the resource server (`social-api`) verifies only a bearer JWT.

## Decision

We will connect an account by the platform's OAuth flow, started by `POST /v1/connections` for a holder of `account:manage` and completed by the same person on a shell route (`/social/connect/instagram`): the route removes the query from the address bar and posts the code and state to `POST /v1/connections/complete` with that person's bearer JWT. The state is 32 random bytes, stored only as its SHA-256, bound to the person who started it and to its brand or account, valid for 10 minutes, and consumed by one conditional update before any call to the platform's token endpoint; the redirect URI is configuration, never a client value.

The detailed steps, answers and error codes are in the plan (§ Connect an Instagram account, § Security); this record decides the binding and the place where the return lands.

## Failure shape

**A grant made by one party is accepted by another party that cannot tell whether the grant is for the person presenting it: a returned code, token or callback is consumed by a request whose sender was never checked against the person who started the flow, or it is replayed after the grant was used.** The defect is not the cryptography of the exchange; it is that the leg which returns the grant does not carry the identity of the one who asked for it, so whoever can reach the return leg can complete someone else's connect or repeat one.

The same shape recurs wherever a grant comes back to us:

- **Start and return.** The state issued on the start leg must be the one consumed on the return leg, by the same person, once. A state that a different session can present, or that stays valid after use, is the same defect as a token replayed.
- **Browser and person.** A proof bound to a browser (a cookie, a PKCE verifier kept in local storage) shows that one browser asked; it does not show that the signed-in person did. A second auth path that trusts a cookie on a resource server is the same shape in the mirror position: a bearer-less server deciding who the person is.
- **Reconnect.** A flow that reconnects an existing account must check that the grant names that account; a valid grant for a different account is still someone else's.
- **Refusal and error legs.** A cancelled or refused return also consumes its state; an error answer must not let a later request complete the grant it describes.
- **Any future provider or any other redirect-based grant** (a sign-in, a webhook subscription that returns an identifier, a delegated calendar) has the same two legs and the same question: who presents the return, and was that the one who started the flow?

Recognise a new instance by asking: does a redirect or callback return a code, token or identifier to us; which request consumes it; does that request prove the person who started the flow, or only that someone with the bytes sent them?

## Options considered

### Option A — Start and complete by the signed-in person, state single-use and person-bound, shell route as the return (chosen)

**Pros:**
- The completion is an ordinary authenticated call with the person's JWT; `social-api` keeps one auth path (bearer, live authz)
- Consumption by one conditional update (`usedAt IS NULL AND expiresAt > now() AND userId = sub`) is the whole binding: unknown, expired, used and another person's states give one identical answer and no call to Instagram
- The redirect URI is fixed by configuration, so there is no open redirect to a client-chosen address
- The shell's sign-in redirect already preserves the full address, so a session that expired mid-flow still returns with the query

**Cons:**
- The code appears briefly in the shell's address bar and in the access log of the page request (Vercel); it is single-use, valid for one hour and useless without the app secret, and the cost is accepted
- A remote-owned return route inside the shell is a new kind of route; the shell must stay free of the feature's logic (only the route and its component mount)

### Option B — Callback on `social-api`, bound by a cookie (rejected)

**Pros:**
- The return leg is one server-side request; no page in between

**Cons:**
- A top-level navigation to `social-api` arrives without the bearer JWT (held in the shell's memory, ADR 20260607), so the person would have to be recognised by a cookie that `social-api` alone sets: a second, cookie-based auth path on a JWKS resource server, with its own CSRF surface
- The binding is the browser's, not the person's: whoever owns the browser session completes the flow

### Option C — A pasted token, or one environment variable per account (rejected)

**Pros:**
- No OAuth flow, no return leg, no state to bind

**Cons:**
- The token is a 60-day secret that a person handles and a deploy holds in plain text; it cannot be refreshed by a person on a schedule (D3)
- One variable per account scales with accounts and gives no record of who connected what

### Option D — PKCE as the only binding (rejected)

**Pros:**
- Standard for public clients; binds the code to the verifier

**Cons:**
- PKCE binds the browser that started the flow, not the person who completes it; a second person at the same browser, or a stolen code plus its verifier in one session, passes it
- Instagram Login documents no PKCE for this flow, so it cannot be the only control here; it is not offered, and the state binding is the control

## Consequences

**Positive:**
- A grant can complete only for the person who started it, once, within ten minutes, and never after a refusal or a cancel
- The return path needs no cookie, no second auth scheme and no change to `social-api`'s JWKS verification
- The reconnect mismatch (a different Instagram account than the one being reconnected) is refused with nothing written, and the same answer shape protects the start

**Negative / trade-offs:**
- Two legs of the flow run in two apps (the shell route, then `social-api`); a failure between them leaves a consumed or unused state, which expires by the derived rule (`expiresAt`), and attempts older than a day are deleted by the next start request, not by a sweep
- A person must still be signed in when Instagram returns; the shell's sign-in redirect covers the ordinary case, and a person who lapses mid-flow starts again

**Risks:**
- **Instagram changes the return shape or the fragment suffix.** Mitigation: the code is parsed only from the query, the `#_` suffix is in the fragment that the browser never sends, and the flow's tests pin the shape.
- **A state leaks through the address bar.** Mitigation: social-ui removes the query with `history.replaceState` before posting it; the state is single-use and useless to another person (the binding).
- **Brute force of a state.** Mitigation: 256 bits of entropy from a CSPRNG; the state is stored only as its hash.

## Compliance notes

- GDPR / data-protection impact: **low** — the flow carries a company account's authorisation, no personal data beyond the account id and username that the answer returns to the person who connected it.
- Data residency: compliant; the return and the state live in the suite's EU services. Instagram's authorise and token endpoints are Meta's (US), which is the integration itself; only the OAuth parameters are sent there.
- Audit trail: not required by this ADR; the connect and reconnect outcomes are recorded on the account (`connectedBy`, version).

---

*This ADR was generated during a WellForge spec-driven session. Review and amend before committing.*
