import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button, ConfirmDialog, Field, FormDialog } from '@operai/ui'
import { ApiError } from '../lib/api'
import { addGuest, commonRefusal, deskRefusalOf, removeGuest } from '../lib/deskApi'
import type { DeskEntry, DeskView } from '../lib/deskApi'
import { errorMessage } from '../lib/errors'
import { strings } from '../strings'

/** Up to this many entries show at once; the rest are behind Show all (design § Desk card, the AttachedTeams pattern). */
const ENTRIES_SHOWN = 10
/** The longest name the server takes (design S5). */
const NAME_MAX = 120

/** An entry is shown by its name, else its email address (AC-2.9). */
const labelOf = (entry: DeskEntry): string => (entry.name?.trim() ? entry.name : entry.email)
const hasName = (entry: DeskEntry): boolean => Boolean(entry.name?.trim())

/** The list is kept in label order, as the server sends it; an added entry takes its place without a read. */
const byLabel = (a: DeskEntry, b: DeskEntry): number =>
  labelOf(a).localeCompare(labelOf(b), undefined, { sensitivity: 'base' })

/** A syntactic check only: the server decides which domains are allowed. */
const looksLikeEmail = (value: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)

type Written = {
  /** A write was refused because the project is closed or cancelled (409 `project_not_open`): the card reads again when the dialog closes. */
  onClosedRefused: () => void
  /** A dialog closed: the card reads again if a write was refused as closed. */
  onDialogClosed: () => void
  /** The card says the write is done. */
  onSaved: (message: string) => void
}

type Latest = {
  desk: DeskView
  replace: (next: DeskView) => void
  retry: () => void
}

/**
 * AddGuestDialog — the **Add a guest** form (S5, F5): an email address and an optional name. Refusals map to the field they
 * concern; the values stay. The address is personal data: it goes in the request body only — never a URL, a log, a test id.
 */
function AddGuestDialog({
  projectId,
  latest,
  onClosedRefused,
  onDialogClosed,
  onAdded,
  onCancel,
}: Pick<Written, 'onClosedRefused' | 'onDialogClosed'> & {
  projectId: string
  latest: { current: Latest }
  /** `position` is the entry's place in the list now: past the first ten, the list must show them all to focus it. */
  onAdded: (entry: DeskEntry | null, position: number) => void
  onCancel: () => void
}) {
  const t = strings.desk.addDialog
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [nameError, setNameError] = useState<string | null>(null)
  const [refused, setRefused] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  // A refusal from the server takes the focus to the field it concerns, after the render that enables the fields again.
  const [refusedField, setRefusedField] = useState<{ field: 'email' | 'name' } | null>(null)
  useEffect(() => {
    if (refusedField) (refusedField.field === 'email' ? emailRef : nameRef).current?.focus()
  }, [refusedField])
  const refuse = (field: 'email' | 'name', message: string) => {
    if (field === 'email') setEmailError(message)
    else setNameError(message)
    setRefusedField({ field })
  }

  const checkEmail = (value: string): string | null => (looksLikeEmail(value.trim()) ? null : t.errors.invalid)
  const checkName = (value: string): string | null => (value.trim().length > NAME_MAX ? t.errors.nameTooLong : null)

  const submit = () => {
    if (refused) return
    const nextEmailError = checkEmail(email)
    const nextNameError = checkName(name)
    setEmailError(nextEmailError)
    setNameError(nextNameError)
    if (nextEmailError) return emailRef.current?.focus()
    if (nextNameError) return nameRef.current?.focus()
    setBusy(true)
    setError(null)
    const trimmedName = name.trim()
    addGuest(projectId, { email: email.trim(), ...(trimmedName ? { name: trimmedName } : {}) }).then(
      (answer) => {
        const current = latest.current
        if (typeof answer?.version !== 'number' || !answer.entry) {
          // An answer without the desk's version cannot be trusted as the next precondition: read the desk instead.
          current.retry()
          return onAdded(null, -1)
        }
        const guests = [
          ...current.desk.guests.filter((entry) => entry.guestId !== answer.entry.guestId),
          answer.entry,
        ].sort(byLabel)
        current.replace({ ...current.desk, guests, version: answer.version })
        onAdded(
          answer.entry,
          guests.findIndex((entry) => entry.guestId === answer.entry.guestId),
        )
      },
      (failure: unknown) => {
        setBusy(false)
        const refusal = deskRefusalOf(failure)
        if (refusal === 'domain_not_allowed') return refuse('email', t.errors.domain)
        if (refusal === 'already_listed') return refuse('email', t.errors.listed)
        if (refusal === 'desk_inactive') {
          setRefused(true)
          latest.current.retry()
          return setError(t.errors.inactive)
        }
        if (refusal === 'project_not_open') {
          setRefused(true)
          onClosedRefused()
          return setError(strings.desk.errors.projectClosedChange)
        }
        if (failure instanceof ApiError && failure.status === 400 && failure.code === 'validation_failed') {
          return failure.extras.field === 'name'
            ? refuse('name', t.errors.nameTooLong)
            : refuse('email', t.errors.invalid)
        }
        setError(commonRefusal(failure) ?? errorMessage(failure))
      },
    )
  }

  return (
    <FormDialog
      title={t.title}
      submitLabel={t.submit}
      busyLabel={t.busy}
      cancelLabel={strings.common.cancel}
      closeLabel={strings.common.close}
      busy={busy}
      canSubmit={email.trim() !== '' && !refused}
      error={error}
      onSubmit={submit}
      onCancel={() => {
        onCancel()
        onDialogClosed()
      }}
      testIdPrefix="project-desk-add-guest-dialog"
    >
      <Field
        label={t.email}
        required
        hint={t.emailHint}
        error={emailError ?? undefined}
        testId="project-desk-add-guest-email"
      >
        {(control) => (
          <input
            {...control}
            ref={emailRef}
            type="email"
            inputMode="email"
            autoComplete="off"
            spellCheck={false}
            value={email}
            onChange={(event: FormEvent<HTMLInputElement>) => {
              setEmail(event.currentTarget.value)
              setEmailError(null)
            }}
            onBlur={() => setEmailError(email.trim() === '' ? null : checkEmail(email))}
          />
        )}
      </Field>
      <Field label={t.name} hint={t.nameHint} error={nameError ?? undefined} testId="project-desk-add-guest-name">
        {(control) => (
          <input
            {...control}
            ref={nameRef}
            type="text"
            autoComplete="off"
            value={name}
            onChange={(event: FormEvent<HTMLInputElement>) => {
              setName(event.currentTarget.value)
              setNameError(null)
            }}
            onBlur={() => setNameError(checkName(name))}
          />
        )}
      </Field>
    </FormDialog>
  )
}

