import { describe, expect, it } from 'vitest'
import {
  basisPointsOfText,
  centsOfText,
  checkSections,
  quantityOfText,
} from './offerRules'
describe('amount text', () => {
  it('converts decimal major units to integer cents exactly (no float)', () => {
    expect(centsOfText('1.15')).toBe(115)
    expect(centsOfText('9500.50')).toBe(950_050)
    expect(centsOfText('10,5')).toBe(1050)
    expect(centsOfText('1.005')).toBeNull()
    expect(centsOfText('')).toBeNull()
    expect(centsOfText('-1')).toBeNull()
  })

  it('percentages are basis points, 1 to 10 000', () => {
    expect(basisPointsOfText('12.5')).toBe(1250)
    expect(basisPointsOfText('100')).toBe(10_000)
    expect(basisPointsOfText('0')).toBeNull()
    expect(basisPointsOfText('100.01')).toBeNull()
  })

  it('a quantity is a whole number from 1 to 100 000', () => {
    expect(quantityOfText('3')).toBe(3)
    expect(quantityOfText('0')).toBeNull()
    expect(quantityOfText('1.5')).toBeNull()
    expect(quantityOfText('100001')).toBeNull()
  })
})

describe('validation mirrors the server limits', () => {
  it('sections: 1 to 15, exactly one costs section, heading 1 to 120, body at most 20 000', () => {
    const s = (heading: string, costs = false, body = '') => ({ heading, body, costs })
    expect(checkSections([]).list).toBe('count')
    expect(checkSections(Array.from({ length: 16 }, (_, i) => s(`H${i}`, i === 0))).list).toBe('count')
    expect(checkSections([s('A'), s('B')]).list).toBe('costsSection')
    expect(checkSections([s('A', true), s('B', true)]).list).toBe('costsSection')
    expect(checkSections([s('A', true)]).list).toBeNull()
    expect(checkSections([s(' ', true), s('x'.repeat(121)), s('ok', false, 'x'.repeat(20_001))]).items).toEqual([
      'headingRequired',
      'headingTooLong',
      'bodyTooLong',
    ])
  })
})
