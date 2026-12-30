import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'

/** What a shape was before a turn of notation (`was`), as a file says it. */

const drawing = (over: Partial<Record<keyof NodeItem, unknown>>, concept?: string): ArchDocument => {
  const doc = createDocument('Bakery')
  doc.nodes.n1 = { ...createNode({ concept, layerId: doc.groundLayerId, label: 'Oven' }), id: 'n1', ...over } as NodeItem
  return doc
}
const read = (was: unknown, concept: string | undefined = 'c4-container') => {
  const { doc, warnings } = parseDocument(JSON.parse(JSON.stringify(drawing({ was }, concept))))
  return { node: doc.nodes.n1, warnings, again: serializeDocument(doc) }
}

describe('what a shape was, in a file', () => {
  it('is kept as it is written: a ready-made shape by its id, and an outline by its kind', () => {
    for (const was of ['service', 'aws-lambda', { kind: 'cylinder' }, { kind: 'person' }]) {
      const { node, warnings, again } = read(was)
      expect(node.was).toEqual(was)
      expect(warnings).toEqual([])
      expect(JSON.parse(again).nodes.n1.was).toEqual(was)
      expect(serializeDocument(parseDocument(JSON.parse(again)).doc)).toBe(again)
    }
  })

  it('is no key in the file of a drawing that says none', () => {
    const plain = serializeDocument(drawing({}, 'c4-container'))
    expect(JSON.parse(plain).nodes.n1).not.toHaveProperty('was')
    expect(read(null).node).not.toHaveProperty('was')
  })

  it('goes, with one sentence, where it names nothing that is known; the shape stays', () => {
    for (const was of ['no-such-shape', '__proto__', 7, [], {}, { kind: 'art' }, { kind: 'constructor' }, { concept: 'no-such-shape' }, { concept: 'service', kind: 'pipe' }]) {
      const { node, warnings } = read(was)
      expect(node).not.toHaveProperty('was')
      expect(node.concept).toBe('c4-container')
      expect(warnings.filter((said) => said.includes('"was"'))).toHaveLength(1)
    }
  })

  it('goes from a shape that is no ready-made one, and where it names the shape itself', () => {
    const { doc, warnings } = parseDocument(JSON.parse(JSON.stringify(drawing({ was: 'service' }))))
    expect(doc.nodes.n1).not.toHaveProperty('was')
    expect(warnings).toHaveLength(1)
    for (const was of ['c4-container', { concept: 'c4-container', set: ['fill'] }]) expect(read(was).node).not.toHaveProperty('was')
  })

  it('is kept with the names of the sizes and the colours that somebody had set, each once and in one order', () => {
    for (const was of [{ concept: 'service', set: ['width', 'fill'] }, { kind: 'cylinder', set: ['fill'] }]) {
      const { node, warnings, again } = read(was)
      expect(node.was).toEqual(was)
      expect(warnings).toEqual([])
      expect(JSON.parse(again).nodes.n1.was).toEqual(was)
    }
    expect(read({ concept: 'service', set: ['fill', 'nothing', 7, 'width', 'fill'] }).node.was).toEqual({ concept: 'service', set: ['width', 'fill'] })
    for (const set of [[], ['nothing'], 'fill', null]) expect(read({ concept: 'service', set }).node.was).toBe('service')
  })

  it('keeps of an outline its kind alone', () => {
    expect(read({ kind: 'pipe', extra: 1 }).node.was).toEqual({ kind: 'pipe' })
  })
})
