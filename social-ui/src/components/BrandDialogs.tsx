import { useEffect, useRef, useState } from 'react'
import { ConfirmDialog, Field, FormDialog } from '@operai/ui'
import { ApiError } from '../lib/api'
import { archiveBrand, createBrand, renameBrand } from '../lib/brandsApi'
import type { BrandView } from '../lib/types'
import { writeFailure } from '../lib/writeFailure'
import { strings } from '../strings'

const t = strings.brands

/** What every write dialog tells its page: the page's picture is older than the server's, or the person lost the right to write. */
export interface DialogEffects {
  /** Read the list again (a stale `version`, a record gone or archived): the next try uses the fresh one. */
  onStale: () => void
  /** A write answered 403: the frame reads `/v1/me` again, so the controls the person lost leave the page. */
  onForbidden: () => void
}

/** The brand name's limits: trimmed, 1 to 80 characters (plan § API contracts; the server stays the authority). */
const NAME_MAX = 80

/**
 * The one-field form shared by New brand and Rename (design F2): `FormDialog` with a name `Field`. A name the server says is taken
 * (409 `brand_name_taken`, ignoring case and surrounding spaces, AC-1.1) is a FIELD error, the dialog stays open and the typed value
 * stays; every other failure is the dialog's own inline alert. Mounted BESIDE the page's content by its owner, never inside a form.
 */
function BrandNameDialog({
  title,
  submitLabel,
  initialName,
  save,
  onSaved,
  onCancel,
  onStale,
  onForbidden,
  testIdPrefix,
}: DialogEffects & {
  title: string
  submitLabel: string
  initialName: string
  save: (name: string) => Promise<BrandView>
  onSaved: (brand: BrandView) => void
  onCancel: () => void
  testIdPrefix: string
}) {
  const [name, setName] = useState(initialName)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const [focusRequest, setFocusRequest] = useState<object | null>(null)

  // Focus moves in an effect, after the fieldset is enabled again: a field of a busy dialog is disabled and cannot take it.
  useEffect(() => {
    if (focusRequest) inputRef.current?.focus()
  }, [focusRequest])

  const submit = async () => {
    setError(null)
    if (name.trim() === '') {
      setFieldError(t.nameRequired)
      setFocusRequest({})
      return
    }
    setFieldError(null)
    setBusy(true)
    try {
      onSaved(await save(name))
    } catch (failure) {
      setBusy(false)
      if (failure instanceof ApiError && failure.code === 'brand_name_taken') {
        setFieldError(t.nameTaken)
        setFocusRequest({})
        onStale()
        return
      }
      const { message, stale, forbidden } = writeFailure(failure)
      setError(message)
      if (stale) onStale()
      if (forbidden) onForbidden()
    }
  }

  return (
    <FormDialog
      title={title}
      size="sm"
      submitLabel={submitLabel}
      busyLabel={t.saving}
      cancelLabel={strings.common.cancel}
      closeLabel={strings.common.close}
      busy={busy}
      canSubmit={name.trim() !== initialName.trim() || initialName === ''}
      error={error}
      onSubmit={() => void submit()}
      onCancel={onCancel}
      testIdPrefix={testIdPrefix}
    >
      <Field label={t.nameLabel} error={fieldError} errorRole="alert" required>
        {(control) => (
          <input
            {...control}
            ref={inputRef}
            type="text"
            value={name}
            maxLength={NAME_MAX}
            autoComplete="off"
            onChange={(event) => {
              setName(event.target.value)
              setFieldError(null)
            }}
            data-testid={`${testIdPrefix}-name`}
          />
        )}
      </Field>
    </FormDialog>
  )
}

/** New brand (AC-1.1): `POST /v1/brands`. */
export function NewBrandDialog({
  onCreated,
  onCancel,
  ...effects
}: DialogEffects & { onCreated: (brand: BrandView) => void; onCancel: () => void }) {
  return (
    <BrandNameDialog
      {...effects}
      title={t.newTitle}
      submitLabel={t.create}
      initialName=""
      save={createBrand}
      onSaved={onCreated}
      onCancel={onCancel}
      testIdPrefix="social-new-brand"
    />
  )
}

/** Rename (AC-1.2, `If-Match` of the brand's CURRENT version: the page passes the freshest brand it holds, D20). */
export function RenameBrandDialog({
  brand,
  onRenamed,
  onCancel,
  ...effects
}: DialogEffects & { brand: BrandView; onRenamed: (brand: BrandView) => void; onCancel: () => void }) {
  return (
    <BrandNameDialog
      {...effects}
      title={t.renameTitle(brand.name)}
      submitLabel={t.save}
      initialName={brand.name}
      save={(name) => renameBrand(brand.id, brand.version, name)}
      onSaved={onRenamed}
      onCancel={onCancel}
      testIdPrefix="social-rename-brand"
    />
  )
}

/** Archive (AC-1.2): irreversible in v1, so a danger confirmation that says so. */
export function ArchiveBrandDialog({
  brand,
  onArchived,
  onCancel,
  onStale,
  onForbidden,
}: DialogEffects & { brand: BrandView; onArchived: (brand: BrandView) => void; onCancel: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const confirm = async () => {
    setError(null)
    setBusy(true)
    try {
      onArchived(await archiveBrand(brand.id, brand.version))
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
      title={t.archiveTitle(brand.name)}
      confirmLabel={t.archive}
      busyLabel={t.archiving}
      cancelLabel={strings.common.cancel}
      closeLabel={strings.common.close}
      busy={busy}
      error={error}
      onConfirm={() => void confirm()}
      onCancel={onCancel}
      testIdPrefix="social-archive-brand"
    >
      {t.archiveBody}
    </ConfirmDialog>
  )
}
