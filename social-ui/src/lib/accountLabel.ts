import { strings } from '../strings'
import type { AccountView } from './types'

/** `@username (brand)`: how a banner and a dialog name an account. */
export const accountLabel = (account: AccountView): string =>
  `${strings.accounts.handle(account.username)} (${account.brand.name})`
