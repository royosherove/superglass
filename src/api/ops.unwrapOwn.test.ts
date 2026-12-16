import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument, ID } from '../model/types'
import { ANSWERED_BY_EVERY_OBJECT } from '../testing/answeredByEveryObject'
import { applyOps } from './ops'

/**
 * An unwrap takes a shape whose diagram is one of the drawing's own entries. A name that every object answers to
 * is the name of no diagram: a shape that carries one is answered as a shape that opens no diagram.
 */

/** A shape that says it opens the diagram named `name`, beside a shape that opens the one diagram of the drawing. */
function oneShape(name?: ID): ArchDocument {
  const doc = createDocument('One shape')
  const layerId = doc.groundLayerId
  const shape = createNode({ id: 'a', layerId })
  doc.diagrams = { g1: newSubDiagram('Inside', 'g1') }
  doc.nodes = { a: name === undefined ? shape : { ...shape, explodesTo: name }, b: { ...createNode({ id: 'b', layerId, x: 300 }), explodesTo: 'g1' } }
  return doc
}

/** What an unwrap of the one shape answers. */
function unwrapSays(doc: ArchDocument): string {
  try {
    applyOps(doc, [{ op: 'unwrapShape', shape: 'a' }])
  } catch (error) {
    return `${(error as Error).name}: ${(error as Error).message}`
  }
  return 'unwrapped'
}

describe('an unwrap of a shape whose diagram the drawing does not hold', () => {
  it.each(ANSWERED_BY_EVERY_OBJECT)('is refused as the unwrap of a shape that opens no diagram: name %i', (_place, name) => {
    const plain = unwrapSays(oneShape())
    expect(plain).toContain('has no diagram inside, so there is nothing to unwrap.')
    expect(unwrapSays(oneShape(name))).toBe(plain)
  })

  it('is refused as the unwrap of a shape that opens no diagram where the shape opens a list of one id of a diagram', () => {
    expect(unwrapSays(oneShape(['g1'] as unknown as ID))).toBe(unwrapSays(oneShape()))
  })
})
