import { ApiError } from './api'
import { problemText } from './problemText'
import { strings } from '../strings'

/**
 * The HTTP status of a failed request, or null (a network failure has none). Together with `errorMessage` this is the pair
 * the page-state adapter (`components/LoadState.tsx`) hands to the library's `LoadFailure` (plan R-D17).
 */
export const statusOf = (error: unknown): number | null => (error instanceof ApiError ? error.status : null)

/** The Problem `code` of a failed request, or null. */
export const codeOf = (error: unknown): string | null => (error instanceof ApiError ? (error.code ?? null) : null)

/**
 * The sentence to show for a failed request, in the person's language: the catalog sentence of its Problem `code`, else a
 * generic one; a failure that never reached the server says so. The Problem `detail` is English for operators, can name a
 * record, and is never shown (AC-8.10, AC-10.2).
 */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return problemText(error.code) ?? strings.common.unknownError
  return strings.common.networkError
}
