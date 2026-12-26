import { Button, Card, FactList, StatusBadge, formatDate, formatDateTime } from '@operai/ui'
import type { StatusMeaning } from '@operai/ui'
import { RUN_STATUS } from '../lib/runStatus'
import type { AccountView } from '../lib/types'
import { strings } from '../strings'
import InstagramButton from './InstagramButton'
import { accountLabel } from '../lib/accountLabel'

const t = strings.accounts

/** The token state's one meaning in the suite's status dictionary (design S1): connected → active, expiring → attention, … */
function tokenStatus(account: AccountView): StatusMeaning {
  const { state, reason } = account.token
  if (state === 'connected') return 'active'
  if (state === 'expiring') return 'attention'
  return reason === 'disconnected_by_user' ? 'voided' : 'failed'
}

/**
 * AccountCard — one connected account: its facts (never a credential: AC-2.10, AC-3.7, there is no field that could hold one) and, for
 * an `account:manage` holder only, Reconnect, Change brand and Disconnect (design S1; AC-1.5, AC-2.3, AC-2.14, AC-2.15). Everyone
 * else reads the same facts and has no controls in the DOM, not disabled copies.
 */
export default function AccountCard({
  account,
  canManage,
  configured,
  onReconnect,
  onChangeBrand,
  onDisconnect,
}: {
  account: AccountView
  canManage: boolean
  configured: boolean
  onReconnect: (account: AccountView) => void
  onChangeBrand: (account: AccountView) => void
  onDisconnect: (account: AccountView) => void
}) {
  const { token, lastRun } = account
  const label = accountLabel(account)
  const reason =
    token.state === 'disconnected' && token.reason !== null && Object.hasOwn(strings.token.reason, token.reason)
      ? strings.token.reason[token.reason]
      : null

  const errorCode = token.lastErrorCode
  const errorSentence =
    errorCode !== null && Object.hasOwn(strings.runError, errorCode) ? strings.runError[errorCode] : null

  return (
    <Card title={t.handle(account.username)} data-testid={`social-account-${account.id}`}>
      <FactList
        items={[
          { id: 'platform', term: t.fact.platform, value: t.platform[account.platform] },
          {
            id: 'brand',
            term: t.fact.brand,
            value: (
              <span className="flex flex-wrap items-center gap-2">
                <span>{account.brand.name}</span>
                {account.brand.archived && <StatusBadge status="voided">{t.archivedBrand}</StatusBadge>}
              </span>
            ),
          },
          {
            id: 'token',
            term: t.fact.token,
            value: (
              <span className="flex flex-wrap items-center gap-2">
                <StatusBadge status={tokenStatus(account)} data-testid={`social-token-state-${account.id}`}>
                  {strings.token.state[token.state]}
                </StatusBadge>
                {reason !== null && <span>{reason}</span>}
              </span>
            ),
          },
          {
            id: 'expires',
            term: t.fact.expires,
            value: token.expiresAt !== null ? formatDate(token.expiresAt) : strings.common.dash,
          },
          {
            id: 'refreshed',
            term: t.fact.refreshed,
            value: token.lastRefreshedAt !== null ? formatDateTime(token.lastRefreshedAt) : strings.common.dash,
          },
          {
            id: 'lastError',
            term: t.fact.lastError,
            value:
              errorCode === null ? (
                strings.common.dash
              ) : (
                <span className="flex flex-wrap items-center gap-x-2">
                  <span className="font-mono">{errorCode}</span>
                  {errorSentence !== null && <span>{errorSentence}</span>}
                  {token.lastErrorAt !== null && <span>{formatDateTime(token.lastErrorAt)}</span>}
                </span>
              ),
          },
          {
            id: 'lastSync',
            term: t.fact.lastSync,
            value:
              lastRun === null ? (
                t.neverSynced
              ) : (
                <span className="flex flex-wrap items-center gap-2">
                  {Object.hasOwn(RUN_STATUS, lastRun.outcome) && (
                    <StatusBadge status={RUN_STATUS[lastRun.outcome]}>
                      {strings.runs.outcome[lastRun.outcome]}
                    </StatusBadge>
                  )}
                  <span>{formatDateTime(lastRun.endedAt ?? lastRun.startedAt)}</span>
                </span>
              ),
          },
        ]}
      />
      {canManage && (
        <div className="mt-4 flex flex-wrap gap-2">
          <InstagramButton
            label={t.reconnect}
            ariaLabel={t.reconnectAria(label)}
            configured={configured}
            onOpen={() => onReconnect(account)}
            testId={`social-account-reconnect-${account.id}`}
          />
          <Button
            variant="secondary"
            aria-label={t.changeBrandAria(label)}
            onClick={() => onChangeBrand(account)}
            data-testid={`social-account-change-brand-${account.id}`}
          >
            {t.changeBrand}
          </Button>
          {token.state !== 'disconnected' && (
            <Button
              variant="danger"
              aria-label={t.disconnectAria(label)}
              onClick={() => onDisconnect(account)}
              data-testid={`social-account-disconnect-${account.id}`}
            >
              {t.disconnect}
            </Button>
          )}
        </div>
      )}
    </Card>
  )
}
