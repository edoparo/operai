import type { AccountView, BrandView } from '../lib/types'
import { strings } from '../strings'
import { ChangeBrandDialog, DisconnectDialog } from './AccountDialogs'
import { ArchiveBrandDialog, NewBrandDialog, RenameBrandDialog } from './BrandDialogs'
import { ConnectInstagramDialog, ReconnectDialog } from './ConnectDialogs'

/** The dialog the Accounts page has open. A record is held by its id, never copied: the page's freshest read is looked up on render. */
export type PageDialog =
  | { kind: 'newBrand' }
  | { kind: 'renameBrand'; brandId: string }
  | { kind: 'archiveBrand'; brandId: string }
  | { kind: 'connect' }
  | { kind: 'reconnect'; accountId: string }
  | { kind: 'disconnect'; accountId: string }
  | { kind: 'changeBrand'; accountId: string }

/**
 * AccountsDialogsHost — mounts the page's one open dialog BESIDE its content (never inside a form, ADR
 * 20261118-a-dialog-that-renders-its-own-form-…). The record a dialog is about is looked up by id in the lists the page holds NOW, so
 * a dialog's `If-Match` uses the current `version` after a 409 reload; one whose record is gone renders nothing. A finished write
 * hands the page its confirmation sentence (`onDone`), which closes the dialog, shows the sentence and reads the lists again.
 */
export default function AccountsDialogsHost({
  dialog,
  accounts,
  brands,
  onClose,
  onStale,
  onForbidden,
  onDone,
}: {
  dialog: PageDialog | null
  accounts: readonly AccountView[]
  brands: readonly BrandView[]
  onClose: () => void
  onStale: () => void
  onForbidden: () => void
  onDone: (message: string) => void
}) {
  if (dialog === null) return null
  const effects = { onStale, onForbidden }
  const account = 'accountId' in dialog ? accounts.find((candidate) => candidate.id === dialog.accountId) : undefined
  const brand = 'brandId' in dialog ? brands.find((candidate) => candidate.id === dialog.brandId) : undefined

  switch (dialog.kind) {
    case 'newBrand':
      return (
        <NewBrandDialog
          {...effects}
          onCreated={(created) => onDone(strings.brands.created(created.name))}
          onCancel={onClose}
        />
      )
    case 'renameBrand':
      return brand ? (
        <RenameBrandDialog
          {...effects}
          brand={brand}
          onRenamed={(renamed) => onDone(strings.brands.renamed(renamed.name))}
          onCancel={onClose}
        />
      ) : null
    case 'archiveBrand':
      return brand ? (
        <ArchiveBrandDialog
          {...effects}
          brand={brand}
          onArchived={(archived) => onDone(strings.brands.archivedDone(archived.name))}
          onCancel={onClose}
        />
      ) : null
    case 'connect':
      return <ConnectInstagramDialog {...effects} brands={brands} onCancel={onClose} />
    case 'reconnect':
      return account ? <ReconnectDialog {...effects} account={account} onCancel={onClose} /> : null
    case 'disconnect':
      return account ? (
        <DisconnectDialog
          {...effects}
          account={account}
          onDisconnected={(done) => onDone(strings.flash.disconnected(strings.accounts.handle(done.username)))}
          onCancel={onClose}
        />
      ) : null
    case 'changeBrand':
      return account ? (
        <ChangeBrandDialog
          {...effects}
          account={account}
          brands={brands}
          onChanged={(changed, brandName) =>
            onDone(strings.flash.brandChanged(strings.accounts.handle(changed.username), brandName))
          }
          onCancel={onClose}
        />
      ) : null
  }
}
