import { describe, expect, it } from 'vitest'
import { HEADS_SAID } from '../model/headsSaid'
import { parseDocument, serializeDocument } from '../model/validate'
import { expectSound, handwritten } from './testing/documents'

/** Which arrowheads a file may say were said (`headsSaid` on a connector), and what the reader does with every other value. */

const end = (nodeId: string, side = 'auto') => ({ nodeId, side })
const line = (extra: object) => ({ line: { source: end('a'), target: end('b'), label: 'reads', ...extra } })
const read = (edges: unknown) => expectSound(handwritten({ edges }))
/** The reader's sentences that are about the field. */
const said = (warnings: readonly string[]) => warnings.filter((warning) => warning.includes('"headsSaid"'))

/** A text made from code points, so that no row holds a mark that a reader of this file cannot see. */
const marks = (...points: number[]) => String.fromCodePoint(...points)

describe('which arrowheads of a connector were said, in a file', () => {
  for (const headsSaid of HEADS_SAID) {
    it(`"${headsSaid}" is kept: written after the style and read back the same to the byte`, () => {
      const { doc, warnings, kept } = read(line({ headsSaid }))
      expect(said(warnings)).toEqual([])
      expect(kept).toEqual([])
      expect(doc.edges.line.headsSaid).toBe(headsSaid)
      const text = serializeDocument(doc)
      expect(Object.keys(JSON.parse(text).edges.line)).toEqual(['id', 'source', 'target', 'routing', 'label', 'style', 'headsSaid'])
      const again = parseDocument(JSON.parse(text))
      expect(again.warnings).toEqual([])
      expect(again.repairs).toBe(0)
      expect(again.doc.edges.line).toEqual(doc.edges.line)
      expect(serializeDocument(again.doc)).toBe(text)
    })
  }

  it('a connector that does not say it has no such key, in memory and in its file', () => {
    const { doc } = read(line({}))
    expect('headsSaid' in doc.edges.line).toBe(false)
    expect(Object.keys(JSON.parse(serializeDocument(doc)).edges.line)).not.toContain('headsSaid')
  })

  it('it changes nothing of the heads that the file says', () => {
    const style = { arrowStart: 'dot', arrowEnd: 'none' }
    expect(read(line({ style, headsSaid: 'both' })).doc.edges.line.style).toEqual(read(line({ style })).doc.edges.line.style)
  })

  it('null is read as nothing said, with no sentence', () => {
    const { doc, warnings } = read(line({ headsSaid: null }))
    expect(said(warnings)).toEqual([])
    expect(doc.edges.line).toEqual(read(line({})).doc.edges.line)
  })

  it('any other value is left out with a sentence, and nothing else of the connector goes', () => {
    const plain = read(line({})).doc.edges.line
    const tried: unknown[] = [
      'Start',
      'BOTH',
      'both ',
      'arrowStart',
      'none',
      '',
      'constructor',
      '__proto__',
      'toString',
      5,
      true,
      ['start'],
      { start: true },
      `both${marks(0x200b)}`,
      `${marks(0x202e)}end`,
      'x'.repeat(100_000),
    ]
    for (const value of tried) {
      const { doc, warnings, kept } = read(line({ headsSaid: value }))
      expect(said(warnings), String(value).slice(0, 40)).toHaveLength(1)
      expect(said(warnings)[0].length).toBeLessThan(400)
      expect(kept).toEqual([])
      expect(doc.edges.line).toEqual(plain)
    }
  })
})
