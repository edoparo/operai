# 20261222 — An external observation its source deletes is collected by a claimed in-process tick with a fenced lease, and the exchange-rate rule of fetching on demand does not apply to it

**Date:** 2026-12-22  
**Status:** Accepted — approved by the product owner on 2026-12-22 with the Postforge plan (specs/20261222-postforge, ledger R3 and F4/F7; plan § Architecture "The sync runner and its scheduler (US-4; ADR candidate R3)", amended 2026-12-22 for R-B2, the end-write exception)  
**Deciders:** Product owner (approval of the Postforge plan); architect (plan ADR candidate R3)  
**Project:** Operai — Postforge (`social-api`)  
**Relates to:** ADR 20261118-monthly-exchange-rates-are-fetched-on-demand-from-the-federal-source-recorded-once-and-corrected-only-by-an-admin-never-by-a-scheduler-and-the-outbound-fetch-is-hardened (the rule this record scopes: reference data, never by a scheduler; its outbound hardening is followed here), ADR 20261118-assignment-reminders-in-process-scheduler-claimed-by-cas (the repo's in-process tick with a CAS claim, the pattern reused), ADR 20261104-durable-job-runner-work-queued-state-derived (asked-for work in a queue; not reused), ADR 20260714-invitation-lifecycle-derived-expiry-state (state derived on read, never swept).

---

## Context

Postforge must keep the insights of each Instagram media, and the stories' insights exist for 24 hours only; the platform offers no webhook for them under Instagram Login. A reading taken on demand gives the lifetime value now, so a series can only be built by reading on a schedule, and a schedule runs one writer per account per period. Two instances overlap during every deploy, and the prototype's in-memory `running` flag made two copies sync twice (F4). The suite's rule for external reference data (ADR 20261118, monthly exchange rates) says such data is fetched on demand and "never by a scheduler"; that rule exists to stop a writer nobody decided, and it is correct for a rate a source publishes once and keeps. It does not describe an observation that the source deletes.

## Decision

We will collect each account's observations from an in-process tick in `social-api`: every process ticks each minute, and an account is run only by the instance whose single statement moves that account's `nextSyncAt` and takes its 30-minute lease. Every data write of a run is fenced on the live lease; the run's own end is the one write with no lease condition, and it touches only its own row. "Running" is read from the account's live lease, never from an open run row. The rule of ADR 20261118 that forbids a scheduler for reference data does not apply to observations; its outbound hardening does, and is followed.

The mechanism (the claim statement, the 20-minute deadline under the 30-minute lease, the fence's `FOR SHARE`, `runOutcome(run, lease, now)`) is in the plan (§ The sync runner and its scheduler); this record decides the rule and the failure it addresses.

## Failure shape

**A recurring observation is taken by a writer that nothing selects, or by one that no longer holds the selection, and the record of its runs shows a state that the writer may have left behind.** Two writers each believe they are the only one (the overlap of two deploys) and both collect; or the writer that was selected keeps writing after another took its place (a paused process that resumes); or a run that died leaves an open record that reads "in progress" forever. Each is a claim that is not checked at the point where the write lands.

The same shape appears in the mirror positions:

- **Start and every write.** A claim that is checked only when a run starts is not a claim during the run. The check must sit on each write that changes the observed data, because a lease can lapse or be cleared between the start and any later write.
- **Start and end.** A fence that also blocks a run's own end leaves the run open when the fence has just failed, so the record of the failure cannot be written. The end must be the one unfenced write, and it must be unable to change any data or to free another run's claim.
- **Who else can clear a claim.** A person's action (a disconnect) that clears the lease is a writer too; a run that holds the lease must find out at its next write, not assume it still holds it.
- **Read side.** "Running" read from an open row is true after the process is gone; it must be read from the lease, which is the one thing that says a run is live.
- **Observed and not observed.** A value the source did not return in a run is not an observation; a stored zero for it would claim the source said zero. The reader must be able to tell "not observed" (a dash) from "observed as zero", and a deleted source item keeps the observations already taken rather than being rewritten.
- **Scheduled and on demand.** A scheduler added to data nobody needs to keep (a reference figure fetched once) creates the writer nobody decided, the failure ADR 20261118 guards against. Recognise it: a new periodic writer must say what the source does with its past, and whether an on-demand read loses anything.

Recognise a new instance by asking: does a periodic job write data without a claim checked at each write; can a run that lost its claim still write; does a "running" or "in progress" flag come from an open row; and does a new scheduler's data have a past that the source deletes?

## Options considered

### Option A — Claimed in-process tick, lease fenced on every data write, unfenced run end, running read from the lease (chosen)

**Pros:**
- Correct with two instances as well as one: the statement that moves `nextSyncAt` and takes the lease returns a row to one instance only, so the account reads once per period
- A paused run writes nothing after its lease lapses; the lease is longer than the run's deadline, so a healthy run never outlives it
- A disconnect or a stolen lease is seen at the run's next write, and the run ends `lease_lost` with its own end recorded
- Uses the suite's existing pattern (ADR 20261118 reminders) and no new infrastructure

**Cons:**
- Every data write takes a row lock on the account (`FOR SHARE`), which a disconnect waits for; cost is small at this volume
- A run whose end write fails (database unreachable) stays open and reads `interrupted` until the next read decides it; nothing sweeps it

### Option B — On demand only (rejected)

**Pros:**
- Matches ADR 20261118 literally; no writer, no tick, no claim

**Cons:**
- A story's insights cease 24 hours after it was posted, and a lifetime value read now cannot give yesterday's; on demand cannot collect a series whose past the source deletes
- The owner's ask (a trend per media) is not answerable from point readings taken when someone opens the page

### Option C — An unclaimed interval in every instance (rejected)

**Pros:**
- Simplest to write

**Cons:**
- Every deploy overlap syncs each account twice, and two concurrent runs of one account write interleaved snapshots (the prototype's F4)

### Option D — A session advisory lock held for the run (rejected)

**Pros:**
- One database primitive, released by the process

**Cons:**
- A session lock is unsafe with a pooled connection (the lock travels with a connection the pool may hand elsewhere); a transaction-scoped lock would hold a transaction open across every outbound call (up to 20 minutes)

### Option E — A Railway cron service (rejected)

**Pros:**
- Scheduling outside the application

**Cons:**
- A second deploy unit that holds the same credentials, and it still needs a claim, because a cron run can overlap a manual one and a deploy
- Adds a deploy target the suite does not otherwise use for this kind of work

### Option F — meetings-api's durable job queue (rejected)

**Pros:**
- An existing, tested runner with leases

**Cons:**
- Built for asked-for work from a person, consumed once; a recurring observation is not a queue of requests, and the runner's single-replica constraint would then bind this service too

## Consequences

**Positive:**
- The series is collected whether or not a person looks at the page, and the past of a deleted story is kept as observed
- Two instances, a deploy overlap or a paused process cannot make two live writers of one account (tests with two Prisma clients and a stolen lease, plan AC-4.5)
- `social-api` needs no single-replica entry; its correctness does not depend on one process

**Negative / trade-offs:**
- The tick is a writer the suite must reason about: its schedule, its deadline and its lease are constants that a change must keep in order (deadline below lease)
- A run that dies between its last data write and its end reads `interrupted` for up to 30 minutes, and its outcome is never recorded as `ok`

**Risks:**
- **A tick that runs in a test database.** Mitigation: the tick is off under `NODE_ENV=test` and with `SOCIAL_SYNC=off`.
- **A slow platform holds a lease past its deadline.** Mitigation: the 20-minute deadline is shared by every call of a run through `AbortSignal`, and every call times out at 10 seconds; the run ends `run_timeout` through its own end.

## Compliance notes

- GDPR / data-protection impact: **low** — the series holds insight counts and captions already in scope for the feature (ledger D14); no new category of data is collected by the schedule itself.
- Data residency: compliant; the database and the schedule are EU-hosted services; the platform is the source of the observations.
- Audit trail: not required; each run is recorded with its trigger, its outcome, its counts and its redacted error code, and the snapshots are append-only by trigger.

---

*This ADR was generated during a WellForge spec-driven session. Review and amend before committing.*
