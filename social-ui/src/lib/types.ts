/**
 * The wire types of social-api that the frame and every page share (specs/20261222-postforge plan § API contracts). Only what the
 * UI reads is typed; a later page adds its own view types beside these. Dates are ISO 8601 strings, shown through the
 * `@operai/ui` formatters only (AC-10.3).
 */

export type TokenState = 'connected' | 'expiring' | 'disconnected'
export type TokenReason =
  'not_connected' | 'token_invalid' | 'token_expired' | 'key_unavailable' | 'disconnected_by_user'

export interface BrandRef {
  id: string
  name: string
  archived: boolean
}

/** AC-2.10, AC-3.7: the only fields about the credential that ever reach the browser. */
export interface TokenView {
  state: TokenState
  reason: TokenReason | null
  expiresAt: string | null
  lastRefreshedAt: string | null
  lastErrorCode: string | null
  lastErrorAt: string | null
}

export type RunOutcome = 'running' | 'ok' | 'failed' | 'interrupted'

export interface RunView {
  id: string
  accountId: string
  trigger: 'scheduled' | 'manual' | 'import'
  startedAt: string
  endedAt: string | null
  outcome: RunOutcome
  mediaSeen: number | null
  storiesSeen: number | null
  snapshotsWritten: number | null
  mediaSkipped: number | null
  thumbnailsStored: number | null
  warningCode: 'stories_unavailable' | null
  errorCode: string | null
}

export interface AccountView {
  id: string
  platform: 'instagram'
  platformAccountId: string
  username: string
  brand: BrandRef
  token: TokenView
  lastRun: RunView | null
  /** AC-7.10: `runningRunId` is the account's live lease, never an open run row. */
  sync: { runningRunId: string | null; nextManualAt: string | null }
  version: number
  createdAt: string
}

/** `GET /v1/brands` item (plan § API contracts). `version` is the next write's `If-Match`. */
export interface BrandView {
  id: string
  name: string
  archived: boolean
  archivedAt: string | null
  version: number
  createdAt: string
  updatedAt: string
}

/** What `POST /v1/connections/complete` answers on success (AC-2.2, AC-2.3). */
export interface ConnectionCompleted {
  outcome: 'connected' | 'reconnected'
  account: AccountView
  /** True when the account already existed: the brand the person picked was NOT applied (AC-2.3). */
  brandKept: boolean
}

// ── Metrics (plan § API contracts `MetricsView`; every figure is the server's, computed at `asOf`, AC-7.1 to AC-7.12) ──────────

export type PeriodDays = 30 | 60 | 90 | 365

export type TypeGroup = 'reel' | 'post' | 'story'

/** The reasons a media can be "not measured" (AC-5.4, AC-7.6). A newer server may send another: it reads "Not measured". */
export type NotMeasuredReason = 'story_ended_unread' | 'no_platform_data' | 'outside_tracking_window'

/** The five rules a media is judged by against its peers (AC-7.7). */
export type DiagnosisRule = 'views' | 'saved' | 'comments' | 'likes' | 'shares'

export type Diagnosis =
  | { kind: 'awaiting' | 'too_few_peers' | 'in_line' }
  | { kind: 'not_measured'; reason: string }
  | { kind: 'flagged'; rule: string }

export interface MetricsRow {
  id: string
  mediaType: string
  productType: string
  typeGroup: TypeGroup
  publishedAt: string
  caption: string | null
  captionFirstLine: string | null
  permalink: string | null
  /** `null` is the placeholder (AC-6.2). */
  thumbnail: { url: string; expiresAt: string } | null
  /** An absent key is a dash, never 0 (AC-5.1). */
  latest: { takenAt: string; metrics: Record<string, number> } | null
  viewsChange: { baselineTakenAt: string; delta: number } | null
  rates: { base: 'reach' | 'views' | null; savedTenthsPct: number | null; sharesTenthsPct: number | null }
  diagnosis: Diagnosis
  notes: {
    mayStillChange: boolean
    carousel: boolean
    story: null | { state: 'live' | 'ended'; final: boolean; endedUnread: boolean }
  }
}

export interface MetricsView {
  asOf: string
  periodDays: PeriodDays
  periodFrom: string
  account: AccountView
  kpis: {
    followers: { latest: number | null; latestAt: string | null; change7d: number | null; baselineAt: string | null }
    views7d: { total: number; mediaCount: number }
    savesShares7d: { total: number; mediaCount: number }
  }
  media: MetricsRow[]
}
