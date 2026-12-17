import { describe, expect, it } from 'vitest'
import { LINE_MEANINGS } from '../model/lineMeaning'
import { parseDocument, serializeDocument } from '../model/validate'
import { expectSound, handwritten } from './testing/documents'

/** What a file may say that a connector means (`means` on a connector), and what the reader does with every other value. */

const end = (nodeId: string, side = 'auto') => ({ nodeId, side })
const line = (extra: object) => ({ line: { source: end('a'), target: end('b'), label: 'may assume', ...extra } })
const read = (edges: unknown) => expectSound(handwritten({ edges }))
/** The reader's sentences that are about the field. */
const said = (warnings: readonly string[]) => warnings.filter((warning) => warning.includes('"means"'))

/** A text made from code points, so that no row holds a mark that a reader of this file cannot see. */
const marks = (...points: number[]) => String.fromCodePoint(...points)
/** True where a text holds a control character, a mark of direction or a letter of no width as it was sent. */
const raw = (text: string) => [...text].some((letter) => letter < ' ' || [0x7f, 0x200b, 0x202e].includes(letter.codePointAt(0)!))

describe('what a connector means in a file', () => {
  for (const means of LINE_MEANINGS) {
    it(`"${means}" is kept: written after the label and read back the same to the byte`, () => {
      const { doc, warnings, kept } = read(line({ means }))
      expect(said(warnings)).toEqual([])
      expect(kept).toEqual([])
      expect(doc.edges.line.means).toBe(means)
      const text = serializeDocument(doc)
      expect(Object.keys(JSON.parse(text).edges.line)).toEqual(['id', 'source', 'target', 'routing', 'label', 'means', 'style'])
      const again = parseDocument(JSON.parse(text))
      expect(again.warnings).toEqual([])
      expect(again.repairs).toBe(0)
      expect(again.doc.edges.line).toEqual(doc.edges.line)
      expect(serializeDocument(again.doc)).toBe(text)
    })
  }

  it('a loop and a connector at a zone may say it', () => {
    const file = handwritten({ edges: { loop: { source: end('a'), target: end('a'), means: 'trusts' }, atZone: { source: end('a'), target: end('z'), means: 'trusts' } } })
    ;(file.nodes as Record<string, unknown>).z = { layerId: 'l_1', kind: 'zone', label: 'Z', position: { x: 0, z: 400 } }
    const { doc, warnings } = expectSound(file)
    expect(said(warnings)).toEqual([])
    expect(doc.edges.loop.means).toBe('trusts')
    expect(Object.values(doc.edges).filter((edge) => edge.means === 'trusts')).toHaveLength(Object.keys(doc.edges).length)
  })

  it('any other value is left out with a sentence, and nothing else of the connector goes', () => {
    const plain = read(line({})).doc.edges.line
    const tried: Array<[value: unknown, was: string]> = [
      ['owns', '"owns"'],
      ['Trusts', '"Trusts"'],
      ['TRUSTS', '"TRUSTS"'],
      ['trusts ', '"trusts "'],
      ['', '""'],
      ['   ', '"   "'],
      ['constructor', '"constructor"'],
      ['__proto__', '"__proto__"'],
      ['toString', '"toString"'],
      [5, '5'],
      [true, 'true'],
      [false, 'false'],
      [['trusts'], 'a list'],
      [{ trusts: true }, 'an object'],
    ]
    for (const [value, was] of tried) {
      const { doc, warnings, kept } = read(line({ means: value }))
      expect(doc.edges.line, was).toEqual(plain)
      expect(said(warnings), was).toEqual([`Connector "line": "means" was ${was}, which is not allowed; ignored.`])
      expect(kept, was).toEqual([])
    }
  })

  it('the word beside a line break, a control of a terminal, a mark of direction or a letter of no width is not the word', () => {
    for (const beside of [marks(0x0a), marks(0x1b, 0x5b, 0x32, 0x4a), marks(0x202e), marks(0x200b), marks(0x00a0)]) {
      for (const value of [`trusts${beside}`, `${beside}trusts`]) {
        const { doc, warnings } = read(line({ means: value }))
        expect('means' in doc.edges.line).toBe(false)
        const [sentence] = said(warnings)
        expect(said(warnings)).toHaveLength(1)
        expect(sentence.endsWith(', which is not allowed; ignored.')).toBe(true)
        // What the file wrote is said as one clean line: no raw control and no mark of direction reaches a terminal.
        expect(raw(sentence)).toBe(false)
      }
    }
  })

  it('a word of a million letters is named in a short sentence', () => {
    const { doc, warnings } = read(line({ means: 't'.repeat(1_000_000) }))
    expect('means' in doc.edges.line).toBe(false)
    expect(said(warnings)).toHaveLength(1)
    expect(said(warnings)[0].length).toBeLessThan(400)
  })

  it('null is no value: the connector says nothing, and the reader has nothing to say', () => {
    const { doc, warnings, repairs } = read(line({ means: null }))
    const without = read(line({}))
    expect('means' in doc.edges.line).toBe(false)
    expect(warnings).toEqual(without.warnings)
    expect(repairs).toBe(without.repairs)
  })

  it('a word that only the prototype of the connector holds is not read', () => {
    const inherited: object = Object.assign(Object.create({ means: 'trusts' }), { source: end('a'), target: end('b') })
    const { doc, warnings } = read({ line: inherited })
    expect('means' in doc.edges.line).toBe(false)
    expect(said(warnings)).toEqual([])
  })

  it('the style of a connector, a shape, a layer and the settings treat a property of that name as any they do not know', () => {
    const outcome = (name: string): string => {
      const file = handwritten({ edges: { line: { source: end('a'), target: end('b'), style: { [name]: 'trusts' } } } })
      ;(file.nodes as Record<string, Record<string, unknown>>).a[name] = 'trusts'
      ;(file.layers as Array<Record<string, unknown>>)[0][name] = 'trusts'
      ;(file.settings as Record<string, unknown>)[name] = 'trusts'
      const { doc, warnings, kept } = expectSound(file)
      expect(name in doc.edges.line).toBe(false)
      return JSON.stringify({ warnings, kept, written: serializeDocument(doc) }).replaceAll(name, 'NAME')
    }
    expect(outcome('means')).toBe(outcome('meanz'))
  })

  it('a connector that says nothing is written without the key', () => {
    const text = serializeDocument(read(line({})).doc)
    expect('means' in JSON.parse(text).edges.line).toBe(false)
  })
})
