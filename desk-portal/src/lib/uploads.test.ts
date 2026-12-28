/** Which refusal ends the whole run of a new ticket's files, and which costs one file only (design § S5). */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import type { Session } from './session'
import type { ChosenFile } from './types'
import { createUploadStore } from './uploads'

const KEY = 'ann/desk-acme/tk-1'
const FILES = '/desks/desk-acme/tickets/tk-1/files'

const chosen = (name: string): ChosenFile => ({
  fileId: name,
  kind: 'attachment',
  name,
  type: 'text/plain',
  size: 3,
  file: new File(['abc'], name, { type: 'text/plain' }),
})

/** The answer of one step (`upload` for a link, `confirm`) of one file; an error is a refusal. */
type Refuse = (fileId: string, step: string) => Error | Promise<void> | undefined

/** The store with two files to send and no link held, so each one first asks for its own. */
function sending(refuse: Refuse = () => undefined, files = ['a.txt', 'b.txt']) {
  const asked: string[] = []
  const request = (async (path: string) => {
    const [fileId, step] = path.slice(FILES.length + 1).split('/') as [string, string]
    asked.push(`${step} ${fileId}`)
    const refusal = refuse(fileId, step)
    if (refusal instanceof Error) throw refusal
    await refusal
    return { fileId, url: 'https://bucket.test/b', fields: { key: fileId } }
  }) as Session['request']
  const store = createUploadStore()
  const target = { deskId: 'desk-acme', ticketId: 'tk-1', request }
  store.created(KEY, { ...target, files: files.map(chosen), links: [], notice: 'sent' })
  const ended = (rounds = 1) => vi.waitFor(() => expect(store.get(KEY).rounds).toBe(rounds))
  const left = () =>
    store
      .get(KEY)
      .run?.items.filter((item) => !item.done)
      .map((item) => item.name) ?? []
  return { store, target, asked, ended, left }
}

/** What the bucket answers to each post, 204 when the list is used up. */
function bucket(...statuses: number[]) {
  const post = vi.fn(async () => new Response(null, { status: statuses.shift() ?? 204 }))
  vi.stubGlobal('fetch', post)
  return post
}

beforeEach(() => void bucket())

describe('a refusal that stops the whole run: the next file is not asked for', () => {
  it.each([
    [new ApiError(429, 'too_many_requests', { retryAfterSeconds: 600 }), { kind: 'rate', minutes: 10 }],
    [new ApiError(429, 'too_many_requests'), { kind: 'rate', minutes: null }],
    [new ApiError(503, 'storage_unavailable'), { kind: 'storage' }],
    [new ApiError(409, 'upload_expired'), { kind: 'expired' }],
    [new ApiError(409, 'project_not_open'), { kind: 'not_open' }],
    // The session, the desk or the ticket is gone.
    [new ApiError(401, 'sign_in_required'), { kind: 'halt' }],
    [new ApiError(403, 'no_desk'), { kind: 'halt' }],
    [new ApiError(404, 'desk_not_found'), { kind: 'halt' }],
    [new ApiError(404, 'ticket_not_found'), { kind: 'halt' }],
  ])('%s', async (error, stopped) => {
    const run = sending((fileId) => (fileId === 'a.txt' ? error : undefined))
    await run.ended()
    expect(run.asked).toEqual(['upload a.txt'])
    expect(run.store.get(KEY).run).toMatchObject({ progress: null, stopped })
    // Nothing is dropped: both can still be tried again.
    expect(run.left()).toEqual(['a.txt', 'b.txt'])
  })
})

describe('a failure of one file only: the others are still sent', () => {
  it.each([
    ['the confirm finds nothing', 'confirm', new ApiError(409, 'upload_missing')],
    ['the file is not there any more', 'upload', new ApiError(404, 'file_not_found')],
    ['the service is down', 'upload', new ApiError(503, 'tickets_unavailable')],
    ['there is no answer', 'confirm', new ApiError(0, 'network')],
  ])('%s', async (_name, at, error) => {
    const run = sending((fileId, step) => (fileId === 'a.txt' && step === at ? error : undefined))
    await run.ended()
    expect(run.asked.slice(-2)).toEqual(['upload b.txt', 'confirm b.txt'])
    expect(run.store.get(KEY).run).toMatchObject({ progress: null, stopped: null })
    expect(run.left()).toEqual(['a.txt'])
    expect(run.store.get(KEY).notice).toBeNull()
  })

  // A bucket's 401 is not the guest's session, and its 429 is not projects-api's limit.
  it.each([401, 403, 429, 500, 503])('the bucket refuses it twice with %i', async (status) => {
    bucket(status, status)
    const run = sending()
    await run.ended()
    expect(run.asked).toEqual(['upload a.txt', 'upload a.txt', 'upload b.txt', 'confirm b.txt'])
    expect(run.store.get(KEY).run).toMatchObject({ progress: null, stopped: null })
    expect(run.left()).toEqual(['a.txt'])
  })

  it('and once only: the new link takes it', async () => {
    bucket(401)
    const run = sending()
    await run.ended()
    expect(run.asked).toEqual(['upload a.txt', 'upload a.txt', 'confirm a.txt', 'upload b.txt', 'confirm b.txt'])
    expect(run.store.get(KEY).run).toBeNull()
  })
})

describe('what counts as sent, and what is sent once', () => {
  it('counts a file the confirm says is already stored', async () => {
    const run = sending((_fileId, step) => (step === 'confirm' ? new ApiError(409, 'already_stored') : undefined))
    await run.ended()
    expect(run.store.get(KEY)).toMatchObject({ run: null, notice: 'sent' })
  })

  it('starts no second run while one is on its way, nor when nothing is left', async () => {
    const post = bucket()
    let letGo!: () => void
    const held = new Promise<void>((resolve) => (letGo = resolve))
    let first = true
    const run = sending(() => {
      if (!first) return undefined
      first = false
      return held
    })
    run.store.retry(KEY, run.target)
    letGo()
    await run.ended()
    run.store.retry(KEY, run.target)
    expect(run.asked).toEqual(['upload a.txt', 'confirm a.txt', 'upload b.txt', 'confirm b.txt'])
    expect(post).toHaveBeenCalledTimes(2)
  })

  it('says at once that a ticket whose files are all there was sent', () => {
    const run = sending(undefined, [])
    expect(run.store.get(KEY)).toMatchObject({ run: null, notice: 'sent' })
  })
})
