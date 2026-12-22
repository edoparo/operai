import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Banner,
  Button,
  Card,
  ConfirmDialog,
  Field,
  FormDialog,
  StatePanel,
  SkeletonRows,
  StatusBadge,
  VisuallyHidden,
  formatDate,
} from '@operai/ui'
import { useCurrentUserId } from '../hooks/useCurrentUserId'
import { useDeskResource } from '../hooks/useDesk'
import { isStaleWrite } from '../lib/api'
import { activateDesk, commonRefusal, deskRefusalOf, updateDesk } from '../lib/deskApi'
import type { DeskView } from '../lib/deskApi'
import { errorMessage, statusOf } from '../lib/errors'
import { personName } from '../lib/people'
import { peopleOnProject } from '../lib/recordHours'
import type { Person, Project } from '../lib/types'
import { strings } from '../strings'
import DeskGuests from './DeskGuests'

/**
 * The people a desk's default assignee may be chosen among: the people on the project, minus deactivated accounts —
 * the same rule as the task form's assignee list (`TaskFormDialog`'s `assignable`).
 */
const assignable = (project: Pick<Project, 'projectManager' | 'team' | 'onProject'>): Person[] =>
  peopleOnProject(project).filter((person) => !person.deleted)

/** A desk is active or deactivated: `active` / `voided` in the suite's status dictionary (design § Component inventory). */
function DeskStatusBadge({ active }: { active: boolean }) {
  return (
    <StatusBadge status={active ? 'active' : 'voided'} data-testid="project-desk-status-badge">
      {active ? strings.desk.status.active : strings.desk.status.inactive}
    </StatusBadge>
  )
}

/** A project in one of the two final states takes no desk write but deactivation (D32, AC-1.10, AC-1.11). */
const isClosedProject = (project: Pick<Project, 'state'>): boolean =>
  project.state === 'closed' || project.state === 'cancelled'

type DialogHandlers = {
  /** A write that was refused because the project is closed or cancelled (409 `project_not_open`): the card reads again when the dialog closes. */
  onClosedRefused: () => void
  onStale: () => void
  onCancel: () => void
}

/**
 * AssigneeDialog — choose the desk's default assignee among the people on the project: the **Activate** dialog (S2, AC-1.1,
 * the project manager preselected, AC-1.2) and the **Change default assignee** dialog (S4, AC-1.5). One `FormDialog`, its own
 * form, mounted beside the card (ADR 20261118). The server re-checks the person on the project (422
 * `assignee_not_on_project`, 503 `teams_unavailable`) and every other refusal (F1 step 4, F3 step 4).
 */
function AssigneeDialog({
  mode,
  project,
  desk,
  onDone,
  onExists,
  onClosedRefused,
  onStale,
  onCancel,
}: DialogHandlers & {
  mode: 'activate' | 'change'
  project: Project
  desk: DeskView | null
  onDone: (view: DeskView) => void
  /** 409 `desk_exists` on activation: somebody activated it first. */
  onExists: () => void
}) {
  const currentUserId = useCurrentUserId()
  const people = assignable(project)
  const t = mode === 'activate' ? strings.desk.activateDialog : strings.desk.changeDialog
  const [selected, setSelected] = useState(() => {
    if (mode === 'activate') {
      const manager = project.projectManager
      return manager !== null && people.some((person) => person.id === manager.id) ? manager.id : ''
    }
    const current = desk?.defaultAssignee
    return current && current.onProject !== false && people.some((person) => person.id === current.id) ? current.id : ''
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [refused, setRefused] = useState(false)

  const incomplete = project.onProjectComplete === false
  const left = mode === 'change' && desk?.defaultAssignee.onProject === false ? desk.defaultAssignee : null
  const hint = [
    people.length === 0
      ? strings.desk.picker.nobody
      : mode === 'activate'
        ? strings.desk.picker.hint
        : strings.desk.changeDialog.hint,
    left ? strings.desk.changeDialog.current(left.name ?? strings.people.picker.noName) : null,
    incomplete ? strings.desk.picker.incomplete : null,
  ]
    .filter((part): part is string => part !== null)
    .join(' ')
  const unchanged = mode === 'change' && desk !== null && selected === desk.defaultAssignee.id
  const canSubmit = selected !== '' && !unchanged && !refused

  const submit = () => {
    if (!canSubmit) return
    setBusy(true)
    setError(null)
    setFieldError(null)
    const request =
      mode === 'activate'
        ? activateDesk(project.id, selected)
        : updateDesk(project.id, desk!.version, { defaultAssigneeId: selected })
    request.then(onDone, (failure: unknown) => {
      setBusy(false)
      if (isStaleWrite(failure)) return onStale()
      const refusal = deskRefusalOf(failure)
      if (refusal === 'desk_exists' && mode === 'activate') return onExists()
      if (refusal === 'project_not_open') {
        setRefused(true)
        onClosedRefused()
        return setError(
          mode === 'activate' ? strings.desk.errors.projectClosed : strings.desk.errors.projectClosedChange,
        )
      }
      if (refusal === 'assignee_not_on_project') return setFieldError(strings.desk.errors.notOnProject)
      if (refusal === 'teams_unavailable') return setError(strings.desk.errors.teamsUnavailable)
      setError(commonRefusal(failure) ?? errorMessage(failure))
    })
  }

  return (
    <FormDialog
      title={t.title}
      description={mode === 'activate' ? strings.desk.activateDialog.intro : undefined}
      submitLabel={t.submit}
      busyLabel={t.busy}
      cancelLabel={strings.common.cancel}
      closeLabel={strings.common.close}
      busy={busy}
      canSubmit={canSubmit}
      error={error}
      onSubmit={submit}
      onCancel={onCancel}
      testIdPrefix={`project-desk-${mode}-dialog`}
    >
      <Field
        label={strings.desk.picker.label}
        required
        hint={hint}
        error={fieldError ?? undefined}
        testId={`project-desk-${mode}-assignee`}
      >
        {(control) => (
          <select {...control} value={selected} onChange={(event) => setSelected(event.target.value)}>
            {selected === '' && <option value="">{strings.desk.picker.choose}</option>}
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {personName(person, currentUserId)}
              </option>
            ))}
          </select>
        )}
      </Field>
    </FormDialog>
  )
}

