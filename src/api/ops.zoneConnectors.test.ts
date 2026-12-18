import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { OpError } from './fields'
import { applyOps, TOO_MUCH_ARRANGING } from './ops'

/**
 * Where a zone grows and what stands beside it gives way, the connectors of the diagram are walked once for the
 * operation, for the bend points that travel: those with bend points are kept, and at each zone around at which
 * something gives way only the kept ones that leave a shape that moves are looked at. The budget of arranging
 * of the batch is told each connector looked at. Held by what is told: so many operations are carried out and
 * a batch of more is refused.
 */

/** A nest of so many zones with one box beside the zone inside at every level, and so many connectors with a bend point between 200 boxes far away. */
function nest(connectors: number, deep = 100): ArchDocument {
  const doc = createDocument('Nest')
  doc.settings.gridSize = 20
  const add = (id: string, kind: 'zone' | 'box', x: number, z: number, width: number, depth: number): void => {
    doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, kind, x, z, label: id, size: { width, depth } })
  }
  for (let level = deep - 1; level >= 0; level--) add(`L${level}`, 'zone', 0, 0, 400 + 200 * level, 400 + 200 * level)
  for (let level = 0; level < deep - 1; level++) add(`B${level}`, 'box', 200 + 100 * level + 50, 0, 20, 20)
  for (let at = 0; at < 200; at++) add(`f${at}`, 'box', -900_000 + (at % 20) * 300, -900_000 + Math.floor(at / 20) * 300, 100, 60)
  for (let at = 0; at < connectors; at++) {
    const edge = createEdge({ id: `e${at}`, source: `f${at % 200}`, target: `f${(at * 7 + 1) % 200}` })
    edge.waypoints = [{ x: -900_000 + at, z: -800_000 }]
    doc.edges[edge.id] = edge
  }
  return doc
}

/** So many boxes put in the innermost zone, each at a place that moves its east edge by one step of the grid: every zone around grows and its box gives way. */
const grow = (count: number): object[] => Array.from({ length: count }, (_, at) => ({ op: 'addShape', kind: 'box', label: `N${at}`, in: 'L0', size: { width: 20, depth: 20 }, position: { x: 160 + at * 20, z: 0 } }))

/** The 40,000 connectors with a bend point of the nest laid between the box beside the innermost zone and a box next to it, which give way together. */
function nestBentAtABoxThatGivesWay(): ArchDocument {
  const doc = nest(0)
  doc.nodes.B0b = createNode({ id: 'B0b', layerId: doc.layers[0].id, kind: 'box', x: 250, z: 100, label: 'B0b', size: { width: 20, depth: 20 } })
  for (let at = 0; at < 40_000; at++) {
    const edge = createEdge({ id: `e${at}`, source: 'B0', target: 'B0b' })
    edge.waypoints = [{ x: 250, z: 50 }]
    doc.edges[edge.id] = edge
  }
  return doc
}

/** So many connectors of so many bend points each, laid between two boxes in a zone beside the innermost zone of the nest: that zone gives way with its boxes, and every bend point travels. */
function nestBentInAZoneThatGivesWay(connectors: number, bends: number): ArchDocument {
  const doc = nest(0)
  const add = (id: string, kind: 'zone' | 'box', z: number, width: number, depth: number): void => {
    doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, kind, x: 250, z, label: id, size: { width, depth } })
  }
  add('side', 'zone', 100, 80, 120)
  add('p', 'box', 80, 20, 20)
  add('q', 'box', 130, 20, 20)
  for (let at = 0; at < connectors; at++) {
    const edge = createEdge({ id: `e${at}`, source: 'p', target: 'q' })
    edge.waypoints = Array.from({ length: bends }, (_, point) => ({ x: 250, z: 95 + point / 10 }))
    doc.edges[edge.id] = edge
  }
  return doc
}

/** At which operation a batch was refused, by the place that its sentence begins with. */
const refusedAt = (said: string): number => Number(/^ops\[(\d+)\] \(addShape\): /.exec(said)?.[1])

function refused(doc: ArchDocument, ops: object[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    if (error instanceof OpError) return error.message
    throw error
  }
  return 'carried out'
}

