import { describe, expect, it } from 'vitest'
import type { ArchDocument, ID } from '../../model/types'
import { ANSWERED_BY_EVERY_OBJECT } from '../../testing/answeredByEveryObject'
import { readFactory } from './graph'
import { countPlaced } from './placed'
import { factoryDoc } from './testkit'
import type { ConnectorSpec } from './testkit'

/**
 * The reading and the count ask a drawing for a diagram and for the shape at an end of a connector by the
 * drawing's own entries. A name that every object answers to is the name of nothing in the drawing: it reads and
 * counts as a name that is not there.
 */

/** A name that nothing answers to. */
const GONE = 'gone'

const flow = (id: ID, from: ID, to: ID): ConnectorSpec => ({ id, from, to, role: 'flow' })
const inner = { g1: { shapes: [{ id: 'x' }, { id: 'y' }], connectors: [flow('f', 'x', 'y')] } }

/** Three shapes in a row; the first opens a real diagram, the second names `opens` as its diagram. */
const opening = (opens: ID): ArchDocument => factoryDoc([{ id: 'a', inside: 'g1' }, { id: 'b', inside: opens }, { id: 'c' }], [flow('e1', 'a', 'b'), flow('e2', 'b', 'c')], inner)

/** The same row, plain, with one more connector that names `end` as the shape it leaves and one that names it as the shape it reaches. */
const joining = (end: ID): ArchDocument =>
  factoryDoc([{ id: 'a', inside: 'g1' }, { id: 'b' }, { id: 'c' }], [flow('e1', 'a', 'b'), flow('e2', 'b', 'c'), flow('e3', end, 'c'), flow('e4', 'a', end)], inner)

/** A connector into the second shape that says a shape inside it, where the second shape names `opens` as its diagram. */
function saidInside(opens: ID): ArchDocument {
  const doc = opening(opens)
  doc.edges.e1.target.inside = 'x'
  return doc
}

/** How many shapes and connectors the reading placed. */
const placedBy = (doc: ArchDocument, root: ID | null = null): number => {
  const graph = readFactory(doc, { root })
  return graph.stations.size + graph.links.size
}

describe.each(ANSWERED_BY_EVERY_OBJECT)('a name that every object answers to: name %i', (_index, name) => {
  it('as the diagram inside a shape reads and counts as a diagram that is not there', () => {
    expect(readFactory(opening(name))).toEqual(readFactory(opening(GONE)))
    expect(countPlaced(opening(name))).toEqual(countPlaced(opening(GONE)))
    expect(countPlaced(opening(name)).placed).toBe(placedBy(opening(name)))
  })

  it('as the shape at an end of a connector reads and counts as a shape that is not there', () => {
    expect(readFactory(joining(name))).toEqual(readFactory(joining(GONE)))
    expect(countPlaced(joining(name))).toEqual(countPlaced(joining(GONE)))
    expect(countPlaced(joining(name)).placed).toBe(placedBy(joining(name)))
  })

  it('as the diagram to read alone reads and counts as a diagram that is not there', () => {
    const doc = opening('g1')
    expect(readFactory(doc, { root: name })).toEqual(readFactory(doc, { root: GONE }))
    expect(countPlaced(doc, { root: name })).toEqual({ placed: 0, most: null, ways: 0 })
    expect(placedBy(doc, name)).toBe(0)
  })

  it('as the diagram of a shape at which a connector says a shape inside is said as a diagram that is not there', () => {
    expect(readFactory(saidInside(name)).problems).toEqual(readFactory(saidInside(GONE)).problems)
  })
})

describe('a drawing whose names are its own', () => {
  it('reads the diagram inside and counts what the reading places', () => {
    const doc = opening('g1')
    expect(placedBy(doc)).toBe(3 + 2 + 2 * 3)
    expect(countPlaced(doc).placed).toBe(placedBy(doc))
    expect(countPlaced(doc, { root: 'g1' }).placed).toBe(placedBy(doc, 'g1'))
  })
})