/**
 * ToggleDialog — the confirmation of Deactivate (danger, D-6) and of Reactivate (primary), S3. It says what stays: the
 * tickets unchanged (AC-1.8) and the list kept (AC-1.9); on a closed or cancelled project the sentence about reactivating
 * says it cannot be done there. The write carries the version the card holds.
 */
function ToggleDialog({
  project,
  desk,
  onDone,
  onClosedRefused,
  onStale,
  onCancel,
}: DialogHandlers & { project: Project; desk: DeskView; onDone: (view: DeskView) => void }) {
  const deactivating = desk.active
  const t = deactivating ? strings.desk.deactivateDialog : strings.desk.reactivateDialog
  const body = deactivating && isClosedProject(project) ? strings.desk.deactivateDialog.closedBody : t.body
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [refused, setRefused] = useState(false)

  const confirm = () => {
    setBusy(true)
    setError(null)
    updateDesk(project.id, desk.version, { active: !desk.active }).then(onDone, (failure: unknown) => {
      setBusy(false)
      if (isStaleWrite(failure)) return onStale()
      if (deskRefusalOf(failure) === 'project_not_open') {
        setRefused(true)
        onClosedRefused()
        return setError(strings.desk.errors.projectClosedChange)
      }
      setError(commonRefusal(failure) ?? errorMessage(failure))
    })
  }

  return (
    <ConfirmDialog
      title={t.title}
      tone={deactivating ? 'danger' : 'primary'}
      confirmLabel={t.confirm}
      busyLabel={t.busy}
      cancelLabel={t.cancel}
      closeLabel={strings.common.close}
      busy={busy}
      error={error}
      confirmDisabledReason={refused ? strings.desk.errors.projectClosedChange : undefined}
      onConfirm={confirm}
      onCancel={onCancel}
      testIdPrefix="project-desk-toggle-dialog"
    >
      {body}
    </ConfirmDialog>
  )
}

type Dialog = 'activate' | 'toggle' | 'change' | null

/**
 * DeskCard — the Service desk card of a project's page: its status and its default assignee (specs/20261221-service-desk
 * AC-1.1, AC-1.2, AC-1.4, AC-1.5, AC-1.6, AC-1.10, AC-1.11; design S1 to S4, F1 to F4, F9). The page reads the desk once
 * (`useDesk`, D-3) and hands it here; the page shows no card at all on an internal project (D-2, AC-1.4).
 *
 * What the card offers follows what the server will accept, and the server decides every write (AC-1.3): a holder of
 * manage-projects for the entity (the page's `canManage` for Activate, the desk's own `may.manage` for everything else,
 * G5) gets the controls; a reader gets none. On a closed or cancelled project (D32, D-9) the only enabled control is
 * Deactivate; Reactivate and Change are `aria-disabled` and described by the closed note, so a manager learns why. A
 * project closed after the page loaded is learned from a 409 `project_not_open`: the dialog says so, and when it closes
 * the project and the desk are read again. The dialogs are siblings of the card, never inside a form (ADR 20261118).
 * The Guests section below them is `DeskGuests` (T11): the list, Add guest and Remove.
 */
