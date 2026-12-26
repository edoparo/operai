/**
 * AC-10.3: a date, a time or a number is shown only through the `@operai/ui` formatters (`formatDate`, `formatDateTime`,
 * `formatNumber`, …), never through a locale this tool chose. So no source file under `src/` calls `toLocale*` or touches
 * `Intl.`: both would pick a locale (or the browser's) of their own. The scan reads every non-test `.ts` / `.tsx` file, so a
 * file added by a later task is covered the moment it exists. The scanner is itself tested, so it cannot go silent.
 */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const FORBIDDEN = /\.toLocale[A-Za-z]*\s*\(|\bIntl\s*\.|\bnew\s+Intl\b|\bnavigator\.language/

/** Strips comments and string-free prose cannot hide a call: a match inside a comment is not a call. */
const withoutComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

export const findLocaleFormatting = (source: string): string[] =>
  withoutComments(source)
    .split('\n')
    .flatMap((line, index) => (FORBIDDEN.test(line) ? [`${index + 1}: ${line.trim()}`] : []))

function listSources(dir = SRC_DIR): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return listSources(full)
    return /\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec)\.(ts|tsx)$/.test(entry.name) ? [full] : []
  })
}

describe('findLocaleFormatting (the scanner itself can fail)', () => {
  it.each([
    'const a = date.toLocaleDateString()',
    'const a = n.toLocaleString("en")',
    'const a = new Intl.NumberFormat("it")',
    'const a = Intl.DateTimeFormat().format(d)',
    'const a = navigator.language',
  ])('flags %s', (source) => {
    expect(findLocaleFormatting(source)).toHaveLength(1)
  })

  it('does not flag a comment that names them, or the library formatters', () => {
    expect(findLocaleFormatting('// never toLocaleString or Intl.NumberFormat here\nconst a = formatDate(d)')).toEqual(
      [],
    )
    expect(findLocaleFormatting('/* Intl.DateTimeFormat */ const a = formatNumber(n)')).toEqual([])
  })
})

describe('no locale-picking formatting in src/ (AC-10.3)', () => {
  const files = listSources()

  it('scans the sources it is supposed to (the walk is not silently empty)', () => {
    const relative = files.map((file) => path.relative(SRC_DIR, file))
    expect(relative).toEqual(expect.arrayContaining(['App.tsx', 'strings.ts', path.join('lib', 'api.ts')]))
  })

  it.each(files.map((file) => [path.relative(SRC_DIR, file), file]))('%s picks no locale', (_name, file) => {
    expect(findLocaleFormatting(readFileSync(file, 'utf-8'))).toEqual([])
  })
})
