import { describe, expect, it } from 'vitest'
import { webAddress } from './download'

describe('webAddress', () => {
  it.each(['https://t3.storageapi.dev/b/k?sig=1', 'http://localhost:9000/b/k', 'http://127.0.0.1:9000/b/k'])(
    'accepts the bucket’s link %s',
    (value) => expect(webAddress(value)).toBe(value),
  )

  it.each([
    'javascript:alert(1)',
    'data:text/html,x',
    'blob:https://a/b',
    '//evil.example/x',
    '/relative',
    'http://evil.example/x',
    '',
    null,
    7,
  ])('refuses %s', (value) => expect(webAddress(value)).toBeNull())
})
