/**
 * @vitest-environment jsdom
 *
 * The inner router (specs/20261104-meetings, design.md § Conventions › Routes): `./App` under
 * `/meetings` (the ungated `./MyMeetings` router under `/my-meetings` was retired on 2026-12-18;
 * the shell redirects). This pins the route table and the not-found fallback.
 */
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from './router'

beforeEach(() => {
  // jsdom does not implement scrolling; the router's scroll restoration calls it on navigation.
  window.scrollTo = () => undefined
})

afterEach(() => {
  cleanup()
})

const renderAt = async (make: typeof createAppRouter, base: string, url: string) => {
  const router = make(base, undefined, createMemoryHistory({ initialEntries: [url] }))
  render(<RouterProvider router={router} />)
  await router.load()
}

describe('createAppRouter (basepath /meetings)', () => {
  it.each([
    ['/meetings', 'meetings-list-page'],
    ['/meetings/new', 'meetings-new-page'],
    ['/meetings/schedule', 'meetings-schedule-page'],
    ['/meetings/schedule?hostApp=crm&hostType=deal&hostId=d1&title=Kick-off&originApp=crm&originTask=t1', 'meetings-schedule-page'],
    ['/meetings/m/abc', 'meetings-meeting-page'],
    ['/meetings/m/abc/schedule', 'meetings-schedule-page'],
    ['/meetings/calendar', 'meetings-calendar-page'],
    ['/meetings/calendar?view=day&date=2026-12-03', 'meetings-calendar-page'],
    ['/meetings/templates', 'meetings-templates-page'],
    ['/meetings/templates/new', 'meetings-template-editor-page'],
    ['/meetings/templates/t1', 'meetings-template-view-page'],
    ['/meetings/templates/t1/edit', 'meetings-template-editor-page'],
    ['/meetings/erase', 'meetings-erase-page'],
  ])('%s mounts %s', async (url, testId) => {
    await renderAt(createAppRouter, '/meetings', url)
    expect(await screen.findByTestId(testId)).not.toBeNull()
  })

  it("a meeting's schedule page is its own route, not the meeting page with a tail", async () => {
    await renderAt(createAppRouter, '/meetings', '/meetings/m/abc/schedule')
    expect(await screen.findByTestId('meetings-schedule-page')).not.toBeNull()
    expect(screen.queryByTestId('meetings-meeting-page')).toBeNull()
  })

  it('an unknown path shows the not-found state, not a blank page', async () => {
    await renderAt(createAppRouter, '/meetings', '/meetings/nope/nothing')
    expect(await screen.findByTestId('meetings-not-found')).not.toBeNull()
  })
})
