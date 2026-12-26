/**
 * @vitest-environment jsdom
 *
 * navigateTo (design F3, plan § Connect an Instagram account, step 2): the one top-level navigation of the remote. jsdom cannot
 * leave the page, but it does follow a navigation that only changes the fragment, so the call is observable on `location.hash`.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { navigateTo } from './navigate'

afterEach(() => window.location.assign('#'))

describe('navigateTo', () => {
  it('sends the browser to the address it is given', () => {
    const here = window.location.href.split('#')[0]
    expect(window.location.hash).toBe('')
    navigateTo(`${here}#authorize-step`)
    expect(window.location.hash).toBe('#authorize-step')
  })
})
