import { useEffect, useState } from 'react'
import { Banner, Button, PageHeader, StatePanel } from '@operai/ui'
import AccountCard from '../components/AccountCard'
import AccountsDialogsHost from '../components/AccountsDialogsHost'
import BrandsCard from '../components/BrandsCard'
import InstagramButton, { NOT_CONFIGURED_ID } from '../components/InstagramButton'
import { Loading, Saved } from '../components/LoadState'
import TokenBanners from '../components/TokenBanners'
import type { PageDialog } from '../components/AccountsDialogsHost'
import { useLoadedResource } from '../hooks/useLoadedResource'
import { useSocial } from '../hooks/useSocial'
import { clearFlash, peekFlash } from '../lib/flash'
import type { Flash } from '../lib/flash'
import { getBrands } from '../lib/brandsApi'
import { strings } from '../strings'

const t = strings.accounts

/** The confirmation of a connect, from the return page's flash (AC-2.2, design F5): the three wordings of what happened. */
function flashMessage(flash: Flash | null): string | null {
  if (flash === null) return null
  const handle = strings.accounts.handle(flash.username)
  if (flash.outcome === 'connected' && flash.brandKept) return strings.flash.already(handle, flash.brandName)
  if (flash.outcome === 'reconnected') return strings.flash.reconnected(handle)
  return strings.flash.connected(handle, flash.brandName)
}

/**
 * AccountsPage — brands and accounts (design F2 to F6, F8, S1; AC-1.1, AC-1.2, AC-1.5, AC-2.1 to AC-2.4, AC-2.9, AC-2.14, AC-2.15).
 *
 * Everyone with access reads the account cards, the brands, the token facts and the banners; the write controls (New brand, Connect
 * Instagram, Reconnect, Change brand, Disconnect, Rename, Archive) exist only for `/v1/me.manageAccounts`, never from a copy of the
 * grant. One primary action: **New brand** while no active brand exists, then **Connect Instagram**; it sits in the header while
 * accounts exist and in the empty state's panel while none does (so it is never twice on the page).
 *
 * The accounts come from the frame (read once, shared); the brands are this page's own read. Every dialog is mounted BESIDE the
 * page's content, never inside a form (ADR 20261118-a-dialog-that-renders-its-own-form-…), and holds the record's id, not a copy: the
 * version it sends in `If-Match` is the freshest the page has read, so after a 409 reload the next try goes through.
 */
export default function AccountsPage() {
  const { me, accounts, reloadAccounts, reloadMe } = useSocial()
  const brands = useLoadedResource(() => getBrands())
  const [dialog, setDialog] = useState<PageDialog | null>(null)
  const [message, setMessage] = useState<string | null>(() => flashMessage(peekFlash()))
  // The return page's flash is shown once: read without consuming while rendering (strict mode renders twice), cleared on mount.
  useEffect(() => {
    clearFlash()
  }, [])

  // "Your access changed": a page that was a manager's and no longer is (a write answered 403, `/v1/me` read again).
  const [wasManager, setWasManager] = useState(me.manageAccounts)
  const [accessNoteDismissed, setAccessNoteDismissed] = useState(false)
  if (me.manageAccounts && !wasManager) setWasManager(true)
  const accessChanged = wasManager && !me.manageAccounts && !accessNoteDismissed

  const canManage = me.manageAccounts
  const configured = me.instagramConnect.configured
  const brandList = brands.status === 'loaded' ? brands.data : null
  const hasActiveBrand = brandList !== null && brandList.some((brand) => !brand.archived)

  const reload = () => {
    brands.reload()
    reloadAccounts()
  }
  const done = (text: string) => {
    setDialog(null)
    setMessage(text)
    reload()
  }

  const open = (next: PageDialog) => () => setDialog(next)

  // The page's one primary action; null until the brands are known (it depends on them) or for a person who manages nothing.
  const action =
    canManage && brandList !== null ? (
      hasActiveBrand ? (
        <InstagramButton
          label={t.connect}
          variant="primary"
          configured={configured}
          onOpen={open({ kind: 'connect' })}
          testId="social-connect-instagram"
        />
      ) : (
        <Button variant="primary" onClick={open({ kind: 'newBrand' })} data-testid="social-new-brand-primary">
          {strings.brands.new}
        </Button>
      )
    ) : null
  const actionInHeader = accounts.length > 0

  let content
  if (accounts.length === 0 && brands.status === 'loading') {
    content = <Loading label={strings.brands.loading} />
  } else {
    const brandsEmpty = brandList !== null && brandList.length === 0
    content = (
      <div className="flex flex-col gap-4">
        {accounts.length === 0 ? (
          <StatePanel title={t.empty.title} testId="social-accounts-empty" action={action ?? undefined}>
            {!canManage ? t.empty.other : brandsEmpty ? t.empty.noBrand : t.empty.hasBrand}
          </StatePanel>
        ) : (
          accounts.map((account) => (
            <AccountCard
              key={account.id}
              account={account}
              canManage={canManage}
              configured={configured}
              onReconnect={(target) => setDialog({ kind: 'reconnect', accountId: target.id })}
              onChangeBrand={(target) => setDialog({ kind: 'changeBrand', accountId: target.id })}
              onDisconnect={(target) => setDialog({ kind: 'disconnect', accountId: target.id })}
            />
          ))
        )}
        {!(accounts.length === 0 && brandsEmpty) && (
          <BrandsCard
            state={brands}
            canManage={canManage}
            // The card's own New brand is for when the page's primary action is something else: never a second one, in the header or in the empty panel.
            showNew={!(action !== null && !hasActiveBrand)}
            onNew={open({ kind: 'newBrand' })}
            onRename={(brand) => setDialog({ kind: 'renameBrand', brandId: brand.id })}
            onArchive={(brand) => setDialog({ kind: 'archiveBrand', brandId: brand.id })}
            onRetry={brands.reload}
          />
        )}
      </div>
    )
  }

  return (
    <section aria-labelledby="social-accounts-heading" data-testid="social-accounts-page">
      <PageHeader title={t.heading} titleId="social-accounts-heading" actions={actionInHeader ? action : undefined} />
      <div className="flex flex-col gap-3 pb-4">
        {accessChanged && (
          <Banner
            tone="info"
            onDismiss={() => setAccessNoteDismissed(true)}
            dismissLabel={strings.common.dismiss}
            data-testid="social-access-changed"
          >
            {strings.common.accessChanged}
          </Banner>
        )}
        {message !== null && <Saved message={message} onDismiss={() => setMessage(null)} />}
        {canManage && !configured && (
          <Banner tone="info" live="off" dismissible={false} id={NOT_CONFIGURED_ID} data-testid="social-not-configured">
            {t.notConfigured}
          </Banner>
        )}
      </div>
      <TokenBanners
        accounts={accounts}
        canManage={canManage}
        configured={configured}
        onReconnect={(account) => setDialog({ kind: 'reconnect', accountId: account.id })}
      />
      {content}
      {canManage && (
        <AccountsDialogsHost
          dialog={dialog}
          accounts={accounts}
          brands={brandList ?? []}
          onClose={() => setDialog(null)}
          onStale={reload}
          onForbidden={reloadMe}
          onDone={done}
        />
      )}
    </section>
  )
}
