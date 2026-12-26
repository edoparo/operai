import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ConfirmDialog, Field, FormDialog, NoticeDialog } from '@operai/ui'
import { useConnectStart } from '../hooks/useConnectStart'
import type { AccountView, BrandView } from '../lib/types'
import { strings } from '../strings'
import type { DialogEffects } from './BrandDialogs'
import { accountLabel } from '../lib/accountLabel'

const t = strings.connect

/**
 * ConnectInstagramDialog — start connecting an Instagram account (design F3; AC-2.1, AC-1.2): the brand to put it under (a
 * non-archived brand only: an archived one is never offered), what will happen and which two permissions are asked, the tester
 * sentence up front (AC-2.6), then **Continue to Instagram**, which asks the server for the authorization URL and navigates the
 * browser there. With no non-archived brand there is nothing to choose: a short sentence and a link to Accounts (F3b). The first
 * brand is preselected, in the server's order. Mounted beside the page's content, never inside a form.
 */
export function ConnectInstagramDialog({
  brands,
  onCancel,
  onStale,
  onForbidden,
}: DialogEffects & { brands: readonly BrandView[]; onCancel: () => void }) {
  const offered = brands.filter((brand) => !brand.archived)
  const [chosen, setChosen] = useState<string>(offered[0]?.id ?? '')
  const { busy, error, start } = useConnectStart({ onStale, onForbidden })
  // A reload behind the dialog can take the chosen brand away (archived by someone else): fall back to the first one offered.
  const brandId = offered.some((brand) => brand.id === chosen) ? chosen : (offered[0]?.id ?? '')

  if (offered.length === 0) {
    return (
      <NoticeDialog
        title={t.title}
        acknowledgeLabel={t.understood}
        onAcknowledge={onCancel}
        testIdPrefix="social-connect-nobrand"
      >
        <p>{t.noBrand}</p>
        <p>
          <Link to="/accounts" className="link" onClick={onCancel}>
            {t.noBrandLink}
          </Link>
        </p>
      </NoticeDialog>
    )
  }

  return (
    <FormDialog
      title={t.title}
      description={t.body}
      size="md"
      submitLabel={t.submit}
      busyLabel={t.busy}
      cancelLabel={strings.common.cancel}
      closeLabel={strings.common.close}
      busy={busy}
      canSubmit={brandId !== ''}
      error={error}
      onSubmit={() => void start({ brandId })}
      onCancel={onCancel}
      testIdPrefix="social-connect"
    >
      <Field label={t.brand} required>
        {(control) => (
          <select
            {...control}
            value={brandId}
            onChange={(event) => setChosen(event.target.value)}
            data-testid="social-connect-brand"
          >
            {offered.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
              </option>
            ))}
          </select>
        )}
      </Field>
    </FormDialog>
  )
}

/**
 * ReconnectDialog — renew or restore one account's access (design F5; AC-2.3, AC-2.4): says which Instagram account to sign in as
 * (any other is refused by the server, AC-2.4), then sends the browser to Instagram. A positive, consequential act: `primary`.
 */
export function ReconnectDialog({
  account,
  onCancel,
  onStale,
  onForbidden,
}: DialogEffects & { account: AccountView; onCancel: () => void }) {
  const { busy, error, start } = useConnectStart({ onStale, onForbidden })
  return (
    <ConfirmDialog
      title={strings.reconnect.title(accountLabel(account))}
      tone="primary"
      confirmLabel={strings.reconnect.confirm}
      busyLabel={t.busy}
      cancelLabel={strings.common.cancel}
      closeLabel={strings.common.close}
      busy={busy}
      error={error}
      onConfirm={() => void start({ accountId: account.id })}
      onCancel={onCancel}
      testIdPrefix="social-reconnect"
    >
      {strings.reconnect.body(strings.accounts.handle(account.username))}
    </ConfirmDialog>
  )
}
