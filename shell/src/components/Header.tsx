/**
 * Header — composes the T6 header chrome for the `_shell` layout route (T9,
 * specs/20260709-suite-shell, AC-1.4).
 *
 * Wiring only: every piece it composes (LogoMenu, UserMenu, ThemeToggle,
 * AboutModal) already exists as its own file from T6. Extracted to its own
 * file (rather than defined inline in router.tsx) for two reasons:
 *   - It's a real, reusable component, matching this codebase's
 *     one-component-per-file convention (LogoMenu/UserMenu/ThemeToggle/
 *     AboutModal/Footer are all their own files).
 *   - `react-refresh/only-export-components` flags a component defined
 *     alongside router.tsx's non-component exports (`routeTree`, `router`)
 *     as a Fast Refresh boundary violation — router.tsx must only export
 *     components for HMR to invalidate correctly, and it exports the route
 *     tree/router by necessity.
 *
 * UserMenu's sign-out is already wired to shell/session's signOut by its own
 * default `onSignOut` (see UserMenu.tsx) — nothing to pass here. The
 * suite-wide `_authed` guard (router.tsx) guarantees a session exists before
 * this ever mounts, but useSession() is a separate reactive subscription
 * from the guard's one-shot getSession() call, so `user` is guarded with a
 * truthiness check rather than assumed non-null (mirrors EstimatorApp.tsx's
 * existing `authClient.useSession()` usage in estimai-ui).
 *
 * The calendar button (specs/20261126-meeting-scheduling, T51, AC-8.1; moved here from the user menu 2026-12-17)
 * comes before ThemeToggle: a secondary icon-only link, the Bell's shape, to the Calendar page `/meetings/calendar`.
 * The page belongs to the Meetings tool, so the button is shown only to holders of `meetings:access`
 * (`usePermissions().apps`), which resolves to the empty set while `/authz/me` is in flight: it never flashes for a
 * user without the grant, and the route guard stays the authority.
 *
 * Bell (T11, specs/20260713-notification-center, design.md) sits between ThemeToggle and
 * UserMenu — "grouping the two small icon-buttons together, with the (differently
 * shaped) avatar/identity control last" (design.md "Bell (shell header chrome)"). Unlike
 * UserMenu, it renders unconditionally (not gated on `user`): it has no dependency on the
 * session-derived display fields UserMenu needs, and design.md/AC-1.1 calls for it to
 * render "on every route" — gating it on the same `user` truthiness check as UserMenu
 * would needlessly delay it behind that separate `useSession()` subscription.
 */
import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Icon, buttonClassName } from '@operai/ui'
import LogoMenu from './LogoMenu'
import UserMenu from './UserMenu'
import ThemeToggle from './ThemeToggle'
import Bell from './Bell'
import AboutModal from './AboutModal'
import { usePermissions, useSession } from '../lib/session'
import { strings } from '../strings'

export default function Header() {
  const [aboutOpen, setAboutOpen] = useState(false)
  const { data } = useSession()
  const user = data?.user
  const { apps } = usePermissions()

  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <LogoMenu onAbout={() => setAboutOpen(true)} />
      <div className="flex items-center gap-3">
        {apps.includes('meetings') && (
          // `/meetings/$` is the typed splat route (the remote has an inner router), so the Calendar page's path is widened
          // to a plain string, written inline on `to` (a technical attribute) for the no-hardcoded-strings scan.
          <Link
            to={'/meetings/calendar' as string}
            aria-label={strings.calendar.label}
            title={strings.calendar.label}
            className={buttonClassName({ variant: 'secondary', iconOnly: true, className: 'shrink-0' })}
            data-testid="header-calendar"
          >
            <Icon name="calendar" size={16} />
          </Link>
        )}
        <ThemeToggle />
        <Bell />
        {user && <UserMenu user={user} />}
      </div>
      {aboutOpen && <AboutModal onClose={() => setAboutOpen(false)} />}
    </div>
  )
}
