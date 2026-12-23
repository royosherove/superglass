import { describe, expect, it } from 'vitest'
import { newsOf, shapeAsOf, withShapesAsOf } from './phases'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixture } from './phasesFixture'
import type { ArchDocument, ID, LaterShape, Size3 } from './types'

/*
 * A size from a later phase on, as the model draws it. The drawing is the fixture of three phases; the shape is
 * one that the first phase draws.
 */

const [FIRST, SECOND, THIRD] = Object.values(FIXTURE_PHASES)
const SHAPE = FIXTURE_TURNED.shape
const OWN = phasesFixture().nodes[SHAPE].size
const WIDE = OWN.width + 40

/** The fixture in which the shape says this under `later`. */
function saying(later: LaterShape[]): ArchDocument {
  const doc = phasesFixture()
  doc.nodes[SHAPE] = { ...doc.nodes[SHAPE], later }
  return doc
}

const sizeAsOf = (doc: ArchDocument, phase: ID): Size3 => shapeAsOf(doc, doc.nodes[SHAPE], phase).size

describe('a shape as of a phase, where the file says a size from a phase on', () => {
  it('is drawn in that size from that phase on, each measure alone, until a later phase says another', () => {
    const doc = saying([
      { from: SECOND, size: { width: WIDE } },
      { from: THIRD, size: { width: WIDE + 5, height: 9 } },
    ])
    expect(sizeAsOf(doc, FIRST)).toEqual(OWN)
    expect(sizeAsOf(doc, SECOND)).toEqual({ ...OWN, width: WIDE })
    expect(sizeAsOf(doc, THIRD)).toEqual({ ...OWN, width: WIDE + 5, height: 9 })
    expect(doc.nodes[SHAPE].size).toEqual(OWN)
  })

  it('2,000 shapes that each say a size: asked twice, each answer is the same object, and a copy is made once', () => {
    const doc = phasesFixture()
    const ids = Array.from({ length: 2000 }, (_, at) => `n_sized_${at}`)
    for (const [at, id] of ids.entries()) doc.nodes[id] = { ...doc.nodes[SHAPE], id, later: [{ from: SECOND, size: { depth: OWN.depth + 1 + at } }] }
    const once = ids.map((id) => shapeAsOf(doc, doc.nodes[id], THIRD))
    const twice = ids.map((id) => shapeAsOf(doc, doc.nodes[id], THIRD))
    const copies = new Set([...once, ...twice])
    for (const id of ids) copies.delete(doc.nodes[id])
    expect(copies.size).toBe(2000)
    expect(twice.every((shape, at) => shape === once[at])).toBe(true)
    expect(once[1999].size.depth).toBe(OWN.depth + 2000)
  })
})

describe('what a size from a phase on leaves as it is', () => {
  it('a connector with bend points at a shape that is only of another size keeps them: it is the connector of the file', () => {
    const doc = saying([{ from: THIRD, size: { width: WIDE } }])
    const bent = Object.values(doc.edges).filter((edge) => edge.waypoints !== undefined && [edge.source.nodeId, edge.target.nodeId].includes(SHAPE))
    const drawn = withShapesAsOf(doc, THIRD)
    expect(bent.length).toBeGreaterThan(0)
    expect(drawn.nodes[SHAPE].size.width).toBe(WIDE)
    for (const edge of bent) expect(drawn.edges[edge.id]).toBe(edge)
  })

  it('the news of a phase lists it as resized and as no change of shape', () => {
    const doc = saying([{ from: SECOND, size: { width: WIDE } }])
    expect(newsOf(doc, SECOND)).toEqual({ ...newsOf(phasesFixture(), SECOND), resized: [{ id: SHAPE, diagram: null, name: doc.nodes[SHAPE].label }] })
    expect(newsOf(doc, SECOND).reshaped).toEqual([])
  })
})
