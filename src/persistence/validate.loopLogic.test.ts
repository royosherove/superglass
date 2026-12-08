import { describe, expect, it } from 'vitest'
import { LOOP_LOGIC_KINDS } from '../model/loopLogic'
import { parseDocument, serializeDocument } from '../model/validate'
import { expectSound, handwritten } from './testing/documents'

/** What a file may say of a loop's logic (`logic` on a connector), and what the reader does with every other value. */

const end = (nodeId: string, side = 'auto') => ({ nodeId, side })
const read = (edges: unknown) => expectSound(handwritten({ edges }))
/** The reader's sentences that are about the field. */
const said = (warnings: readonly string[]) => warnings.filter((warning) => warning.includes('"logic"'))

describe('the logic of a loop in a file', () => {
  for (const logic of LOOP_LOGIC_KINDS) {
    it(`"${logic}" on a loop is kept: written with version 1 and read back the same to the byte`, () => {
      const { doc, warnings } = read({ loop: { source: end('a', 'e'), target: end('a'), logic } })
      expect(said(warnings)).toEqual([])
      expect(doc.edges.loop.logic).toBe(logic)
      const text = serializeDocument(doc)
      expect(JSON.parse(text).version).toBe(1)
      expect(JSON.parse(text).edges.loop.logic).toBe(logic)
      const again = parseDocument(JSON.parse(text))
      expect(again.warnings).toEqual([])
      expect(again.repairs).toBe(0)
      expect(again.doc.edges.loop).toEqual(doc.edges.loop)
      expect(serializeDocument(again.doc)).toBe(text)
    })
  }

  it('on a line between two shapes it is dropped, with a sentence', () => {
    const { doc, warnings } = read({ line: { source: end('a'), target: end('b'), logic: 'while' } })
    expect('logic' in doc.edges.line).toBe(false)
    expect(said(warnings)).toEqual(['Connector "line": "logic" was "while", which only a connector from a shape to itself can say; ignored.'])
  })

  it('a word nobody knows and a value that is no text are dropped, each with a sentence, and the loop stays', () => {
    const tried: Array<[value: unknown, was: string]> = [
      ['until', '"until"'],
      ['While', '"While"'],
      ['', '""'],
      ['constructor', '"constructor"'],
      [3, '3'],
      [true, 'true'],
      [['while'], 'a list'],
      [{ while: true }, 'an object'],
    ]
    for (const [value, was] of tried) {
      const { doc, warnings } = read({ loop: { source: end('a'), target: end('a'), logic: value } })
      expect(Object.keys(doc.edges), was).toEqual(['loop'])
      expect('logic' in doc.edges.loop, was).toBe(false)
      expect(said(warnings), was).toEqual([`Connector "loop": "logic" was ${was}, which is not allowed; ignored.`])
    }
  })

  it('an empty value is no value: the loop says nothing, and the reader has nothing to say', () => {
    const { doc, warnings } = read({ loop: { source: end('a'), target: end('a'), logic: null } })
    expect('logic' in doc.edges.loop).toBe(false)
    expect(said(warnings)).toEqual([])
  })

  it('a word of a million letters is named in a short sentence', () => {
    const { warnings } = read({ loop: { source: end('a'), target: end('a'), logic: 'w'.repeat(1_000_000) } })
    expect(said(warnings)).toHaveLength(1)
    expect(said(warnings)[0].length).toBeLessThan(120)
  })

  it('a connector that holds a logic and joins two shapes, as a merge can leave one, is written without it', () => {
    const { doc } = read({ line: { source: end('a'), target: end('b') } })
    doc.edges.line.logic = 'while'
    expect(serializeDocument(doc)).not.toContain('"logic"')
  })

  it('a loop that says nothing holds no key, and its file does not name the field', () => {
    const { doc } = read({ loop: { source: end('a'), target: end('a') } })
    expect('logic' in doc.edges.loop).toBe(false)
    expect(serializeDocument(doc)).not.toContain('"logic"')
  })
})
