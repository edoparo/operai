# 20261222 — social-api copies a third-party CDN thumbnail from an allowlisted host into its own EU bucket, unparsed, and serves it only by presigned GET

**Date:** 2026-12-22  
**Status:** Accepted — approved by the product owner on 2026-12-22 with the Postforge plan (specs/20261222-postforge, decision D8, ledger R4; plan § Architecture "Thumbnails (US-6; ADR candidate R4, thumbnail half)" and § Security)  
**Deciders:** Product owner (approval of the Postforge plan, D8); architect (plan ADR candidate R4, thumbnail half)  
**Project:** Operai — Postforge (`social-api`, `social-ui`)  
**Relates to:** ADR 20260908-request-archive-export-refund-api-reads-attachment-bytes (the bounded read of bytes the service did not author; a second `getObject` caller revisits it), ADR 20261104-meetings-api-reads-audio-bytes-third-reader (the byte reader that decodes nothing, ceiling and allowlist), ADR 20261117-meeting-attachments-in-the-audio-bucket-forwarded-unparsed (bytes forwarded unparsed; no parser in our process), ADR 20261102-crm-api-reads-attachment-bytes-for-offer-annexes (the bytes a user chose, read through our process), ADR 20260716-eu-object-storage-refund-attachments (presigned URLs; never proxy the file bytes), ADR 20261118-monthly-exchange-rates-are-fetched-on-demand-from-the-federal-source-recorded-once-and-corrected-only-by-an-admin-never-by-a-scheduler-and-the-outbound-fetch-is-hardened (the outbound rules: constant hosts, `redirect: "error"`, timeouts, caps).

---

## Context

A Postforge media's thumbnail is a signed URL on Instagram's content delivery network, and those URLs expire; Meta also omits `media_url` for some video with copyrighted audio, so the source of an image changes over time. The page must show each media's picture to people who have no Meta account, and it must keep showing it after the URL has expired (ledger D8). The bytes come from a third party's servers, and the URL that names them comes from a third party's answer. Until now the suite fetched only from one constant host (the federal exchange-rate source) and never stored a third party's image.

## Decision

We will have `social-api`, during a sync run, fetch a media's thumbnail from an `https` URL on an allowlisted Meta CDN host (`*.cdninstagram.com`, `*.fbcdn.net`, label boundary checked), with `redirect: "error"`, a timeout, a streamed size cap and a content type plus magic-byte signature check; it stores the bytes under a key the server fixes in its own EU bucket, and it serves them to the browser only through a presigned GET of 15 minutes. `social-api` never decodes the stored bytes and never reads them back; the browser never contacts the CDN.

## Failure shape

**A resource address chosen by someone other than us decides where our server connects, and what comes back from there becomes content we store and later serve under our name.** The address is the third party's to write and the bytes are the third party's to choose; the defect is that either can move the server or the page to a place the owner of the feature never approved (another host, a redirect, a larger file, a different type), or that a thing we only meant to copy is later read by something that interprets it.

The same shape appears wherever a third party's answer names something we then reach:

- **Fetch and redirect.** A host that a response names, a link a paging answer carries, or a redirect the server follows is an address chosen by the answer. Allowlist the host the request will reach, check the host of every link before following it, and refuse redirects rather than follow them.
- **Inbound and outbound bytes.** What we take in (size, type, signature) and what we hand out (the presigned link, its content type, its lifetime) are the same custody. A served object must carry the type we verified, never the type the source claimed.
- **Our fetch and the browser's.** A page that loads the third party's address directly makes the viewer's browser contact the third party, which is the mirror of our server contacting it: the same question (who may reach this host, with whose network identity) in the other position. The browser reaches only our bucket.
- **Stored and read back.** A byte that is later parsed, decoded or re-rendered by our process is a new reader in time, not a copy; the same ceiling, allowlist and isolation the byte-reader lineage requires would then apply to the read, and this record does not cover it.
- **Created and removed.** A copy made from a source that later removes its file leaves our copy as the only one; the deletion rule of the source does not transfer to us, and a copy must be refused rather than repaired from the source when the source no longer has it.

