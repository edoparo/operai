import { catalogGaps } from '@operai/ui'
import { describe, expect, it } from 'vitest'
import { en, it as italian, strings } from './strings'

type Leaf = string | ((...args: never[]) => string)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Every leaf (a string or a sentence function) of a catalog, as a dotted path. */
function leaves(node: unknown, prefix = ''): Record<string, Leaf> {
  if (!isRecord(node)) return prefix === '' ? {} : { [prefix]: node as Leaf }
  return Object.assign(
    {},
    ...Object.entries(node).map(([key, value]) => leaves(value, prefix ? `${prefix}.${key}` : key)),
  )
}

/**
 * Every social-ui key of design § Copy keys that the scaffold (T14) owns, expanded from the table's shorthand, plus the keys
 * the table has to give a name to (listed with their reason). Pages append their own keys in their own tasks.
 */
const DESIGN_KEYS = [
  'appTitle',
  'nav.landmark',
  'nav.metrics',
  'nav.accounts',
  'nav.loading',
  'common.retry',
  'common.dismiss',
  'common.cancel',
  'common.close',
  'common.back',
  'common.denied.heading',
  'common.denied.body',
  'common.authUnavailable.heading',
  'common.authUnavailable.body',
  'common.loadError',
  'common.notMeasured',
  'common.dash',
  'common.opensNewTab',
  'common.accessChanged',
  // T15: the Accounts page, its dialogs, the token states and the OAuth return (design § Copy keys).
  'accounts.heading',
  'accounts.empty.title',
  'accounts.empty.noBrand',
  'accounts.empty.hasBrand',
  'accounts.empty.other',
  'accounts.fact.platform',
  'accounts.fact.brand',
  'accounts.fact.token',
  'accounts.fact.expires',
  'accounts.fact.refreshed',
  'accounts.fact.lastError',
  'accounts.fact.lastSync',
  'accounts.platform.instagram',
  'accounts.archivedBrand',
  'accounts.connect',
  'accounts.reconnect',
  'accounts.changeBrand',
  'accounts.disconnect',
  'accounts.notConfigured',
  'connect.title',
  'connect.brand',
  'connect.noBrand',
  'connect.noBrandLink',
  'connect.body',
  'connect.submit',
  'connect.busy',
  'reconnect.title',
  'reconnect.body',
  'reconnect.confirm',
  'disconnect.title',
  'disconnect.body',
  'disconnect.confirm',
  'disconnect.busy',
  'changeBrand.title',
  'changeBrand.save',
  'changeBrand.saving',
  'flash.connected',
  'flash.reconnected',
  'flash.already',
  'flash.disconnected',
  'flash.brandChanged',
  'brands.title',
  'brands.name',
  'brands.status',
  'brands.active',
  'brands.archived',
  'brands.none',
  'brands.new',
  'brands.rename',
  'brands.archive',
  'brands.saving',
  'brands.noActions',
  'brands.nameLabel',
  'brands.nameRequired',
  'brands.nameTaken',
  'brands.archiveTitle',
  'brands.archiveBody',
  'brands.conflict',
  'token.state.connected',
  'token.state.expiring',
  'token.state.disconnected',
  'token.reason.not_connected',
  'token.reason.token_invalid',
  'token.reason.token_expired',
  'token.reason.key_unavailable',
  'token.reason.disconnected_by_user',
  'token.banner.expiring',
  'token.banner.disconnected',
  'token.banner.lastError',
  'token.banner.askManager',
  'token.banner.label',
  'return.loading.title',
  'return.loading.body',
  'return.code',
  'return.cancelled.title',
  'return.refused.title',
  'return.invalid.title',
  'return.mismatch.title',
  'return.mismatch.body',
  'return.mismatch.bodyNoName',
  'return.scopeMissing.title',
  'return.exchangeFailed.title',
  'return.unavailable.title',
  'return.brandArchived.title',
  'return.noPermission.title',
  'return.authUnavailable.title',
  'return.unconfirmed.title',
  'runs.outcome.running',
  'runs.outcome.ok',
  'runs.outcome.failed',
  'runs.outcome.interrupted',
] as const

const EXTRA_KEYS = [
  // The failure ladder's third-rung banner title, and the two sentences of a failure with no usable Problem code.
  'common.loadErrorTitle',
  'common.unknownError',
  'common.networkError',
  // S6, the not-found panel (the design gives its words as prose).
  'common.notFound.heading',
  'common.notFound.body',
  'common.notFound.link',
] as const

/**
 * The namespaces whose keys a page task owns and tests itself (the `strings.accounts.test.ts` of T15 lists every key it uses; `problem`
 * is checked by problemText.test.ts). A new namespace needs a line here and a test of its own.
 */
const PAGE_NAMESPACES = [
  'problem',
  // T15: Accounts and the OAuth return.
  'accounts',
  'runs',
  'runError',
  'token',
  'brands',
  'connect',
  'reconnect',
  'disconnect',
  'changeBrand',
  'flash',
  'return',
  // T16: the Metrics page (strings/metrics.ts; strings.metrics.test.ts lists the design's keys).
  'metrics',
  'kpi',
  'period',
  'filter',
  'table',
  'type',
  'mark',
  'diag',
  'sync',
  // T17: the media detail drawer and its views chart (strings/detail.ts).
  'detail',
] as const

describe('catalogs (AC-10.1)', () => {
  it('Italian has exactly the keys of English, every sentence a function where English has one', () => {
    expect(catalogGaps(en, italian)).toEqual([])
  })

  it('catalogGaps can fail: it reports a missing key, an extra key, a string for a function and an empty string', () => {
    expect(catalogGaps({ a: 'x', b: { c: 'y' } }, { a: 'x', b: {} })).toEqual(['b.c: missing'])
    expect(catalogGaps({ a: 'x' }, { a: 'x', z: 'y' })).toEqual(['z: not in the reference'])
    expect(catalogGaps({ a: (n: number) => `${n}` }, { a: 'x' })).toEqual(['a: expected a function'])
    expect(catalogGaps({ a: 'x' }, { a: '  ' })).toEqual(['a: empty'])
  })

  it('has every key of the design that the scaffold owns, in both languages', () => {
    const english = leaves(en)
    const translated = leaves(italian)
    for (const key of [...DESIGN_KEYS, ...EXTRA_KEYS]) {
      expect(english[key], `en.${key}`).toBeTruthy()
      expect(translated[key], `it.${key}`).toBeTruthy()
    }
  })

  it('has no key that is neither a design key, a listed extra nor in a namespace a page task owns, so a stray key is noticed (problem.* is checked by problemText.test.ts)', () => {
    const known = new Set<string>([...DESIGN_KEYS, ...EXTRA_KEYS])
    const owned = (key: string) => PAGE_NAMESPACES.some((namespace) => key.startsWith(`${namespace}.`))
    const stray = Object.keys(leaves(en)).filter((key) => !known.has(key) && !owned(key))
    expect(stray).toEqual([])
  })

  it('writes "Postforge" the same in both languages (a proper noun) and translates the sentences of the frame', () => {
    expect(italian.appTitle).toBe(en.appTitle)
    for (const key of [
      'nav.metrics',
      'nav.accounts',
      'common.retry',
      'common.denied.heading',
      'common.notFound.heading',
    ]) {
      expect(leaves(italian)[key], key).not.toBe(leaves(en)[key])
    }
  })

  it('resolves to a catalog: with no <html lang> and an English browser, English', () => {
    expect(strings.appTitle).toBe('Postforge')
    expect(strings.nav.metrics).toBe(en.nav.metrics)
  })
})
