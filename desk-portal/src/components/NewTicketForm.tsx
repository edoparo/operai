/**
 * S6, the new ticket form. Three things hold it together: nothing the guest wrote is lost to a failure; one form
 * makes one ticket however often it is sent, because its ids are drawn once (R-G4); and a file that will not be
 * sent is named.
 */
import { Banner, Button, Field } from '@operai/ui'
import {
  imageFileIds,
  isEmptyRichText,
  RichTextFilesField,
  useDeferredFiles,
  type DeferredFile,
  type RichTextDoc,
} from '@operai/ui/rich-text'
import { useNavigate } from '@tanstack/react-router'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ApiError } from '../lib/api'
import { useUnsavedWork } from '../lib/leaveGuard'
import { useStrings } from '../lib/localeContext'
import {
  ATTACHMENT_ACCEPT,
  declarationOf,
  descriptionTooLong,
  draftOf,
  fileProblem,
  IMAGE_ACCEPT,
  MAX_FILES,
  MAX_TITLE,
} from '../lib/newTicket'
import { useKeepOnSessionEnd, useSession } from '../lib/session'
import { isRefusedWith, readTicket, ticketPath } from '../lib/tickets'
import { newTicketPath, readCreated } from '../lib/ticketWrites'
import type { ChosenFile, PortalDesk, PortalTicket, Upload } from '../lib/types'
import { uploadsKey, useUploadStore } from '../lib/uploads'

/** A new ticket has no stored files. Stable, as `useDeferredFiles` asks. */
const NONE: readonly DeferredFile[] = []
const noStoredPicture = () => Promise.reject<string>(new Error('nothing stored yet'))

/** What happened to the last send, kept as a code so that a language switch retranslates it. */
type Outcome =
  | { kind: 'unconfirmed' | 'storage' | 'closed' | 'unconfigured' | 'not_sent' }
  | { kind: 'too_many'; minutes: number | null }
  | { kind: 'taken'; ticket: PortalTicket; files: ChosenFile[] }

type FieldProblem = 'title' | 'description_long' | 'description' | 'files' | 'too_many_files'
type Focus = 'title' | 'description' | 'files'

/** Where a refusal that names something of the form is shown, or null. */
function fieldOf({ status, code, field }: ApiError): FieldProblem | null {
  if (status === 413 || code === 'image_not_found') return 'description'
  if (['file_type_not_allowed', 'file_too_large', 'too_many_files'].includes(code)) return 'files'
  if (code !== 'validation_failed') return null
  return field === 'title' || field === 'description' || field === 'files' ? field : null
}

/** Null: the page says it elsewhere (the session or the desk is gone). */
function outcomeOf(error: unknown): Outcome | null {
  if (!(error instanceof ApiError)) return { kind: 'unconfirmed' }
  const { status, code, retryAfterSeconds: wait } = error
  if (status === 401 || code === 'no_desk' || code === 'desk_not_found') return null
  if (status === 429) {
    return { kind: 'too_many', minutes: wait === undefined ? null : Math.max(1, Math.ceil(wait / 60)) }
  }
  if (code === 'storage_unavailable' || code === 'storage_unconfigured') return { kind: 'storage' }
  if (code === 'project_not_open') return { kind: 'closed' }
  if (code === 'desk_unconfigured') return { kind: 'unconfigured' }
  return { kind: 'unconfirmed' }
}

/** True when the refusal means this request wrote nothing. */
const wroteNothing = (error: unknown) =>
  error instanceof ApiError &&
  error.code !== 'id_taken' &&
  ((error.status >= 400 && error.status < 500) ||
    ['storage_unavailable', 'storage_unconfigured', 'desk_unconfigured'].includes(error.code))

const newIds = () => ({ ticket: crypto.randomUUID(), files: new Map<string, string>() })

const ACTIONS = 'flex flex-col items-stretch gap-3 min-[30rem]:flex-row min-[30rem]:flex-wrap min-[30rem]:items-center'

