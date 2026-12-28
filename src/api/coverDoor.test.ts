import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { markOf } from '../model/testing/unseenMarks'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { readAgain, READ_AS_WRITTEN } from '../testing/readAgain'
import { describeChanges } from './diff'
import { designDocument, documentHtml, documentMarkdown } from './document'
import { applyOps } from './ops'
import { describeDocument } from './outline'
import { refusal } from './testing/refusal'

/**
 * "cover" of setFactory: the three texts of the first page of the design document. The words of these rows stand
 * nowhere else, so that a row can say that an answer holds none of them.
 */

const FILLED = { for: 'Zebrawood', by: 'Quillfeather', intro: 'Marblewick first.\nThistledown next.' }
const PAGE = 'the first page of the design document'
const ALL = '"Prepared for", "Prepared by" and "Introduction"'

const orchard = (): ArchDocument =>
  applyOps(createDocument('Orchard'), [{ op: 'addShape', label: 'Press' }, { op: 'addShape', label: 'Store' }, { op: 'connect', from: 'Press', to: 'Store' }]).doc
const sent = (doc: ArchDocument, cover: unknown, beside: object = {}) => {
  const done = applyOps(doc, [{ op: 'setFactory', cover, ...beside } as never])
  return { doc: done.doc, cover: done.doc.cover, say: (done.results[0] as { say?: string }).say, warnings: done.warnings }
}
const filled = (): ArchDocument => sent(orchard(), FILLED).doc
const refused = (cover: unknown, doc = filled()): string => refusal(doc, { op: 'setFactory', cover })
/** The file but for the moment it was changed. */
const file = (doc: ArchDocument): unknown => ({ ...(JSON.parse(serializeDocument(doc)) as object), updatedAt: 0 })

describe('"cover" of setFactory writes the parts that are sent', () => {
  it('all three, and the answer names them', () => {
    const { cover, say, warnings } = sent(orchard(), FILLED)
    expect(cover).toEqual(FILLED)
    expect([say, warnings]).toEqual([`wrote ${ALL} on ${PAGE}`, []])
  })

  it.each([['for', 'Prepared for'], ['by', 'Prepared by'], ['intro', 'Introduction']] as const)('"%s" alone: the others stay, and an empty text takes it off', (field, name) => {
    const one = sent(filled(), { [field]: 'Bramblecote' })
    expect(one.cover).toEqual({ ...FILLED, [field]: 'Bramblecote' })
    expect(one.say).toBe(`wrote "${name}" on ${PAGE} ("${name}" held other words before)`)
    expect(sent(filled(), { [field]: FILLED[field] }).say).toBe(`wrote "${name}" on ${PAGE}`)
    for (const blank of ['', '  ', '\n']) {
      const off = sent(filled(), { [field]: blank })
      expect(off.cover).toEqual(Object.fromEntries(Object.entries(FILLED).filter(([key]) => key !== field)))
      expect(off.say).toBe(`took "${name}" off ${PAGE}`)
    }
    expect(sent(orchard(), { [field]: '' }).say).toBe(`left "${name}" empty on ${PAGE}`)
  })

  it('a part is written and another taken off in one operation, and a part that is null stays', () => {
    const { cover, say } = sent(filled(), { for: 'Bramblecote', by: '', intro: null })
    expect(cover).toEqual({ for: 'Bramblecote', intro: FILLED.intro })
    expect(say).toBe(`wrote "Prepared for" on ${PAGE} ("Prepared for" held other words before), and took "Prepared by" off ${PAGE}`)
  })

  it('the last part off leaves the file as it was before the first', () => {
    const before = orchard()
    const { doc } = sent(sent(before, { for: 'Zebrawood' }).doc, { for: '' })
    expect(Object.hasOwn(doc, 'cover')).toBe(false)
    expect(JSON.stringify(file(doc))).toBe(JSON.stringify(file(before)))
  })

  it('takes a text at its bound and refuses one letter more by its name and the bound', () => {
    expect(sent(orchard(), { for: 'a'.repeat(80), by: 'b'.repeat(80), intro: 'c'.repeat(1500) }).cover).toEqual({ for: 'a'.repeat(80), by: 'b'.repeat(80), intro: 'c'.repeat(1500) })
    expect(refused({ for: 'a'.repeat(81) })).toBe('ops[0] (setFactory): "cover.for" is too long (81 characters; the limit is 80).')
    expect(refused({ by: 'a'.repeat(81) })).toBe('ops[0] (setFactory): "cover.by" is too long (81 characters; the limit is 80).')
    expect(refused({ intro: 'a'.repeat(1501) })).toBe('ops[0] (setFactory): "cover.intro" is too long (1501 characters; the limit is 1500).')
  })

  it('keeps the line breaks of an introduction, and a vertical tab between two words is a blank', () => {
    expect(sent(orchard(), { for: `Zebra${markOf(11)}wood`, intro: `One.\r\nTwo.${markOf(11)}Three.` }).cover).toEqual({ for: 'Zebra wood', intro: 'One.\nTwo. Three.' })
  })

  it('is written to a file that opens with no repair and is written again as the same text', () => {
    for (const cover of [FILLED, { for: `Zebra${markOf(9)}wood`, intro: `One.${markOf(11)}Two.\r\n\r\nThree.` }]) expect(readAgain(sent(orchard(), cover).doc)).toMatchObject(READ_AS_WRITTEN)
  })
})

