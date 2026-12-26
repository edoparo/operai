import { strings } from '../strings'

/**
 * The catalog sentence of a social-api Problem `code`, or undefined for a code this build has no sentence for (a newer
 * social-api, or a response with no code). One place maps a code to copy (AC-10.2); every code of
 * `social-api/src/lib/problemCodes.ts` has an English and an Italian sentence under `strings.problem`.
 */
export function problemText(code: string | null | undefined): string | undefined {
  if (!code || !Object.hasOwn(strings.problem, code)) return undefined
  return strings.problem[code]
}
