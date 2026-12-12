import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { putHomeLoop } from '../model/homeLoop'
import type { ArchDocument, ShapeKind, Vec2 } from '../model/types'
import { HOME_LOOP_RULES, layoutHomeLoops, ringPoint, sameRing } from './homeLoopLayout'
import type { LaidHomeLoop } from './homeLoopLayout'
import { nodeFootprint, outlineExit } from './outline'

interface Placed {
  id: string
  x: number
  z: number
  width?: number
  depth?: number
  kind?: ShapeKind
  rotation?: number
}

/** A diagram of these shapes (boxes of 120 by 80 unless told) with a loop from the first to each of the others. */
function drawing(shapes: Placed[]): ArchDocument {
  const doc = createDocument('Loops')
  for (const { id, x, z, width = 120, depth = 80, kind = 'box', rotation = 0 } of shapes) {
    doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, kind, x, z, label: id, size: { width, depth }, rotation })
  }
  for (const { id } of shapes.slice(1)) putHomeLoop(doc, { id: `to-${id}`, home: shapes[0].id, end: id, color: '#41e0ff' })
  return doc
}

const laidTo = (doc: ArchDocument, end: string): LaidHomeLoop => layoutHomeLoops(doc).get(`to-${end}`) as LaidHomeLoop
const near = (point: Vec2, x: number, z: number) => {
  expect(point.x).toBeCloseTo(x, 3)
  expect(point.z).toBeCloseTo(z, 3)
}

const HOME: Placed = { id: 'h', x: 0, z: 0 }

