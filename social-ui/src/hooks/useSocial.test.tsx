/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useSocial } from './useSocial'

describe('useSocial', () => {
  it('throws outside the frame: a page that renders without its frame is a programming error', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(() => renderHook(() => useSocial())).toThrow('useSocial must be used inside SocialShell')
    quiet.mockRestore()
  })
})
