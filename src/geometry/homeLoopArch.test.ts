import { describe, expect, it } from 'vitest'
import { nodeTopY } from '../model/geometry'
import { layerElevation } from '../model/layers'
import { ROOM_AIR } from '../model/layerRoom'
import type { ArchDocument, Vec3 } from '../model/types'
import { EXTENT } from '../model/validate'
import { archAt, archHeights, archMiddle, archPoints, archRise, HOME_LOOP_ARCH } from './homeLoopArch'
import { goesRoundItsPair, layoutHomeLoops, ringPoint, shownSpans, wayBackOutside } from './homeLoopLayout'
import type { HomeLoopSpan, LaidHomeLoop } from './homeLoopLayout'
import { drawingOf, leanOf } from './testing/homeLoops'
import type { Placed } from './testing/homeLoops'

/** How high the way back of a loop stands in the 3D view: figures from drawings made of numbers. */

/** The cut of an arch in these rows: a sixteenth of a half turn. */
const STEP = Math.PI / 16

/** A home at the middle and other shapes, all 28 high unless told, with a loop from the home to each that is named as an end (`e0`, `e1`, ...). */
function eastOf(home: Partial<Placed>, ...ends: (Partial<Placed> & { x: number })[]): ArchDocument {
  const shapes: Placed[] = [{ id: 'h', x: 0, z: 0, height: 28, ...home }, ...ends.map((end, at) => ({ id: `e${at}`, z: 0, height: 28, ...end }))]
  return drawingOf(shapes, shapes.filter(({ id }) => /^e\d/.test(id)).map(({ id }) => ['h', id] as const))
}

const laidTo = (doc: ArchDocument, end = 'e0'): LaidHomeLoop => layoutHomeLoops(doc).get(`h>${end}`) as LaidHomeLoop

const archTo = (doc: ArchDocument, end = 'e0'): Vec3[] => archPoints(laidTo(doc, end), doc.nodes.h, doc.nodes[end], archHeights(doc, laidTo(doc, end)), STEP, 'wayBack')

const highest = (points: Vec3[]): number => Math.max(...points.map((point) => point.y))

/** The angles at which an arch over this stretch is cut: its two ends, and the cuts of the angle that lie between. */
function cutsOf(outside: HomeLoopSpan): number[] {
  const angles = [outside.from]
  for (let cut = Math.floor(outside.from / STEP) + 1; cut * STEP < outside.to; cut++) angles.push(cut * STEP)
  return [...angles, outside.to]
}

const risesFor = (room: number, higher: number): number[] => [160, 320, 640, 1600].map((length) => Math.round(archRise(length, room, higher)))