describe('where a loop lies', () => {
  // The figures of the sample geometry these rules were taken from, for boxes: its tips, its half length, its
  // middle and the width a loop has by itself.
  it('has its tips, its length and its width as the sample geometry has them for boxes', () => {
    const doc = drawing([HOME, { id: 'e', x: 400, z: 0 }, { id: 'n', x: 0, z: -300 }, { id: 'sw', x: -300, z: 240, width: 160, depth: 60 }])
    const east = laidTo(doc, 'e')
    near(east.homeTip, 36, 0)
    near(east.endTip, 364, 0)
    near(east.centre, 200, 0)
    expect([east.rx, east.ry]).toEqual([164, expect.closeTo(95.12, 3)])
    const north = laidTo(doc, 'n')
    near(north.homeTip, 0, -24)
    near(north.endTip, 0, -276)
    expect([north.rx, north.ry]).toEqual([126, expect.closeTo(73.08, 3)])
    const southWest = laidTo(doc, 'sw')
    near(southWest.homeTip, -30, 24)
    near(southWest.endTip, -277.5, 222)
    near(southWest.centre, -153.75, 123)
    expect([southWest.rx, southWest.ry]).toEqual([expect.closeTo(158.4773, 3), expect.closeTo(91.9168, 3)])
    near(ringPoint(southWest, 1.5 * Math.PI), -96.33, 194.775)
    near(ringPoint(southWest, 2.5 * Math.PI), -211.17, 51.225)
  })

  it('the tips lie 0.6 of the way to the outline, whatever the shape and however it is turned', () => {
    const doc = drawing([{ ...HOME, kind: 'diamond', rotation: 30 }, { id: 'e', x: 500, z: 120, kind: 'cloud', width: 200, depth: 90, rotation: -45 }])
    const laid = laidTo(doc, 'e')
    for (const [shape, tip, sign] of [[doc.nodes.h, laid.homeTip, 1], [doc.nodes.e, laid.endTip, -1]] as const) {
      const turn = (-shape.rotation * Math.PI) / 180
      const dx = sign * laid.along.x
      const dz = sign * laid.along.z
      const exit = outlineExit(nodeFootprint(shape), dx * Math.cos(turn) - dz * Math.sin(turn), dx * Math.sin(turn) + dz * Math.cos(turn))
      const inset = Math.hypot(tip.x - shape.position.x, tip.z - shape.position.z)
      expect(inset).toBeCloseTo(HOME_LOOP_RULES.tipInset * Math.hypot(exit.x, exit.z), 6)
      // The tip is on the line from one middle to the other, on the side of the other shape.
      expect((tip.x - shape.position.x) * dx + (tip.z - shape.position.z) * dz).toBeCloseTo(inset, 6)
    }
  })

  it('two shapes that stand close keep their tips a quarter of the way in, and the loop is no thinner than the least', () => {
    const laid = laidTo(drawing([HOME, { id: 'near', x: 70, z: 10 }]), 'near')
    near(laid.homeTip, 17.5, 2.5)
    near(laid.endTip, 52.5, 7.5)
    expect(laid.rx).toBeCloseTo(17.6777, 3)
    expect(laid.ry).toBe(HOME_LOOP_RULES.minHalfWidth)
  })

  it('a long loop is no wider than the most', () => {
    expect(laidTo(drawing([HOME, { id: 'far', x: 4000, z: 0 }]), 'far').ry).toBe(HOME_LOOP_RULES.maxHalfWidth)
  })

  it('a loop that runs east goes out along the north and back along the south', () => {
    const east = laidTo(drawing([HOME, { id: 'e', x: 400, z: 0 }]), 'e')
    near(ringPoint(east, Math.PI), east.homeTip.x, east.homeTip.z)
    near(ringPoint(east, 2 * Math.PI), east.endTip.x, east.endTip.z)
    near(ringPoint(east, 3 * Math.PI), east.homeTip.x, east.homeTip.z)
    expect(ringPoint(east, 1.5 * Math.PI).z).toBeLessThan(0)
    expect(ringPoint(east, 2.5 * Math.PI).z).toBeGreaterThan(0)
  })

  it('every loop turns the same way: clockwise on the screen, wherever its end is', () => {
    const doc = drawing([HOME, { id: 'e', x: 400, z: 0 }, { id: 'n', x: 0, z: -300 }, { id: 'w', x: -400, z: 50 }, { id: 's', x: 30, z: 300 }])
    for (const end of ['e', 'n', 'w', 's']) {
      const laid = laidTo(doc, end)
      // The turn from "along" to the way out's side is the same quarter turn for all: x east, z south.
      const out = ringPoint(laid, 1.5 * Math.PI)
      const cross = laid.along.x * (out.z - laid.centre.z) - laid.along.z * (out.x - laid.centre.x)
      expect(cross).toBeLessThan(0)
    }
  })

  it('lays the loops of the diagram in the order they were made, and none where the two middles are one place', () => {
    const doc = drawing([HOME, { id: 'e', x: 400, z: 0 }, { id: 'on', x: 0.5, z: 0 }, { id: 'n', x: 0, z: -300 }])
    expect([...layoutHomeLoops(doc).keys()]).toEqual(['to-e', 'to-n'])
    expect(layoutHomeLoops(drawing([HOME])).size).toBe(0)
  })

  it('lays no loop at a shape whose place or turn is no finite number, and the other loops as they were', () => {
    const east: Placed = { id: 'e', x: 400, z: 0 }
    const odd: Placed[] = [
      { id: 'odd', x: Number.NaN, z: 300 },
      { id: 'odd', x: 0, z: Number.POSITIVE_INFINITY },
      { id: 'odd', x: 0, z: 300, rotation: Number.NaN },
    ]
    for (const one of odd) expect([...layoutHomeLoops(drawing([HOME, east, one])).keys()]).toEqual(['to-e'])
    // Two places so far apart that their distance is beyond every number.
    expect(layoutHomeLoops(drawing([{ id: 'h', x: -1e308, z: 0 }, { id: 'e', x: 1e308, z: 0 }])).size).toBe(0)
    expect(laidTo(drawing([HOME, east, odd[0]]), 'e')).toEqual(laidTo(drawing([HOME, east]), 'e'))
  })

  it('a loop laid again between shapes that did not move is the same ring; with an end moved it is another', () => {
    const doc = drawing([HOME, { id: 'e', x: 400, z: 0 }, { id: 'n', x: 0, z: -300 }])
    const moved = { ...doc, nodes: { ...doc.nodes, n: { ...doc.nodes.n, position: { x: 40, z: -300 } } } }
    expect(laidTo(moved, 'e')).not.toBe(laidTo(doc, 'e'))
    expect(sameRing(laidTo(moved, 'e'), laidTo(doc, 'e'))).toBe(true)
    expect(sameRing(laidTo(moved, 'n'), laidTo(doc, 'n'))).toBe(false)
  })
})
