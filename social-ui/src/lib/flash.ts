/**
 * flash — the one message that crosses from the OAuth return page to the Accounts page (specs/20261222-postforge design F4 step 5,
 * AC-2.2): "Connected @x under B". It lives in memory only, is read without being consumed while the page is shown and is cleared
 * by the page once it has shown it, and is never put in the URL or in any storage (AC-2.8: the return carries nothing to keep).
 */
import type { ConnectionCompleted } from './types'

export interface Flash {
  outcome: ConnectionCompleted['outcome']
  username: string
  brandName: string
  /** True when the account already existed and the brand the person picked was not applied (AC-2.3). */
  brandKept: boolean
}

let current: Flash | null = null

export function setFlash(completed: ConnectionCompleted): void {
  current = {
    outcome: completed.outcome,
    username: completed.account.username,
    brandName: completed.account.brand.name,
    brandKept: completed.brandKept,
  }
}

/** Reads without consuming: a render may run twice (strict mode), and only `clearFlash` ends it. */
export const peekFlash = (): Flash | null => current

export function clearFlash(): void {
  current = null
}
