/**
 * brandsApi — the brand routes (specs/20261222-postforge plan § API contracts; AC-1.1, AC-1.2).
 *
 *   GET   /v1/brands            200 { brands: BrandView[] }  archived included and flagged, in the server's order
 *                               (active first, then by name ignoring case: never re-sorted in the browser, design F2)
 *   POST  /v1/brands            201 BrandView     409 `brand_name_taken`                                   (M)
 *   PATCH /v1/brands/{id}       200 BrandView     `If-Match`; `{ name }` or `{ archived: true }`; 404, 409
 *                               `brand_name_taken` / `version_conflict`, 428                               (M)
 */
import { getJson, sendJson } from './api'
import { ifMatch } from './ifMatch'
import type { BrandView } from './types'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isBrand = (item: unknown): item is BrandView =>
  isRecord(item) &&
  typeof item.id === 'string' &&
  typeof item.name === 'string' &&
  typeof item.archived === 'boolean' &&
  typeof item.version === 'number'

/** Reads `GET /v1/brands`: a body this build cannot read is no brand, and an item it cannot use is dropped. */
export function readBrands(body: unknown): BrandView[] {
  const list = isRecord(body) && Array.isArray(body.brands) ? body.brands : []
  return list.filter(isBrand)
}

export const getBrands = async (init?: RequestInit): Promise<BrandView[]> =>
  readBrands(await getJson<unknown>('/v1/brands', init))

export const createBrand = (name: string): Promise<BrandView> =>
  sendJson<BrandView>('/v1/brands', 'POST', { name: name.trim() })

export const renameBrand = (id: string, version: number, name: string): Promise<BrandView> =>
  sendJson<BrandView>(
    `/v1/brands/${encodeURIComponent(id)}`,
    'PATCH',
    { name: name.trim() },
    {
      headers: { 'If-Match': ifMatch(version) },
    },
  )

export const archiveBrand = (id: string, version: number): Promise<BrandView> =>
  sendJson<BrandView>(
    `/v1/brands/${encodeURIComponent(id)}`,
    'PATCH',
    { archived: true },
    {
      headers: { 'If-Match': ifMatch(version) },
    },
  )
