/**
 * @vitest-environment jsdom
 *
 * Settings of specs/20261102-crm-offer-document: the letterhead (three-call upload), the offer-template
 * list and the template editor, through the real router and request code.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { RouterProvider } from '@tanstack/react-router'
import CrmShell from '../components/CrmShell'
import { createAppRouter } from '../router'
import { ADA, fakeApi } from '../test-support/fakeApi'
import type { FakeHandler } from '../test-support/fakeApi'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({
  apiFetch,
  getCrmApiBaseUrl: () => 'http://crm-api.test',
  getAuthBaseUrl: () => 'http://auth.test',
  useSession: () => ({ data: { user: { id: 'u-ada' } } }),
}))

const MANAGER = { deal: ['welld_ch'], financials: true, managesAll: false, canErase: false }

const PROFILE = {
  entity: 'welld_ch',
  legalName: 'wellD SA',
  addressLines: ['Via Nassa 1'],
  vatNumber: null,
  iban: null,
  offerTermsEn: null,
  offerTermsIt: null,
  placeOfIssue: 'Lugano',
  letterhead: null,
  updatedAt: '2026-11-01T09:00:00.000Z',
}

const TEMPLATE = {
  id: 't1',
  entity: 'welld_ch',
  name: 'Fixed price',
  language: 'it',
  salutation: 'Gentile Cliente,',
  opening: 'Facciamo seguito all’incontro.',
  sections: [
    { heading: 'Oggetto', body: 'Sviluppo.', costs: false },
    { heading: 'Corrispettivo', body: '', costs: true },
    { heading: 'Validità', body: '30 giorni.', costs: false },
  ],
  costLines: [
    { description: 'Sviluppo', kind: 'one_off', amount: 'deal', quantity: 1 },
    { description: 'Manutenzione', kind: 'yearly', amount: { cents: 120_000 }, quantity: 1 },
    { description: 'Sconto', kind: 'discount', amount: { percentBp: 500 }, quantity: 1 },
  ],
  costColumns: { position: true, unit: false },
  showTotal: false,
  acceptanceLabel: null,
  annex: true,
  version: 3,
  archived: false,
  updatedBy: ADA,
  updatedAt: '2026-10-30T10:00:00.000Z',
  createdAt: '2026-10-01T10:00:00.000Z',
}

const body = (init: RequestInit | undefined) => JSON.parse(String(init?.body)) as Record<string, unknown>
const header = (init: RequestInit | undefined, name: string) =>
  (init?.headers as Record<string, string> | undefined)?.[name] ?? null

const open = (path: string, extra: Record<string, FakeHandler> = {}, scope = MANAGER) => {
  apiFetch.mockImplementation(
    fakeApi({
      'GET /scope': () => ({ status: 200, body: scope }),
      'GET /entity-profiles': () => ({ status: 200, body: { items: [PROFILE] } }),
      'GET /offer-templates': () => ({ status: 200, body: { items: [TEMPLATE] } }),
      ...extra,
    }),
  )
  window.history.pushState(null, '', path)
  render(<RouterProvider router={createAppRouter(undefined, CrmShell)} />)
}

beforeEach(() => {
  window.scrollTo = () => undefined
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('letterhead (AC-2.5)', () => {
  const pdf = (name = 'letterhead.pdf', size = 1000) => {
    const file = new File(['%PDF'], name, { type: 'application/pdf' })
    Object.defineProperty(file, 'size', { value: size })
    return file
  }
  const pick = async (file: File) => {
    const input = await screen.findByTestId('crm-letterhead-welld_ch-file')
    fireEvent.change(input, { target: { files: [file] } })
  }

  it('uploads in three calls: start, bucket without the token, confirm with the key; then shows who and when', async () => {
    const order: string[] = []
    let confirmed: Record<string, unknown> | null = null
    const bucket = vi.fn(async (url: string, init?: RequestInit) => {
      order.push('bucket')
      expect(init?.headers).toBeUndefined()
      expect((init?.body as FormData).get('key')).toBe('letterheads/welld_ch/x.pdf')
      expect((init?.body as FormData).get('file')).toBeInstanceOf(Blob)
      void url
      return new Response(null, { status: 204 })
    })
    vi.stubGlobal('fetch', bucket)
    open('/settings', {
      'POST /entity-profiles/welld_ch/letterhead': () => {
        order.push('start')
        return {
          status: 201,
          body: {
            key: 'letterheads/welld_ch/x.pdf',
            upload: { url: 'https://bucket.test/up', fields: { key: 'letterheads/welld_ch/x.pdf' } },
          },
        }
      },
      'POST /entity-profiles/welld_ch/letterhead/confirm': (_url, init) => {
        order.push('confirm')
        confirmed = body(init)
        return {
          status: 200,
          body: { ...PROFILE, letterhead: { uploadedBy: ADA, uploadedAt: '2026-11-02T09:00:00.000Z' } },
        }
      },
    })
    expect((await screen.findByTestId('crm-letterhead-welld_ch')).textContent).toContain('No letterhead uploaded yet')
    await pick(pdf())
    await waitFor(() => expect(order).toEqual(['start', 'bucket', 'confirm']))
    expect(confirmed).toEqual({ key: 'letterheads/welld_ch/x.pdf' })
    expect(String(bucket.mock.calls[0]![0])).toBe('https://bucket.test/up')
    expect(apiFetch.mock.calls.some(([url]) => String(url).includes('bucket.test'))).toBe(false)
    expect((await screen.findByTestId('crm-letterhead-welld_ch-by')).textContent).toBe(
      'Uploaded by Ada Lovelace (You) on 02.11.2026',
    )
    expect(screen.getByTestId('crm-letterhead-welld_ch-upload').textContent).toBe('Replace letterhead')
  })

  it('refuses a non-PDF or a file over 5 MiB before any request', async () => {
    const bucket = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', bucket)
    open('/settings')
    await screen.findByTestId('crm-letterhead-welld_ch')
    // Other Settings cards issue their own reads while the page settles, so the total call count moves; what must
    // stay at zero is every request that would start or confirm an upload (any non-GET, anything on the letterhead
    // routes) and any call to the bucket.
    const uploadRequests = () =>
      apiFetch.mock.calls.filter(
        ([url, init]) => String(url).includes('/letterhead') || String(init?.method ?? 'GET').toUpperCase() !== 'GET',
      )
    await pick(new File(['x'], 'a.png', { type: 'image/png' }))
    expect((await screen.findByTestId('crm-letterhead-welld_ch-error')).textContent).toContain('Choose a PDF file')
    await pick(pdf('big.pdf', 5 * 1024 * 1024 + 1))
    await waitFor(() =>
      expect(screen.getByTestId('crm-letterhead-welld_ch-error').textContent).toContain('larger than 5 MiB'),
    )
    expect(uploadRequests()).toEqual([])
    expect(bucket).not.toHaveBeenCalled()
  })

  it.each([
    ['page_count', 'exactly one page'],
    ['not_a4', 'must be A4'],
    ['not_pdf', 'not a readable PDF'],
    ['unembeddable', 'cannot be used as a background'],
    ['too_large', 'larger than 5 MiB'],
    // security M-4, DD-76: the four refusals of the decoded-size bound say one thing
    ['too_complex', 'too complex to be used as a letterhead. Export it again as a plain PDF.'],
    ['decoded_too_large', 'too complex to be used as a letterhead. Export it again as a plain PDF.'],
    ['image_too_large', 'too complex to be used as a letterhead. Export it again as a plain PDF.'],
    ['unbounded_stream', 'too complex to be used as a letterhead. Export it again as a plain PDF.'],
  ])('shows the reason %s inline and keeps the page usable', async (reason, text) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 204 })),
    )
    open('/settings', {
      'POST /entity-profiles/welld_ch/letterhead': () => ({
        status: 201,
        body: { key: 'letterheads/welld_ch/x.pdf', upload: { url: 'https://bucket.test/up', fields: {} } },
      }),
      'POST /entity-profiles/welld_ch/letterhead/confirm': () => ({
        status: 422,
        body: { status: 422, title: 'Unprocessable', code: 'letterhead_invalid', reason, detail: 'x' },
      }),
    })
    await pick(pdf())
    expect((await screen.findByTestId('crm-letterhead-welld_ch-error')).textContent).toContain(text)
    expect((screen.getByTestId('crm-letterhead-welld_ch-upload') as HTMLButtonElement).disabled).toBe(false)
  })

  it('cannot upload before the profile exists, and downloads through a short-lived link', async () => {
    const openTab = vi.fn()
    vi.stubGlobal('open', openTab)
    open('/settings', { 'GET /entity-profiles': () => ({ status: 200, body: { items: [] } }) })
    await screen.findByTestId('crm-letterhead-welld_ch')
    expect((screen.getByTestId('crm-letterhead-welld_ch-upload') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByTestId('crm-letterhead-welld_ch').textContent).toContain('Save the profile above first')
    cleanup()
    open('/settings', {
      'GET /entity-profiles': () => ({
        status: 200,
        body: { items: [{ ...PROFILE, letterhead: { uploadedBy: ADA, uploadedAt: '2026-11-02T09:00:00.000Z' } }] },
      }),
      'GET /entity-profiles/welld_ch/letterhead': () => ({ status: 200, body: { url: 'https://files.test/l.pdf' } }),
    })
    fireEvent.click(await screen.findByTestId('crm-letterhead-welld_ch-download'))
    await waitFor(() => expect(openTab).toHaveBeenCalledWith('https://files.test/l.pdf', '_blank', 'noopener'))
  })
})

describe('letterhead the service now refuses (security M-4, DD-76, design S12b)', () => {
  const STORED = { ...PROFILE, letterhead: { uploadedBy: ADA, uploadedAt: '2026-11-02T09:00:00.000Z' } }
  const problem = (status: number, code: string, extras: Record<string, unknown> = {}) => ({
    status,
    body: { status, title: 'Problem', code, detail: 'x', ...extras },
  })

  it('a 409 letterhead_unusable on Download says to upload it again, opens nothing, and leaves Replace usable', async () => {
    const openTab = vi.fn()
    vi.stubGlobal('open', openTab)
    open('/settings', {
      'GET /entity-profiles': () => ({ status: 200, body: { items: [STORED] } }),
      'GET /entity-profiles/welld_ch/letterhead': () =>
        problem(409, 'letterhead_unusable', { entity: 'welld_ch', reason: 'decoded_too_large' }),
    })
    fireEvent.click(await screen.findByTestId('crm-letterhead-welld_ch-download'))
    const banner = await screen.findByTestId('crm-letterhead-welld_ch-error')
    expect(banner.textContent).toContain('This letterhead can no longer be used. Upload it again.')
    expect(banner.textContent).not.toContain('decoded_too_large')
    expect(openTab).not.toHaveBeenCalled()
    const replace = screen.getByTestId('crm-letterhead-welld_ch-upload') as HTMLButtonElement
    expect(replace.textContent).toBe('Replace letterhead')
    expect(replace.disabled).toBe(false)
  })

  describe.each([
    ['pdf_check_busy', 'The check of uploaded PDFs is busy. Try again in a moment.'],
    ['pdf_check_unavailable', 'The PDF could not be checked right now. Try again.'],
  ])('a 503 %s from the isolated PDF check', (code, line) => {
    const raw = 'Too many files are being checked right now.'

    it('at the confirm says it in our own words, not the server detail, and Replace stays usable', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(null, { status: 204 })),
      )
      open('/settings', {
        'POST /entity-profiles/welld_ch/letterhead': () => ({
          status: 201,
          body: { key: 'letterheads/welld_ch/x.pdf', upload: { url: 'https://bucket.test/up', fields: {} } },
        }),
        'POST /entity-profiles/welld_ch/letterhead/confirm': () => problem(503, code, { detail: raw }),
      })
      fireEvent.change(await screen.findByTestId('crm-letterhead-welld_ch-file'), {
        target: { files: [new File(['%PDF'], 'letterhead.pdf', { type: 'application/pdf' })] },
      })
      const banner = await screen.findByTestId('crm-letterhead-welld_ch-error')
      expect(banner.textContent).toContain(line)
      expect(banner.textContent).not.toContain('Too many files')
      expect((screen.getByTestId('crm-letterhead-welld_ch-upload') as HTMLButtonElement).disabled).toBe(false)
    })

    it('at the download says it in our own words, opens nothing', async () => {
      const openTab = vi.fn()
      vi.stubGlobal('open', openTab)
      open('/settings', {
        'GET /entity-profiles': () => ({ status: 200, body: { items: [STORED] } }),
        'GET /entity-profiles/welld_ch/letterhead': () => problem(503, code, { detail: raw }),
      })
      fireEvent.click(await screen.findByTestId('crm-letterhead-welld_ch-download'))
      const banner = await screen.findByTestId('crm-letterhead-welld_ch-error')
      expect(banner.textContent).toContain(line)
      expect(banner.textContent).not.toContain('Too many files')
      expect(openTab).not.toHaveBeenCalled()
    })
  })

  describe('confirming an upload key that was already spent (409 upload_missing)', () => {
    const file = () => new File(['%PDF'], 'letterhead.pdf', { type: 'application/pdf' })
    const arrange = (afterwards: () => { status: number; body: unknown }) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(null, { status: 204 })),
      )
      let listed = 0
      const listing = vi.fn(() => {
        listed += 1
        return listed === 1 ? { status: 200, body: { items: [PROFILE] } } : afterwards()
      })
      open('/settings', {
        'GET /entity-profiles': listing,
        'POST /entity-profiles/welld_ch/letterhead': () => ({
          status: 201,
          body: {
            key: 'letterheads/welld_ch/x.pdf',
            upload: { url: 'https://bucket.test/up', fields: { key: 'letterheads/welld_ch/x.pdf' } },
          },
        }),
        'POST /entity-profiles/welld_ch/letterhead/confirm': () => problem(409, 'upload_missing'),
      })
      return listing
    }
    const pick = async () =>
      fireEvent.change(await screen.findByTestId('crm-letterhead-welld_ch-file'), { target: { files: [file()] } })

    it('refetches the profile and, when it now holds the letterhead, shows it as uploaded (no error)', async () => {
      const listing = arrange(() => ({ status: 200, body: { items: [STORED] } }))
      await screen.findByTestId('crm-letterhead-welld_ch')
      await pick()
      expect((await screen.findByTestId('crm-letterhead-welld_ch-by')).textContent).toBe(
        'Uploaded by Ada Lovelace (You) on 02.11.2026',
      )
      expect(screen.queryByTestId('crm-letterhead-welld_ch-error')).toBeNull()
      expect(screen.getByText('Letterhead uploaded.')).not.toBeNull()
      expect(listing).toHaveBeenCalledTimes(2)
    })

    it('says the file did not arrive when the refetched profile still has none', async () => {
      arrange(() => ({ status: 200, body: { items: [PROFILE] } }))
      await screen.findByTestId('crm-letterhead-welld_ch')
      await pick()
      expect((await screen.findByTestId('crm-letterhead-welld_ch-error')).textContent).toContain(
        'The file did not reach storage. Try again.',
      )
      expect(screen.queryByTestId('crm-letterhead-welld_ch-by')).toBeNull()
    })

    it('says the same when the refetch itself fails', async () => {
      arrange(() => problem(503, 'storage_unavailable'))
      await screen.findByTestId('crm-letterhead-welld_ch')
      await pick()
      expect((await screen.findByTestId('crm-letterhead-welld_ch-error')).textContent).toContain(
        'The file did not reach storage. Try again.',
      )
    })

    it('does not mistake a letterhead that was already there for the one just sent', async () => {
      // the profile held a letterhead before the upload and still holds the same one: nothing was replaced
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(null, { status: 204 })),
      )
      open('/settings', {
        'GET /entity-profiles': () => ({ status: 200, body: { items: [STORED] } }),
        'POST /entity-profiles/welld_ch/letterhead': () => ({
          status: 201,
          body: { key: 'letterheads/welld_ch/x.pdf', upload: { url: 'https://bucket.test/up', fields: {} } },
        }),
        'POST /entity-profiles/welld_ch/letterhead/confirm': () => problem(409, 'upload_missing'),
      })
      await screen.findByTestId('crm-letterhead-welld_ch-by')
      await pick()
      expect((await screen.findByTestId('crm-letterhead-welld_ch-error')).textContent).toContain(
        'The file did not reach storage. Try again.',
      )
    })
  })
})

describe('template list (US-2)', () => {
  it('shows name, language and last update, and loads archived ones on request', async () => {
    const queries: string[] = []
    open('/settings', {
      'GET /offer-templates': (url) => {
        queries.push(url.search)
        return {
          status: 200,
          body: {
            items:
              url.searchParams.get('includeArchived') === 'true'
                ? [TEMPLATE, { ...TEMPLATE, id: 't2', name: 'Old one', archived: true }]
                : [TEMPLATE],
          },
        }
      },
    })
    const table = await screen.findByTestId('crm-templates-welld_ch-table')
    const row = within(table).getAllByRole('row')[1]!
    expect(row.textContent).toContain('Fixed price')
    expect(row.textContent).toContain('Italian')
    expect(row.textContent).toContain('30.10.2026')
    expect(queries[0]).toBe('?entity=welld_ch&includeArchived=false&formats=wizard')
    fireEvent.click(screen.getByTestId('crm-templates-welld_ch-archived'))
    expect(await screen.findByTestId('crm-template-restore-t2')).not.toBeNull()
    expect(queries.at(-1)).toBe('?entity=welld_ch&includeArchived=true&formats=wizard')
    expect(screen.queryByTestId('crm-template-restore-t1')).toBeNull()
  })

  it('archives with the row’s version as If-Match and reloads; duplicate opens the copy', async () => {
    const calls: string[] = []
    open('/settings', {
      'POST /offer-templates/t1/archive': (_url, init) => {
        calls.push(`archive ${header(init, 'If-Match')}`)
        return { status: 200, body: { ...TEMPLATE, archived: true, version: 4 } }
      },
      'POST /offer-templates/t1/duplicate': (_url, init) => {
        calls.push(`duplicate ${init?.body === undefined}`)
        return { status: 201, body: { ...TEMPLATE, id: 't9', name: 'Fixed price (copy)' } }
      },
    })
    fireEvent.click(await screen.findByTestId('crm-template-archive-t1'))
    expect(await screen.findByText('Template Fixed price archived.')).not.toBeNull()
    fireEvent.click(await screen.findByTestId('crm-template-duplicate-t1'))
    await waitFor(() => expect(window.location.pathname).toBe('/settings/templates/t9'))
    expect(calls).toEqual(['archive "3"', 'duplicate true'])
  })

  it('a stale archive reloads the list and explains', async () => {
    open('/settings', {
      'POST /offer-templates/t1/archive': () => ({
        status: 409,
        body: { status: 409, title: 'Conflict', code: 'version_conflict', detail: 'x' },
      }),
    })
    fireEvent.click(await screen.findByTestId('crm-template-archive-t1'))
    expect((await screen.findByTestId('crm-templates-error')).textContent).toContain('Someone else changed this record')
  })
})
