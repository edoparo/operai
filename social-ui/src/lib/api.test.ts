import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))

import { ApiError, getJson, sendJson } from './api'

const problemResponse = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers })

beforeEach(() => {
  apiFetch.mockReset()
})

describe('getJson / sendJson', () => {
  it('calls the base URL the shell provides and parses the JSON answer', async () => {
    apiFetch.mockResolvedValue(new Response(JSON.stringify({ ok: 1 }), { status: 200 }))
    await expect(getJson('/v1/me')).resolves.toEqual({ ok: 1 })
    expect(apiFetch).toHaveBeenCalledWith('http://social-api.test/v1/me', undefined)
  })

  it('forwards an abort signal verbatim', async () => {
    apiFetch.mockResolvedValue(new Response('{}', { status: 200 }))
    const { signal } = new AbortController()
    await getJson('/v1/me', { signal })
    expect(apiFetch.mock.calls[0]?.[1]).toEqual({ signal })
  })

  it('resolves undefined for a bodyless 204', async () => {
    apiFetch.mockResolvedValue(new Response(null, { status: 204 }))
    await expect(sendJson('/v1/x', 'POST')).resolves.toBeUndefined()
  })

  it('forwards an If-Match header beside the JSON content type', async () => {
    apiFetch.mockResolvedValue(new Response('{}', { status: 200 }))
    await sendJson('/v1/brands/b1', 'PATCH', { archived: true }, { headers: { 'If-Match': '"3"' } })
    const [, init] = apiFetch.mock.calls[0] as [string, RequestInit]
    expect(init.method).toBe('PATCH')
    expect(init.headers).toEqual({ 'If-Match': '"3"', 'Content-Type': 'application/json' })
  })

  it('sends a JSON body with its content type, and no body header when there is none', async () => {
    apiFetch.mockResolvedValue(new Response('{}', { status: 201 }))
    await sendJson('/v1/brands', 'POST', { name: 'Bytes With Benefits' })
    const [url, init] = apiFetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://social-api.test/v1/brands')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' })
    expect(init.body).toBe('{"name":"Bytes With Benefits"}')

    apiFetch.mockResolvedValue(new Response('{}', { status: 201 }))
    await sendJson('/v1/x', 'POST')
    const [, bare] = apiFetch.mock.calls[1] as [string, RequestInit]
    expect(bare.headers).toEqual({})
    expect(bare.body).toBeUndefined()
  })
})

describe('ApiError', () => {
  it('turns a Problem body into code, detail and extras (currentVersion)', async () => {
    apiFetch.mockResolvedValue(
      problemResponse(
        409,
        {
          type: 'about:blank',
          title: 'Conflict',
          status: 409,
          code: 'version_conflict',
          detail: 'No.',
          currentVersion: 4,
        },
        { 'Retry-After': '7' },
      ),
    )
    const error = (await getJson('/v1/x').catch((e: unknown) => e)) as ApiError
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(409)
    expect(error.code).toBe('version_conflict')
    expect(error.detail).toBe('No.')
    expect(error.extras).toEqual({ currentVersion: 4 })
    expect(error.retryAfterSeconds).toBe(7)
  })

  it('falls back to the HTTP status for an unparseable or non-object body', async () => {
    apiFetch.mockResolvedValueOnce(new Response('<html>', { status: 502 }))
    const html = (await getJson('/v1/x').catch((e: unknown) => e)) as ApiError
    expect(html.status).toBe(502)
    expect(html.code).toBeUndefined()

    apiFetch.mockResolvedValueOnce(problemResponse(500, ['x']))
    const array = (await getJson('/v1/x').catch((e: unknown) => e)) as ApiError
    expect(array.status).toBe(500)
  })

  it('takes title, code and detail only when they are text, and the title from the HTTP status line otherwise', async () => {
    apiFetch.mockResolvedValueOnce(problemResponse(500, { title: 5, code: 7, detail: { a: 1 }, status: 'x' }))
    const odd = (await getJson('/v1/x').catch((e: unknown) => e)) as ApiError
    expect(odd.status).toBe(500)
    expect(odd.code).toBeUndefined()
    expect(odd.detail).toBeUndefined()
    expect(odd.title).toBe('500')
    expect(odd.extras).toEqual({})
    apiFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 'x' }), { status: 503, statusText: 'Service Unavailable' }),
    )
    const named = (await getJson('/v1/x').catch((e: unknown) => e)) as ApiError
    expect(named.title).toBe('Service Unavailable')
    apiFetch.mockResolvedValueOnce(problemResponse(409, { title: 'Conflict', status: 409 }))
    expect(((await getJson('/v1/x').catch((e: unknown) => e)) as ApiError).title).toBe('Conflict')
  })

  it('keeps the standard members of a Problem out of the extras, and every other member in', async () => {
    apiFetch.mockResolvedValue(
      problemResponse(409, {
        type: 'about:blank',
        title: 'T',
        status: 409,
        detail: 'd',
        instance: '/v1/x',
        code: 'c',
        runId: 'run_1',
      }),
    )
    const error = (await getJson('/v1/x').catch((e: unknown) => e)) as ApiError
    expect(error.extras).toEqual({ runId: 'run_1' })
  })

  it.each([
    ['null', 'null'],
    ['a string', '"oops"'],
    ['a number', '5'],
    ['an array', '[{"code":"x"}]'],
  ])('reads %s as a body with nothing in it: the HTTP status, no code, no extras', async (_name, raw) => {
    apiFetch.mockResolvedValue(new Response(raw, { status: 502 }))
    const error = (await getJson('/v1/x').catch((e: unknown) => e)) as ApiError
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(502)
    expect(error.code).toBeUndefined()
    expect(error.extras).toEqual({})
  })

  it.each([
    ['5', 5],
    ['0', 0],
    ['120', 120],
    ['5s', null],
    ['x5', null],
    ['5 s', null],
    ['-5', null],
    ['', null],
  ])('reads a Retry-After of "%s" as %s', async (header, seconds) => {
    apiFetch.mockResolvedValue(problemResponse(429, { status: 429 }, { 'Retry-After': header }))
    const error = (await getJson('/v1/x').catch((e: unknown) => e)) as ApiError
    expect(error.retryAfterSeconds).toBe(seconds)
  })

  it('has no Retry-After when the answer sends none', async () => {
    apiFetch.mockResolvedValue(problemResponse(429, { status: 429 }))
    expect(((await getJson('/v1/x').catch((e: unknown) => e)) as ApiError).retryAfterSeconds).toBeNull()
  })

  it('lets a network failure propagate as it is, not as an ApiError', async () => {
    apiFetch.mockImplementation(async () => {
      throw new TypeError('Failed to fetch')
    })
    const error = await getJson('/v1/x').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(TypeError)
    expect(error).not.toBeInstanceOf(ApiError)
  })

  it('ignores a Retry-After that is not whole seconds', async () => {
    apiFetch.mockResolvedValue(
      problemResponse(503, { status: 503 }, { 'Retry-After': 'Wed, 21 Oct 2026 07:28:00 GMT' }),
    )
    const error = (await getJson('/v1/x').catch((e: unknown) => e)) as ApiError
    expect(error.retryAfterSeconds).toBeNull()
  })
})
