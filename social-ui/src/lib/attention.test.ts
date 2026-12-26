import { describe, expect, it } from 'vitest'
import { bannerOrder, needsAttention } from './attention'
import { accountView } from '../test-support/fakeApi'
import type { AccountView } from './types'

const withState = (id: string, state: AccountView['token']['state']) =>
  accountView({ id, username: id, token: { ...accountView().token, state } })

describe('bannerOrder (design F8, R-D20)', () => {
  const list = [
    withState('a', 'connected'),
    withState('b', 'expiring'),
    withState('c', 'disconnected'),
    withState('d', 'expiring'),
  ]

  it('has a banner for every account that is not connected and none for one that is (AC-2.14)', () => {
    expect(list.map(needsAttention)).toEqual([false, true, true, true])
    expect(bannerOrder(list).map((a) => a.id)).toEqual(['b', 'c', 'd'])
  })

  it('puts the chosen account first and keeps the server order for the rest', () => {
    expect(bannerOrder(list, 'd').map((a) => a.id)).toEqual(['d', 'b', 'c'])
  })

  it('ignores a chosen account that needs nothing or is unknown', () => {
    expect(bannerOrder(list, 'a').map((a) => a.id)).toEqual(['b', 'c', 'd'])
    expect(bannerOrder(list, 'zz').map((a) => a.id)).toEqual(['b', 'c', 'd'])
    expect(bannerOrder([], 'a')).toEqual([])
  })
})
