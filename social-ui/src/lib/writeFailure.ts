import { ApiError } from './api'
import { errorMessage } from './errors'
import { strings } from '../strings'

/**
 * How a refused or failed write reads, for the dialogs of the Accounts page (design S1, F2). One place, so every dialog agrees:
 *
 *   message    the sentence to show inline in the dialog (the typed values stay): the catalog sentence of the Problem code, never
 *              its `detail` (AC-8.10); "Changed by someone else…" for a stale write; "You no longer have permission…" for a 403
 *   stale      the page's picture is older than the server's (409 `version_conflict`, 428, or the record is gone or archived):
 *              the caller reloads the list behind the dialog, and the next try uses the fresh `version`
 *   forbidden  the person's grant went away (403): the caller asks the frame to read `/v1/me` again, so the controls leave
 */
export interface WriteFailure {
  message: string
  stale: boolean
  forbidden: boolean
}

const STALE_CODES = new Set([
  'version_conflict',
  'precondition_required',
  'brand_not_found',
  'brand_archived',
  'account_not_found',
])

export function writeFailure(error: unknown): WriteFailure {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return { message: strings.accounts.noPermission, stale: false, forbidden: true }
    }
    if (error.status === 428 || error.code === 'version_conflict') {
      return { message: strings.brands.conflict, stale: true, forbidden: false }
    }
    if (error.code !== undefined && STALE_CODES.has(error.code)) {
      return { message: errorMessage(error), stale: true, forbidden: false }
    }
  }
  return { message: errorMessage(error), stale: false, forbidden: false }
}