describe('the arch of a loop', () => {
  it('seen from above the arch is the straight line between its two feet, where the way back leaves its end and where it lands on its home', () => {
    // Two shapes of one size in a row, and a small end to the south-east of a large home.
    for (const doc of [eastOf({}, { x: 400 }), eastOf({ width: 200, depth: 160 }, { x: 500, z: 300, width: 60, depth: 60 })]) {
      const laid = laidTo(doc)
      const outside = wayBackOutside(laid, doc.nodes.h, doc.nodes.e0)!
      const arch = archTo(doc)
      const [leaves, lands] = [ringPoint(laid, outside.from), ringPoint(laid, outside.to)]
      expect({ x: arch[0].x, z: arch[0].z }).toEqual(leaves)
      expect({ x: arch.at(-1)!.x, z: arch.at(-1)!.z }).toEqual(lands)
      // Over each cut of the angle the arch is on that line, as far along it as a half turn has gone by then: slowly at the feet, fastest half-way.
      const angles = cutsOf(outside)
      expect(arch).toHaveLength(angles.length)
      arch.forEach((point, at) => {
        const share = (1 - Math.cos((Math.PI * (angles[at] - outside.from)) / (outside.to - outside.from))) / 2
        expect(point.x).toBeCloseTo(leaves.x + share * (lands.x - leaves.x), 9)
        expect(point.z).toBeCloseTo(leaves.z + share * (lands.z - leaves.z), 9)
      })
      // What the flat view draws of the way back lies between the same two angles: the arch flies over the gaps that a name cuts.
      const flat = shownSpans(laid, doc.nodes.h, doc.nodes.e0).wayBack
      expect(flat.length).toBeGreaterThan(0)
      expect(flat.every((span) => outside.from <= span.from && span.to <= outside.to)).toBe(true)
    }
  })

  it('the arch stands upright at every length, under a layer and on the top layer: its lean is under a hundredth of a degree', () => {
    for (const x of [240, 500, 960, 2000]) {
      const open = eastOf({}, { x, z: x / 4 })
      const roofed = eastOf({}, { x, z: x / 4 }, { id: 'above', x: 0, z: 400, layer: 'upper' })
      for (const doc of [open, roofed]) {
        expect(archTo(doc).length).toBeGreaterThan(8)
        expect(leanOf(archTo(doc))).toBeLessThan(0.01)
      }
      // The arch under a layer is the lower of the two, in the same upright plane.
      expect(highest(archTo(roofed))).toBeLessThan(highest(archTo(open)))
    }
  })

  it('between two layers and between a low shape and a tall one the feet stand at different heights and the arch still stands upright', () => {
    for (const doc of [eastOf({}, { x: 400, z: 300, layer: 'upper' }), eastOf({ layer: 'upper' }, { x: 400, z: 300 }), eastOf({ height: 200 }, { x: 600, height: 10 })]) {
      const arch = archTo(doc)
      expect(Math.abs(arch[0].y - arch.at(-1)!.y)).toBeGreaterThan(100)
      expect(leanOf(arch)).toBeLessThan(0.01)
    }
  })

  it('seen from the side the arch rises as it rose: the same two tops and the same rise', () => {
    const doc = eastOf({ height: 40 }, { x: 400, height: 12, lift: 6 })
    const laid = laidTo(doc)
    const heights = archHeights(doc, laid)
    expect(heights).toEqual({ endTop: 18, homeTop: 40, rise: archRise(2 * laid.rx, HOME_LOOP_ARCH.openRoom, 40), endBase: 6 })
    const outside = wayBackOutside(laid, doc.nodes.h, doc.nodes.e0)!
    // At each share of its way the arch stands on the straight line between the two tops, higher by the rise times the sine of that share of a half turn.
    const angles = cutsOf(outside)
    archTo(doc).forEach((point, at) => {
      const share = (angles[at] - outside.from) / (outside.to - outside.from)
      expect(point.y).toBeCloseTo((1 - share) * 18 + share * 40 + heights.rise * Math.sin(Math.PI * share), 9)
    })
  })

  it('seen from the side an arch is half an ellipse on its two feet, and of two arches from one shape the longer one stays outside the shorter', () => {
    // Between two tops of one height: how far a point is along the line between the feet, and how high over them.
    const profile = (doc: ArchDocument, end: string): { along: number; over: number }[] => {
      const arch = archTo(doc, end)
      return arch.map((point) => ({ along: Math.hypot(point.x - arch[0].x, point.z - arch[0].z), over: point.y - 28 }))
    }
    const doc = eastOf({}, { x: 300 }, { x: 700 })
    const [inner, outer] = [profile(doc, 'e0'), profile(doc, 'e1')]
    for (const [points, rise] of [[inner, archHeights(doc, laidTo(doc, 'e0')).rise], [outer, archHeights(doc, laidTo(doc, 'e1')).rise]] as const) {
      const half = points.at(-1)!.along / 2
      for (const { along, over } of points) expect(((along - half) / half) ** 2 + (over / rise) ** 2).toBeCloseTo(1, 9)
    }
    // Both land on the home, the last point of each: measured back from there, the outer arch is the higher over every point of the inner one.
    const outerOver = (back: number): number => {
      const [length, rise] = [outer.at(-1)!.along, archHeights(doc, laidTo(doc, 'e1')).rise]
      return rise * Math.sqrt(1 - ((back - length / 2) / (length / 2)) ** 2)
    }
    for (const { along, over } of inner.slice(1, -1)) expect(outerOver(inner.at(-1)!.along - along)).toBeGreaterThan(over)
  })

  it('a loop round its pair keeps its way round the two shapes', () => {
    // Two shapes of two layers that lie over each other: their loop is a ring round both.
    const doc = eastOf({}, { x: 30, z: 20, layer: 'upper' })
    const laid = laidTo(doc)
    expect(goesRoundItsPair(doc.nodes.h, doc.nodes.e0)).toBe(true)
    const outside = wayBackOutside(laid, doc.nodes.h, doc.nodes.e0)!
    const arch = archTo(doc)
    // Each point of its arch stands over the ring's own, and its middle beside the line between its two ends.
    expect(arch.map(({ x, z }) => ({ x, z }))).toEqual(cutsOf(outside).map((angle) => ringPoint(laid, angle)))
    expect(leanOf(arch)).toBeGreaterThan(5)
    expect(arch[0].y).toBe(268)
    expect(arch.at(-1)!.y).toBeCloseTo(28, 9)
    // Once the two have parted their loop runs between them, and its arch stands upright.
    const parted = eastOf({}, { x: 400, z: 20, layer: 'upper' })
    expect(goesRoundItsPair(parted.nodes.h, parted.nodes.e0)).toBe(false)
    expect(leanOf(archTo(parted))).toBeLessThan(0.01)
  })

  it('it starts on the end\'s top and lands on the home\'s top', () => {
    const doc = eastOf({ height: 40 }, { x: 400, height: 12, lift: 6 })
    const arch = archTo(doc)
    expect(arch[0].y).toBe(nodeTopY(doc, doc.nodes.e0))
    expect(arch[0].y).toBe(18)
    expect(arch.at(-1)!.y).toBeCloseTo(nodeTopY(doc, doc.nodes.h), 9)
    expect(highest(arch)).toBeGreaterThan(40)
  })

  it('a longer loop stands higher', () => {
    // Between shapes 28 high: under a shown layer 240 above, and on the top layer.
    expect(risesFor(240, 28)).toEqual([65, 108, 154, 185])
    expect(risesFor(HOME_LOOP_ARCH.openRoom, 28)).toEqual([71, 128, 209, 313])
    const doc = eastOf({}, { x: 300 }, { x: -700 })
    expect(archHeights(doc, laidTo(doc, 'e1')).rise).toBeGreaterThan(archHeights(doc, laidTo(doc, 'e0')).rise)
    expect(archHeights(doc, laidTo(doc)).rise).toBe(archRise(2 * laidTo(doc).rx, HOME_LOOP_ARCH.openRoom, 28))
  })

  it('of two loops inside each other between shapes of one height the inner arch is the lower', () => {
    const doc = eastOf({}, { x: 300 }, { x: 700 })
    const [inner, outer] = [archTo(doc, 'e0'), archTo(doc, 'e1')]
    expect(highest(inner)).toBeLessThan(highest(outer))
    // At the middle of each, where both stand highest over the shapes.
    expect(inner[Math.floor(inner.length / 2)].y).toBeLessThan(outer[Math.floor(outer.length / 2)].y)
  })

  it('with 84 or more of room over the higher top an arch stays 24 under the sheet above at any length', () => {
    for (const [room, higher] of [[240, 28], [240, 156], [112, 28], [2000, 0]]) {
      for (const length of [1, 160, 1600, 1e6, 1e12]) expect(higher + archRise(length, room, higher)).toBeLessThanOrEqual(room - ROOM_AIR)
    }
    // Under a layer that is shown the room is what stands between the two layers.
    const doc = eastOf({}, { x: 1600 }, { id: 'above', x: 0, z: 400, layer: 'upper' })
    expect(layerElevation(doc, 'upper')).toBe(240)
    expect(highest(archTo(doc))).toBeLessThanOrEqual(240 - ROOM_AIR)
    expect(highest(archTo(doc))).toBeGreaterThan(150)
  })

  it('with less than 84 of room over the higher top a long arch still rises 60, nearer than 24 to the sheet above', () => {
    expect(archRise(1e6, 100, 50)).toBeCloseTo(HOME_LOOP_ARCH.leastCap, 6)
    expect(50 + archRise(1e6, 100, 50)).toBeGreaterThan(100 - ROOM_AIR)
  })

  it('on the top layer an arch may rise to 348', () => {
    expect(archRise(1e9, HOME_LOOP_ARCH.openRoom, 28)).toBeCloseTo(348, 6)
    for (const length of [160, 1600, 1e6]) expect(archRise(length, HOME_LOOP_ARCH.openRoom, 28)).toBeLessThanOrEqual(348)
    // A layer above that is not shown is no ceiling: the loop has the room of the top layer.
    const doc = eastOf({}, { x: 1600 }, { id: 'above', x: 0, z: 400, layer: 'upper' })
    const hidden = { ...doc, layers: doc.layers.map((layer) => (layer.id === 'upper' ? { ...layer, visible: false } : layer)) }
    expect(archHeights(hidden, laidTo(hidden)).rise).toBe(archRise(2 * laidTo(hidden).rx, HOME_LOOP_ARCH.openRoom, 28))
    expect(archHeights(doc, laidTo(doc)).rise).toBe(archRise(2 * laidTo(doc).rx, 240, 28))
  })

  it('between two layers the arch joins the two tops, and rises over the higher layer as an arch on one layer does', () => {
    // The end on the layer above its home, which is the top layer: the room is the open room over the end's layer.
    const up = eastOf({}, { x: 400, layer: 'upper' })
    const laid = laidTo(up)
    expect(archHeights(up, laid)).toEqual({ endTop: 268, homeTop: 28, rise: archRise(2 * laid.rx, HOME_LOOP_ARCH.openRoom, 28), endBase: 240 })
    const arch = archTo(up)
    expect(arch[0].y).toBe(268)
    expect(arch.at(-1)!.y).toBeCloseTo(28, 9)
    expect(highest(arch)).toBeGreaterThan(268)
    // The end on the layer below its home: the same rise, over the home's layer.
    const down = eastOf({ layer: 'upper' }, { x: 400 })
    expect(archHeights(down, laidTo(down))).toEqual({ endTop: 28, homeTop: 268, rise: archRise(2 * laidTo(down).rx, HOME_LOOP_ARCH.openRoom, 28), endBase: 0 })
    // Under a third layer that is shown, the room is what stands over the higher of the two.
    const under = eastOf({}, { x: 400, layer: 'upper' }, { id: 'roof', x: 0, z: 400, layer: 'top' })
    expect(archHeights(under, laidTo(under)).rise).toBe(archRise(2 * laidTo(under).rx, 240, 28))
  })

  it('the middle of an arch stands over the middle of the line between its feet, at the middle between its two tops and higher by the rise', () => {
    const doc = eastOf({ height: 40 }, { x: 400, height: 12, lift: 6 })
    const laid = laidTo(doc)
    const heights = archHeights(doc, laid)
    const outside = wayBackOutside(laid, doc.nodes.h, doc.nodes.e0)!
    const middle = archMiddle(laid, doc.nodes.h, doc.nodes.e0, heights, 'wayBack')!
    const [leaves, lands] = [ringPoint(laid, outside.from), ringPoint(laid, outside.to)]
    expect(middle.x).toBeCloseTo((leaves.x + lands.x) / 2, 9)
    expect(middle.z).toBeCloseTo((leaves.z + lands.z) / 2, 9)
    expect(middle.y).toBeCloseTo((18 + 40) / 2 + heights.rise, 9)
    // No arch stands higher than at its middle between two tops of one height.
    const level = eastOf({}, { x: 400 })
    const top = archMiddle(laidTo(level), level.nodes.h, level.nodes.e0, archHeights(level, laidTo(level)), 'wayBack')!
    expect(top.y).toBeGreaterThanOrEqual(highest(archTo(level)))
    // A way back that never comes out from under its shapes has no arch, and so no middle of one.
    const under = eastOf({}, { x: 10 })
    expect(archMiddle(laidTo(under), under.nodes.h, under.nodes.e0, archHeights(under, laidTo(under)), 'wayBack')).toBeNull()
  })

  it('the point of an arch over an angle of its way back is a point of the line that is drawn, and it runs up on the rise and down on the fall', () => {
    const doc = eastOf({ height: 40 }, { x: 400, height: 12, lift: 6 })
    const laid = laidTo(doc)
    const heights = archHeights(doc, laid)
    const outside = wayBackOutside(laid, doc.nodes.h, doc.nodes.e0)!
    const [at, runs] = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }]
    const pointAt = (angle: number): Vec3 => {
      archAt(laid, outside, heights, angle, at, runs)
      return { ...at }
    }
    // Over each cut of the angle it is the drawn point itself.
    expect(cutsOf(outside).map(pointAt)).toEqual(archTo(doc))
    // Between two cuts it runs along the arch, one unit long: toward where the arch stands a little further on.
    const little = 1e-5
    for (const share of [0.02, 0.2, 0.5, 0.8, 0.98]) {
      const angle = outside.from + share * (outside.to - outside.from)
      const [before, after] = [pointAt(angle - little), pointAt(angle + little)]
      const far = archAt(laid, outside, heights, angle, at, runs)
      const gone = Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z)
      expect(Math.hypot(runs.x, runs.y, runs.z)).toBeCloseTo(1, 9)
      expect(runs.x).toBeCloseTo((after.x - before.x) / gone, 5)
      expect(runs.y).toBeCloseTo((after.y - before.y) / gone, 5)
      expect(runs.z).toBeCloseTo((after.z - before.z) / gone, 5)
      // How far it runs for each unit of the angle.
      expect(far).toBeCloseTo(gone / (2 * little), 2)
    }
    // Up from the top of the end, down onto the top of the home.
    archAt(laid, outside, heights, outside.from, at, runs)
    expect(runs.y).toBeGreaterThan(0)
    archAt(laid, outside, heights, outside.to, at, runs)
    expect(runs.y).toBeLessThan(0)
  })

  it('the heights of an arch say the base of its end', () => {
    const lifted = eastOf({}, { x: 400, height: 12, lift: 6 })
    expect(archHeights(lifted, laidTo(lifted)).endBase).toBe(6)
    const up = eastOf({}, { x: 400, layer: 'upper' })
    expect(archHeights(up, laidTo(up)).endBase).toBe(240)
    const down = eastOf({ layer: 'upper' }, { x: 400 })
    expect(archHeights(down, laidTo(down)).endBase).toBe(0)
  })

  it('every number of an arch is finite: at Spread 0, for a shape of no height, for a lift and a height as large as a file may bring', () => {
    const flat = eastOf({ height: 0 }, { x: 400, height: 0 }, { id: 'above', x: 0, z: 400, layer: 'upper' })
    const folded = { ...flat, settings: { ...flat.settings, layerSpacing: 0 } }
    const tall = eastOf({ height: EXTENT, lift: EXTENT }, { x: 400, height: EXTENT, lift: -EXTENT }, { id: 'above', x: 0, z: 400, layer: 'upper' })
    for (const doc of [flat, folded, tall]) {
      const heights = archHeights(doc, laidTo(doc))
      const arch = archTo(doc)
      expect(arch.length).toBeGreaterThan(2)
      expect([heights.endTop, heights.homeTop, heights.rise, ...arch.flatMap(({ x, y, z }) => [x, y, z])].every(Number.isFinite)).toBe(true)
      expect(heights.rise).toBeGreaterThan(0)
    }
  })

  it('a loop whose way back never comes out from under its shapes has no arch', () => {
    // Ten apart, so the loop has a direction; but its way back stays under the two shapes.
    const doc = eastOf({}, { x: 10 })
    expect(wayBackOutside(laidTo(doc), doc.nodes.h, doc.nodes.e0)).toBeNull()
    expect(archTo(doc)).toEqual([])
  })
})