describe('zones that give way in a drawing of 40,000 connectors', () => {
  const doc = nest(40_000)

  it('200 operations that each make a box give way at 99 levels are carried out: the connectors are walked once an operation, not once a level', () => {
    const { doc: after } = applyOps(doc, grow(200))
    expect(after.nodes.L0.size.width).toBeGreaterThan(doc.nodes.L0.size.width)
    expect(after.nodes.B98.position.x).toBeGreaterThan(doc.nodes.B98.position.x)
    expect(after.edges.e0.waypoints).toEqual(doc.edges.e0.waypoints)
  }, 240_000)

  it('a batch of 300 such operations is refused in the sentence of the batch, past its 200th', () => {
    const said = refused(doc, grow(300))
    expect(refusedAt(said)).toBeGreaterThan(200)
    expect(said.endsWith(TOO_MUCH_ARRANGING), said.slice(0, 40)).toBe(true)
  }, 240_000)

  itByTheClock('a batch of 300 such operations is refused within twenty seconds', () => {
    expect(quickestOf(1, () => expect(refused(doc, grow(300)).endsWith(TOO_MUCH_ARRANGING)).toBe(true), steadyMs)).toBeLessThan(20_000)
  }, 240_000)
})

describe('zones that give way in a drawing of 40,000 connectors that leave a box that gives way', () => {
  const doc = nestBentAtABoxThatGivesWay()

  it('100 such operations are carried out and the bend points travel: the connectors are looked at once more at the zone where the box gives way, and at no other', () => {
    const { doc: after } = applyOps(doc, grow(100))
    const by = after.nodes.B0.position.x - doc.nodes.B0.position.x
    expect(by).toBeGreaterThan(0)
    expect(after.edges.e39999.waypoints).toEqual([{ x: 250 + by, z: 50 }])
  }, 240_000)

  it('a batch of 150 is refused in the sentence of the batch, past its 100th', () => {
    const said = refused(doc, grow(150))
    expect(refusedAt(said)).toBeGreaterThan(100)
    expect(said.endsWith(TOO_MUCH_ARRANGING), said.slice(0, 40)).toBe(true)
  }, 240_000)
})

describe('zones that give way and make the bend points of 2,000 connectors travel', () => {
  it('500 such operations are carried out where a connector holds five bend points, and each bend point travels', () => {
    const doc = nestBentInAZoneThatGivesWay(2_000, 5)
    const { doc: after } = applyOps(doc, grow(500))
    const by = after.nodes.p.position.x - doc.nodes.p.position.x
    expect(by).toBeGreaterThan(0)
    expect(after.edges.e1999.waypoints).toEqual(doc.edges.e1999.waypoints?.map((point) => ({ x: point.x + by, z: point.z })))
  }, 240_000)

  it('a batch of 500 is refused in the sentence of the batch where a connector holds 200, past its 100th operation and before its 200th: each bend point that travels is told', () => {
    const said = refused(nestBentInAZoneThatGivesWay(2_000, 200), grow(500))
    expect(refusedAt(said)).toBeGreaterThan(100)
    expect(refusedAt(said)).toBeLessThan(200)
    expect(said.endsWith(TOO_MUCH_ARRANGING), said.slice(0, 40)).toBe(true)
  }, 240_000)
})

describe('zones that give way in a drawing of a few connectors', () => {
  it('500 such operations six zones deep are carried out beside 2,000 connectors', () => {
    expect(refused(nest(2_000, 6), grow(500))).toBe('carried out')
  }, 240_000)

  it('a bend point between two shapes that give way together travels with them', () => {
    const start = nest(0)
    start.nodes.B0b = createNode({ id: 'B0b', layerId: start.layers[0].id, kind: 'box', x: 250, z: 100, label: 'B0b', size: { width: 20, depth: 20 } })
    const edge = createEdge({ id: 'bent', source: 'B0', target: 'B0b' })
    edge.waypoints = [{ x: 250, z: 50 }]
    start.edges.bent = edge
    const { doc: after } = applyOps(start, grow(1))
    const by = after.nodes.B0.position.x - start.nodes.B0.position.x
    expect(by).toBeGreaterThan(0)
    expect(after.nodes.B0b.position.x - start.nodes.B0b.position.x).toBe(by)
    expect(after.edges.bent.waypoints).toEqual([{ x: 250 + by, z: 50 }])
  })
})
