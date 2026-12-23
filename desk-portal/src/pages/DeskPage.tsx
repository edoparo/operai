import { StatePanel, ToolLayout, buttonClassName } from '@operai/ui'
import { Link, useParams } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { Screen } from '../components/Screen'
import { useStrings } from '../lib/localeContext'
import { useScreenFocus, useTabTitle } from '../lib/screens'
import { useSession } from '../lib/session'

/** `/d/$deskId`: one desk, under its name. Its tickets come with the next pages of the portal. */
export function DeskPage() {
  const { deskId } = useParams({ from: '/guest/d/$deskId' })
  const { state, read } = useSession()
  const desk = state.status === 'signed_in' ? state.me.desks.find((desk) => desk.id === deskId) : undefined
  const heading = useRef<HTMLHeadingElement>(null)
  const t = useStrings()
  useScreenFocus(`desk:${deskId}`, heading)
  useTabTitle(t.desks.tabTitle)

  // Each entry to a desk reads `/me` again, so that the desks and what they take are not left from sign-in.
  useEffect(() => {
    void read()
  }, [deskId, read])

  if (!desk) {
    return (
      <Screen>
        <StatePanel
          title={t.desks.unavailable}
          headingLevel={1}
          focusOnMount
          action={
            <Link to="/" className={buttonClassName({ variant: 'secondary' })}>
              {t.states.goToDesks}
            </Link>
          }
        />
      </Screen>
    )
  }

  // A desk's name is free text: one long word must wrap, not widen the page.
  return (
    <ToolLayout
      width="narrow"
      title={<span className="wrap-anywhere">{desk.name}</span>}
      titleRef={heading}
      focusableTitle
    >
      {null}
    </ToolLayout>
  )
}
