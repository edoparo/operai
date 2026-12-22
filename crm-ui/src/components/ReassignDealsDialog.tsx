import { useCallback, useState } from 'react'
import { FormDialog } from '@operai/ui'
import { listDeals, reassignDeals } from '../lib/crmApi'
import { errorMessage } from '../lib/errors'
import { useResource } from '../hooks/useResource'
import { strings } from '../strings'
import PersonPicker from './PersonPicker'
import type { PersonChoice } from './PersonPicker'

/**
 * ReassignDealsDialog — give every deal of one owner to another at once (2026-12-22), typically the deals of a
 * salesperson who left. crm-api moves the deals of the entities the caller manages and counts the others; the page
 * shows the outcome and switches its owner filter to the new owner.
 */
export default function ReassignDealsDialog({
  from,
  onCancel,
  onDone,
}: {
  /** The current owner: an id and how it reads ("Deleted user" for an account that is gone). */
  from: { id: string; label: string }
  onCancel: () => void
  onDone: (result: { reassigned: number; outOfScope: number }, to: PersonChoice) => void
}) {
  const t = strings.deals.pipeline.reassign
  const [to, setTo] = useState<PersonChoice | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // How many deals are at stake, every stage; the count is a hint only, so a failure just leaves it out.
  const loadCount = useCallback(
    (signal: AbortSignal) => listDeals({ ownerId: from.id, pageSize: 1 }, { signal }),
    [from.id],
  )
  const count = useResource(loadCount, { cacheKey: `deal-count:${from.id}` })

  const submit = () => {
    if (to === null) return
    setBusy(true)
    setError(null)
    reassignDeals(from.id, to.id).then(
      (result) => onDone(result, to),
      (failure: unknown) => {
        setBusy(false)
        setError(errorMessage(failure))
      },
    )
  }

  return (
    <FormDialog
      title={t.title(from.label)}
      description={t.description}
      submitLabel={t.submit}
      busyLabel={t.busy}
      cancelLabel={strings.common.cancel}
      closeLabel={strings.common.close}
      busy={busy}
      canSubmit={to !== null}
      error={error}
      onSubmit={submit}
      onCancel={onCancel}
      testIdPrefix="crm-reassign-dialog"
    >
      {count.status === 'ready' && (
        <p className="text-soft" data-testid="crm-reassign-dialog-count">
          {t.count(count.data!.total)}
        </p>
      )}
      <PersonPicker
        appId="crm"
        label={t.to}
        value={to}
        onChange={setTo}
        exclude={[from.id]}
        required
        testId="crm-reassign-dialog-to"
      />
    </FormDialog>
  )
}
