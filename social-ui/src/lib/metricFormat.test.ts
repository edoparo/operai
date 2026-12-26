/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest'
import { metricLines } from './metricFormat'
import { strings } from '../strings'

const names = (metrics: Record<string, number>) => metricLines(metrics).map((line) => line.name)
const valueOf = (metrics: Record<string, number>, name: string) =>
  metricLines(metrics).find((line) => line.name === name)?.value

describe('metricLines (design S4 Figures)', () => {
  it('lists every metric the measurement holds, in the fixed order, and nothing it does not hold (never a 0)', () => {
    expect(names({ shares: 3, views: 10, saved: 2 })).toEqual(['views', 'saved', 'shares'])
    expect(names({})).toEqual([])
  })

  it('orders all thirteen known metrics, then navigation parts, then an unknown name by name', () => {
    const everything = {
      profile_visits: 1,
      zeta_unknown: 1,
      follows: 1,
      navigation_swipe_forward: 4,
      navigation: 9,
      replies: 1,
      ig_reels_video_view_total_time: 1,
      ig_reels_avg_watch_time: 1,
      total_interactions: 1,
      shares: 1,
      saved: 1,
      comments: 1,
      likes: 1,
      reach: 1,
      views: 1,
      alpha_unknown: 1,
    }
    expect(names(everything)).toEqual([
      'views',
      'reach',
      'likes',
      'comments',
      'saved',
      'shares',
      'total_interactions',
      'ig_reels_avg_watch_time',
      'ig_reels_video_view_total_time',
      'replies',
      'navigation',
      'navigation_swipe_forward',
      'follows',
      'profile_visits',
      'alpha_unknown',
      'zeta_unknown',
    ])
  })

  it('labels a known metric from the catalog and marks an unknown one to be shown by its own name', () => {
    const lines = metricLines({ views: 5, alpha_unknown: 2 })
    expect(lines[0]).toMatchObject({ name: 'views', label: strings.detail.metric.views, known: true })
    expect(lines[1]).toMatchObject({ name: 'alpha_unknown', label: 'alpha_unknown', known: false })
  })

  it('orders the navigation parts by name, whatever order they arrive in, and unknown names the same', () => {
    expect(
      names({ navigation_tap_exit: 1, navigation_swipe_forward: 1, navigation_tap_back: 1, navigation_swipe_back: 1 }),
    ).toEqual(['navigation_swipe_back', 'navigation_swipe_forward', 'navigation_tap_back', 'navigation_tap_exit'])
    expect(names({ zz: 1, aa: 1, mm: 1, bb: 1, yy: 1 })).toEqual(['aa', 'bb', 'mm', 'yy', 'zz'])
  })

  it('reads a navigation part only when the name STARTS with navigation_, and counts it as a known line', () => {
    expect(metricLines({ xnavigation_a: 1 })[0]).toMatchObject({ label: 'xnavigation_a', known: false })
    expect(metricLines({ navigation_tap_exit: 1 })[0]).toMatchObject({ known: true })
  })

  it('labels a navigation part with its part name', () => {
    const line = metricLines({ navigation_tap_exit: 2 })[0]
    expect(line.label).toBe(strings.detail.navigationPart('tap exit'))
  })

  it('counts through the library number formatter', () => {
    expect(valueOf({ views: 1234567 }, 'views')).toBe('1,234,567')
  })

  it('shows the average watch time in seconds with one decimal and the total watch time in minutes (AC-7.8)', () => {
    expect(valueOf({ ig_reels_avg_watch_time: 8200 }, 'ig_reels_avg_watch_time')).toBe('8.2 s')
    expect(valueOf({ ig_reels_avg_watch_time: 8149 }, 'ig_reels_avg_watch_time')).toBe('8.1 s')
    expect(valueOf({ ig_reels_avg_watch_time: 0 }, 'ig_reels_avg_watch_time')).toBe('0.0 s')
    expect(valueOf({ ig_reels_video_view_total_time: 3_600_000 }, 'ig_reels_video_view_total_time')).toBe('60 min')
    expect(valueOf({ ig_reels_video_view_total_time: 90_000 }, 'ig_reels_video_view_total_time')).toBe('2 min')
  })
})