/**
 * RemoveGuestDialog — the confirmation of Remove (S6, F6, D-6): the guest's tickets stay and the address can be added again.
 * A guest a colleague removed first (404 `guest_not_listed`) is the wanted outcome: the desk is read again and the card says
 * the guest is removed.
 */
function RemoveGuestDialog({
  projectId,
  entry,
  latest,
  onClosedRefused,
  onDialogClosed,
  onRemoved,
  onCancel,
}: Pick<Written, 'onClosedRefused' | 'onDialogClosed'> & {
  projectId: string
  entry: DeskEntry
  latest: { current: Latest }
  onRemoved: () => void
  onCancel: () => void
}) {
  const t = strings.desk.removeDialog
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [refused, setRefused] = useState(false)

  const confirm = () => {
    setBusy(true)
    setError(null)
    removeGuest(projectId, entry.guestId).then(
      (answer) => {
        const current = latest.current
        if (typeof answer?.version === 'number') {
          current.replace({
            ...current.desk,
            guests: current.desk.guests.filter((item) => item.guestId !== entry.guestId),
            version: answer.version,
          })
        } else {
          current.retry()
        }
        onRemoved()
      },
      (failure: unknown) => {
        setBusy(false)
        const refusal = deskRefusalOf(failure)
        if (refusal === 'guest_not_listed') {
          latest.current.retry()
          return onRemoved()
        }
        if (refusal === 'project_not_open') {
          setRefused(true)
          onClosedRefused()
          return setError(strings.desk.errors.projectClosedChange)
        }
        setError(commonRefusal(failure) ?? errorMessage(failure))
      },
    )
  }

  return (
    <ConfirmDialog
      title={t.title(labelOf(entry))}
      tone="danger"
      confirmLabel={t.confirm}
      busyLabel={t.busy}
      cancelLabel={t.cancel}
      closeLabel={strings.common.close}
      busy={busy}
      error={error}
      confirmDisabledReason={refused ? strings.desk.errors.projectClosedChange : undefined}
      onConfirm={confirm}
      onCancel={() => {
        onCancel()
        onDialogClosed()
      }}
      testIdPrefix="project-desk-remove-guest-dialog"
    >
      {t.body}
    </ConfirmDialog>
  )
}

/**
 * DeskGuests — the Guests section of the Desk card: the desk's list, Add guest and Remove (specs/20261221-service-desk
 * AC-1.10, AC-2.1, AC-2.2, AC-2.3, AC-2.7, AC-2.9; design S5, S6, F5, F6, D-1, D-9). Each entry shows its name, else its
 * email, and the email under a name (D-1); ten show, the rest are behind Show all.
 *
 * What it offers follows what the server will accept, and the server decides every write: a manager gets Add and Remove;
 * on a closed or cancelled project Add stays but is `aria-disabled` and described by the card's closed note, and Remove is
 * absent (D-9, AC-1.10); on a deactivated desk Add is `aria-disabled` and says to reactivate (Remove still works). A
 * write answers the desk's version after it (R-D33): the card takes it as the desk's next one, and reads nothing between.
 * Dialogs are siblings of the section, never inside a form (ADR 20261118).
 */
