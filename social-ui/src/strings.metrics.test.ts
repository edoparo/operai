import { describe, expect, it } from 'vitest'
import { metricsEn, metricsIt } from './strings/metrics'

type Leaf = string | ((...args: never[]) => string)
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const leaves = (node: unknown, prefix = ''): Record<string, Leaf> =>
  isRecord(node)
    ? Object.assign({}, ...Object.entries(node).map(([key, value]) => leaves(value, prefix ? `${prefix}.${key}` : key)))
    : { [prefix]: node as Leaf }

/** The keys of design § Copy keys that the Metrics page (T16) owns, expanded from the table's shorthand. */
const DESIGN_KEYS = [
  'metrics.heading',
  'metrics.lead',
  'metrics.account.label',
  'metrics.account.showing',
  'metrics.account.unavailable',
  'metrics.empty.title',
  'metrics.empty.manager',
  'metrics.empty.other',
  'metrics.noData.title',
  'metrics.noData.body',
  'kpi.followers',
  'kpi.views',
  'kpi.savesShares',
  'kpi.up',
  'kpi.down',
  'kpi.flat',
  'kpi.trendLater',
  'kpi.noMeasure',
  'kpi.fromMedia',
  'kpi.noMedia',
  'kpi.sameMedia',
  'kpi.asOf',
  'kpi.fixedNote',
  'period.label',
  'period.hint',
  'period.option',
  'period.loading',
  'period.showing',
  'period.loadError',
  'period.empty.title',
  'period.empty.longer',
  'period.empty.none',
  'filter.label',
  'filter.hint',
  'filter.all',
  'filter.reels',
  'filter.posts',
  'filter.stories',
  'filter.shown',
  'filter.empty',
  'table.caption',
  'table.media',
  'table.views',
  'table.reach',
  'table.saves',
  'table.shares',
  'table.comments',
  'table.diagnosis',
  'table.open',
  'table.noCaption',
  'table.rateOfReach',
  'table.rateOfViews',
  'table.footnote',
  'type.reel',
  'type.post',
  'type.carousel',
  'type.story',
  'mark.live',
  'mark.final',
  'mark.mayChange',
  'diag.awaiting',
  'diag.tooFew',
  'diag.inLine',
  'diag.generic',
  'diag.reason.story_ended_unread',
  'diag.reason.outside_tracking_window',
  'diag.reason.no_platform_data',
  'diag.label.views',
  'diag.label.saved',
  'diag.label.comments',
  'diag.label.likes',
  'diag.label.shares',
  'diag.advice.views',
  'diag.advice.saved',
  'diag.advice.comments',
  'diag.advice.likes',
  'diag.advice.shares',
  'sync.title',
  'sync.hint',
  'sync.never',
  'sync.last',
  'sync.counts',
  'sync.now',
  'sync.busy',
  'sync.reason.running',
  'sync.reason.throttled',
  'sync.reason.disconnected',
  'sync.started',
  'sync.finishedOk',
  'sync.finishedFailed',
  'sync.stale',
  'sync.pollFailed',
  'sync.warning.stories_unavailable',
  'sync.failedLast',
]

describe('the Metrics page copy (AC-10.1)', () => {
  const en = leaves(metricsEn)
  const it_ = leaves(metricsIt)

  it('has every key of the design in English and in Italian, never empty', () => {
    for (const key of DESIGN_KEYS) {
      expect(en[key], `en.${key}`).toBeTruthy()
      expect(it_[key], `it.${key}`).toBeTruthy()
    }
  })

  it('has the same keys in both languages, a function wherever English has one with the same arity', () => {
    expect(Object.keys(it_).sort()).toEqual(Object.keys(en).sort())
    for (const key of Object.keys(en)) {
      expect(typeof it_[key], key).toBe(typeof en[key])
      if (typeof en[key] === 'function')
        expect((it_[key] as () => string).length, key).toBe((en[key] as () => string).length)
    }
  })

  it('translates the sentences (Italian differs from English for every sentence but the proper nouns)', () => {
    for (const key of [
      'metrics.heading',
      'kpi.followers',
      'table.footnote',
      'diag.awaiting',
      'sync.now',
      'period.hint',
    ]) {
      expect(it_[key], key).not.toBe(en[key])
    }
  })

  it('writes the 48-hour note and the 60-day note in the footnote, in both languages', () => {
    expect(metricsEn.table.footnote).toMatch(/48 hours/)
    expect(metricsEn.table.footnote).toMatch(/60 days/)
    expect(metricsIt.table.footnote).toMatch(/48 ore/)
    expect(metricsIt.table.footnote).toMatch(/60 giorni/)
  })
})

describe('counts take a singular and a plural (QE D5)', () => {
  it('reads "1 story", never "1 stories", in the Sync card, in English and Italian', () => {
    expect(metricsEn.sync.counts(5, 1, 6)).toBe('5 media, 1 story, 6 snapshots')
    expect(metricsEn.sync.counts(1, 0, 1)).toBe('1 media item, 0 stories, 1 snapshot')
    expect(metricsIt.sync.counts(5, 1, 6)).toBe('5 contenuti, 1 storia, 6 misure')
    expect(metricsIt.sync.counts(1, 0, 1)).toBe('1 contenuto, 0 storie, 1 misura')
  })

  it('reads one item in the lead, the period line and the filter line, in both languages', () => {
    expect(metricsEn.metrics.lead(1, 60)).toBe('1 media item in the last 60 days')
    expect(metricsEn.metrics.lead(3, 60)).toBe('3 media in the last 60 days')
    expect(metricsEn.period.showing(1, 30)).toBe('Showing 1 media item from the last 30 days')
    expect(metricsIt.metrics.lead(1, 60)).toBe('1 contenuto negli ultimi 60 giorni')
    expect(metricsIt.period.showing(1, 30)).toBe('Mostrato 1 contenuto degli ultimi 30 giorni')
    expect(metricsIt.period.showing(2, 30)).toBe('Mostrati 2 contenuti degli ultimi 30 giorni')
    for (const filter of ['all', 'reel', 'post', 'story'] as const) {
      expect(metricsEn.filter.noun(filter, 1)).toBe(metricsEn.filter.singular[filter])
      expect(metricsEn.filter.noun(filter, 2)).toBe(metricsEn.filter.plural[filter])
      expect(metricsIt.filter.noun(filter, 1)).toBe(metricsIt.filter.singular[filter])
    }
    expect(metricsEn.filter.shown(1, metricsEn.filter.noun('story', 1))).toBe('Showing 1 story')
    expect(metricsIt.filter.shown(1, metricsIt.filter.noun('story', 1))).toBe('Mostrato 1 storia')
  })
})