describe('what "cover" refuses, with what stood left as it was', () => {
  const doc = filled()

  it('a map that names none of the three, and what is no map', () => {
    for (const cover of [{}, { for: null }, { for: null, by: null, intro: null }]) expect(refused(cover, doc)).toBe('ops[0] (setFactory): "cover" holds none of its three parts: send "for" (Prepared for), "by" (Prepared by), "intro" (Introduction). An empty text takes a part off.')
    for (const cover of ['Zebrawood', 3, true, ['Zebrawood']]) expect(refused(cover, doc)).toContain('"cover" must be an object')
    expect(refused(null, doc)).toContain('"office" is required')
  })

  it('a key that is none of the three', () => {
    for (const key of ['title', '__proto__', 'constructor']) expect(refused(JSON.parse(`{"for":"Bramblecote","${key}":"x"}`), doc)).toContain(`unknown field "cover.${key}"`)
  })

  it('a part that is no text', () => {
    for (const part of [3, true, ['Bramblecote'], { a: 1 }]) expect(refused({ for: part }, doc)).toContain('"cover.for" must be text')
  })

  it('a text of nothing but marks: it takes no words off', () => {
    for (const mark of [0x85, 0x9b, 0x2060, 0xfeff, 0xe0041, 0x1]) expect(refused({ for: markOf(mark) }, doc), mark.toString(16)).toMatch(/"cover\.for" holds (nothing that a person can read|a mark that nobody sees)/)
  })

  it('a text that holds a mark that nobody sees after the cleaning; one that the cleaning takes out is kept clean', () => {
    expect(refused({ intro: `Marble${markOf(0x200b)}wick` }, doc)).toBe('ops[0] (setFactory): "cover.intro" holds a mark that nobody sees (\\u200b): send the words without it.')
    expect(refused({ by: `Marble${markOf(0xd83d)}wick` }, doc)).toContain('"cover.by" holds a mark that nobody sees')
    for (const [mark, kept] of [[0x9b, 'Marblewick'], [0x7, 'Marblewick'], [0x85, 'Marble wick']] as const) {
      const done = sent(orchard(), { for: `Marble${markOf(mark)}wick` })
      expect([done.cover, readAgain(done.doc)]).toMatchObject([{ for: kept }, READ_AS_WRITTEN])
    }
  })

  it('the whole batch, where its second operation is refused, and the drawing handed in is not touched', () => {
    const before = serializeDocument(doc)
    expect(() => applyOps(doc, [{ op: 'setFactory', cover: { for: 'Bramblecote' } }, { op: 'setFactory', cover: { by: 'b'.repeat(81) } }])).toThrow('ops[1] (setFactory)')
    applyOps(doc, [{ op: 'setFactory', cover: { for: 'Bramblecote', by: '' } }])
    expect(serializeDocument(doc)).toBe(before)
  })
})