export default function DeskGuests({
  projectId,
  desk,
  replace,
  retry,
  closed,
  closedNoteId,
  focusToken,
  onSaved,
  onClosedRefused,
  onDialogClosed,
}: Written & {
  projectId: string
  desk: DeskView
  replace: (next: DeskView) => void
  retry: () => void
  closed: boolean
  /** The id of the card's closed note: what a disabled control is described by on a closed project. */
  closedNoteId: string
  /** Changes (to a number above 0) when the card wants focus on the Guests heading (after Activate). */
  focusToken: number
}) {
  const t = strings.desk.guests
  const listId = useId()
  const reasonId = useId()
  const [dialog, setDialog] = useState<'add' | { remove: DeskEntry } | null>(null)
  const [all, setAll] = useState(false)
  const [headingToken, setHeadingToken] = useState(0)
  const [focusEntry, setFocusEntry] = useState<string | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const labelRefs = useRef(new Map<string, HTMLSpanElement>())
  // The dialogs finish after the card may have re-rendered or re-read: they write onto the latest desk, never a captured one.
  const latest = useRef<Latest>({ desk, replace, retry })
  useLayoutEffect(() => {
    latest.current = { desk, replace, retry }
  })

  useEffect(() => {
    if (focusToken > 0 || headingToken > 0) headingRef.current?.focus()
  }, [focusToken, headingToken])
  useEffect(() => {
    if (focusEntry === null) return
    const label = labelRefs.current.get(focusEntry)
    if (label) {
      label.focus()
      setFocusEntry(null)
    } else {
      setFocusEntry(null)
    }
  }, [focusEntry, desk.guests, all])

  const mayManage = desk.may.manage
  const entries = desk.guests
  const shown = all ? entries : entries.slice(0, ENTRIES_SHOWN)
  const addBlocked = closed || !desk.active
  const addProps = addBlocked
    ? ({ 'aria-disabled': true, 'aria-describedby': closed ? closedNoteId : reasonId } as const)
    : {}

  return (
    <>
      <div data-testid="project-desk-guests" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h4 ref={headingRef} tabIndex={-1} className="text-sm font-medium text-text">
            {t.title} <span className="text-xs font-normal text-soft">{t.count(entries.length)}</span>
          </h4>
          {mayManage && (
            <Button
              size="sm"
              aria-haspopup="dialog"
              onClick={() => {
                if (!addBlocked) setDialog('add')
              }}
              data-testid="project-desk-guest-add"
              {...addProps}
            >
              {t.add}
            </Button>
          )}
        </div>
        {mayManage && !closed && !desk.active && (
          <p id={reasonId} className="text-xs text-soft">
            {t.addInactive}
          </p>
        )}
        {entries.length === 0 ? (
          <p className="text-sm text-soft" data-testid="project-desk-guests-empty">
            {mayManage && !closed ? t.empty : t.emptyClosed}
          </p>
        ) : (
          <>
            <ul
              id={listId}
              aria-label={t.listLabel(entries.length)}
              data-testid="project-desk-guest-list"
              className="flex flex-col gap-1"
            >
              {shown.map((entry) => {
                const label = labelOf(entry)
                return (
                  <li
                    key={entry.guestId}
                    data-testid={`project-desk-guest-${entry.guestId}`}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span
                        data-guest-label
                        tabIndex={-1}
                        ref={(element) => {
                          if (element) labelRefs.current.set(entry.guestId, element)
                          else labelRefs.current.delete(entry.guestId)
                        }}
                        className="break-words text-sm font-medium text-text"
                      >
                        {label}
                      </span>
                      {hasName(entry) && <span className="break-words text-xs text-soft">{entry.email}</span>}
                    </span>
                    {mayManage && !closed && (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-haspopup="dialog"
                        aria-label={t.remove(label)}
                        onClick={() => setDialog({ remove: entry })}
                        data-testid={`project-desk-guest-remove-${entry.guestId}`}
                      >
                        {t.removeShort}
                      </Button>
                    )}
                  </li>
                )
              })}
            </ul>
            {entries.length > ENTRIES_SHOWN && (
              <Button
                size="sm"
                variant="ghost"
                className="self-start"
                aria-expanded={all}
                aria-controls={listId}
                onClick={() => setAll((current) => !current)}
                data-testid="project-desk-guests-more"
              >
                {all ? t.showFewer : t.showAll(entries.length)}
              </Button>
            )}
          </>
        )}
      </div>
      {dialog === 'add' && (
        <AddGuestDialog
          projectId={projectId}
          latest={latest}
          onClosedRefused={onClosedRefused}
          onDialogClosed={onDialogClosed}
          onCancel={() => setDialog(null)}
          onAdded={(entry, position) => {
            setDialog(null)
            if (position >= ENTRIES_SHOWN) setAll(true)
            onSaved(strings.desk.saved.guestAdded)
            if (entry) setFocusEntry(entry.guestId)
          }}
        />
      )}
      {dialog !== null && dialog !== 'add' && (
        <RemoveGuestDialog
          projectId={projectId}
          entry={dialog.remove}
          latest={latest}
          onClosedRefused={onClosedRefused}
          onDialogClosed={onDialogClosed}
          onCancel={() => setDialog(null)}
          onRemoved={() => {
            setDialog(null)
            onSaved(strings.desk.saved.guestRemoved)
            setHeadingToken((count) => count + 1)
          }}
        />
      )}
    </>
  )
}
