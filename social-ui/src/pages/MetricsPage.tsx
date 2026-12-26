import { useEffect, useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { Banner, PageHeader } from '@operai/ui'
import AccountSwitch from '../components/AccountSwitch'
import AccountsDialogsHost from '../components/AccountsDialogsHost'
import MetricsContent from '../components/MetricsContent'
import MetricsEmpty from '../components/MetricsEmpty'
import { useSocial } from '../hooks/useSocial'
import { readPeriod } from '../lib/period'
import type { PeriodDays } from '../lib/types'
import { strings } from '../strings'

const t = strings.metrics

/**
 * MetricsPage — how an Instagram account's media perform (design F7, F7b, F7c, F8, F9, S3; AC-7.1 to AC-7.12). The account and the
 * period are in the address (`?account=<id>&period=30|60|90|365`), so a reload and a shared link keep them:
 *
 *   account  `?account=` else the first account, in the server's order; an id that is not in the list falls back to the first with
 *            a dismissible note, written to the address with `replace`. Two or more accounts: a picker; one: none; none: an empty state.
 *   period   60 when the address names none; anything but 30, 60, 90 or 365 reads as 60 and is corrected in the address with
 *            `replace` BEFORE any request, so the API never receives a value the control did not offer.
 *
 * The part of the page about one account (`MetricsContent`) is keyed by the account's id. Every figure on it is the server's.
 */
export default function MetricsPage() {
  const { me, accounts, reloadAccounts, reloadMe } = useSocial()
  const search = useSearch({ from: '/metrics' })
  const navigate = useNavigate()
  const [reconnectId, setReconnectId] = useState<string | null>(null)
  const [unavailable, setUnavailable] = useState<string | null>(null)

  const { period, corrected } = readPeriod(search.period)
  const requested = search.account
  const found = requested === undefined ? undefined : accounts.find((account) => account.id === requested)
  const chosen = found ?? accounts[0]
  const absent = requested !== undefined && found === undefined && chosen !== undefined

  // An address naming an account that is not in the list is shown with the first, once, and says so (design F7).
  if (absent && unavailable === null) setUnavailable(strings.accounts.handle(chosen.username))

  // One `replace` for whatever the address needs fixed: an unknown account, a period this build does not offer.
  const chosenId = chosen?.id
  useEffect(() => {
    if (!corrected && !absent) return
    void navigate({
      to: '/metrics',
      search: (previous) => ({
        ...previous,
        ...(absent ? { account: chosenId } : {}),
        ...(corrected ? { period } : {}),
      }),
      replace: true,
    })
  }, [corrected, absent, period, chosenId, navigate])

  const writeSearch = (patch: { account?: string; period?: PeriodDays }) =>
    void navigate({ to: '/metrics', search: (previous) => ({ ...previous, ...patch }), replace: true })

  const reconnecting = reconnectId === null ? undefined : accounts.find((account) => account.id === reconnectId)

  return (
    <section aria-labelledby="social-metrics-heading" data-testid="social-metrics-page">
      <PageHeader
        title={t.heading}
        titleId="social-metrics-heading"
        description={
          chosen === undefined
            ? undefined
            : t.account.option(strings.accounts.handle(chosen.username), chosen.brand.name)
        }
        actions={
          chosen === undefined ? undefined : (
            <AccountSwitch accounts={accounts} chosenId={chosen.id} onChoose={(id) => writeSearch({ account: id })} />
          )
        }
      />
      {unavailable !== null && (
        <Banner
          tone="info"
          className="mb-4"
          onDismiss={() => setUnavailable(null)}
          dismissLabel={strings.common.dismiss}
          data-testid="social-account-unavailable"
        >
          {t.account.unavailable(unavailable)}
        </Banner>
      )}
      {chosen === undefined ? (
        <MetricsEmpty
          canManage={me.manageAccounts}
          configured={me.instagramConnect.configured}
          onStale={reloadAccounts}
          onForbidden={reloadMe}
        />
      ) : (
        <MetricsContent
          key={chosen.id}
          account={chosen}
          accounts={accounts}
          period={period}
          onPeriod={(next) => writeSearch({ period: next })}
          enabled={!corrected}
          canManage={me.manageAccounts}
          configured={me.instagramConnect.configured}
          onReconnect={(account) => setReconnectId(account.id)}
          reloadAccounts={reloadAccounts}
        />
      )}
      {me.manageAccounts && reconnecting !== undefined && (
        <AccountsDialogsHost
          dialog={{ kind: 'reconnect', accountId: reconnecting.id }}
          accounts={accounts}
          brands={[]}
          onClose={() => setReconnectId(null)}
          onStale={reloadAccounts}
          onForbidden={reloadMe}
          onDone={() => setReconnectId(null)}
        />
      )}
    </section>
  )
}
