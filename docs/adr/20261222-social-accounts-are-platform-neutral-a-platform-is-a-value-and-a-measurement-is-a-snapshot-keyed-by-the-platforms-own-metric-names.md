# 20261222 — Social accounts are platform-neutral: a platform is a value, and a measurement is a snapshot keyed by the platform's own metric names

**Date:** 2026-12-22  
**Status:** Accepted — approved by the product owner on 2026-12-22 with the Postforge plan (specs/20261222-postforge, decision D2, ledger R5; plan § Data model "Platform-neutral (D2, AC-1.4; ADR candidate R5)" and § How the model serves spec B)  
**Deciders:** Product owner (approval of the Postforge plan, D2); architect (plan ADR candidate R5)  
**Project:** Operai — Postforge (`social-api`, `social-ui`; constrains the editorial calendar spec and any later platform)  
**Relates to:** the append-only snapshot rule the plan applies by trigger, following the pattern of ADR 20260716-immutable-financial-audit-trail-refund (the history a platform's rename must not rewrite is protected there); ADR 20261222-social-api-copies-a-third-party-cdn-thumbnail-from-an-allowlisted-host-into-its-own-eu-bucket-unparsed-and-serves-it-only-by-presigned-get (the media's thumbnail is keyed to the same media id, whatever its platform).

---

## Context

Postforge starts with one platform, Instagram, and the owner has named LinkedIn as the next (ledger D2; the editorial-calendar spec and any LinkedIn work will read the same accounts, media and figures). Each platform names its objects differently: Instagram calls a published item a media with `media_type` and `product_type` words (`IMAGE`, `CAROUSEL_ALBUM`, `REELS`, `STORY`) and measures it with metrics such as `views`, `reach` and `ig_reels_avg_watch_time`; another platform will have its own words, its own identifiers and metrics that are similar in name but differ in meaning. The prototype stored Instagram's figures in typed columns, and Meta renamed `plays` to `views`, a change that would have split the history of every media.

## Decision

We will keep one set of tables for every platform: `social_account.platform` is a checked value, each platform is one client in code, a media keeps the platform's own identifier and its own type words, and a measurement is a `media_snapshot` (and an `account_snapshot`) whose `metrics` is a JSON object keyed by the platform's own metric names, validated in code (at most 64 keys, finite values of at least zero). Adding a platform widens the value's check and adds a client; it never adds a table or a typed column.

## Failure shape

**A provider's vocabulary is copied into a shared shape, so that one provider's name for a thing becomes the name every reader uses, and a rename or a reuse of a name on one side changes what the shared shape means, or silently merges two different things under one name.** Typed columns make a provider's rename a migration that splits history; a table per provider makes every reader learn every provider; a shared name that two providers use for different quantities makes a comparison or a total wrong while every value is individually correct.

The same shape appears in each direction of the data:

- **Write and read.** A snapshot written with a metric's name is read back with the same name; a reader that translates the name, or one that expects the name to exist on every platform, is the same translation the write avoided.
- **Rename over time.** When a platform renames a metric, the history keeps the old key and the new key begins; a reader that shows one series must show both or map them in code, never rewrite the history.
- **Same name, two platforms.** A name that two platforms both use (a "views" count on each) is two quantities until proven otherwise; a total, a ranking or a rate that adds them by name is the defect in the mirror position. The key is always the pair (platform, metric).
- **Type words.** A media type word (`VIDEO`, `CAROUSEL_ALBUM`) is the platform's; a comparison across platforms of its words is the same defect as a comparison of metric names.
- **Provider and our model.** A new column for a concept that only one platform has (a story's exit count) is the typed-column shape again; the optional key in the snapshot is the place for it.

Recognise a new instance by asking: does a new table, column or enum name a platform's field; does a reader sum, rank or compare two platforms' values by name; does a platform rename rewrite a stored value instead of starting a new key?

## Options considered

### Option A — Platform is a value, identifiers and type words are the platform's, measurements are JSON keyed by the platform's metric names (chosen)

**Pros:**
- A second platform adds a client and widens one check; no migration of existing rows, no new table
- A rename by the platform starts a new key and keeps the history; the old key is visible to whoever reads it
- The snapshot's history is one timeline per media, the shape the metrics page and spec B read

**Cons:**
- The database does not validate the vocabulary of metric names; the client's list does, in code, and a test must pin it per platform
- A JSON object is less typed than a column; a query for one metric uses a JSON path, and an index on it is added only when a query needs it

### Option B — One table per platform (rejected)

**Pros:**
- Each platform's columns and names are exact and checked by the database

**Cons:**
- Every reader (the metrics page, the calendar's link list, the sync runner) learns every platform and branches on it
- A cross-platform question (a media's rate on two platforms) becomes a union over tables, and each new platform adds one more arm to every query

### Option C — Typed metric columns (rejected)

**Pros:**
- The database checks every metric's type and name

**Cons:**
- A metric renamed by the platform (`plays` to `views`) is a migration, and the history of the old name is split across two columns
- A new platform's metrics add columns to a shared table, or a table per platform (Option B again)
- The vocabulary of each platform is wider than any fixed set of columns, and the columns would be mostly null

### Option D — A generic key-value table of metrics, one row per metric (rejected)

**Pros:**
- No JSON; each metric is a row

**Cons:**
- A snapshot of twelve metrics becomes twelve rows and twelve writes per media per run, with no single atomic answer for "the figures at this time"; the append-only trigger then guards many rows per observation instead of one

## Consequences

**Positive:**
- LinkedIn or any later platform is a client and a value, not a schema change; the editorial calendar's links can name a platform's media by its id and type word without knowing either
- A platform's rename preserves history without a migration
- One snapshot is one row, written and read atomically, and append-only by trigger

**Negative / trade-offs:**
- Metric validation lives in code: a wrong name is caught by the client's tests and the value check, not by the database
- Two platforms' "views" must be shown side by side with their platform's name, never summed without a stated mapping; a future comparison view needs its own decision

**Risks:**
- **A metric name that is reused with a different meaning by the same platform.** Mitigation: the metric list is pinned per platform and product type in code, and a changed meaning is a new key by the platform's own rename; a review of the platform's changelog is part of each version bump.

## Compliance notes

- GDPR / data-protection impact: none — the decision concerns the shape of the data, not its content.
- Data residency: not affected.
- Audit trail: not affected; the snapshots are append-only by trigger in any case.

---

*This ADR was generated during a WellForge spec-driven session. Review and amend before committing.*
