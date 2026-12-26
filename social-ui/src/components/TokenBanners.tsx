import { Banner, formatDate } from '@operai/ui'
import { accountLabel } from '../lib/accountLabel'
import { bannerOrder } from '../lib/attention'
import type { AccountView } from '../lib/types'
import { strings } from '../strings'
import InstagramButton from './InstagramButton'

const t = strings.token

/** The reason sentence of a disconnected or expiring account, from the closed set of reasons (an unknown one is the state's word). */
function reasonText(account: AccountView): string {
  const { reason, state } = account.token
  return reason !== null && Object.hasOwn(t.reason, reason) ? t.reason[reason] : t.state[state]
}

/**
 * TokenBanners — one `Banner` per account whose token is `expiring` (warning) or `disconnected` (danger), on the Accounts page and,
 * in T16, the Metrics page (design F8; AC-2.14, AC-2.11). Persistent and not dismissible (`live="off"`, read in place, with an
 * `aria-label` naming the account), in the order `bannerOrder` gives: the chosen account's first, then the server's order. An
 * `account:manage` holder gets **Reconnect** in the banner's actions; everyone else gets "Ask an account manager to reconnect it"
 * and no control (AC-2.14). Stored data stays visible beneath (AC-2.11): a banner never replaces the page.
 */
export default function TokenBanners({
  accounts,
  chosenId,
  canManage,
  configured,
  onReconnect,
}: {
  accounts: readonly AccountView[]
  chosenId?: string | null
  canManage: boolean
  configured: boolean
  onReconnect: (account: AccountView) => void
}) {
  const ordered = bannerOrder(accounts, chosenId)
  if (ordered.length === 0) return null
  return (
    <div className="mb-4 flex flex-col gap-3" data-testid="social-token-banners">
      {ordered.map((account) => {
        const label = accountLabel(account)
        const expiring = account.token.state === 'expiring'
        const lastError = account.token.lastErrorCode
        return (
          <Banner
            key={account.id}
            tone={expiring ? 'warning' : 'danger'}
            live="off"
            dismissible={false}
            aria-label={t.banner.label(label)}
            data-testid={`social-token-banner-${account.id}`}
            actions={
              canManage ? (
                <InstagramButton
                  label={strings.accounts.reconnect}
                  ariaLabel={strings.accounts.reconnectAria(label)}
                  size="sm"
                  configured={configured}
                  onOpen={() => onReconnect(account)}
                  testId={`social-banner-reconnect-${account.id}`}
                />
              ) : undefined
            }
          >
            {expiring
              ? t.banner.expiring(
                  label,
                  account.token.expiresAt !== null ? formatDate(account.token.expiresAt) : strings.common.dash,
                )
              : t.banner.disconnected(label, reasonText(account))}
            {lastError !== null ? ` ${t.banner.lastError(lastError)}` : ''}
            {canManage ? '' : ` ${t.banner.askManager}`}
          </Banner>
        )
      })}
    </div>
  )
}
