/**
 * The manual-sync gap (AC-4.12, AC-4.13), stated ONCE: a manual sync is refused while any run of the account started less than this
 * long ago. The claim (`claim.ts`, in minutes, for SQL), the refusal (`runs/manualSync.ts`) and the view's `sync.nextManualAt`
 * (`accounts/runView.ts`) all read it from here, so they cannot disagree.
 */
export const MANUAL_GAP_MINUTES = 5;
export const MANUAL_SYNC_GAP_MS = MANUAL_GAP_MINUTES * 60 * 1000;
