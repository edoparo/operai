/**
 * AC-10.2, cross-package: every code social-api can answer with has a sentence in English and in Italian.
 *
 * social-api's `src/lib/problemCodes.ts` lists every Problem `code` (and fails its own test on a code in its source that is not
 * listed there); its `src/sync/runErrors.ts` lists every `RunErrorCode` a run can end under; its `src/sync/` run warning is
 * `stories_unavailable`. This test READS those two source files, so a code added there without a sentence here fails the build of
 * social-ui the same day (the files are read as text: social-ui imports nothing from another package).
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { en, it as italian } from './strings'

const API_SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../social-api/src')

/** The string literals of `export const <name> = [ … ] as const`, read from the source text; fails loudly when it cannot find the list. */
export function readConstList(source: string, name: string): string[] {
  const start = source.indexOf(`export const ${name} = [`)
  if (start < 0) throw new Error(`${name} not found`)
  const end = source.indexOf('] as const', start)
  if (end < 0) throw new Error(`${name} is not closed`)
  const body = source
    .slice(start, end)
    .split('\n')
    .map((line) => line.replace(/\/\/.*$/, ''))
    .join('\n')
  return [...body.matchAll(/"([a-z][a-z0-9_]*)"/g)].map((match) => match[1])
}

const problemCodes = readConstList(readFileSync(path.join(API_SRC, 'lib/problemCodes.ts'), 'utf-8'), 'PROBLEM_CODES')
const runErrorCodes = readConstList(readFileSync(path.join(API_SRC, 'sync/runErrors.ts'), 'utf-8'), 'RUN_ERROR_CODES')

describe('readConstList (the reader itself can fail)', () => {
  it('reads the quoted names of a list, ignores a comment and stops at the end of the list', () => {
    const source = 'export const A = [\n  "one", // "not_a_code"\n  "two_x",\n] as const;\nconst B = ["three"]'
    expect(readConstList(source, 'A')).toEqual(['one', 'two_x'])
  })
  it('throws for a list that is not there', () => {
    expect(() => readConstList('const A = []', 'A')).toThrow('not found')
  })
})

describe('the problem codes of social-api (AC-10.2)', () => {
  it('finds the lists it is supposed to read (the walk is not silently empty)', () => {
    expect(problemCodes.length).toBeGreaterThanOrEqual(30)
    expect(problemCodes).toEqual(
      expect.arrayContaining([
        'unauthorized',
        'account_mismatch',
        'sync_throttled',
        'media_not_found',
        'thumbnail_not_stored',
        'storage_unconfigured',
        'invalid_cursor',
      ]),
    )
    expect(new Set(problemCodes).size).toBe(problemCodes.length)
    expect(runErrorCodes).toHaveLength(10)
    expect(runErrorCodes).toEqual(expect.arrayContaining(['token_invalid', 'imported_failure', 'lease_lost']))
  })

  it.each(problemCodes)('%s has a sentence in English and in Italian, and the two differ', (code) => {
    expect(en.problem[code], `en.problem.${code}`).toBeTruthy()
    expect(italian.problem[code], `it.problem.${code}`).toBeTruthy()
    expect(italian.problem[code]).not.toBe(en.problem[code])
  })

  it('keeps no sentence for a code social-api does not have (a retired code is removed from the catalog too)', () => {
    expect(Object.keys(en.problem).filter((code) => !problemCodes.includes(code))).toEqual([])
    expect(Object.keys(italian.problem).filter((code) => !problemCodes.includes(code))).toEqual([])
  })
})

describe('the run error codes of social-api (AC-10.2, AC-4.6)', () => {
  it.each(runErrorCodes)('%s has a phrase in English and in Italian, and the two differ', (code) => {
    expect(en.runError[code], `en.runError.${code}`).toBeTruthy()
    expect(italian.runError[code], `it.runError.${code}`).toBeTruthy()
    expect(italian.runError[code]).not.toBe(en.runError[code])
  })

  it('keeps no phrase for a run error code social-api does not have', () => {
    expect(Object.keys(en.runError).filter((code) => !runErrorCodes.includes(code as never))).toEqual([])
    expect(Object.keys(italian.runError).filter((code) => !runErrorCodes.includes(code as never))).toEqual([])
  })
})

describe('account_mismatch takes the username with a fallback without it (AC-2.4, R-D19)', () => {
  it.each([
    ['English', en],
    ['Italian', italian],
  ] as const)(
    '%s: the return page names @username when it has one and has a sentence without it',
    (_language, catalog) => {
      const { body, bodyNoName } = catalog.return.mismatch
      expect(body('welldsagl')).toContain('@welldsagl')
      expect(bodyNoName).toBeTruthy()
      expect(bodyNoName).not.toContain('@')
      expect(bodyNoName).not.toContain('undefined')
      expect(catalog.problem.account_mismatch).toBeTruthy()
      expect(catalog.problem.account_mismatch).not.toContain('@')
    },
  )

  it('has the two sentences in a different wording per language', () => {
    expect(italian.return.mismatch.body('x')).not.toBe(en.return.mismatch.body('x'))
    expect(italian.return.mismatch.bodyNoName).not.toBe(en.return.mismatch.bodyNoName)
  })
})
