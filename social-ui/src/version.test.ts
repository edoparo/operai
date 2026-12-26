import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('REMOTE_VERSION, read by the shell About modal', () => {
  it('is the version the build injected', async () => {
    vi.stubGlobal('__REMOTE_VERSION__', '9.8.7')
    vi.resetModules()
    const { REMOTE_VERSION } = await import('./version')
    expect(REMOTE_VERSION).toBe('9.8.7')
  })

  it('is "unknown" where no build injected one, never a real-looking release', async () => {
    vi.resetModules()
    const { REMOTE_VERSION } = await import('./version')
    expect(REMOTE_VERSION).toBe('unknown')
  })
})