describe('what "cover" leaves alone', () => {
  it('it lays no factory part on the drawing, and the outline is the same', () => {
    const plain = orchard()
    const { doc: done } = sent(plain, FILLED)
    expect(done.factory).toEqual(plain.factory)
    expect(describeDocument(done)).toBe(describeDocument(plain))
  })

  it('no answer holds a letter of what was sent or what stood', () => {
    const answers = [
      sent(orchard(), FILLED), sent(filled(), { for: 'Bramblecote', by: 'Fernhollow', intro: 'Ashgrove' }), sent(filled(), { for: '', by: '', intro: '' }),
      sent(filled(), { intro: 'Bramblecote' }, { office: { from: 8 }, picture: true }),
    ].map(({ say }) => say)
    answers.push(refused({ for: `Bramblecote${markOf(0x200b)}` }), refused({ for: `Bramblecote${'a'.repeat(80)}` }), describeChanges(orchard(), filled()).join('\n'))
    for (const word of ['Zebrawood', 'Quillfeather', 'Marblewick', 'Thistledown', 'Bramblecote', 'Fernhollow', 'Ashgrove']) expect(answers.join('\n')).not.toContain(word)
  })

  it('"office" and "picture" are answered as before, and their clauses are joined with its own', () => {
    const TAKEN = 'took "picture" as an older script sends it, which changes nothing now: whether the findings about running a drawing are listed is read from what it holds'
    const say = (op: object): string | undefined => (applyOps(orchard(), [{ op: 'setFactory', ...op } as never]).results[0] as { say?: string }).say
    expect(applyOps(orchard(), [{ op: 'setFactory', office: { from: 8 } }]).results).toEqual([{ op: 'setFactory' }])
    expect(say({ picture: true })).toBe(TAKEN)
    expect(say({ office: { from: 8 }, picture: true })).toBe(`set the office hours, and ${TAKEN}`)
    expect(say({ office: { from: 8 }, cover: { for: 'Zebrawood' } })).toBe(`set the office hours, and wrote "Prepared for" on ${PAGE}`)
    expect(say({ office: { from: 8 }, cover: { for: 'Zebrawood' }, picture: true })).toBe(`set the office hours, and wrote "Prepared for" on ${PAGE}, and ${TAKEN}`)
  })

  it('a refusal says that "cover" does too, and that both belong to the whole document', () => {
    expect(refusal(orchard(), { op: 'setFactory' })).toMatch(/^ops\[0\] \(setFactory\): "office" is required: .*"cover" does too/)
    expect(refusal(orchard(), { op: 'setFactory', diagram: 'g1', cover: FILLED })).toMatch(/office hours and the first page of the design document belong to the whole document, not to one sub-diagram: remove "diagram"\.$|g1/)
  })
})

describe('the design document made from such a drawing', () => {
  const told = (cover: object) => designDocument(parseDocument(serializeDocument(sent(orchard(), cover).doc)).doc, { made: '2026-12-05T00:00:00.000Z' })

  it('says the three', () => {
    const document = told(FILLED)
    for (const text of [documentMarkdown(document), documentHtml(document)]) for (const word of ['Zebrawood', 'Quillfeather', 'Marblewick first.', 'Thistledown next.']) expect(text).toContain(word)
  })

  it('writes words that look like a tag of a page or like a heading as words', () => {
    const document = told({ for: '<b>Zebrawood</b>', intro: '# Marblewick\n<script>go()</script>' })
    const [markdown, html] = [documentMarkdown(document), documentHtml(document)]
    expect(markdown).not.toMatch(/^# Marblewick/m)
    expect(html).toContain('&lt;b&gt;Zebrawood&lt;/b&gt;')
    expect(html).toContain('&lt;script&gt;go()&lt;/script&gt;')
    for (const text of [markdown, html]) expect(text).not.toMatch(/<b>Zebrawood|<script>go/)
  })
})
