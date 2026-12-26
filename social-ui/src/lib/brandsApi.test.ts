import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))

import { ApiError } from './api'
import { archiveBrand, createBrand, getBrands, readBrands, renameBrand } from './brandsApi'
import { brandView, fakeApi, problem } from '../test-support/fakeApi'

beforeEach(() => {
  apiFetch.mockReset()
})

describe('readBrands', () => {
  it('keeps the server order and drops what no page can use', () => {
    const body = {
      brands: [brandView({ id: 'b2', name: 'Zed' }), { id: 'x' }, null, brandView({ id: 'b1', name: 'Alpha' })],
    }
    expect(readBrands(body).map((brand) => brand.id)).toEqual(['b2', 'b1'])
  })

  it.each([
    ['no id', { name: 'A', archived: false, version: 1 }],
    ['a numeric id', { id: 7, name: 'A', archived: false, version: 1 }],
    ['no name', { id: 'b', archived: false, version: 1 }],
    ['a numeric name', { id: 'b', name: 7, archived: false, version: 1 }],
    ['no archived flag', { id: 'b', name: 'A', version: 1 }],
    ['an archived flag that is not a boolean', { id: 'b', name: 'A', archived: 'no', version: 1 }],
    ['no version (an edit could not be made against it)', { id: 'b', name: 'A', archived: false }],
    ['a version that is not a number', { id: 'b', name: 'A', archived: false, version: '1' }],
  ])('drops a brand with %s and keeps the next one', (_name, bad) => {
    expect(readBrands({ brands: [bad, brandView({ id: 'ok' })] }).map((brand) => brand.id)).toEqual(['ok'])
  })

  it('reads a body it cannot understand as no brand', () => {
    expect(readBrands(null)).toEqual([])
    expect(readBrands({ brands: 'no' })).toEqual([])
  })
})

describe('requests', () => {
  it('GET /v1/brands', async () => {
    apiFetch.mockImplementation(fakeApi({ 'GET /v1/brands': () => ({ status: 200, body: { brands: [brandView()] } }) }))
    expect(await getBrands()).toHaveLength(1)
  })

  it('creates with the trimmed name only', async () => {
    apiFetch.mockImplementation(
      fakeApi({ 'POST /v1/brands': () => ({ status: 201, body: brandView({ name: 'New' }) }) }),
    )
    const created = await createBrand('  New ')
    expect(created.name).toBe('New')
    const [url, init] = apiFetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://social-api.test/v1/brands')
    expect(JSON.parse(String(init.body))).toEqual({ name: 'New' })
  })

  it('renames with If-Match of the version and only the name', async () => {
    apiFetch.mockImplementation(fakeApi({ 'PATCH /v1/brands/b1': () => ({ status: 200, body: brandView() }) }))
    await renameBrand('b1', 4, ' Other ')
    const [, init] = apiFetch.mock.calls[0] as [string, RequestInit]
    expect((init.headers as Record<string, string>)['If-Match']).toBe('"4"')
    expect(JSON.parse(String(init.body))).toEqual({ name: 'Other' })
  })

  it('archives with If-Match and archived: true only', async () => {
    apiFetch.mockImplementation(fakeApi({ 'PATCH /v1/brands/b1': () => ({ status: 200, body: brandView() }) }))
    await archiveBrand('b1', 2)
    const [, init] = apiFetch.mock.calls[0] as [string, RequestInit]
    expect((init.headers as Record<string, string>)['If-Match']).toBe('"2"')
    expect(JSON.parse(String(init.body))).toEqual({ archived: true })
  })

  it('throws the Problem as an ApiError with its code', async () => {
    apiFetch.mockImplementation(fakeApi({ 'POST /v1/brands': () => problem(409, 'brand_name_taken') }))
    await expect(createBrand('x')).rejects.toMatchObject({ status: 409, code: 'brand_name_taken' })
    await expect(createBrand('x')).rejects.toBeInstanceOf(ApiError)
  })
})
