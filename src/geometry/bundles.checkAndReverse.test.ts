import { describe, expect, it } from 'vitest'
import { checkDocument } from '../api/check'
import { createLayer, createNode } from '../model/defaults'
import { reversedInPlace } from '../model/reverse'
import type { ArchDocument, ID } from '../model/types'
import { cableRows } from '../testing/cableDrawing'
import { cableOf } from './bundles'
import { getRoutes } from './routing'

const CONNECTORS = ['c0', 'c1', 'c2', 'c3']

/**
 * Four rows of shapes in two zones 600 apart, each row joined by a curved connector that has a text, turned
 * by `change`: with bundling on, or the same drawing with it off. The trunk runs level through (440, 0),
 * between the second row and the third, where no connector runs with bundling off.
 */
function fourRows(bundled: boolean, change?: (doc: ArchDocument) => void): ArchDocument {
  return cableRows(4, 600, (doc) => {
    for (const id of CONNECTORS) doc.edges[id].label = `text of ${id}`
    change?.(doc)
    if (!bundled) delete doc.settings.bundles
  })
}

/** Adds a small shape `other` at a place: on a second layer, or on the layer of the rows. */
const otherAt = (place: { x: number; z: number }, layer: 'above' | 'same') => (doc: ArchDocument) => {
  if (layer === 'above') doc.layers.push(createLayer('Above', 1, 'above'))
  doc.nodes.other = createNode({ id: 'other', layerId: layer === 'above' ? 'above' : doc.layers[0].id, kind: 'box', x: place.x, z: place.z, label: 'Other', size: { width: 60, depth: 30 } })
}

const strandsOf = (doc: ArchDocument): ID[] => [...getRoutes(doc)].filter(([, route]) => cableOf(route)).map(([id]) => id)

/** Where the text of the first connector stands while it is a strand: on its own stretch, off the trunk. */
const textOfFirstStrand = (): { x: number; z: number } => getRoutes(fourRows(true)).get('c0')!.labelAt

describe('the check of a drawing that lays a bundle', () => {
  it('holds two connectors against each other, and a connector against itself, by their corner points, which a bundle leaves where they were: of strands side by side it says nothing', () => {
    const bundled = getRoutes(fourRows(true))
    const alone = getRoutes(fourRows(false))
    expect(strandsOf(fourRows(true))).toEqual(CONNECTORS)
    for (const id of CONNECTORS) expect(bundled.get(id)!.points).toEqual(alone.get(id)!.points)
    expect(checkDocument(fourRows(true))).toEqual([])
  })

  it('lays no bundle over a shape of another layer under the trunk: in the flat view no line runs through that shape, with bundling on or off', () => {
    const under = otherAt({ x: 440, z: 0 }, 'above')
    const bundled = fourRows(true, under)
    expect(strandsOf(bundled)).toEqual([])
    expect(checkDocument(bundled)).toEqual([])
    expect(checkDocument(fourRows(false, under))).toEqual([])
  })

  it('a shape of another layer where the text of a strand would stand keeps that connector out of the bundle, and the check says nothing with bundling on or off', () => {
    const there = otherAt(textOfFirstStrand(), 'above')
    const bundled = fourRows(true, there)
    expect(strandsOf(bundled)).toEqual(['c1', 'c2', 'c3'])
    expect(checkDocument(bundled)).toEqual([])
    expect(checkDocument(fourRows(false, there))).toEqual([])
  })

  it('a shape of the same layer where the text of a strand would stand keeps that connector out of the bundle, and the check says nothing with bundling on or off', () => {
    const there = otherAt(textOfFirstStrand(), 'same')
    expect(strandsOf(fourRows(true, there))).toEqual(['c1', 'c2', 'c3'])
    expect(checkDocument(fourRows(true, there))).toEqual([])
    expect(checkDocument(fourRows(false, there))).toEqual([])
  })
})

describe('Reverse of the connectors of a bundle', () => {
  /** The drawing with `ids` turned as Reverse turns them, after holding that no turn writes a place for a text. */
  function turned(doc: ArchDocument, ids: readonly ID[]): ArchDocument {
    const turns = reversedInPlace(doc, ids, getRoutes)
    expect([...turns.keys()]).toEqual(ids)
    for (const turn of turns.values()) expect(turn).not.toHaveProperty('labelAlong')
    return { ...doc, edges: { ...doc.edges, ...Object.fromEntries([...turns].map(([id, turn]) => [id, { ...doc.edges[id], ...turn }])) } }
  }

  /** Each connector turned alone, then all four at once: the same connectors are strands and every text stands where it stood. */
  function turnsLeaveTheBundle(doc: ArchDocument): void {
    const before = getRoutes(doc)
    for (const ids of [...CONNECTORS.map((id) => [id]), CONNECTORS]) {
      const after = turned(doc, ids)
      expect(strandsOf(after)).toEqual(strandsOf(doc))
      for (const id of CONNECTORS) {
        expect(getRoutes(after).get(id)!.labelAt.x).toBeCloseTo(before.get(id)!.labelAt.x, 6)
        expect(getRoutes(after).get(id)!.labelAt.z).toBeCloseTo(before.get(id)!.labelAt.z, 6)
      }
    }
  }

  it('turns a strand of a bundle whose strands run both ways and writes no place for its text: the bundle and the texts stand as they stood', () => {
    const doc = fourRows(true, (drawing) => {
      drawing.edges.c1 = { ...drawing.edges.c1, source: drawing.edges.c1.target, target: drawing.edges.c1.source }
    })
    expect(strandsOf(doc)).toEqual(CONNECTORS)
    turnsLeaveTheBundle(doc)
  })

  it('turns the strands, and the connector that the bundle left out, the same way', () => {
    const doc = fourRows(true, otherAt(textOfFirstStrand(), 'same'))
    expect(strandsOf(doc)).toEqual(['c1', 'c2', 'c3'])
    turnsLeaveTheBundle(doc)
  })
})
