/**
 * ExpenseLineComposer — the "add a new expense line" form on Screen R2's
 * `draft` variant (T16, specs/20260716-refund-service/tasks.md, AC-1.2; design.md
 * F1 step 3). Collects Date/Expense type/Motivo/Requested amount/Entity, and
 * — only once Expense type is `travel_km` — a required `km` field
 * (AC-1.2: "inapplicable — not shown/not required", not merely disabled).
 *
 * Validation (INC-16, operai-ui/docs/design-system.md § Forms): every field is
 * a `Field` (label, `*` required marker + `aria-required`, its own error under
 * it with `aria-invalid`). Errors show on blur of a touched field and on
 * "Add"; a failed "Add" moves focus to the first invalid field. "Add line" is
 * disabled only while nothing has been typed yet (the date is pre-filled) —
 * never as the only explanation of an error. `POST /requests/:id/lines` has no
 * partial-line endpoint, so an invalid draft is never sent. On success the parent re-fetches/prepends the new line;
 * this component resets its own draft (back to today's date, everything
 * else blank) and stays mounted, open for rapid successive adds (design.md:
 * "the composer resets and stays open").
 *
 * Currency (post-close change, specs/20260716-refund-service): a separately-stored,
 * independently-selectable field, no longer derived from entity — its own
 * `<select>` with the same explicit "Select a currency…" no-default pattern
 * as entity/type (AC-1.2), required for "Add line" to enable. Any
 * entity/currency combination is valid; this component never cross-validates
 * the two.
 *
 * A11y (design.md "## Accessibility"):
 *   - Every field has an explicit `<label htmlFor>` (through `Field`).
 *   - The `km` field, when shown, carries `aria-required="true"` and a
 *     permanent "must be greater than 0" help association via
 *     `aria-describedby` (Field's hint — not just an on-error message).
 *   - The field's appearance/disappearance is announced via a local
 *     `aria-live="polite"` status line (mirrors `RoleEditor.tsx`'s
 *     `rule-composer-status` technique) — a sighted user sees the field
 *     appear, a screen-reader user needs the same information stated.
 *
 * Motivo autocomplete (T12, specs/20260811-motivo-autocomplete/tasks.md): the raw
 * Motivo `<input>` is now rendered by `MotivoSuggestField`, which layers an
 * ARIA combobox over the SAME element — same `id`/`data-testid`
 * `composer-motivo`, same `required`/`disabled`, one JSX node across both
 * expense-type branches so React preserves the DOM node, its focus, its caret
 * and any IME composition when the type changes. It is active only for
 * `travel_km` (`enabled={showKm}`, AC-1.1) and owns its corpus entirely —
 * this component never sees it, and no failure of it can reach the `error`
 * state below (AC-5.2).
 *
 * Picking a suggestion overwrites exactly three draft fields — motivo, km and
 * entity — in ONE `setDraft` (AC-3.1/3.4: an explicit deliberate act, not a
 * fill-the-blanks merge whose result depends on typing order). The DATE is
 * deliberately untouched (AC-3.2 — a new claim is a new date), nothing is
 * saved (AC-3.7), and no amount/currency control exists for this type to fill
 * (AC-3.3, specs/20260720-mileage-rate). `MileageAmountField` is already a pure function of
 * `(entity, date, km)`, so it re-derives the amount on its own with NO new
 * wiring (AC-3.5). A successful add bumps `corpusEpoch`, so the trip just
 * claimed becomes suggestible on the next threshold crossing (plan D6).
 *
 * Split-receipt hint (specs/20261119-accounting T68, SO-15, AC-3.12; T83 SG-1): shown
 * for a line whose entity is WellD CH only (never WellD Italia, never `travel_km`
 * where Amount is replaced by the computed mileage). The hint depends on the Entity,
 * which comes AFTER Amount, so a hint under Amount would be met only on a return trip.
 * It is therefore ONE sentence below the grid (after the Entity in the DOM, never
 * reflowing the row of fields), inside a polite live region that is always mounted
 * (so its appearance is announced when the Entity is chosen), and it describes BOTH
 * the Entity select and the Amount input through `aria-describedby`. It is plain
 * guidance and validates nothing.
 *
 * Receipts (2026-12-15): files chosen here stay in the browser until "Add" succeeds, then the parent uploads each
 * one onto the new line (the upload needs the line's id). Each file is checked as `AttachmentList` checks it
 * (`validateFileForUpload`); a refused file is listed with its reason and never sent. A failed add keeps the
 * files; a successful one clears them with the rest of the draft.
 *
 * `ExpenseLineRow` has no autocomplete: AC-1.8 (no autocomplete on the in-place line
 * editor) is satisfied structurally, by absence. It does show this hint, by the same
 * rules (T83 SG-2).
 */

import { useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { AddressAutocomplete, Button, DateInput, Field, Icon, MoneyInput, VisuallyHidden } from '@operai/ui'
import { strings } from '../strings'
import { EXPENSE_TYPES, expenseTypeLabel, requiresKm } from '../lib/expenseTypes'
import type { ExpenseType } from '../lib/expenseTypes'
import type { Entity } from './EntityBadge'
import type { Currency } from '../lib/money'
import type { LinePayload } from '../lib/requestsApi'
import { ApiError } from '../lib/refundApi'
import { validateFileForUpload } from '../lib/attachmentsApi'
import { newLocalId } from '../lib/localId'
import type { LineDraftValue } from '../lib/lineDraft'
import { emptyLineDraft, isLineDraftBlank, lineDraftToPayload } from '../lib/lineDraft'
import { useLineDraftValidation } from '../lib/useLineDraftValidation'
import MileageAmountField from './MileageAmountField'
import { createTripSuggester } from '../lib/places'
import { SplitReceiptHint } from './ExpenseLineComposerHint'
import { COMPOSER_SPLIT_HINT_ID, withSplitHint } from './ExpenseLineComposerHintIds'
import MotivoSuggestField from './MotivoSuggestField'
import type { TripSuggestion } from '../lib/suggestionsApi'

export type ExpenseLineComposerProps = {
  /**
   * Performs `POST /requests/:id/lines`, then uploads `receipts` onto the new line. Rejects (ApiError) when the line
   * is not added — the composer stays open with the entered draft and its files intact. A receipt that fails to
   * upload after the line was added is the parent's to report: the line exists, so the add resolves.
   */
  onAdd: (payload: LinePayload, receipts: File[]) => Promise<void>
}

const ENTITY_OPTIONS: Entity[] = ['welld_it', 'welld_ch']
const CURRENCY_OPTIONS: Currency[] = ['EUR', 'CHF', 'USD', 'GBP']

/** A file chosen with the line: kept for the upload, or refused by the client-side check with its reason. */
type Receipt = { localId: string; file: File } | { localId: string; fileName: string; reason: string }

export default function ExpenseLineComposer({ onAdd }: ExpenseLineComposerProps) {
  const t = strings.pages.requestDetail.composer
  const badgeStrings = strings.badges.entity
  const currencyStrings = strings.badges.currency

  const [draft, setDraft] = useState<LineDraftValue>(emptyLineDraft())
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [kmStatus, setKmStatus] = useState('')
  /** Bumped after a successful add so `MotivoSuggestField` re-fetches its corpus and the trip just claimed is immediately suggestible (plan D6, AC-2.6). */
  const [corpusEpoch, setCorpusEpoch] = useState(0)
  const [receipts, setReceipts] = useState<Receipt[]>([])
  const [receiptsStatus, setReceiptsStatus] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const validation = useLineDraftValidation(draft, formRef)

  const handleTypeChange = (value: string) => {
    const nextType = value as ExpenseType | ''
    const wasKm = draft.type !== '' && requiresKm(draft.type)
    const willBeKm = nextType !== '' && requiresKm(nextType)

    setDraft((prev) => ({
      ...prev,
      type: nextType,
      km: willBeKm ? prev.km : '',
      roundTrip: willBeKm && prev.roundTrip,
      fromAddress: willBeKm ? prev.fromAddress : '',
      toAddress: willBeKm ? prev.toAddress : '',
    }))

    if (willBeKm && !wasKm) {
      setKmStatus(t.kmFieldAdded)
    } else if (!willBeKm && wasKm) {
      setKmStatus(t.kmFieldRemoved)
    }
  }

  /**
   * AC-3.1/AC-3.4: motivo + km + entity are OVERWRITTEN together, in one
   * `setDraft`, so the three controls change in a single React commit rather
   * than one at a time. Date, amount and currency are never written (AC-3.2,
   * AC-3.3), and nothing is saved (AC-3.7) — `onAdd` is not called here and no
   * request is issued.
   *
   * The announcement reuses the EXISTING `composer-km-status` polite region
   * rather than adding a second live region to the same form: for a non-visual
   * user, the list closing, the atomic commit and the amount re-deriving are
   * all silent, so this sentence is the only cue that three fields changed
   * (AC-5.6). No collision is possible — a pick never changes the expense
   * type, so it can never race the km-field-added/removed message.
   */
  const handlePickSuggestion = (suggestion: TripSuggestion) => {
    setDraft((prev) => ({
      ...prev,
      motivo: suggestion.motivo,
      km: String(suggestion.km),
      entity: suggestion.entity,
    }))
    setKmStatus(t.suggestionApplied(suggestion.motivo, suggestion.km, badgeStrings[suggestion.entity]))
  }

  const handleFilesChosen = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    e.target.value = '' // the same file may be chosen again after it was removed
    if (files.length === 0) return
    const attachmentStrings = strings.components.attachmentList
    const chosen: Receipt[] = files.map((file) => {
      const rejection = validateFileForUpload(file)
      return rejection
        ? {
            localId: newLocalId(),
            fileName: file.name,
            reason: rejection === 'tooLarge' ? attachmentStrings.rejectedTooLarge : attachmentStrings.rejectedType,
          }
        : { localId: newLocalId(), file }
    })
    setReceipts((prev) => [...prev, ...chosen])
    const added = chosen.filter((receipt) => 'file' in receipt)
    if (added.length > 0) setReceiptsStatus(t.receiptsAdded(added.map((receipt) => receipt.file.name)))
  }

  const dropReceipt = (receipt: Receipt) => {
    setReceipts((prev) => prev.filter((item) => item.localId !== receipt.localId))
    if ('file' in receipt) setReceiptsStatus(t.receiptsRemoved(receipt.file.name))
  }

  // INC-16: "Add" is disabled only while nothing has been typed yet; an
  // incomplete draft is explained by per-field errors on submit, never by a
  // silently disabled button.
  const canAdd = !isLineDraftBlank(draft) && !submitting

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canAdd) return
    if (!validation.validate({ focus: true })) return
    setSubmitting(true)
    setError(null)
    try {
      await onAdd(
        lineDraftToPayload(draft),
        receipts.flatMap((receipt) => ('file' in receipt ? [receipt.file] : [])),
      )
      setDraft(emptyLineDraft())
      setReceipts([])
      setReceiptsStatus('')
      validation.reset()
      setKmStatus('')
      setCorpusEpoch((epoch) => epoch + 1)
    } catch (err) {
      setError(err instanceof ApiError ? (err.detail ?? err.title) : t.genericError)
    } finally {
      setSubmitting(false)
    }
  }

  const showKm = draft.type !== '' && requiresKm(draft.type)
  const motivoError = validation.errorFor('motivo')
  // SG-1: the split-receipt hint applies to a WellD CH line with an Amount (never mileage).
  const showSplitHint = draft.entity === 'welld_ch' && !showKm

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(e) => void handleSubmit(e)}
      data-testid="expense-line-composer"
      className="card"
    >
      <h3 className="card-title">{t.heading}</h3>

      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        <Field label={t.dateLabel} error={validation.errorFor('date')} required>
          {(control) => (
            <DateInput
              {...control}
              value={draft.date}
              disabled={submitting}
              onChange={(e) => setDraft((prev) => ({ ...prev, date: e.target.value }))}
              onBlur={validation.touch('date')}
              data-testid="composer-date"
            />
          )}
        </Field>

        <Field label={t.typeLabel} error={validation.errorFor('type')} required>
          {(control) => (
            <select
              {...control}
              value={draft.type}
              disabled={submitting}
              onChange={(e) => handleTypeChange(e.target.value)}
              onBlur={validation.touch('type')}
              data-testid="composer-type"
            >
              <option value="">{t.typePlaceholder}</option>
              {EXPENSE_TYPES.map((option) => (
                <option key={option.id} value={option.id}>
                  {expenseTypeLabel(option.id)}
                </option>
              ))}
            </select>
          )}
        </Field>

        {/*
          Field's own markup, written out (not `<Field>`): the combobox keeps
          its fixed id `composer-motivo`, which it also uses as its test id and
          as the prefix of its listbox/option/live-region ids — `Field` would
          replace it with a generated one. Same classes, same wiring: label →
          control, required marker + aria-required, error → aria-invalid +
          aria-describedby.

          ONE JSX node across both expense-type branches (never a
          `showKm ? <MotivoSuggestField/> : <input/>` fork), so React
          reconciles the same DOM element and the employee's focus, caret and
          IME composition survive an expense-type change. `enabled` alone
          switches the combobox behaviour on and off (AC-1.1).
        */}
        <div className="field">
          <label htmlFor="composer-motivo" className="field-label">
            {t.motivoLabel}
            <span aria-hidden="true" className="field-required">
              *
            </span>
          </label>
          <MotivoSuggestField
            id="composer-motivo"
            value={draft.motivo}
            onChange={(motivo) => setDraft((prev) => ({ ...prev, motivo }))}
            onPick={handlePickSuggestion}
            enabled={showKm}
            disabled={submitting}
            required
            corpusEpoch={corpusEpoch}
            invalid={motivoError !== undefined}
            describedBy={motivoError ? 'composer-motivo-error' : undefined}
            onFieldBlur={validation.touch('motivo')}
          />
          {motivoError && (
            <p id="composer-motivo-error" className="field-error">
              {motivoError}
            </p>
          )}
        </div>

        {/* specs/20260720-mileage-rate AC-1.1: for travel_km, Amount is replaced by the
            read-only computed breakdown (MileageAmountField, in the trip block below) — not merely disabled. */}
        {!showKm && (
          <Field label={t.amountLabel} error={validation.errorFor('amount')} required>
            {(control) => (
              <MoneyInput
                {...withSplitHint(control, COMPOSER_SPLIT_HINT_ID, showSplitHint)}
                value={draft.amount}
                disabled={submitting}
                onChange={(e) => setDraft((prev) => ({ ...prev, amount: e.target.value }))}
                onBlur={validation.touch('amount')}
                data-testid="composer-amount"
              />
            )}
          </Field>
        )}

        <Field label={t.entityLabel} error={validation.errorFor('entity')} required>
          {(control) => (
            <select
              {...withSplitHint(control, COMPOSER_SPLIT_HINT_ID, showSplitHint)}
              value={draft.entity}
              disabled={submitting}
              onChange={(e) => setDraft((prev) => ({ ...prev, entity: e.target.value as Entity | '' }))}
              onBlur={validation.touch('entity')}
              data-testid="composer-entity"
            >
              <option value="">{t.entityPlaceholder}</option>
              {ENTITY_OPTIONS.map((entity) => (
                <option key={entity} value={entity}>
                  {badgeStrings[entity]}
                </option>
              ))}
            </select>
          )}
        </Field>

        {/* specs/20260720-mileage-rate AC-1.6: for travel_km, currency is entity-designated,
            never independently selectable — the select is absent, not disabled. */}
        {!showKm && (
          <Field label={t.currencyLabel} error={validation.errorFor('currency')} required>
            {(control) => (
              <select
                {...control}
                value={draft.currency}
                disabled={submitting}
                onChange={(e) => setDraft((prev) => ({ ...prev, currency: e.target.value as Currency | '' }))}
                onBlur={validation.touch('currency')}
                data-testid="composer-currency"
              >
                <option value="">{t.currencyPlaceholder}</option>
                {CURRENCY_OPTIONS.map((currency) => (
                  <option key={currency} value={currency}>
                    {currencyStrings[currency]}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
      </div>

      {/* The trip of a mileage line, in its own block: where it starts and ends, then the distance with its computed
          amount (specs/20260720-mileage-rate AC-1.1: the amount is read-only), then whether it is a round trip. */}
      {showKm && (
        <div className="mt-3 flex flex-col gap-3" data-testid="composer-trip">
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
            <Field label={t.fromLabel} error={validation.errorFor('fromAddress')} required>
              {(control) => (
                <AddressAutocomplete
                  id={control.id}
                  value={draft.fromAddress}
                  onValueChange={(value) => setDraft((prev) => ({ ...prev, fromAddress: value }))}
                  onPick={(suggestion) =>
                    setDraft((prev) => ({ ...prev, fromAddress: suggestion.text || suggestion.mainText }))
                  }
                  texts={t.addressSuggest}
                  placeholder={t.addressPlaceholder}
                  places="any"
                  createSuggester={createTripSuggester}
                  disabled={submitting}
                  ariaInvalid={control['aria-invalid']}
                  ariaDescribedBy={control['aria-describedby']}
                  ariaRequired={control['aria-required']}
                  onBlur={validation.touch('fromAddress')}
                  testId={'composer-from'}
                />
              )}
            </Field>
            <Field label={t.toLabel} error={validation.errorFor('toAddress')} required>
              {(control) => (
                <AddressAutocomplete
                  id={control.id}
                  value={draft.toAddress}
                  onValueChange={(value) => setDraft((prev) => ({ ...prev, toAddress: value }))}
                  onPick={(suggestion) =>
                    setDraft((prev) => ({ ...prev, toAddress: suggestion.text || suggestion.mainText }))
                  }
                  texts={t.addressSuggest}
                  placeholder={t.addressPlaceholder}
                  places="any"
                  createSuggester={createTripSuggester}
                  disabled={submitting}
                  ariaInvalid={control['aria-invalid']}
                  ariaDescribedBy={control['aria-describedby']}
                  ariaRequired={control['aria-required']}
                  onBlur={validation.touch('toAddress')}
                  testId={'composer-to'}
                />
              )}
            </Field>
          </div>
          <div
            className="grid items-start gap-3"
            style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}
          >
            {/* A distance is a quantity, not money: it stays `type="number"` (INC-17). */}
            <Field label={t.kmLabel} hint={t.kmHelp} error={validation.errorFor('km')} required>
              {(control) => (
                <input
                  {...control}
                  type="number"
                  min="1"
                  step="1"
                  className="input-figure"
                  value={draft.km}
                  disabled={submitting}
                  onChange={(e) => setDraft((prev) => ({ ...prev, km: e.target.value }))}
                  onBlur={validation.touch('km')}
                  data-testid="composer-km"
                />
              )}
            </Field>
            <div className="flex flex-col gap-1">
              <MileageAmountField entity={draft.entity} date={draft.date} km={draft.km} />
            </div>
          </div>
          {/* Informative: the km typed are the whole trip, never doubled. */}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.roundTrip}
              disabled={submitting}
              onChange={(e) => setDraft((prev) => ({ ...prev, roundTrip: e.target.checked }))}
              data-testid="composer-round-trip"
            />
            {t.roundTripLabel}
          </label>
        </div>
      )}

      {/* SG-1: below the grid, after the Entity; the region stays mounted so the hint is announced as it appears. */}
      <SplitReceiptHint id={COMPOSER_SPLIT_HINT_ID} shown={showSplitHint} text={t.splitReceiptHint} />

      {/* Receipts: chosen now, uploaded onto the line once it is added. */}
      <div className="field mt-3" data-testid="composer-receipts">
        <span className="field-label" id="composer-receipts-label">
          {t.receiptsLabel}
        </span>
        <p className="field-hint" id="composer-receipts-hint">
          {t.receiptsHint}
        </p>
        {receipts.length > 0 && (
          <ul className="flex flex-col gap-1.5" aria-labelledby="composer-receipts-label">
            {receipts.map((receipt) =>
              'file' in receipt ? (
                <li key={receipt.localId} className="flex items-center gap-2 text-sm" data-testid="composer-receipt">
                  <Icon name="paperclip" />
                  <span className="text-text">{receipt.file.name}</span>
                  <Button
                    variant="ghost"
                    iconOnly
                    disabled={submitting}
                    onClick={() => dropReceipt(receipt)}
                    aria-label={t.receiptsRemove(receipt.file.name)}
                    data-testid="composer-receipt-remove"
                  >
                    <Icon name="close" />
                  </Button>
                </li>
              ) : (
                <li key={receipt.localId} className="flex items-center gap-2 text-xs" data-testid="composer-receipt-rejected">
                  <span className="text-text">{receipt.fileName}</span>
                  <span className="text-red-text" role="alert">
                    {receipt.reason}
                  </span>
                  <Button
                    variant="ghost"
                    iconOnly
                    onClick={() => dropReceipt(receipt)}
                    aria-label={t.receiptsDismiss(receipt.fileName)}
                    data-testid="composer-receipt-dismiss"
                  >
                    <Icon name="close" />
                  </Button>
                </li>
              ),
            )}
          </ul>
        )}
        <div>
          <Button
            variant="secondary"
            size="sm"
            disabled={submitting}
            onClick={() => fileInputRef.current?.click()}
            aria-describedby="composer-receipts-hint"
            data-testid="composer-receipts-attach"
          >
            {t.receiptsAttach}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            onChange={handleFilesChosen}
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
            data-testid="composer-receipts-input"
          />
        </div>
        <VisuallyHidden live data-testid="composer-receipts-status">
          {receiptsStatus}
        </VisuallyHidden>
      </div>

      {/* AC-1.2 a11y hotspot: announces the km field's appearance/disappearance */}
      <p aria-live="polite" data-testid="composer-km-status" className="sr-only">
        {kmStatus}
      </p>

      {error && (
        <p role="alert" data-testid="composer-error" className="form-error">
          {error}
        </p>
      )}

      <div>
        <Button
          type="submit"
          variant="secondary"
          disabled={!canAdd}
          busy={submitting}
          data-testid="composer-add-button"
        >
          {submitting ? t.addingLabel : t.addButton}
        </Button>
      </div>
    </form>
  )
}
