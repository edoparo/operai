import { describe, expect, it } from 'vitest'
import { DEFAULT_PERIOD, PERIODS, readPeriod } from './period'

describe('readPeriod (AC-7.12, design F7c)', () => {
  it('offers exactly 30, 60, 90 and 365, and 60 by default', () => {
    expect(PERIODS).toEqual([30, 60, 90, 365])
    expect(DEFAULT_PERIOD).toBe(60)
  })

  it('reads nothing named as 60 and leaves the address alone', () => {
    expect(readPeriod(undefined)).toEqual({ period: 60, corrected: false })
  })

  it.each([30, 60, 90, 365])('reads the number %i as itself, uncorrected', (days) => {
    expect(readPeriod(days)).toEqual({ period: days, corrected: false })
  })

  it.each([
    45,
    0,
    -60,
    61,
    3650,
    60.5,
    Number.NaN,
    '060',
    '60.0',
    '+60',
    ' 60',
    '45',
    'week',
    '',
    null,
    true,
    [30, 90],
    ['60'],
    {},
  ])('reads %j as 60 and asks for the address to be corrected', (raw) => {
    const read = readPeriod(raw)
    expect(read.period).toBe(60)
    expect(read.corrected).toBe(true)
  })

  it('reads a quoted canonical value as that value and asks for the address to be written as a number', () => {
    expect(readPeriod('90')).toEqual({ period: 90, corrected: true })
  })
})
