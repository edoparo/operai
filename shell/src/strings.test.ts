import { catalogGaps } from '@operai/ui'
import { describe, expect, it } from 'vitest'
import { catalogs } from './strings'

describe('shell strings', () => {
  it('has a complete Italian catalog (INC-25 parity)', () => {
    expect(catalogGaps(catalogs.en, catalogs.it)).toEqual([])
  })

  it('names the header calendar button in both languages (specs/20261126-meeting-scheduling, T51, AC-8.1)', () => {
    expect(catalogs.en.calendar.label).toBe('Calendar')
    expect(catalogs.it.calendar.label).toBe('Calendario')
  })
})
