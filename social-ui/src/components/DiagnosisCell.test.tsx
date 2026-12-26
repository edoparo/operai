/**
 * @vitest-environment jsdom
 *
 * DiagnosisCell (design S3; AC-7.6, AC-7.7, AC-5.4, plan R-D19, R-D21): every kind and every reason has a text of its own, the three
 * "not measured" cases never read "awaiting the first measurement", and a reason or a rule this build does not know is handled.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import DiagnosisCell from './DiagnosisCell'
import { en, it as italian, strings } from '../strings'
import type { Diagnosis, DiagnosisRule, NotMeasuredReason } from '../lib/types'

afterEach(cleanup)

const text = (diagnosis: Diagnosis) => {
  const { container } = render(<DiagnosisCell diagnosis={diagnosis} />)
  return container.textContent ?? ''
}

const REASONS: NotMeasuredReason[] = ['story_ended_unread', 'no_platform_data', 'outside_tracking_window']
const RULES: DiagnosisRule[] = ['views', 'saved', 'comments', 'likes', 'shares']

describe('DiagnosisCell', () => {
  it('says "in line or above", "at least 3 of the same type are needed" and "awaiting the first measurement", each as its own text', () => {
    expect(text({ kind: 'in_line' })).toBe(strings.diag.inLine)
    cleanup()
    expect(text({ kind: 'too_few_peers' })).toBe(strings.diag.tooFew)
    cleanup()
    expect(text({ kind: 'awaiting' })).toBe(strings.diag.awaiting)
  })

  it.each(RULES)('shows the short label and the advice of the flagged rule %s', (rule) => {
    const content = text({ kind: 'flagged', rule })
    expect(content).toContain(strings.diag.label[rule])
    expect(content).toContain(strings.diag.advice[rule])
    expect(strings.diag.label[rule]).not.toBe('')
  })

  it.each(REASONS)('says "Not measured" with its own sentence for the reason %s, and never "awaiting"', (reason) => {
    const content = text({ kind: 'not_measured', reason })
    expect(content).toContain(strings.common.notMeasured)
    expect(content).toContain(strings.diag.reason[reason])
    expect(content).not.toContain(strings.diag.awaiting)
    expect(content).not.toContain(strings.diag.generic)
  })

  it('gives each of the three reasons a different sentence, in both languages', () => {
    for (const catalog of [en, italian]) {
      const sentences = REASONS.map((reason) => catalog.diag.reason[reason])
      expect(new Set(sentences).size).toBe(3)
      for (const sentence of sentences) expect(sentence.trim()).not.toBe('')
    }
  })

  it('reads a reason this build does not know as "Not measured" with the generic sentence, never "awaiting the first measurement"', () => {
    const content = text({ kind: 'not_measured', reason: 'brand_new_reason' })
    expect(content).toContain(strings.common.notMeasured)
    expect(content).toContain(strings.diag.generic)
    expect(content).not.toContain(strings.diag.awaiting)
    cleanup()
    expect(text({ kind: 'not_measured', reason: '' })).toContain(strings.common.notMeasured)
  })

  it('does not call an unknown rule an advice it does not have', () => {
    const content = text({ kind: 'flagged', rule: 'impressions' })
    expect(content).toContain(strings.diag.flaggedUnknown)
    expect(content).not.toContain('undefined')
  })

  it('has a status glyph and text for every kind, so colour is never the only signal', () => {
    render(
      <>
        <DiagnosisCell diagnosis={{ kind: 'in_line' }} />
        <DiagnosisCell diagnosis={{ kind: 'awaiting' }} />
        <DiagnosisCell diagnosis={{ kind: 'flagged', rule: 'views' }} />
        <DiagnosisCell diagnosis={{ kind: 'not_measured', reason: 'no_platform_data' }} />
      </>,
    )
    expect(document.querySelectorAll('.badge')).toHaveLength(4)
    for (const badge of document.querySelectorAll('.badge')) {
      expect(badge.querySelector('[aria-hidden="true"]')).not.toBeNull()
      expect((badge.textContent ?? '').trim()).not.toBe('')
    }
    expect(screen.getAllByText(strings.common.notMeasured)).toHaveLength(1)
  })
})