Recognise a new instance by asking: does an answer from a third party name a host, a path or a file that our server will fetch; is what we store checked for type and size before it is served; does a page reach the third party directly; and would the stored bytes be interpreted by anything after they are stored?

## Options considered

### Option A — Server-side copy from an allowlisted host into our bucket, signature-checked, unparsed, served by presigned GET (chosen)

**Pros:**
- The browser contacts only the suite's bucket and the suite's own service; no Meta host appears in any CSP directive
- A stored thumbnail outlives the source URL, which expires
- Bounded: 10 MiB cap, four image types, signature check, no decoder, a fixed key, and at most 30 fetches per run
- The residency rule holds: the copy lives in the EU bucket

**Cons:**
- The first server-side fetch of a host chosen by a third party's answer in the suite; the allowlist and the redirect refusal carry the whole defence and must be tested
- Storage cost for thumbnails of every new media, small at this volume
- A thumbnail of a media whose source is gone is never recovered (the media shows the placeholder)

### Option B — The browser loads the CDN URL directly (rejected)

**Pros:**
- No fetch, no storage, no residency question inside the suite

**Cons:**
- The viewer's browser contacts Meta's CDN, the residency exception that ledger D8 rejects, with the viewer's network identity
- The URL expires; a page that was open an hour earlier shows broken images
- Any future change to what the URL carries (a signature, a tracking parameter) reaches every browser without our review

### Option C — No thumbnails (rejected)

**Pros:**
- No new fetch, no new bytes, nothing to bound

**Cons:**
- The metrics page is a list of numbers about media nobody can recognise; the owner's ask (D8) is that media are recognisable on the page

### Option D — Proxy the bytes through social-api to the browser (rejected)

**Pros:**
- The browser contacts only the suite, and the bytes are not stored

**Cons:**
- A file the browser asked for would be streamed through our process on every view, the proxying the suite forbids for stored files (ADR 20260716-eu-object-storage-refund-attachments); a token in an `<img>` URL would also be needed, since an `<img>` cannot send the in-memory bearer JWT (ADR 20260607)

## Consequences

**Positive:**
- The page's images do not depend on the CDN's URL lifetime, and the browser's only third-party contact is none
- A bounded, verified custody: what we store is what the check accepted, under a key nobody can choose
- This is the first server-side fetch of a host chosen by a third party's answer in the suite; a future fetch of that kind copies its checks and revisits this record if the host list or the decode step changes

**Negative / trade-offs:**
- A new outbound host class and its tests (label boundary, userinfo and port refusal, redirect refusal, content-length mismatch, signature mismatch) are part of the feature's security review
- A thumbnail is copied once; a changed source image is not re-copied (a media with a copy is never fetched again)

**Risks:**
- **A host allowlist that accepts a look-alike.** Mitigation: the label-boundary suffix match, no userinfo, no non-default port, and the fake's own origin in fake mode only; the review runs at the frontier tier.
- **A content type that a browser sniffs into a script.** Mitigation: the stored type is one of four raster types checked by signature, SVG is refused, and the presigned GET pins `ResponseContentType` and `Content-Disposition: inline`.

## Compliance notes

- GDPR / data-protection impact: **medium** — thumbnails show images of people on a company's own professional account, which the owner accepted as published content (ledger D14). They are stored in the EU, served only to people holding `social:access`, and their links expire in 15 minutes.
- Data residency: compliant with the suite's rule for stored bytes (EU bucket, checked at startup); the fetch is from Meta's CDN, which is the source of the media and is named in the feature's own data flow.
- Audit trail: not required; the thumbnail's outcome (stored, or the refusal code) is recorded on the media row.

---

*This ADR was generated during a WellForge spec-driven session. Review and amend before committing.*
