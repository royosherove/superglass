import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { savedBefore } from '../testing/savedBefore'
import { getRoutes, ROUTE_METRICS } from './routing'

/**
 * Connectors that shared a side in lanes, in a drawing saved while the side of an end turned with its shape.
 * The reader ties each such end to the side of the stage where the middle of its side stood, all of them to one
 * place, and the router gives connectors that join the same two shapes at the same places a lane each beside
 * it: so two lines that the earlier copy drew apart open apart, at both ends, and none lies under another.
 */

/** A box 160 by 80, rotated, with two connectors from its own east side, no place of their own, to one far box. */
function pair(rotation: number): ArchDocument {
  const doc = createDocument('Pair')
  const layerId = doc.layers[0].id
  doc.nodes.c = createNode({ id: 'c', layerId, kind: 'box', x: 0, z: 0, size: { width: 160, depth: 80 }, rotation })
  doc.nodes.far = createNode({ id: 'far', layerId, kind: 'box', x: 600, z: 0 })
  for (const id of ['ask', 'answer']) {
    const edge = createEdge({ id, source: 'c', target: 'far' })
    edge.source = { nodeId: 'c', side: 'e' }
    doc.edges[id] = edge
  }
  return doc
}

type Ends = Array<[first: [number, number], last: [number, number]]>

/** The two ends of each connector on the layer plane, to a hundredth of a unit. */
function endsOf(doc: ArchDocument): Ends {
  const round = (n: number): number => Math.round(n * 100) / 100 + 0
  return Object.keys(doc.edges).map((id) => {
    const points = getRoutes(doc).get(id)!.points
    const last = points[points.length - 1]
    return [
      [round(points[0].x), round(points[0].z)],
      [round(last.x), round(last.z)],
    ]
  })
}

const apart = (ends: Ends, which: 0 | 1): number => Math.hypot(ends[0][which][0] - ends[1][which][0], ends[0][which][1] - ends[1][which][1])

/** Where the copy of the app from before this change drew the two connectors of `pair`, at each turn: its own figures. */
const DRAWN_BEFORE: Record<number, Ends> = {
  10: [
    [[80.02, 6.89], [520, -7]],
    [[77.55, 20.89], [520, 7]],
  ],
  30: [
    [[73.32, 33], [520, -7]],
    [[65.24, 47], [520, 7]],
  ],
  45: [
    [[63.57, 49.57], [593, 40]],
    [[49.57, 63.57], [607, 40]],
  ],
  90: [
    [[7, 80], [593, 40]],
    [[-7, 80], [607, 40]],
  ],
  180: [
    [[-80, 7], [593, 40]],
    [[-80, -7], [607, 40]],
  ],
  200: [
    [[-77.72, -20.36], [607, -40]],
    [[-72.63, -34.36], [593, -40]],
  ],
}

describe('connectors that shared a side in lanes, in a drawing saved before', () => {
  it.each(Object.keys(DRAWN_BEFORE).map(Number))('turned %i degrees: the two open a lane apart at both ends, each where it stood', (turn) => {
    const read = parseDocument(savedBefore(pair(turn)))
    expect(read.warnings).toEqual([])
    const ends = endsOf(read.doc)
    expect(apart(ends, 0)).toBeGreaterThanOrEqual(ROUTE_METRICS.laneSpacing - 0.01)
    expect(apart(ends, 1)).toBeCloseTo(ROUTE_METRICS.laneSpacing, 2)
    expect(ends).toEqual(DRAWN_BEFORE[turn])
  })

  it('at any turn, two to four of them from one side of a box open with no two ends at one place', () => {
    // Drawings from a seed: the same every run. Where a route has little room its lanes stand closer than a lane's
    // width, as they always did: no two of them within a tenth of a unit.
    let seed = 20261213
    const next = (): number => {
      seed = (seed + 0x6d2b79f5) >>> 0
      let t = seed
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    let tried = 0
    for (let i = 0; i < 240; i++) {
      const doc = createDocument('Seeded')
      const layerId = doc.layers[0].id
      const rotation = Math.round(next() * 3600) / 10
      const size = { width: 80 + Math.round(next() * 220), depth: 80 + Math.round(next() * 220) }
      const towards = next() * Math.PI * 2
      doc.nodes.c = createNode({ id: 'c', layerId, kind: 'box', x: 0, z: 0, size, rotation })
      doc.nodes.far = createNode({ id: 'far', layerId, kind: 'box', x: Math.round(Math.cos(towards) * 800), z: Math.round(Math.sin(towards) * 800) })
      const side = (['n', 'e', 's', 'w'] as const)[Math.floor(next() * 4)]
      const count = 2 + Math.floor(next() * 3)
      for (let n = 0; n < count; n++) {
        const edge = createEdge({ id: `line${n}`, source: 'c', target: 'far' })
        edge.source = { nodeId: 'c', side }
        doc.edges[edge.id] = edge
      }
      const ends = endsOf(parseDocument(savedBefore(doc)).doc)
      for (let a = 0; a < ends.length; a++) {
        for (let b = a + 1; b < ends.length; b++) {
          for (const which of [0, 1] as const) {
            tried++
            expect(apart([ends[a], ends[b]], which), `drawing ${i}: ${size.width} by ${size.depth} turned ${rotation}, side ${side}, lines ${a} and ${b}, ${which === 0 ? 'at the box' : 'at the far shape'}`).toBeGreaterThan(0.1)
          }
        }
      }
    }
    expect(tried).toBeGreaterThan(1000)
  })

  it('saved again and opened again, they stand as they stood', () => {
    for (const turn of [30, 90]) {
      const first = parseDocument(savedBefore(pair(turn))).doc
      const written = serializeDocument(first)
      const again = parseDocument(written)
      expect(again.doc.edges).toEqual(first.edges)
      expect(endsOf(again.doc)).toEqual(endsOf(first))
      expect(serializeDocument(again.doc)).toBe(written)
    }
  })
})
