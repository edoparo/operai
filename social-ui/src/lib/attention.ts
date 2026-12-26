import type { AccountView } from './types'

/** An account needs attention when its token is not `connected` (`expiring` or `disconnected`, AC-2.14). */
export const needsAttention = (account: AccountView): boolean => account.token.state !== 'connected'

/**
 * The accounts that get a banner, in the order the banners are shown (design F8, plan R-D20): the chosen account's first (the Metrics
 * page passes it; the Accounts page has none), then the others in the server's order. An account that needs nothing has none, so the
 * number of banners is the number of accounts needing attention.
 */
export function bannerOrder(accounts: readonly AccountView[], chosenId?: string | null): AccountView[] {
  const needing = accounts.filter(needsAttention)
  const chosen = needing.filter((account) => account.id === chosenId)
  return [...chosen, ...needing.filter((account) => account.id !== chosenId)]
}
