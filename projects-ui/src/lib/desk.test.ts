import { describe, expect, it } from 'vitest'
import type { DeskEntry, DeskView } from './deskApi'
import {
  afterDeskWrite,
  entryLabel,
  hasName,
  looksLikeEmail,
  nameFits,
  withGuestAdded,
  withGuestRemoved,
  parseDeskTitle,
} from './desk'

const entry = (guestId: string, email: string, name: string | null = null): DeskEntry => ({
  guestId,
  email,
  name,
  addedAt: '2026-12-02T10:00:00.000Z',
})

const desk = (over: Partial<DeskView> = {}): DeskView => ({
  id: 'd1',
  projectId: 'p1',
  active: true,
  activatedAt: '2026-12-01T09:00:00.000Z',
  deactivatedAt: null,
  defaultAssignee: { id: 'u-ada', name: 'Ada', onProject: true },
  guests: [],
  version: 4,
  may: { manage: true },
  ...over,
})

describe('how an entry reads (AC-2.9)', () => {
  it('is its name, else its email address; a blank name is no name', () => {
    expect(entryLabel(entry('g1', 'a@client.test', 'Anna'))).toBe('Anna')
    expect(entryLabel(entry('g1', 'a@client.test'))).toBe('a@client.test')
    expect(entryLabel(entry('g1', 'a@client.test', '  '))).toBe('a@client.test')
    expect(hasName(entry('g1', 'a@client.test', '  '))).toBe(false)
  })
})

describe('what the Add guest form checks before asking the server', () => {
  it.each(['a@client.test', '  a@client.test  ', 'a.b+c@sub.client.test'])('takes %j', (value) =>
    expect(looksLikeEmail(value)).toBe(true),
  )
  it.each(['', 'a', 'a@b', 'a b@client.test', 'a@@client.test', '@client.test'])('refuses %j', (value) =>
    expect(looksLikeEmail(value)).toBe(false),
  )
  it('takes a name of 120 characters, not 121, spaces around it aside', () => {
    expect(nameFits(` ${'x'.repeat(120)} `)).toBe(true)
    expect(nameFits('x'.repeat(121))).toBe(false)
  })
})

describe('the desk after a guest write (D33)', () => {
  const g1 = entry('g1', 'zoe@client.test')
  const g2 = entry('g2', 'x@client.test', 'Bea')

  it('puts an added entry in label order, whatever the case, and takes the next version', () => {
    const { desk: next, missedWrite } = withGuestAdded(
      desk({ guests: [g2, g1] }),
      entry('g3', 'MID@client.test'.toLowerCase(), 'martha'),
      5,
    )
    expect(next.guests.map((guest) => guest.guestId)).toEqual(['g2', 'g3', 'g1'])
    expect(next.version).toBe(5)
    expect(missedWrite).toBe(false)
  })

  it('replaces an entry it already shows instead of listing it twice', () => {
    const { desk: next } = withGuestAdded(desk({ guests: [g1] }), { ...g1, name: 'Zoe' }, 5)
    expect(next.guests).toEqual([{ ...g1, name: 'Zoe' }])
  })

  it('drops a removed entry and takes the next version', () => {
    const { desk: next, missedWrite } = withGuestRemoved(desk({ guests: [g2, g1] }), 'g2', 5)
    expect(next.guests).toEqual([g1])
    expect(next.version).toBe(5)
    expect(missedWrite).toBe(false)
  })

  it('keeps the version it saw when somebody else wrote in between, and says so', () => {
    const added = withGuestAdded(desk(), g1, 6)
    expect(added).toMatchObject({ missedWrite: true, desk: { version: 4, guests: [g1] } })
    const removed = withGuestRemoved(desk({ guests: [g1] }), 'g1', 7)
    expect(removed).toMatchObject({ missedWrite: true, desk: { version: 4, guests: [] } })
  })
})

describe('the desk after a write that answers it whole (AC-1.6)', () => {
  const answered = (id: string, onProject: boolean | null) =>
    desk({ active: false, version: 5, defaultAssignee: { id, name: 'X', onProject } })

  it.each([true, false, null])(
    'keeps what the card knew (%s) of the same person when the answer did not look',
    (known) => {
      const previous = desk({ defaultAssignee: { id: 'u-ada', name: 'Ada', onProject: known } })
      expect(afterDeskWrite(previous, answered('u-ada', null))).toEqual(answered('u-ada', known))
    },
  )

  it('takes the answer when it says, for another person, and when the card held no desk', () => {
    const off = desk({ defaultAssignee: { id: 'u-ada', name: 'Ada', onProject: false } })
    expect(afterDeskWrite(off, answered('u-ada', true)).defaultAssignee.onProject).toBe(true)
    expect(afterDeskWrite(off, answered('u-bob', null)).defaultAssignee.onProject).toBeNull()
    expect(afterDeskWrite(null, answered('u-ada', null)).defaultAssignee.onProject).toBeNull()
  })
})

describe('the title rule, the server’s (AC-10.3, AC-10.4)', () => {
  const CR = String.fromCharCode

  it('removes the outer spaces before it counts, and keeps what is inside', () => {
    expect(parseDeskTitle('  Acme  help  ')).toEqual({ ok: true, title: 'Acme  help' })
    expect(parseDeskTitle(`   ${'a'.repeat(60)}   `)).toEqual({ ok: true, title: 'a'.repeat(60) })
  })

  it('reads empty and only spaces as no title of its own', () => {
    expect(parseDeskTitle('')).toEqual({ ok: true, title: null })
    expect(parseDeskTitle('    ')).toEqual({ ok: true, title: null })
  })

  it('accepts 60 characters and refuses 61, naming the count', () => {
    expect(parseDeskTitle('a'.repeat(60))).toEqual({ ok: true, title: 'a'.repeat(60) })
    expect(parseDeskTitle(` ${'a'.repeat(61)} `)).toEqual({ ok: false, reason: 'too_long', count: 61 })
  })

  it('counts an emoji as one character, unlike `.length`', () => {
    expect(parseDeskTitle('😀'.repeat(60))).toEqual({ ok: true, title: '😀'.repeat(60) })
    expect(parseDeskTitle('😀'.repeat(61))).toEqual({ ok: false, reason: 'too_long', count: 61 })
  })

  const refused = [0x00, 0x09, 0x0a, 0x0d, 0x1f, 0x7f, 0x80, 0x85, 0x9f, 0x2028, 0x2029, 0xd800, 0xdfff]
  it.each(refused.map((code) => [code.toString(16).padStart(4, '0'), code] as const))(
    'refuses the character U+%s at the start, in the middle and at the end, before any trimming',
    (_name, code) => {
      for (const raw of [`${CR(code)}Acme`, `Ac${CR(code)}me`, `Acme${CR(code)}`, CR(code)]) {
        expect(parseDeskTitle(raw)).toEqual({ ok: false, reason: 'character' })
      }
    },
  )

  it('accepts every other character, direction marks and invisible ones included', () => {
    for (const code of [0x20, 0xa0, 0x200b, 0x200e, 0x202e, 0x2066]) {
      expect(parseDeskTitle(`a${CR(code)}b`)).toEqual({ ok: true, title: `a${CR(code)}b` })
    }
    expect(parseDeskTitle('<b>x</b> https://x.test')).toEqual({ ok: true, title: '<b>x</b> https://x.test' })
  })
})
