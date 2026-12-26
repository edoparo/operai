import { describe, expect, it } from 'vitest'
import { problemText } from './problemText'
import { en, it as italian } from '../strings'

describe('problemText', () => {
  it('maps a known code to its sentence and an unknown or absent one to undefined', () => {
    expect(problemText('authz_unavailable')).toBe(en.problem['authz_unavailable'])
    expect(problemText('teapot')).toBeUndefined()
    expect(problemText(null)).toBeUndefined()
    expect(problemText(undefined)).toBeUndefined()
    expect(problemText('')).toBeUndefined()
  })

  it('has a sentence in both languages for every code, and the two catalogs list the same codes (AC-10.2)', () => {
    expect(Object.keys(italian.problem).sort()).toEqual(Object.keys(en.problem).sort())
    for (const code of Object.keys(en.problem)) {
      expect(en.problem[code]).toBeTruthy()
      expect(italian.problem[code]).toBeTruthy()
      expect(italian.problem[code]).not.toBe(en.problem[code])
    }
  })

  it('never holds a sentence that could carry a record id or foreign text: none has a placeholder', () => {
    for (const sentence of Object.values(en.problem)) expect(sentence).not.toMatch(/[{}<>]|\$\{/)
  })
})
