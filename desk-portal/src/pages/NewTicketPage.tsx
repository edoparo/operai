import { Banner, Icon, PageHeader } from '@operai/ui'
import { Link, useParams } from '@tanstack/react-router'
import { useRef } from 'react'
import { DeskShell } from '../components/DeskShell'
import { useStrings } from '../lib/localeContext'
import { useScreenFocus, useTabTitle } from '../lib/screens'

/** `/d/$deskId/new` (design § S6): where **New ticket** leads. The form is T20's. */
export function NewTicketPage() {
  const { deskId } = useParams({ from: '/guest/d/$deskId/new' })
  const heading = useRef<HTMLHeadingElement>(null)
  const t = useStrings()
  useScreenFocus(`new:${deskId}`, heading)
  useTabTitle(t.tickets.newTicket)

  return (
    <DeskShell deskId={deskId}>
      {(desk) => (
        <>
          <PageHeader
            title={t.tickets.newTicket}
            headingRef={heading}
            focusableHeading
            back={
              <Link to="/d/$deskId" params={{ deskId }} className="link">
                <Icon name="arrow-left" /> {t.tickets.back}
              </Link>
            }
          />
          {!desk.acceptsTickets && <Banner tone="info">{t.tickets.closedDesk}</Banner>}
        </>
      )}
    </DeskShell>
  )
}
