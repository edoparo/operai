import type { StatusMeaning } from '@operai/ui'
import type { RunOutcome } from './types'

/** A run's outcome in the suite's status dictionary (design S5, F9), one place for the Accounts card, the Sync card and the runs list. */
export const RUN_STATUS: Record<RunOutcome, StatusMeaning> = {
  running: 'progress',
  ok: 'settled',
  failed: 'failed',
  interrupted: 'attention',
}
