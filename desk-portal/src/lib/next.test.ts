/** Where a guest is sent after signing in (design § US-3 step 1): a path of the portal, never anywhere else. */
import { describe, expect, it } from 'vitest'
import { safeNext } from './next'

describe('safeNext', () => {
  it.each(['/d/abc', '/d/abc?state=done', '/d/abc/t/t1#top', '/'])('keeps %j', (path) => {
    expect(safeNext(path)).toBe(path)
  })

  it.each([
    '//evil.test',
    '//evil.test/d/x',
    '/\\evil.test',
    '/\t/evil.test',
    '/\n/evil.test',
    '/..//evil.test',
    '/%2e%2e//evil.test',
    'https://evil.test/d/x',
    'javascript:alert(1)',
    'd/abc',
    '',
    '/sign-in',
    '/sign-in?next=%2Fd%2Fx',
  ])('refuses %j', (path) => {
    expect(safeNext(path)).toBeUndefined()
  })

  it.each([undefined, null, 3, ['/d/x'], { pathname: '/d/x' }])('refuses %j, which is no string', (value) => {
    expect(safeNext(value)).toBeUndefined()
  })
})
