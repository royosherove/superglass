import { describe, expect, it } from 'vitest'
import { parseDocument, serializeDocument } from '../model/validate'
import { expectSound, handwritten } from './testing/documents'

/** That somebody chose the dots of a connector (`dashSaid`), in a file, and what the reader does with every other value. */

const end = (nodeId: string) => ({ nodeId, side: 'auto' })
const line = (extra: object) => ({ line: { source: end('a'), target: end('b'), ...extra } })
const read = (edges: unknown) => expectSound(handwritten({ edges }))
const said = (warnings: readonly string[]) => warnings.filter((warning) => warning.includes('"dashSaid"'))

describe('the chosen dots of a connector, in a file', () => {
  it('are kept: written after the style and read back the same to the byte', () => {
    const { doc, warnings } = read(line({ dashSaid: true }))
    expect(said(warnings)).toEqual([])
    const text = serializeDocument(doc)
    expect(Object.keys(JSON.parse(text).edges.line).slice(-2)).toEqual(['style', 'dashSaid'])
    const again = parseDocument(JSON.parse(text))
    expect(again.repairs).toBe(0)
    expect(serializeDocument(again.doc)).toBe(text)
  })

  it('are not said by a connector without the key, in memory and in its file', () => {
    const { doc } = read(line({}))
    expect('dashSaid' in doc.edges.line).toBe(false)
    expect(serializeDocument(doc)).not.toContain('dashSaid')
  })

  it.each([false, 0, 1, 'true', '', [], [true], {}, { true: true }])('any value but true is left out and named: %j', (value) => {
    const plain = read(line({})).doc.edges.line
    const { doc, warnings } = read(line({ dashSaid: value }))
    expect(said(warnings)).toHaveLength(1)
    expect(doc.edges.line).toEqual(plain)
  })
})