export default function DeskCard({
  project,
  canManage,
  onProjectChanged,
}: {
  project: Project
  /** The page's `canManageEntity(project.entity)`: decides Activate; an existing desk follows its own `may.manage`. */
  canManage: boolean
  /** The project's state may have changed (a write was refused as closed): read the project again, in place. */
  onProjectChanged: () => void
}) {
  const t = strings.desk
  const desk = useDeskResource()
  const noteId = useId()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [stale, setStale] = useState(false)
  const [closedRefused, setClosedRefused] = useState(false)
  const [announce, setAnnounce] = useState(false)
  const [refocus, setRefocus] = useState(0)
  const [guestsFocus, setGuestsFocus] = useState(0)
  const statusHeadingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (refocus > 0) statusHeadingRef.current?.focus()
  }, [refocus])

  const view = desk.data
  const closed = isClosedProject(project)

  const dialogClosed = () => {
    if (!closedRefused) return
    // A write was refused because the project closed meanwhile: read what changed, and say so (F9 step 4).
    setClosedRefused(false)
    setAnnounce(true)
    setRefocus((count) => count + 1)
    desk.retry()
    onProjectChanged()
  }
  const closeDialog = () => {
    setDialog(null)
    dialogClosed()
  }
  const written = (next: DeskView, message: string, focus = false) => {
    desk.replace(next)
    setDialog(null)
    setSaved(message)
    setNotice(null)
    setStale(false)
    // After Activate the trigger is gone and the next thing to do is the list: focus the Guests heading (design § focus).
    if (focus) setGuestsFocus((count) => count + 1)
  }
  const savedGuests = (message: string) => {
    setSaved(message)
    setNotice(null)
    setStale(false)
  }
  const handlers: DialogHandlers = {
    onClosedRefused: () => setClosedRefused(true),
    onStale: () => {
      setDialog(null)
      setStale(true)
    },
    onCancel: closeDialog,
  }

  let body: ReactNode
  if (desk.status === 'loading') {
    // Not the page's `Loading` (its testid `projects-loading` means "the page is loading"): the other cards do not wait.
    body = (
      <div data-testid="project-desk-loading">
        <VisuallyHidden live role="status">
          {t.loading}
        </VisuallyHidden>
        <SkeletonRows rows={2} actions={1} />
      </div>
    )
  } else if (desk.status === 'error') {
    body =
      statusOf(desk.error) === 403 ? (
        <StatePanel
          role="alert"
          headingLevel={4}
          title={strings.common.permissionDenied.heading}
          testId="project-desk-denied"
        >
          {strings.common.permissionDenied.body}
        </StatePanel>
      ) : (
        <Banner
          tone="warning"
          data-testid="project-desk-load-error"
          title={statusOf(desk.error) === 503 ? strings.common.authUnavailable.heading : strings.common.loadErrorTitle}
          onRetry={desk.retry}
          retryLabel={strings.common.retry}
        >
          {statusOf(desk.error) === 503 ? strings.common.authUnavailable.body : errorMessage(desk.error)}
        </Banner>
      )
  } else if (view === null) {
    body = (
      <StatePanel
        headingLevel={4}
        title={t.none.title}
        focusOnMount={refocus > 0}
        testId="project-desk-none"
        action={
          canManage &&
          !closed && (
            <Button
              variant="secondary"
              aria-haspopup="dialog"
              onClick={() => setDialog('activate')}
              data-testid="project-desk-activate"
            >
              {t.activate}
            </Button>
          )
        }
      >
        {closed ? t.none.closed : canManage ? t.none.body : t.none.reader}
      </StatePanel>
    )
  } else {
    const mayManage = view.may.manage
    const assignee = view.defaultAssignee
    const assigneeName = assignee.name ?? strings.people.picker.noName
    const blocked = (action: () => void) => () => {
      // A control the project's state removes stays reachable so its reason can be read; pressing it does nothing (D-9).
      if (!closed) action()
    }
    const closedProps = closed ? ({ 'aria-disabled': true, 'aria-describedby': noteId } as const) : {}
    const sentence = view.active
      ? t.status.activeNote(formatDate(view.activatedAt))
      : t.status.inactiveNote(formatDate(view.deactivatedAt ?? view.activatedAt))
    const offBody = closed ? t.assignee.off.bodyClosed : mayManage ? t.assignee.off.body : t.assignee.off.bodyReader
    body = (
      <div className="flex flex-col gap-4">
        <div data-testid="project-desk-status" className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h4 ref={statusHeadingRef} tabIndex={-1} className="text-sm font-medium text-text">
              {t.status.title}
            </h4>
            {mayManage &&
              (view.active ? (
                <Button
                  size="sm"
                  aria-haspopup="dialog"
                  onClick={() => setDialog('toggle')}
                  data-testid="project-desk-toggle"
                >
                  {t.deactivate}
                </Button>
              ) : (
                <Button
                  size="sm"
                  aria-haspopup="dialog"
                  onClick={blocked(() => setDialog('toggle'))}
                  data-testid="project-desk-toggle"
                  {...closedProps}
                >
                  {t.reactivate}
                </Button>
              ))}
          </div>
          <p className="flex flex-wrap items-center gap-2 text-sm text-text">
            <DeskStatusBadge active={view.active} />
            <span>{sentence}</span>
          </p>
          {closed && (
            <Banner tone="info" live="off" id={noteId} data-testid="project-desk-closed-note">
              {view.active ? t.status.closedActiveNote : t.status.closedInactiveNote}
            </Banner>
          )}
        </div>
        <div data-testid="project-desk-assignee" className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-medium text-text">{t.assignee.title}</h4>
            {mayManage && (
              <Button
                size="sm"
                aria-haspopup="dialog"
                aria-label={t.assignee.changeFor}
                onClick={blocked(() => setDialog('change'))}
                data-testid="project-desk-change"
                {...closedProps}
              >
                {t.assignee.change}
              </Button>
            )}
          </div>
          <p className="text-sm text-text">{assigneeName}</p>
          <p className="text-xs text-soft">{t.assignee.hint}</p>
          {assignee.onProject === false && (
            <Banner
              tone="warning"
              live="polite"
              title={t.assignee.off.title(assigneeName)}
              data-testid="project-desk-off-project"
              actions={
                mayManage &&
                !closed && (
                  <Button
                    size="sm"
                    aria-haspopup="dialog"
                    onClick={() => setDialog('change')}
                    data-testid="project-desk-off-choose"
                  >
                    {t.assignee.off.action}
                  </Button>
                )
              }
            >
              {offBody}
            </Banner>
          )}
          {assignee.onProject === null && (
            <Banner
              tone="warning"
              live="polite"
              title={t.assignee.unknown.title(assigneeName)}
              data-testid="project-desk-assignee-unknown"
              onRetry={desk.retry}
              retryLabel={strings.common.retry}
            >
              {t.assignee.unknown.body}
            </Banner>
          )}
        </div>
        <DeskGuests
          projectId={project.id}
          desk={view}
          replace={desk.replace}
          retry={desk.retry}
          closed={closed}
          closedNoteId={noteId}
          focusToken={guestsFocus}
          onSaved={savedGuests}
          onClosedRefused={() => setClosedRefused(true)}
          onDialogClosed={dialogClosed}
        />
      </div>
    )
  }

  return (
    <>
      <Card title={t.title} data-testid="project-desk">
        <div className="flex flex-col gap-4">
          {saved && (
            <Banner
              tone="success"
              compact
              autoDismiss
              onDismiss={() => setSaved(null)}
              dismissLabel={strings.common.dismiss}
              data-testid="project-desk-saved"
            >
              {saved}
            </Banner>
          )}
          {notice && (
            <Banner
              tone="info"
              data-testid="project-desk-notice"
              onDismiss={() => setNotice(null)}
              dismissLabel={strings.common.dismiss}
            >
              {notice}
            </Banner>
          )}
          {stale && (
            <Banner
              tone="danger"
              data-testid="project-desk-stale-write"
              title={strings.common.staleWrite.title}
              onRetry={() => {
                setStale(false)
                desk.retry()
              }}
              retryLabel={strings.common.reload}
              retryTestId="project-desk-stale-write-reload"
            >
              {strings.common.staleWrite.body}
            </Banner>
          )}
          {body}
          <VisuallyHidden live data-testid="project-desk-announce">
            {announce && closed ? t.closed.announce : ''}
          </VisuallyHidden>
        </div>
      </Card>
      {dialog === 'activate' && (
        <AssigneeDialog
          mode="activate"
          project={project}
          desk={null}
          {...handlers}
          onDone={(next) => written(next, t.saved.activated, true)}
          onExists={() => {
            setDialog(null)
            setNotice(t.errors.exists)
            desk.retry()
          }}
        />
      )}
      {dialog === 'change' && view !== null && (
        <AssigneeDialog
          mode="change"
          project={project}
          desk={view}
          {...handlers}
          onDone={(next) => written(next, t.saved.assignee)}
          onExists={() => undefined}
        />
      )}
      {dialog === 'toggle' && view !== null && (
        <ToggleDialog
          project={project}
          desk={view}
          {...handlers}
          onDone={(next) => written(next, next.active ? t.saved.reactivated : t.saved.deactivated)}
        />
      )}
    </>
  )
}
