/**
 * @vitest-environment jsdom
 *
 * useLoadedResource (specs/20261222-postforge QE pass at a0ae8038; AC-8.9, AC-8.10): the one fetch state machine of the cards.
 * A 403 and a disabled capability are "forbidden", any other failure is "error", a reload keeps what is on screen, and an answer
 * that arrives after a newer load or after unmount never paints.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { useLoadedResource } from './useLoadedResource'
import { ApiError } from '../lib/api'

afterEach(cleanup)
const forbidden = () => new ApiError({ status: 403, title: 'x' })
const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('useLoadedResource', () => {
  it('starts loading, then loaded with the answer', async () => {
    const { result } = renderHook(() => useLoadedResource(() => Promise.resolve(42)))
    expect(result.current.status).toBe('loading')
    await waitFor(() => expect(result.current.status).toBe('loaded'))
    expect(result.current).toMatchObject({ status: 'loaded', data: 42 })
  })

  it('a 403 is forbidden, any other failure is an error that carries what was thrown', async () => {
    const a = renderHook(() => useLoadedResource(() => Promise.reject(forbidden())))
    await waitFor(() => expect(a.result.current.status).toBe('forbidden'))
    const boom = new ApiError({ status: 500, title: 'x' })
    const b = renderHook(() => useLoadedResource(() => Promise.reject(boom)))
    await waitFor(() => expect(b.result.current.status).toBe('error'))
    expect(b.result.current).toMatchObject({ status: 'error', error: boom })
    const c = renderHook(() => useLoadedResource(() => Promise.reject(new TypeError('net'))))
    await waitFor(() => expect(c.result.current.status).toBe('error'))
  })

  it('disabled means forbidden at once and the loader is never called; enabling it loads', async () => {
    let calls = 0
    const { result, rerender } = renderHook(({ on }) => useLoadedResource(() => (calls++, Promise.resolve('x')), on), {
      initialProps: { on: false },
    })
    expect(result.current.status).toBe('forbidden')
    await act(async () => undefined)
    expect(calls).toBe(0)
    rerender({ on: true })
    await waitFor(() => expect(result.current.status).toBe('loaded'))
    expect(calls).toBe(1)
  })

  it('reload keeps the loaded data on screen while the new answer is in flight, then swaps it', async () => {
    const first = deferred<string>()
    const second = deferred<string>()
    const answers = [first, second]
    let n = 0
    const { result } = renderHook(() => useLoadedResource(() => answers[n++]!.promise))
    await act(async () => first.resolve('one'))
    await waitFor(() => expect(result.current).toMatchObject({ status: 'loaded', data: 'one' }))
    act(() => result.current.reload())
    await act(async () => undefined)
    expect(result.current).toMatchObject({ status: 'loaded', data: 'one' })
    await act(async () => second.resolve('two'))
    await waitFor(() => expect(result.current).toMatchObject({ data: 'two' }))
  })

  it('the answer of a superseded load is dropped', async () => {
    const stale = deferred<string>()
    const fresh = deferred<string>()
    const answers = [stale, fresh]
    let n = 0
    const { result } = renderHook(() => useLoadedResource(() => answers[n++]!.promise))
    await act(async () => undefined)
    act(() => result.current.reload())
    await act(async () => undefined)
    await act(async () => fresh.resolve('fresh'))
    await waitFor(() => expect(result.current).toMatchObject({ status: 'loaded', data: 'fresh' }))
    await act(async () => stale.resolve('stale'))
    expect(result.current).toMatchObject({ status: 'loaded', data: 'fresh' })
  })

  it('an answer that arrives after unmount paints nothing', async () => {
    const late = deferred<string>()
    const { result, unmount } = renderHook(() => useLoadedResource(() => late.promise))
    unmount()
    await act(async () => late.resolve('late'))
    expect(result.current.status).toBe('loading')
  })

  it('a reload after a failure goes back to a skeleton (not the old error) and then shows the new answer', async () => {
    const boom = new ApiError({ status: 500, title: 'x' })
    const retry = deferred<string>()
    let n = 0
    const { result } = renderHook(() => useLoadedResource(() => (n++ === 0 ? Promise.reject(boom) : retry.promise)))
    await waitFor(() => expect(result.current.status).toBe('error'))
    act(() => result.current.reload())
    await waitFor(() => expect(result.current.status).toBe('loading'))
    await act(async () => retry.resolve('again'))
    await waitFor(() => expect(result.current).toMatchObject({ status: 'loaded', data: 'again' }))
  })

  it('every reload loads again, however many in a row', async () => {
    let calls = 0
    const { result } = renderHook(() => useLoadedResource(() => Promise.resolve(++calls)))
    await waitFor(() => expect(result.current).toMatchObject({ data: 1 }))
    act(() => result.current.reload())
    await waitFor(() => expect(result.current).toMatchObject({ data: 2 }))
    act(() => result.current.reload())
    await waitFor(() => expect(result.current).toMatchObject({ data: 3 }))
    act(() => result.current.reload())
    await waitFor(() => expect(result.current).toMatchObject({ data: 4 }))
  })

  it('reads the latest loader at the start of each load, whatever it closed over at the first', async () => {
    const { result, rerender } = renderHook(({ word }) => useLoadedResource(() => Promise.resolve(word)), {
      initialProps: { word: 'first' },
    })
    await waitFor(() => expect(result.current).toMatchObject({ data: 'first' }))
    rerender({ word: 'second' })
    // A new loader alone starts nothing...
    await act(async () => undefined)
    expect(result.current).toMatchObject({ data: 'first' })
    // ...but the next load uses it.
    act(() => result.current.reload())
    await waitFor(() => expect(result.current).toMatchObject({ data: 'second' }))
  })

  it('the failure of a superseded load, or of one that finished after unmount, paints nothing', async () => {
    const stale = deferred<string>()
    const fresh = deferred<string>()
    const answers = [stale, fresh]
    let n = 0
    const first = renderHook(() => useLoadedResource(() => answers[n++]!.promise))
    await act(async () => undefined)
    act(() => first.result.current.reload())
    await act(async () => undefined)
    await act(async () => fresh.resolve('fresh'))
    await waitFor(() => expect(first.result.current).toMatchObject({ status: 'loaded', data: 'fresh' }))
    await act(async () => stale.reject(new Error('late')))
    expect(first.result.current).toMatchObject({ status: 'loaded', data: 'fresh' })

    const late = deferred<string>()
    const gone = renderHook(() => useLoadedResource(() => late.promise))
    gone.unmount()
    await act(async () => late.reject(new Error('late')))
    expect(gone.result.current.status).toBe('loading')
  })

  it('replace swaps in a value, patches the CURRENT one with a function, and does nothing on a resource that is not loaded', async () => {
    const pending = deferred<number>()
    const { result } = renderHook(() => useLoadedResource(() => pending.promise))
    act(() => result.current.replace((value) => value + 1))
    expect(result.current.status).toBe('loading')
    await act(async () => pending.resolve(1))
    await waitFor(() => expect(result.current.status).toBe('loaded'))
    act(() => result.current.replace(10))
    expect(result.current).toMatchObject({ status: 'loaded', data: 10 })
    act(() => result.current.replace((value) => value + 1))
    expect(result.current).toMatchObject({ status: 'loaded', data: 11 })
  })
})
