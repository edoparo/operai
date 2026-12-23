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
import { useCallback, useRef } from 'react'
import { DeskShell } from '../components/DeskShell'
import { TicketDescription } from '../components/TicketDescription'
import { TicketFiles } from '../components/TicketFiles'
import { TicketState } from '../components/TicketState'
import { useStrings } from '../lib/localeContext'
import { ownerLabel } from '../lib/owner'
import { useScreenFocus, useTabTitle } from '../lib/screens'
import { useSession } from '../lib/session'
import { isRefusedWith, isTicketId, readTicket, ticketPath, ticketsCannotShow } from '../lib/tickets'
import type { PortalTicket } from '../lib/types'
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
  const { request } = useSession()
  const t = useStrings()
  const load = useCallback(
    async (signal: AbortSignal) => readTicket(await request(ticketPath(deskId, ticketId), { signal }), ticketId),
    [request, deskId, ticketId],
  )
  const { read, reload, retry } = useRead(load)

  if (read.status === 'ok') return <Read deskId={deskId} ticket={read.data} onGone={reload} />
  if (read.status === 'error' && isRefusedWith(read.error, 'ticket_not_found')) return <NotAvailable deskId={deskId} />
  return (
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

function Read({ deskId, ticket, onGone }: { deskId: string; ticket: PortalTicket; onGone: () => void }) {
  const t = useStrings().tickets
  const session = useSession().state
  const email = session.status === 'signed_in' ? session.me.email : ''
  const heading = useRef<HTMLHeadingElement>(null)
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
          <TicketDescription deskId={deskId} ticketId={ticket.id} doc={ticket.description} files={ticket.files} />
        ) : (
          <p className="text-soft">{t.noDescription}</p>
        )}
      </section>
      <TicketFiles deskId={deskId} ticketId={ticket.id} files={ticket.files} onGone={onGone} />
      {why && <p className="text-soft">{why}</p>}
    </article>
  )
}