export function NewTicketForm({ desk }: { desk: PortalDesk }) {
  const strings = useStrings()
  const t = strings.newTicket
  const { request, read: readSession, state: session } = useSession()
  const email = session.status === 'signed_in' ? session.me.email : ''
  const store = useUploadStore()
  const navigate = useNavigate()

  const [title, setTitle] = useState('')
  const [doc, setDoc] = useState<RichTextDoc | null>(null)
  const files = useDeferredFiles(NONE)
  const [fieldProblem, setFieldProblem] = useState<FieldProblem | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [sending, setSending] = useState(false)
  const [focus, setFocus] = useState<{ on: Focus } | null>(null)

  const ids = useRef(newIds())
  /** The first send that may have written: what `id_taken` is compared with. */
  const firstSent = useRef<{ signature: string; files: ChosenFile[] } | null>(null)
  const running = useRef(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const dirty = title !== '' || !isEmptyRichText(doc) || files.pending.length > 0
  useKeepOnSessionEnd(dirty)
  useUnsavedWork(dirty)

  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (!focus) return
    const selector = {
      title: 'input',
      description: '[role="textbox"][aria-multiline]',
      files: '[data-testid="new-ticket-files-add"]',
    }[focus.on]
    form.current?.querySelector<HTMLElement>(selector)?.focus()
  }, [focus])

  // Files accepted but not yet in the list, so that several chosen at once are counted one by one.
  const accepted = useRef(new Set<File>())
  useEffect(() => accepted.current.clear(), [files.files])
  const check = (file: File, kind: DeferredFile['kind']) => {
    const problem = fileProblem(file, kind)
    if (problem) return problem === 'type' ? t.wrongType(file.name) : t.tooLarge(file.name)
    if (accepted.current.has(file)) return null
    const inText = new Set(imageFileIds(doc))
    const kept = files.pending.filter((entry) => entry.kind === 'attachment' || inText.has(entry.id)).length
    if (kept + accepted.current.size >= MAX_FILES) return t.tooManyFiles(MAX_FILES)
    accepted.current.add(file)
    return null
  }

  const closed = !desk.acceptsTickets || outcome?.kind === 'closed'
  const taken = outcome?.kind === 'taken'
  const blocked = closed || taken
  const reasonId = useId()

  const fileId = (localId: string) => {
    const known = ids.current.files.get(localId)
    if (known) return known
    const drawn = crypto.randomUUID()
    ids.current.files.set(localId, drawn)
    return drawn
  }

  const refuseAt = (problem: FieldProblem) => {
    setFieldProblem(problem)
    setFocus({ on: problem === 'title' ? 'title' : problem.startsWith('description') ? 'description' : 'files' })
  }

  /** The ticket exists: its missing files are sent from its own page. */
  const open = (ticket: PortalTicket, chosen: ChosenFile[], links: Upload[], notice: 'sent' | 'already' | null) => {
    store.created(uploadsKey(email, desk.id, ticket.id), {
      deskId: desk.id,
      ticketId: ticket.id,
      request,
      files: chosen.filter((file) => !ticket.files.some((stored) => stored.id === file.fileId)),
      links,
      notice,
    })
    void navigate({
      to: '/d/$deskId/t/$ticketId',
      params: { deskId: desk.id, ticketId: ticket.id },
      ignoreBlocker: true,
    })
  }

  /** The id is in use (R-G4): a ticket of this form that was already sent, or not. */
  const settleTaken = async (ticketId: string, signature: string) => {
    let found: PortalTicket | null = null
    try {
      found = readTicket(await request(ticketPath(desk.id, ticketId)), ticketId)
    } catch (error) {
      if (!isRefusedWith(error, 'ticket_not_found')) {
        if (alive.current) setOutcome(outcomeOf(error) && { kind: 'unconfirmed' })
        return
      }
    }
    if (!alive.current) return
    const first = firstSent.current
    if (!found?.mine || !first) {
      ids.current = newIds()
      firstSent.current = null
      setOutcome({ kind: 'not_sent' })
    } else if (first.signature === signature) {
      open(found, first.files, [], 'already')
    } else {
      setOutcome({ kind: 'taken', ticket: found, files: first.files })
    }
  }

  const send = async (event: FormEvent) => {
    event.preventDefault()
    if (running.current || blocked) return
    setOutcome(null)
    setFieldProblem(null)
    const trimmed = title.trim()
    if (!trimmed) return refuseAt('title')
    const draft = draftOf(doc, files.files, fileId)
    if (draft.description && descriptionTooLong(draft.description)) return refuseAt('description_long')
    // A picture brought back by undo can pass the check made when it was chosen.
    if (draft.files.length > MAX_FILES) return refuseAt('too_many_files')

    const ticketId = ids.current.ticket
    const body = {
      ticketId,
      title: trimmed,
      ...(draft.description && { description: draft.description }),
      ...(draft.files.length > 0 && { files: draft.files.map(declarationOf) }),
    }
    const signature = JSON.stringify(body)
    const first = firstSent.current === null
    if (first) firstSent.current = { signature, files: draft.files }
    running.current = true
    setSending(true)
    try {
      const created = readCreated(await request(newTicketPath(desk.id), { method: 'POST', body }), ticketId)
      // A guest who chose to leave is not led back.
      if (alive.current) open(created.ticket, draft.files, created.uploads, 'sent')
    } catch (error) {
      if (first && wroteNothing(error)) firstSent.current = null
      if (!alive.current) return
      if (error instanceof ApiError && error.code === 'id_taken') {
        await settleTaken(ticketId, signature)
      } else {
        const at = error instanceof ApiError ? fieldOf(error) : null
        if (at) refuseAt(at)
        else setOutcome(outcomeOf(error))
        if (error instanceof ApiError && error.code === 'project_not_open') void readSession()
      }
    } finally {
      running.current = false
      if (alive.current) setSending(false)
    }
  }

  // Opened on a closed desk: no form. One that closes under a typed form keeps it, so the text can be copied.
  if (!desk.acceptsTickets && !dirty) return <Banner tone="info">{strings.tickets.closedDesk}</Banner>

  const descriptionError =
    fieldProblem === 'description_long'
      ? t.descriptionTooLong
      : fieldProblem === 'description'
        ? t.descriptionRefused
        : fieldProblem === 'files'
          ? t.fileRefused
          : fieldProblem === 'too_many_files'
            ? t.tooManyFiles(MAX_FILES)
            : undefined

  return (
    <form ref={form} noValidate className="flex flex-col gap-4" onSubmit={(event) => void send(event)}>
      {/* `inert`, not read-only: the files field has no such mode. */}
      <div className="flex flex-col gap-4" inert={sending}>
        <Field label={t.title} required error={fieldProblem === 'title' ? t.titleRequired : undefined}>
          {(control) => (
            <input
              {...control}
              type="text"
              maxLength={MAX_TITLE}
              value={title}
              onChange={(event) => {
                setTitle(event.target.value)
                if (fieldProblem === 'title') setFieldProblem(null)
              }}
            />
          )}
        </Field>
        <RichTextFilesField
          label={strings.tickets.description}
          hint={t.descriptionHint}
          error={descriptionError}
          initialValue={null}
          onChange={(next) => {
            setDoc(next)
            setFieldProblem((current) => (current === 'title' ? current : null))
          }}
          injectStyles={false}
          files={files}
          resolveStoredUrl={noStoredPicture}
          onDownload={() => {}}
          imageAccept={IMAGE_ACCEPT}
          attachmentAccept={ATTACHMENT_ACCEPT}
          check={check}
          copy={{
            editor: t.editor,
            images: { ...strings.tickets.images, ...t.images },
            attachments: {
              ...t.attachments,
              title: strings.tickets.attachments,
              download: strings.tickets.files.download,
              remove: strings.tickets.files.remove,
            },
          }}
          testIdPrefix="new-ticket"
        />
      </div>

      {(closed || outcome) && (
        <div id={reasonId}>
          {closed ? (
            <Banner tone="warning">{t.closed}</Banner>
          ) : outcome?.kind === 'taken' ? (
            <Banner
              tone="info"
              actions={
                <Button variant="secondary" size="sm" onClick={() => open(outcome.ticket, outcome.files, [], null)}>
                  {t.openTicket}
                </Button>
              }
            >
              {t.alreadySentChanged}
            </Banner>
          ) : outcome?.kind === 'too_many' ? (
            <Banner tone="warning">{t.tooMany(outcome.minutes)}</Banner>
          ) : outcome?.kind === 'unconfigured' ? (
            <Banner tone="warning">{t.unconfigured}</Banner>
          ) : outcome?.kind === 'storage' ? (
            <Banner tone="danger">{t.storageDown}</Banner>
          ) : outcome?.kind === 'not_sent' ? (
            <Banner tone="danger">{t.notSent}</Banner>
          ) : (
            <Banner tone="danger">{t.unconfirmed}</Banner>
          )}
        </div>
      )}

      <p className="text-soft">{t.readers}</p>
      <div className={ACTIONS}>
        <Button
          type="submit"
          variant="primary"
          busy={sending}
          aria-disabled={blocked || undefined}
          aria-describedby={blocked ? reasonId : undefined}
        >
          {sending ? t.sending : t.send}
        </Button>
        <Button variant="secondary" onClick={() => void navigate({ to: '/d/$deskId', params: { deskId: desk.id } })}>
          {t.cancel}
        </Button>
      </div>
    </form>
  )
}
