/** The rules of an edit (design § S7): what was opened, what is sent, and whose change is whose (D47). */
import { describe, expect, it } from 'vitest'
import { file, ticket } from '../test-support/tickets'
import { canonical, changedMeanwhile, editableDoc, openedDoc, refusalOf, textToSend } from './editTicket'

const doc = (...content: unknown[]) => ({ type: 'doc', content: content as never[] })
const p = (text?: string) => ({ type: 'paragraph', ...(text !== undefined && { content: [{ type: 'text', text }] }) })
const image = (fileId: string) => ({ type: 'image', attrs: { fileId, alt: 'shot' } })

describe('editableDoc: the text the editor can hold', () => {
  it('gives a heading the one level the editor writes, or the save would be refused', () => {
    const heading = { type: 'heading', content: [{ type: 'text', text: 'T' }] }
    expect(editableDoc(doc(heading))).toEqual(doc({ ...heading, attrs: { level: 3 } }))
  })

  it('completes a numbered list and a code block', () => {
    const item = { type: 'listItem', content: [p('a')] }
    expect(editableDoc(doc({ type: 'orderedList', content: [item] }, { type: 'codeBlock' }))).toEqual(
      doc(
        { type: 'orderedList', attrs: { start: 1, type: null }, content: [item] },
        { type: 'codeBlock', attrs: { language: null } },
      ),
    )
  })

  it('drops an empty text and keeps the words of an unknown node: either would empty the whole editor', () => {
    const odd = { type: 'unknown', content: [p('kept')] }
    expect(editableDoc(doc({ type: 'paragraph', content: [{ type: 'text', text: '' }] }, odd))).toEqual(
      doc({ type: 'paragraph', content: [] }, p('kept')),
    )
  })
})

describe('openedDoc: pictures that never arrived', () => {
  it('takes out a picture that is not among the files, with the container it leaves empty, and says so', () => {
    const value = doc(p('a'), { type: 'blockquote', content: [image('gone')] }, image('f-1'))
    expect(openedDoc(value, [file({ id: 'f-1', kind: 'image' })])).toEqual({
      doc: doc(p('a'), image('f-1')),
      stripped: true,
    })
  })

  it('says nothing when every picture is there', () => {
    expect(openedDoc(doc(image('f-1')), [file({ id: 'f-1', kind: 'image' })]).stripped).toBe(false)
  })

  it('has no text for no text', () => {
    expect(openedDoc(null, [])).toEqual({ doc: null, stripped: false })
  })
})

describe('canonical: whether two texts say the same', () => {
  it('ignores what the editor adds on its own', () => {
    const stored = doc({ type: 'orderedList', content: [{ type: 'listItem', content: [p('a')] }] })
    const typed = doc(
      { type: 'orderedList', attrs: { start: 1, type: null }, content: [{ type: 'listItem', content: [p('a')] }] },
      p(),
    )
    expect(canonical(typed)).toBe(canonical(stored))
    expect(
      canonical(
        doc({
          type: 'paragraph',
          content: [
            { type: 'text', text: 'a' },
            { type: 'text', text: 'b' },
          ],
        }),
      ),
    ).toBe(canonical(doc(p('ab'))))
  })

  it('takes no text, an empty document and one empty paragraph as one thing', () => {
    expect([canonical(null), canonical(doc()), canonical(doc(p()))]).toEqual(['', '', ''])
  })

  it('tells words, marks and pictures apart', () => {
    const bold = { type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type: 'bold' }] }] }
    expect(new Set([p('a'), p('b'), bold, image('f-1'), image('f-2')].map((node) => canonical(doc(node)))).size).toBe(5)
  })
})

describe('textToSend', () => {
  it('leaves no empty container where a picture was (R-T4)', () => {
    expect(textToSend(doc(p('a'), { type: 'blockquote', content: [] }))).toEqual(doc(p('a')))
  })

  it('sends one empty paragraph when no block is left, or the old text would stay', () => {
    expect(textToSend(doc({ type: 'blockquote', content: [] }))).toEqual(doc({ type: 'paragraph' }))
    expect(textToSend(null)).toEqual(doc({ type: 'paragraph' }))
  })
})

describe('refusalOf: a ticket read again that no longer takes the change', () => {
  it.each([
    ['in_progress', { state: 'in_progress', mine: true }, 'ticket_not_open'],
    ['done', { state: 'done', mine: true }, 'ticket_not_open'],
    ['another guest’s', { state: 'open', mine: false }, 'owner_only'],
    ['a closed desk’s', { state: 'open', mine: true }, 'project_not_open'],
  ] as const)('%s', (_name, over, code) => {
    expect(refusalOf(ticket({ ...over, editable: false }))).toBe(code)
  })

  it('is nothing for an editable one', () => {
    expect(refusalOf(ticket({ mine: true, editable: true }))).toBeNull()
  })
})

describe('changedMeanwhile: what someone else did since the form was opened', () => {
  const opened = { title: 'T', text: canonical(doc(p('a'))), fileIds: ['f-1', 'f-2'] }
  const none = () => ({
    titles: new Set<string>(),
    texts: new Set<string>(),
    added: new Set<string>(),
    removed: new Set<string>(),
  })
  const fresh = (over = {}) =>
    ticket({ title: 'T', description: doc(p('a')), files: [file({ id: 'f-1' }), file({ id: 'f-2' })], ...over })

  it('is nothing when nothing differs', () => {
    expect(changedMeanwhile(opened, fresh(), none())).toBe(false)
  })

  it.each([
    ['the title', { title: 'U' }],
    ['the text', { description: doc(p('b')) }],
    ['a file added', { files: [file({ id: 'f-1' }), file({ id: 'f-2' }), file({ id: 'f-3' })] }],
    ['a file removed', { files: [file({ id: 'f-1' })] }],
  ])('is %s', (_name, over) => {
    expect(changedMeanwhile(opened, fresh(over), none())).toBe(true)
  })

  it('is not what equals what is being saved, nor a file this form uploaded or removed', () => {
    const mine = none()
    mine.titles.add('U')
    mine.texts.add(canonical(doc(p('b'))))
    mine.added.add('f-3')
    mine.removed.add('f-2')
    const saved = fresh({ title: 'U', description: doc(p('b')), files: [file({ id: 'f-1' }), file({ id: 'f-3' })] })
    expect(changedMeanwhile(opened, saved, mine)).toBe(false)
  })

  it('does not take a picture that never arrived for a change', () => {
    const value = doc(p('a'), image('gone'))
    expect(changedMeanwhile(opened, fresh({ description: value }), none())).toBe(false)
  })
})
