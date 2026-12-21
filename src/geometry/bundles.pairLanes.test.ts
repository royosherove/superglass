import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument, EdgeItem } from '../model/types'
import { parseDocument } from '../model/validate'
import { cableOf, withCables } from './bundles'
import type { CableHands } from './bundles'
import { getRoutes } from './routing'

/**
 * A made-up drawing: a harbour and a depot side by side, `count` berths against `count` sheds, and a curved
 * connector `rope<i>` from each berth to its shed. Its trunk runs along x, so its lanes are told apart by z; the
 * depot stands farther off the more ropes there are, so that every count lays its cable.
 */
const farOf = (count: number): number => 600 + count * 110

function quay(count: number, change?: (doc: ArchDocument) => void): ArchDocument {
  const doc = createDocument('Quay')
  const layerId = doc.layers[0].id
  const depth = count * 110 + 80
  const far = farOf(count)
  doc.nodes.harbour = createNode({ id: 'harbour', layerId, kind: 'zone', x: 0, z: 0, label: 'Harbour', size: { width: 300, depth } })
  doc.nodes.depot = createNode({ id: 'depot', layerId, kind: 'zone', x: far, z: 0, label: 'Depot', size: { width: 300, depth } })
  for (let i = 0; i < count; i++) {
    const z = (i - (count - 1) / 2) * 110
    doc.nodes[`berth${i}`] = createNode({ id: `berth${i}`, layerId, kind: 'box', x: 0, z, label: `Berth ${i}`, size: { width: 120, depth: 60 } })
    doc.nodes[`shed${i}`] = createNode({ id: `shed${i}`, layerId, kind: 'box', x: far, z, label: `Shed ${i}`, size: { width: 120, depth: 60 } })
    doc.edges[`rope${i}`] = createEdge({ id: `rope${i}`, source: `berth${i}`, target: `shed${i}`, routing: 'curved' })
  }
  doc.settings.bundles = true
  change?.(doc)
  return doc
}

/** A crate in the middle of the way, across the trunk from 11 to 15: clear of the outer lane of four plain strands (6 from the trunk), under that of four pairs (12.75). */
const CRATE = { z: 13, depth: 4 }

const ropes = (doc: ArchDocument): EdgeItem[] => Object.values(doc.edges)

/** The drawing with the word on the ropes of these numbers. */
function trusting(count: number, pairs: readonly number[], change?: (doc: ArchDocument) => void): ArchDocument {
  return quay(count, (doc) => {
    change?.(doc)
    for (const i of pairs) doc.edges[`rope${i}`].means = 'trusts'
  })
}

/** Where each rope that is a strand lies across the trunk, from the least z: the z of its longest straight piece. */
function lanesOf(doc: ArchDocument): number[] {
  const lanes: number[] = []
  for (const route of getRoutes(doc).values()) {
    if (!cableOf(route)) continue
    let longest = 0
    let z = Number.NaN
    for (let i = 1; i < route.samples.length; i++) {
      const [p, q] = [route.samples[i - 1], route.samples[i]]
      const length = Math.hypot(q.x - p.x, q.z - p.z)
      if (length > longest) [longest, z] = [length, (p.z + q.z) / 2]
    }
    lanes.push(z)
  }
  return lanes.sort((p, q) => p - q)
}

const apart = (lanes: readonly number[]): number[] => lanes.slice(1).map((z, i) => z - lanes[i])
const middle = (lanes: readonly number[]): number => (lanes[0] + lanes[lanes.length - 1]) / 2

/** Every route of a drawing as plain numbers: what two lays are held equal by. */
function drawn(doc: ArchDocument): unknown {
  return [...getRoutes(doc)].map(([id, route]) => ({ id, samples: route.samples, labelAt: route.labelAt, length: route.length, lane: cableOf(route)?.lane }))
}

const parsedCopy = (doc: ArchDocument): ArchDocument => parseDocument(JSON.parse(JSON.stringify(doc))).doc

