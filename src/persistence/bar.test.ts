import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode, DEFAULT_EDGE_STYLE } from '../model/defaults'
import { DOCUMENT_VERSION, serializeDocument } from '../model/validate'
import type { ArchDocument } from '../model/types'
import { clone, expectSound, full, problems } from './testing/documents'

/**
 * A bar as an end of a connector, in a file: it is read as written with nothing said, written back the same,
 * and the format's version is what it was. An end no build knows is still read as the end a new connector has.
 */

function drawing(): ArchDocument {
  const doc = createDocument('Bars')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, x: 0, z: 0, label: 'Alpha' })
  doc.nodes.b = createNode({ id: 'b', layerId, x: 400, z: 0, label: 'Beta' })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', style: { arrowStart: 'bar', arrowEnd: 'bar' } })
  doc.edges.ba = createEdge({ id: 'ba', source: 'b', target: 'a', style: { arrowStart: 'none', arrowEnd: 'bar' } })
  return doc
}

describe('a bar as an end, in a file', () => {
  it('is read as it was written, at either end, with no repair, and the file is written back the same', () => {
    const text = serializeDocument(drawing())
    const read = expectSound(text)
    expect(read.warnings).toEqual([])
    expect(read.repairs).toBe(0)
    expect(read.doc.edges.ab.style).toMatchObject({ arrowStart: 'bar', arrowEnd: 'bar' })
    expect(read.doc.edges.ba.style).toMatchObject({ arrowStart: 'none', arrowEnd: 'bar' })
    expect(serializeDocument(read.doc)).toBe(text)
    // The format is the one it was: a bar is one more value of a field, not another kind of file.
    expect(JSON.parse(text).version).toBe(DOCUMENT_VERSION)
    expect(DOCUMENT_VERSION).toBe(1)
  })

  it('is a value the check of a whole document knows, in the complete document too', () => {
    expect(problems(drawing())).toEqual([])
    const whole = full()
    const edges = (whole as { edges: Record<string, { style: { arrowStart: string; arrowEnd: string } }> }).edges
    const [first] = Object.values(edges)
    first.style.arrowStart = 'bar'
    first.style.arrowEnd = 'bar'
    const read = expectSound(clone(whole))
    expect(read.warnings).toEqual([])
    const [again] = Object.values(read.doc.edges)
    expect(again.style).toMatchObject({ arrowStart: 'bar', arrowEnd: 'bar' })
  })

  it('still reads an end that no build knows as the end a new connector has, and says so once for each', () => {
    const raw = JSON.parse(serializeDocument(drawing()))
    raw.edges.ab.style.arrowStart = 'tee'
    raw.edges.ab.style.arrowEnd = 'Bar'
    const read = expectSound(raw)
    expect(read.doc.edges.ab.style).toMatchObject({ arrowStart: DEFAULT_EDGE_STYLE.arrowStart, arrowEnd: DEFAULT_EDGE_STYLE.arrowEnd })
    expect(read.warnings).toHaveLength(2)
    expect(read.doc.edges.ba.style.arrowEnd).toBe('bar')
  })
})
