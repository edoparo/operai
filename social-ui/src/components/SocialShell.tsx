import { useMemo } from 'react'
import type { ReactNode } from 'react'
import { Link, Outlet } from '@tanstack/react-router'
import { TabNav, ToolLayout, tabLinkClassName } from '@operai/ui'
import { SocialContext } from '../hooks/useSocial'
import type { SocialContextValue } from '../hooks/useSocial'
import { useLoadedResource } from '../hooks/useLoadedResource'
import { getAccounts } from '../lib/accountsApi'
import { getMe } from '../lib/meApi'
import { strings } from '../strings'
import { LoadFailure, Loading, PermissionDenied } from './LoadState'

/**
 * SocialShell — social-ui's root layout (specs/20261222-postforge, design S0, F1): the tool title (h1), the `TabNav` of its two
 * pages, and the routed page. No suite chrome and no auth guard: the shell owns both and mounts this remote only for
 * `apps ∋ social` (AC-8.3); inside the remote nothing re-checks that grant, and social-api enforces every route anyway
 * (AC-8.9: live on every request, 503 when `auth` cannot say, never an allow).
 *
 * It reads `GET /v1/me` and `GET /v1/accounts` once and hands both to the pages through `SocialContext` (`useSocial`).
 * Exactly one state at a time, the title on screen in every one:
 *
 *   loading        a polite line + skeleton rows in the page area (the nav is already there)
 *   403            `PermissionDenied` (alert, focus, no retry); the nav is left out: no page of it can open
 *   503            the "authorization service unavailable" warning banner with Retry
 *   other failure  a warning banner with the sentence of the Problem code (never its detail) and Retry
 *   loaded         the page
 *
 * Retry reads both again. An accounts re-read after a write (`reloadAccounts`) keeps the loaded list on screen until the new
 * answer arrives; if that answer is a 403 or a failure the ladder replaces the page, as for the first read.
 */
export default function SocialShell() {
  const me = useLoadedResource(() => getMe())
  const accounts = useLoadedResource(() => getAccounts())

  const { reload: reloadMe } = me
  const { reload: reloadAccounts } = accounts

  const meData = me.status === 'loaded' ? me.data : null
  const accountsData = accounts.status === 'loaded' ? accounts.data : null
  const value = useMemo<SocialContextValue | null>(
    () =>
      meData !== null && accountsData !== null
        ? { me: meData, accounts: accountsData, reloadAccounts, reloadMe }
        : null,
    [meData, accountsData, reloadAccounts, reloadMe],
  )

  const denied = me.status === 'forbidden' || accounts.status === 'forbidden'

  let content: ReactNode
  if (denied) content = <PermissionDenied />
  else if (me.status === 'error' || accounts.status === 'error') {
    const error = me.status === 'error' ? me.error : accounts.status === 'error' ? accounts.error : null
    content = (
      <LoadFailure
        error={error}
        onRetry={() => {
          reloadMe()
          reloadAccounts()
        }}
      />
    )
  } else if (value === null) content = <Loading label={strings.nav.loading} />
  else
    content = (
      <SocialContext.Provider value={value}>
        <Outlet />
      </SocialContext.Provider>
    )

  return (
    <ToolLayout
      title={strings.appTitle}
      width="wide"
      testId="social-shell"
      nav={
        denied ? undefined : (
          <TabNav label={strings.nav.landmark} wrap>
            <Link to="/metrics" activeOptions={{ includeSearch: false }} className={tabLinkClassName}>
              {strings.nav.metrics}
            </Link>
            <Link to="/accounts" activeOptions={{ includeSearch: false }} className={tabLinkClassName}>
              {strings.nav.accounts}
            </Link>
          </TabNav>
        )
      }
    >
      {content}
    </ToolLayout>
  )
}
