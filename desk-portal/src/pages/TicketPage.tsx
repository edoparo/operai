/** `/d/$deskId/t/$ticketId`: one ticket, read (design § S5). */
import {
  Banner,
  FactList,
  Icon,
  PageHeader,
  SkeletonRows,
  StatePanel,
  VisuallyHidden,
  buttonClassName,
  formatDate,
} from '@operai/ui'
import { Link, useParams, useSearch } from '@tanstack/react-router'
import { useCallback, useEffect, useRef, type RefObject } from 'react'
import { DeskShell } from '../components/DeskShell'
import { TicketDescription } from '../components/TicketDescription'
import { TicketFiles } from '../components/TicketFiles'
import { TicketState } from '../components/TicketState'
import { UploadStatus } from '../components/UploadStatus'
import { useStrings } from '../lib/localeContext'
import { ownerLabel } from '../lib/owner'
import { useScreenFocus, useTabTitle } from '../lib/screens'
import { useSession } from '../lib/session'
import { isRefusedWith, isTicketId, readTicket, ticketPath, ticketsCannotShow } from '../lib/tickets'
import type { PortalTicket } from '../lib/types'
import { uploadsKey, useTicketUploads } from '../lib/uploads'
import { useRead } from '../lib/useRead'

export function TicketPage() {
  const { deskId, ticketId } = useParams({ from: '/guest/d/$deskId/t/$ticketId' })
  const t = useStrings()
  useTabTitle(t.tickets.tabTitle)
  return (
    <DeskShell deskId={deskId}>
      {() =>
        isTicketId(ticketId) ? (
          <Ticket key={`${deskId}/${ticketId}`} deskId={deskId} ticketId={ticketId} />
        ) : (
          <NotAvailable deskId={deskId} />
        )
      }
    </DeskShell>
  )
}

function Ticket({ deskId, ticketId }: { deskId: string; ticketId: string }) {
  const { request, state: session } = useSession()
  const t = useStrings()
  const load = useCallback(
    async (signal: AbortSignal) => readTicket(await request(ticketPath(deskId, ticketId), { signal }), ticketId),
    [request, deskId, ticketId],
  )
  const { read, reload, retry } = useRead(load)
  const heading = useRef<HTMLHeadingElement>(null)

  // A new ticket's files may still be on their way: each time they stop, the ticket is read again.
  const key = uploadsKey(session.status === 'signed_in' ? session.me.email : '', deskId, ticketId)
  const { rounds } = useTicketUploads(key)
  useEffect(() => {
    if (rounds > 0) reload()
  }, [rounds, reload])

  if (read.status === 'error' && isRefusedWith(read.error, 'ticket_not_found')) return <NotAvailable deskId={deskId} />
  return (
    <div className="flex flex-col gap-4">
      <UploadStatus
        uploadsKey={key}
        deskId={deskId}
        ticketId={ticketId}
        editable={read.status === 'ok' && read.data.editable}
        onLeftOut={() => heading.current?.focus()}
      />
      {read.status === 'ok' ? (
        <Read deskId={deskId} ticket={read.data} heading={heading} onGone={reload} />
      ) : (
        <>
          <BackLink deskId={deskId} />
          {read.status === 'loading' ? (
            <>
              <VisuallyHidden live role="status">
                {t.states.loading}
              </VisuallyHidden>
              <SkeletonRows actions={0} />
            </>
          ) : (
            <Banner tone="warning" retryLabel={t.states.retry} onRetry={retry}>
              {ticketsCannotShow(read.error) ? t.tickets.cannotShow : t.states.loadFailed}
            </Banner>
          )}
        </>
      )}
    </div>
  )
}

/** The way back to the tab the ticket was opened from. */
function BackLink({ deskId }: { deskId: string }) {
  const t = useStrings().tickets
  const { state } = useSearch({ from: '/guest/d/$deskId/t/$ticketId' })
  return (
    <p>
      <Link to="/d/$deskId" params={{ deskId }} search={state ? { state } : {}} className="link">
        <Icon name="arrow-left" /> {t.back}
      </Link>
    </p>
  )
}

function NotAvailable({ deskId }: { deskId: string }) {
  const t = useStrings().tickets
  const { state } = useSearch({ from: '/guest/d/$deskId/t/$ticketId' })
  useScreenFocus(`ticket-unavailable:${deskId}`)
  return (
    <StatePanel
      title={t.notAvailable}
      headingLevel={2}
      focusOnMount
      action={
        <Link
          to="/d/$deskId"
          params={{ deskId }}
          search={state ? { state } : {}}
          className={buttonClassName({ variant: 'secondary' })}
        >
          {t.back}
        </Link>
      }
    />
  )
}

type ReadProps = {
  deskId: string
  ticket: PortalTicket
  heading: RefObject<HTMLHeadingElement | null>
  onGone: () => void
}

function Read({ deskId, ticket, heading, onGone }: ReadProps) {
  const t = useStrings().tickets
  const session = useSession().state
  const email = session.status === 'signed_in' ? session.me.email : ''
  useScreenFocus(`ticket:${ticket.id}`, heading)

  const label = ownerLabel(ticket.owner, email)
  const owner =
    label.kind === 'name' ? (
      <span className="wrap-anywhere">{label.name}</span>
    ) : label.kind === 'you' ? (
      t.you
    ) : label.kind === 'former' ? (
      t.formerGuest
    ) : (
      <span className="text-soft">{t.ownerUnknown}</span>
    )
  const why = ticket.editable
    ? null
    : ticket.state === 'in_progress'
      ? t.why.started
      : ticket.state === 'done'
        ? t.why.done
        : ticket.mine
          ? t.why.closed
          : t.why.onlyOwner

  return (
    <article className="flex flex-col gap-4">
      <PageHeader
        back={<BackLink deskId={deskId} />}
        title={<span className="wrap-anywhere">{ticket.title}</span>}
        status={<TicketState state={ticket.state} />}
        headingRef={heading}
        focusableHeading
      />
      <FactList
        items={[
          { id: 'by', term: t.openedByTerm, value: owner },
          { id: 'on', term: t.openedOnTerm, value: formatDate(ticket.openedAt) },
        ]}
      />
      <section className="flex flex-col gap-2">
        <h3 className="card-title">{t.description}</h3>
        {/* Empty paragraphs alone say nothing: it is what emptying the text saves. */}
        {ticket.description?.content?.some((node) => node.type !== 'paragraph' || node.content?.length) ? (
          // Drawn anew when a file arrives: a picture asks for its address once.
          <TicketDescription
            key={ticket.files.map((file) => file.id).join()}
            deskId={deskId}
            ticketId={ticket.id}
            doc={ticket.description}
            files={ticket.files}
          />
        ) : (
          <p className="text-soft">{t.noDescription}</p>
        )}
      </section>
      <TicketFiles deskId={deskId} ticketId={ticket.id} files={ticket.files} onGone={onGone} />
      {why && <p className="text-soft">{why}</p>}
    </article>
  )
}
