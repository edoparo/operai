import { useState } from 'react'
import { ConfirmDialog, Field, FormDialog } from '@operai/ui'
import { changeAccountBrand, disconnectAccount } from '../lib/accountsApi'
import type { AccountView, BrandView } from '../lib/types'
import { writeFailure } from '../lib/writeFailure'
import { strings } from '../strings'
import type { DialogEffects } from './BrandDialogs'
import { accountLabel } from '../lib/accountLabel'

/**
 * DisconnectDialog — disconnect an account on purpose (design F5; AC-2.15): a danger confirmation that says what happens (syncing
 * stops, the stored access is erased, the history stays, reconnecting is possible) and that Instagram keeps the access valid until
 * it expires, because Instagram Login offers no revoke. `If-Match` is the account's CURRENT version (the page passes the freshest
 * account it holds), so after a 409 reload the next try goes through.
 */
export function DisconnectDialog({
  account,
  onDisconnected,
  onCancel,
  onStale,
  onForbidden,
}: DialogEffects & { account: AccountView; onDisconnected: (account: AccountView) => void; onCancel: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const confirm = async () => {
    setError(null)
    setBusy(true)
    try {
      await disconnectAccount(account.id, account.version)
      onDisconnected(account)
    } catch (failure) {
      setBusy(false)
      const { message, stale, forbidden } = writeFailure(failure)
      setError(message)
      if (stale) onStale()
      if (forbidden) onForbidden()
    }
  }

  return (
    <ConfirmDialog
      title={strings.disconnect.title(accountLabel(account))}
      confirmLabel={strings.disconnect.confirm}
      busyLabel={strings.disconnect.busy}
      cancelLabel={strings.common.cancel}
      closeLabel={strings.common.close}
      busy={busy}
      error={error}
      onConfirm={() => void confirm()}
      onCancel={onCancel}
      testIdPrefix="social-disconnect"
    >
      {strings.disconnect.body}
    </ConfirmDialog>
  )
}

/**
 * ChangeBrandDialog — move an account to another brand (design F6; AC-1.5): the non-archived brands, plus the account's current
 * brand first and marked "(archived)" when it is archived (so the select shows where the account is now). **Save** stays disabled
 * until the choice differs from the current brand. 422 `brand_archived` / `brand_not_found` are shown inline and the brands are
 * read again (`onStale`).
 */
export function ChangeBrandDialog({
  account,
  brands,
  onChanged,
  onCancel,
  onStale,
  onForbidden,
}: DialogEffects & {
  account: AccountView
  brands: readonly BrandView[]
  onChanged: (account: AccountView, brandName: string) => void
  onCancel: () => void
}) {
  const [chosen, setChosen] = useState(account.brand.id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const current = brands.find((brand) => brand.id === account.brand.id)
  const options: { id: string; label: string }[] = []
  if (account.brand.archived || current?.archived) {
    options.push({ id: account.brand.id, label: strings.changeBrand.archivedOption(account.brand.name) })
  }
  for (const brand of brands) {
    if (!brand.archived) options.push({ id: brand.id, label: brand.name })
  }
  // The chosen brand can vanish from the options after a reload behind the dialog (archived by someone else).
  const value = options.some((option) => option.id === chosen) ? chosen : account.brand.id

  const save = async () => {
    setError(null)
    setBusy(true)
    try {
      await changeAccountBrand(account.id, account.version, value)
      onChanged(account, brands.find((candidate) => candidate.id === value)?.name ?? account.brand.name)
    } catch (failure) {
      setBusy(false)
      const { message, stale, forbidden } = writeFailure(failure)
      setError(message)
      if (stale) onStale()
      if (forbidden) onForbidden()
    }
  }

  return (
    <FormDialog
      title={strings.changeBrand.title(accountLabel(account))}
      size="sm"
      submitLabel={strings.changeBrand.save}
      busyLabel={strings.changeBrand.saving}
      cancelLabel={strings.common.cancel}
      closeLabel={strings.common.close}
      busy={busy}
      canSubmit={value !== account.brand.id}
      error={error}
      onSubmit={() => void save()}
      onCancel={onCancel}
      testIdPrefix="social-change-brand"
    >
      <Field label={strings.connect.brand} required>
        {(control) => (
          <select
            {...control}
            value={value}
            onChange={(event) => setChosen(event.target.value)}
            data-testid="social-change-brand-select"
          >
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        )}
      </Field>
    </FormDialog>
  )
}
