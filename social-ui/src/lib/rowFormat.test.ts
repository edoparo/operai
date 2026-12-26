import { describe, expect, it } from 'vitest'
import { formatNumber } from '@operai/ui'
import { filterRows, metricOf, rateText, signedNumber, typeKey } from './rowFormat'
import { metricsRow } from '../test-support/fakeApi'

describe('typeKey', () => {
  it('names a reel, a story, a post and a carousel (a carousel is a post for the filter, AC-7.4, from the server`s own note)', () => {
    expect(typeKey(metricsRow({ typeGroup: 'reel' }))).toBe('reel')
    expect(typeKey(metricsRow({ typeGroup: 'story' }))).toBe('story')
    expect(typeKey(metricsRow({ typeGroup: 'post' }))).toBe('post')
    expect(
      typeKey(metricsRow({ typeGroup: 'post', notes: { mayStillChange: false, carousel: true, story: null } })),
    ).toBe('carousel')
  })
})

describe('filterRows', () => {
  const rows = [
    metricsRow({ id: 'a', typeGroup: 'reel' }),
    metricsRow({ id: 'b', typeGroup: 'post' }),
    metricsRow({ id: 'c', typeGroup: 'post', notes: { mayStillChange: false, carousel: true, story: null } }),
    metricsRow({ id: 'd', typeGroup: 'story' }),
  ]
  it('keeps every row for All, keeps the server order, and a carousel is a post', () => {
    expect(filterRows(rows, 'all').map((row) => row.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(filterRows(rows, 'post').map((row) => row.id)).toEqual(['b', 'c'])
    expect(filterRows(rows, 'reel').map((row) => row.id)).toEqual(['a'])
    expect(filterRows(rows, 'story').map((row) => row.id)).toEqual(['d'])
  })
  it('never alters a row', () => {
    const before = JSON.stringify(rows)
    filterRows(rows, 'post')
    expect(JSON.stringify(rows)).toBe(before)
  })
})

describe('metricOf', () => {
  it('reads a metric that is present, 0 included, and null for an absent one or no measurement (a dash, never 0)', () => {
    const row = metricsRow({ latest: { takenAt: 't', metrics: { views: 0, reach: 5 } } })
    expect(metricOf(row, 'views')).toBe(0)
    expect(metricOf(row, 'reach')).toBe(5)
    expect(metricOf(row, 'saved')).toBeNull()
    expect(metricOf(row, 'toString')).toBeNull()
    expect(metricOf(metricsRow({ latest: null }), 'views')).toBeNull()
  })
})

describe('rateText and signedNumber', () => {
  it('prints tenths of a percent with one decimal', () => {
    expect(rateText(12)).toBe('1.2%')
    expect(rateText(0)).toBe('0.0%')
    expect(rateText(1000)).toBe('100.0%')
  })
  it('puts the sign in the text', () => {
    expect(signedNumber(120)).toBe('+120')
    expect(signedNumber(-3)).toBe('−3')
    expect(signedNumber(1200)).toBe('+1,200')
  })
})

describe('metricOf and signedNumber, edges (AC-5.1, design S3)', () => {
  it('reads a metric that is not a number as not given (a dash), never as the value the server wrote', () => {
    const row = metricsRow({
      latest: { takenAt: '2026-12-22T10:00:00.000Z', metrics: { views: '12', likes: null, saves: 4 } },
    } as never)
    expect(metricOf(row, 'views')).toBeNull()
    expect(metricOf(row, 'likes')).toBeNull()
    expect(metricOf(row, 'saves')).toBe(4)
  })

  it('puts a sign on a rise only: zero carries none, a fall keeps its minus', () => {
    expect(signedNumber(0)).toBe(formatNumber(0))
    expect(signedNumber(0).startsWith('+')).toBe(false)
    expect(signedNumber(120)).toBe(`+${formatNumber(120)}`)
    expect(signedNumber(-3)).toBe(formatNumber(-3))
  })
})