describe('the lanes of a bundle with a connector that means trust', () => {
  it('three plain strands lie 4 apart; a pair lies 7.5 from a plain strand, and three pairs 8.5 from each other', () => {
    const plain = apart(lanesOf(quay(3)))
    const one = apart(lanesOf(trusting(3, [1])))
    const all = apart(lanesOf(trusting(3, [0, 1, 2])))
    // The page beside a pair is twice the gap of 2 inside it: 4 and half of each room, 2.25 for a pair, 1.25 for a plain strand.
    for (const [gaps, gap] of [[plain, 4], [one, 7.5], [all, 8.5]] as const) {
      expect(gaps).toHaveLength(2)
      for (const measured of gaps) expect(measured).toBeCloseTo(gap, 9)
    }
  })

  it.each([
    [3, 2.6],
    [5, 2.6],
    [5, 3.3],
    [5, 0.7],
    [11, 7.7],
  ])('%d strands of a width of %d with no word lie where the one gap of the widest lane times the count of lanes puts them, to the last digit', (count, width) => {
    const lanes = lanesOf(quay(count, (doc) => ropes(doc).forEach((rope) => (rope.style.width = width))))
    expect(lanes).toHaveLength(count)
    const trunk = lanes[(count - 1) / 2]
    const gap = Math.max(4, width + 1.5)
    lanes.forEach((z, lane) => expect(z).toBe(trunk + (lane - (count - 1) / 2) * gap))
  })

  it('a pair in an outer lane takes its room on its inner side alone, and the trunk stays in the middle of the outer lanes', () => {
    const plain = lanesOf(quay(4))
    const outer = lanesOf(trusting(4, [0]))
    expect(apart(plain).map((gap) => Math.round(gap * 1e9) / 1e9)).toEqual([4, 4, 4])
    expect(apart(outer).map((gap) => Math.round(gap * 1e9) / 1e9)).toEqual([7.5, 4, 4])
    expect(middle(outer)).toBeCloseTo(middle(plain), 9)
  })

  it('strands of a width of 6: 7.5 between plain ones, 18 between a pair and a plain one, 20.4 between pairs', () => {
    const wide = (doc: ArchDocument): void => ropes(doc).forEach((rope) => (rope.style.width = 6))
    const mixed = lanesOf(trusting(5, [1, 2], wide))
    // A pair of 6 is 10.8 wide with a gap of 4.8: the page beside it is 9.6.
    expect(apart(mixed).map((gap) => Math.round(gap * 1e9) / 1e9)).toEqual([18, 20.4, 18, 7.5])
    expect(middle(mixed)).toBeCloseTo(middle(lanesOf(quay(5, wide))), 9)
  })

  it('a dotted pair is reckoned as wide as its dots are drawn, and a dotted plain strand by its stored width', () => {
    const dotted = (doc: ArchDocument): void => ropes(doc).forEach((rope) => (rope.style.dash = 'dotted'))
    expect(apart(lanesOf(quay(3, dotted))).map((gap) => Math.round(gap * 1e9) / 1e9)).toEqual([4, 4])
    // 2.5 is drawn from 3.25: a gap of 2.6 and two lines of 1.625, 5.85 in all; half of it, half of 2.5 and twice the gap.
    expect(apart(lanesOf(trusting(3, [1], dotted))).map((gap) => Math.round(gap * 1e9) / 1e9)).toEqual([9.375, 9.375])
  })

  it('the word set on a strand of a laid cable and taken away again: each time every route is the route of a parsed copy', () => {
    const before = quay(3)
    const first = drawn(before)
    const said: ArchDocument = { ...before, edges: { ...before.edges, rope0: { ...before.edges.rope0, means: 'trusts' } } }
    expect(drawn(said)).toEqual(drawn(parsedCopy(said)))
    expect(drawn(said)).not.toEqual(first)
    const { means: _, ...bare } = said.edges.rope0
    const unsaid: ArchDocument = { ...said, edges: { ...said.edges, rope0: bare } }
    expect(drawn(unsaid)).toEqual(drawn(parsedCopy(unsaid)))
    expect(drawn(unsaid)).toEqual(first)
  })

  it('a wider trunk whose outer strand would pass over a shape lets that strand out, and the others keep their lanes', () => {
    const crate = (doc: ArchDocument): void => {
      doc.nodes.crate = createNode({ id: 'crate', layerId: doc.layers[0].id, kind: 'box', x: farOf(4) / 2, z: CRATE.z, label: 'Crate', size: { width: 60, depth: CRATE.depth } })
    }
    expect(lanesOf(quay(4, crate))).toHaveLength(4)
    const pairs = trusting(4, [0, 1, 2, 3], crate)
    const routes = getRoutes(pairs)
    const own = getRoutes({ ...pairs, settings: { ...pairs.settings, bundles: undefined } })
    expect([...routes].filter(([, route]) => cableOf(route)).map(([id]) => id)).toEqual(['rope0', 'rope1', 'rope2'])
    expect(routes.get('rope3')).toBe(own.get('rope3'))
    expect(apart(lanesOf(pairs)).map((gap) => Math.round(gap * 1e9) / 1e9)).toEqual([8.5, 8.5])
  })

  it.each([0, -4, 1e308, Number.NaN, Number.POSITIVE_INFINITY])('twelve pairs of a stored width of %d lay nothing that is not a number and throw nothing', (width) => {
    const doc = trusting(12, [...Array(12).keys()], (made) => ropes(made).forEach((rope) => (rope.style.width = width)))
    for (const route of getRoutes(doc).values()) {
      for (const p of [...route.samples, route.labelAt]) expect([p.x, p.y, p.z].every(Number.isFinite)).toBe(true)
      expect(Number.isFinite(route.length)).toBe(true)
    }
  })

  it('twelve pairs cost the looks of twelve plain strands', () => {
    const tallyOf = (doc: ArchDocument): CableHands['tally'] => {
      const hands: CableHands = { blocks: () => false, along: (_edge, was, samples) => ({ ...was, samples }), around: {}, tally: { looks: 0, candidates: 0, zones: 0 } }
      withCables(doc, getRoutes({ ...doc, settings: { ...doc.settings, bundles: undefined } }), hands)
      return hands.tally
    }
    const pairs = (): ArchDocument => trusting(12, [...Array(12).keys()])
    expect(lanesOf(pairs())).toHaveLength(12)
    // Each from a drawing of its own: what was asked of a shape once is not asked again.
    expect(tallyOf(pairs())).toEqual(tallyOf(quay(12)))
  })
})
