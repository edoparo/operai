/**
 * deskApi — the typed calls for a project's service desk (specs/20261221-service-desk, plan § API contracts, projects-api:
 * desk management). `projects:access` reads, `project:manage` for the project's entity writes.
 *
 *   GET   /projects/{id}/desk   → 200 DeskView | 404 `desk_not_found` | 404 `project_not_found`
 *   POST  /projects/{id}/desk   {defaultAssigneeId} → 201 DeskView                         (activating: no precondition)
 *   PATCH /projects/{id}/desk   If-Match {active?, defaultAssigneeId?} → 200 DeskView
 *
 * Every write of an existing desk sends the version the page holds (`If-Match`, ADR
 * 20260807-optimistic-concurrency-version-if-match-cas-amends-0004), and the answer carries the version to send next.
 * On a closed or cancelled project every write except deactivating is refused with 409 `project_not_open` (R-D32, P10).
 */
import { ApiError, getJson, sendJson } from './api'

type Init = { signal?: AbortSignal }

/** One address on the desk's list (the entries are shown by the list's own card, T11). */
export type DeskEntry = { guestId: string; email: string; name: string | null; addedAt: string }

export type DeskView = {
  id: string
  projectId: string
  active: boolean
  activatedAt: string
  deactivatedAt: string | null
  /** `onProject` is `null` when the people on the project could not be read: unknown is never "no longer on it" (AC-1.6). */
  defaultAssignee: { id: string; name: string | null; onProject: boolean | null }
  /** The current entries only, sorted by label. */
  guests: DeskEntry[]
  version: number
  may: { manage: boolean }
}

/** What a desk write may change; at least one member (the server refuses an empty body). */
export type DeskPatch = { active?: boolean; defaultAssigneeId?: string }

const deskPath = (projectId: string) => `/projects/${encodeURIComponent(projectId)}/desk`

export const getDesk = (projectId: string, init?: Init) => getJson<DeskView>(deskPath(projectId), init)

/** 422 `internal_project`, 409 `desk_exists` | `project_not_open`, 422 `assignee_not_on_project`, 503 `teams_unavailable`. */
export const activateDesk = (projectId: string, defaultAssigneeId: string) =>
  sendJson<DeskView>(deskPath(projectId), 'POST', { defaultAssigneeId })

/** Deactivate, reactivate or change the default assignee, at the version the caller holds. */
export const updateDesk = (projectId: string, version: number, patch: DeskPatch) =>
  sendJson<DeskView>(deskPath(projectId), 'PATCH', patch, version)

/** The refusals of the desk routes that the Desk card words itself. */
export const DESK_REFUSALS = [
  'desk_exists',
  'project_not_open',
  'assignee_not_on_project',
  'teams_unavailable',
  'forbidden',
  'out_of_scope',
] as const
export type DeskRefusal = (typeof DESK_REFUSALS)[number]

export const deskRefusalOf = (error: unknown): DeskRefusal | null =>
  error instanceof ApiError ? (DESK_REFUSALS.find((code) => code === error.code) ?? null) : null

/** A project with no desk answers 404 `desk_not_found`; any other 404 (`project_not_found`) is a failure. */
export const isDeskNotFound = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 404 && error.code === 'desk_not_found'
