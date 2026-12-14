import { describe, expect, it } from 'vitest'
import { nodeTopY, pointInFootprint } from '../model/geometry'
import { layerElevation } from '../model/layers'
import { ROOM_AIR } from '../model/layerRoom'
import type { ArchDocument, Vec3 } from '../model/types'
import { EXTENT } from '../model/validate'
import { archAt, archHeights, archHops, archMiddle, archPoints, archRise, HOME_LOOP_ARCH, passedHeights, pointsOver } from './homeLoopArch'
import type { LoopTrip } from './homeLoopArch'
import { goesRoundItsPair, layoutHomeLoops, ringPoint, shownSpans, wayBackOutside } from './homeLoopLayout'
import type { HomeLoopSpan, LaidHomeLoop } from './homeLoopLayout'
import { betweenFeet, drawingOf, HOP_FLATTEST, HOP_STEEPEST, leanOf, passing, riseOverFeet } from './testing/homeLoops'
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

describe('the hops of a loop that passes more shapes than its two', () => {
  const TRIPS: LoopTrip[] = ['wayOut', 'wayBack']
  /** Two rounded boxes of 160 by 80, 28 high, that stand 640 apart, with a loop from the first to the second. */
  const PAIR: Placed[] = [{ id: 'h', x: 0, z: 0, width: 160, depth: 80, kind: 'roundedBox', height: 28 }, { id: 'e', x: 640, z: 0, width: 160, depth: 80, kind: 'roundedBox', height: 28 }]
  const two = layoutHomeLoops(drawingOf(PAIR, [['h', 'e']])).get('h>e') as LaidHomeLoop
  /** A shape on the layer above, far from the loop: with it the loop stands under a layer. */
  const ROOF: Placed = { id: 'roof', x: 5000, z: 5000, layer: 'upper' }
  /** The place on the ring of that loop at this share of the way from its home to its end, on the trip that is handed. */
  const onRing = (share: number, trip: LoopTrip) => ringPoint(two, 2 * Math.PI + (trip === 'wayOut' ? -1 : 1) * Math.acos((640 * share - 320) / two.rx))
  /** The shares as the trip meets them: the trip back runs from the end. */
  const met = (shares: number[], trip: LoopTrip): number[] => (trip === 'wayOut' ? shares : [...shares].reverse())

  /** The pair with these shapes (100 by 60, 28 high unless told) passed on the trip that is handed, in the order it meets them, and the hops of that trip. */
  function hopsThrough(trip: LoopTrip, members: Partial<Placed>[], more: Placed[] = [], pair = PAIR) {
    const passed = members.map((member, at) => ({ id: `m${at}`, x: 0, z: 0, width: 100, depth: 60, height: 28, ...member }))
    const doc = passing(drawingOf([...pair, ...passed, ...more], [['h', 'e']]), 'h>e', trip === 'wayOut' ? 'h' : 'e', passed.map(({ id }) => id))
    const laid = layoutHomeLoops(doc).get('h>e') as LaidHomeLoop
    const heights = archHeights(doc, laid)
    const passes = passedHeights(doc, laid)
    return { doc, laid, heights, passes, hops: archHops(laid, doc.nodes.h, doc.nodes.e, heights, passes, trip) }
  }

  it('a hop is an arch of its own: from the edge of the shape that it leaves to the edge of the shape that it lands on, from the top of the one to the top of the other, upright over the straight line between its own two feet: with each trip', () => {
    for (const trip of TRIPS) {
      const { doc, laid, hops } = hopsThrough(trip, [{ ...onRing(0.4, trip), height: 80 }])
      const order = trip === 'wayOut' ? ['h', 'm0', 'e'] : ['e', 'm0', 'h']
      expect(hops).toHaveLength(2)
      hops.forEach(({ outside, heights }, at) => {
        const [leaves, lands] = [doc.nodes[order[at]], doc.nodes[order[at + 1]]]
        const points = pointsOver(laid, outside, heights, STEP)
        expect(points.length).toBeGreaterThan(3)
        expect(points[0]).toEqual({ ...ringPoint(laid, outside.from), y: nodeTopY(doc, leaves) })
        const last = points.at(-1) as Vec3
        expect([last.x, last.z]).toEqual([ringPoint(laid, outside.to).x, ringPoint(laid, outside.to).z])
        expect(last.y).toBeCloseTo(nodeTopY(doc, lands), 9)
        // Each foot stands at the outline: a hundredth of a turn before it the line is under the shape, and after it in the open.
        const inside = (shape: typeof leaves, a: number) => pointInFootprint(shape, ringPoint(laid, a))
        expect([inside(leaves, outside.from - 0.01), inside(leaves, outside.from + 0.01), inside(lands, outside.to + 0.01), inside(lands, outside.to - 0.01)]).toEqual([true, false, true, false])
        expect(leanOf(points)).toBeLessThan(0.01)
        expect(highest(points)).toBeGreaterThan(Math.max(points[0].y, last.y))
        expect(Boolean(outside.wayOut)).toBe(trip === 'wayOut')
      })
    }
  })

  it('a hop rises by its own length, the way between its two feet, where its line leaves the one shape and where it lands on the other: with one shape half-way two hops of about 89 under a layer and 102 with none above, with three evenly four of about 36 and 28, and of about 38 and 29; no hop rises as high as the one arch of the loop', () => {
    for (const trip of TRIPS) {
      const rises = (shares: number[], roofed: boolean) => hopsThrough(trip, met(shares, trip).map((share) => onRing(share, trip)), roofed ? [ROOF] : []).hops.map(({ heights }) => Math.round(heights.rise))
      expect(rises([0.5], true)).toEqual([89, 89])
      expect(rises([0.25, 0.5, 0.75], true)).toEqual([36, 28, 28, 36])
      expect(rises([0.5], false)).toEqual([102, 102])
      expect(rises([0.25, 0.5, 0.75], false)).toEqual([38, 29, 29, 38])
      const { laid, heights, hops } = hopsThrough(trip, [onRing(0.5, trip)], [ROOF])
      const atHome = hops[trip === 'wayOut' ? 0 : 1]
      expect(atHome.heights.rise).toBe(archRise(betweenFeet(laid, atHome.outside), 240, 28))
      expect(Math.round(heights.rise)).toBe(144)
    }
  })

  it('of two passed shapes at one place the wider leaves a shorter way to its outline and a lower hop: a hop rises by the way between its feet, however far the middles of its two shapes are apart', () => {
    for (const trip of TRIPS) {
      const [narrow, wide] = [100, 220].map((width) => hopsThrough(trip, [{ ...onRing(0.5, trip), width }], [ROOF]))
      expect(wide.doc.nodes.m0.position).toEqual(narrow.doc.nodes.m0.position)
      for (const at of [0, 1]) {
        const [far, near] = [narrow, wide].map(({ laid, hops }) => betweenFeet(laid, hops[at].outside))
        expect([Math.round(far), Math.round(near)]).toEqual([242, 185])
        expect([narrow, wide].map(({ hops }) => Math.round(hops[at].heights.rise))).toEqual([89, 73])
        expect(wide.hops[at].heights.rise).toBeCloseTo(archRise(near, 240, 28), 9)
      }
    }
  })

  it('no hop is a spike and none lies flat: every hop of these rows rises less than half the way between its two feet and more than three tenths of it, and its highest point leaves the air that a layer keeps under the room that holds it: with one shape and with three, under a layer and with none above, over a tall shape, with an uneven pair and between two layers, with each trip', () => {
    for (const trip of TRIPS) {
      const drawings = [
        ...[true, false].flatMap((roofed) => [[0.5], [0.25, 0.5, 0.75]].map((shares) => hopsThrough(trip, met(shares, trip).map((share) => onRing(share, trip)), roofed ? [ROOF] : []))),
        hopsThrough(trip, [{ ...onRing(0.4, trip), height: 80 }]),
        hopsThrough(trip, [{ ...onRing(0.5, trip), height: 80 }], [ROOF]),
        hopsThrough(trip, [onRing(trip === 'wayOut' ? 0.3 : 0.7, trip)], [ROOF]),
        hopsThrough(trip, [onRing(0.5, trip)], [], [PAIR[0], { ...PAIR[1], layer: 'upper' }]),
      ]
      const shares: number[] = []
      for (const [which, { laid, passes, hops }] of drawings.entries()) {
        expect(hops.length, `drawing ${which}`).toBeGreaterThanOrEqual(2)
        for (const [at, hop] of hops.entries()) {
          const share = riseOverFeet(laid, hop)
          shares.push(share)
          expect(share, `drawing ${which}, hop ${at}`).toBeLessThan(HOP_STEEPEST)
          expect(share, `drawing ${which}, hop ${at}`).toBeGreaterThan(HOP_FLATTEST)
          // The hop that touches an end on the layer above is held by that layer, every other by the layer of the home.
          const touchesEnd = trip === 'wayOut' ? at === hops.length - 1 : at === 0
          const { room, plane } = touchesEnd && passes!.end.floor > passes!.home.floor ? passes!.end : passes!.home
          expect(highest(pointsOver(laid, hop.outside, hop.heights, STEP / 8)), `drawing ${which}, hop ${at}`).toBeLessThanOrEqual(plane + room - ROOM_AIR)
        }
      }
      // The flattest is the long hop of the uneven pair under a layer, the steepest the shortest hop of four with none above.
      expect([Math.min(...shares), Math.max(...shares)].map((share) => Math.round(share * 100) / 100)).toEqual([0.32, 0.48])
    }
  })

  it('over a shape 80 high between two of 28 the first hop climbs and the second is its mirror, and of two hops of one trip the longer is the higher', () => {
    for (const trip of TRIPS) {
      const tall = hopsThrough(trip, [{ ...onRing(0.5, trip), height: 80 }], [ROOF])
      const [first, second] = tall.hops.map(({ outside, heights }) => pointsOver(tall.laid, outside, heights, STEP / 4))
      expect([first[0].y, first.at(-1)?.y, second[0].y, second.at(-1)?.y].map((y) => Math.round(y ?? 0))).toEqual([28, 80, 80, 28])
      expect(tall.hops[0].heights.rise).toBeCloseTo(tall.hops[1].heights.rise, 9)
      expect(first.length).toBe(second.length)
      first.forEach((point, at) => expect(point.y).toBeCloseTo((second.at(-1 - at) as Vec3).y, 6))
      // The cap is what the room leaves over the higher top: lower than over two shapes of 28.
      expect(tall.hops[0].heights.rise).toBeLessThan(hopsThrough(trip, [onRing(0.5, trip)], [ROOF]).hops[0].heights.rise)
      const uneven = hopsThrough(trip, [onRing(trip === 'wayOut' ? 0.3 : 0.7, trip)], [ROOF])
      const [short, long] = uneven.hops.map(({ outside, heights }) => ({ rise: heights.rise, top: highest(pointsOver(uneven.laid, outside, heights, STEP / 4)), turn: outside.to - outside.from }))
      expect(long.turn).toBeGreaterThan(short.turn)
      expect([long.rise > short.rise, long.top > short.top]).toEqual([true, true])
    }
  })

  it('between two layers only the hop that touches the end is held by the higher layer: the others rise under the layer above their home', () => {
    const pair: Placed[] = [PAIR[0], { ...PAIR[1], layer: 'upper' }]
    for (const trip of TRIPS) {
      const { laid, passes, hops } = hopsThrough(trip, [onRing(0.5, trip)], [], pair)
      expect(hops).toHaveLength(2)
      const [atHome, atEnd] = trip === 'wayOut' ? hops : [hops[1], hops[0]]
      const [lower, upper] = [{ room: 240, plane: 0, floor: 0 }, { room: HOME_LOOP_ARCH.openRoom, plane: 240, floor: 1 }]
      const passed = [{ top: 28, base: 0, on: lower }]
      expect(passes).toEqual({ out: trip === 'wayOut' ? passed : [], back: trip === 'wayOut' ? [] : passed, home: lower, end: upper })
      expect([atHome.heights.homeTop, atHome.heights.endTop, atHome.heights.rise]).toEqual([28, 28, archRise(betweenFeet(laid, atHome.outside), 240, 28)])
      expect([atEnd.heights.homeTop, atEnd.heights.endTop, atEnd.heights.rise]).toEqual([28, 268, archRise(betweenFeet(laid, atEnd.outside), HOME_LOOP_ARCH.openRoom, 28)])
    }
  })

  it('every number of every hop is finite: a shape of no height, a height and a lift as large as a file may bring, six shapes at one place, a shape on a tip, a place that is no number', () => {
    for (const trip of TRIPS) {
      const cases: Partial<Placed>[][] = [
        [{ ...onRing(0.5, trip), height: 0 }],
        [{ ...onRing(0.5, trip), height: EXTENT, lift: EXTENT }],
        Array.from({ length: 6 }, () => onRing(0.4, trip)),
        [{ x: 0, z: 0 }],
        [{ x: 640, z: 0 }],
        [{ x: Number.NaN, z: 0 }],
      ]
      for (const [which, members] of cases.entries()) {
        const { laid, hops } = hopsThrough(trip, members, [ROOF])
        expect(hops.length, `case ${which}`).toBeGreaterThan(0)
        for (const { outside, heights } of hops) {
          const points = pointsOver(laid, outside, heights, STEP)
          expect([outside.from, outside.to, heights.endTop, heights.homeTop, heights.rise, heights.endBase, ...points.flatMap(({ x, y, z }) => [x, y, z])].every(Number.isFinite), `case ${which}`).toBe(true)
          expect(outside.from).toBeLessThan(outside.to)
          expect(heights.rise).toBeGreaterThanOrEqual(0)
        }
      }
    }
  })

  it('a trip that passes no shape has no hops, and neither has a loop that winds round its pair: with shapes passed too its one arch is finite', () => {
    expect(passedHeights(drawingOf(PAIR, [['h', 'e']]), two)).toBeUndefined()
    for (const trip of TRIPS) {
      const other: LoopTrip = trip === 'wayOut' ? 'wayBack' : 'wayOut'
      const { doc, laid, heights, passes } = hopsThrough(other, [onRing(0.5, other)])
      expect([laid.bend, passes].map(Boolean)).toEqual([true, true])
      expect(Object.keys(heights)).toEqual(['endTop', 'homeTop', 'rise', 'endBase'])
      expect(archHops(laid, doc.nodes.h, doc.nodes.e, heights, passes, trip)).toEqual([])
      // Two shapes of two layers that lie over each other: their loop is a ring round both, and it passes a third.
      const over: Placed[] = [{ id: 'h', x: 0, z: 0, height: 28 }, { id: 'e', x: 30, z: 20, height: 28, layer: 'upper' }]
      const round = hopsThrough(trip, [{ x: 150, z: trip === 'wayOut' ? -90 : 90 }], [], over)
      expect(goesRoundItsPair(round.doc.nodes.h, round.doc.nodes.e)).toBe(true)
      expect(round.hops).toEqual([])
      const arch = archPoints(round.laid, round.doc.nodes.h, round.doc.nodes.e, round.heights, STEP, trip)
      expect(arch.length).toBeGreaterThan(2)
      expect(arch.flatMap(({ x, y, z }) => [x, y, z]).every(Number.isFinite)).toBe(true)
    }
  })

  describe('through a shape that stands on another layer than its home', () => {
    /** A shape far from the loop on a third layer: with it the layer `upper` stands under a layer. */
    const TOP: Placed = { id: 'top', x: 5000, z: 5000, layer: 'top' }
    /** The two ends of each hop, as high as they stand, in the order the trip runs. */
    const feetOf = ({ laid, hops }: ReturnType<typeof hopsThrough>): number[] =>
      hops.flatMap(({ outside, heights }) => [pointsOver(laid, outside, heights, STEP)[0].y, (pointsOver(laid, outside, heights, STEP).at(-1) as Vec3).y]).map(Math.round)
    /** What a hop rises by where this much room over the layer that holds it is left, over a top 28 over its plane. */
    const riseUnder = ({ laid }: ReturnType<typeof hopsThrough>, hop: { outside: HomeLoopSpan }, room: number): number => archRise(betweenFeet(laid, hop.outside), room, 28)

    it('one layer above: the first hop lands on its top a storey higher and the second leaves from there, each upright over the line between its own two feet and held by the upper layer: with each trip', () => {
      for (const trip of TRIPS) {
        const above = hopsThrough(trip, [{ ...onRing(0.5, trip), layer: 'upper' }])
        expect(feetOf(above)).toEqual([28, 268, 268, 28])
        for (const hop of above.hops) {
          const points = pointsOver(above.laid, hop.outside, hop.heights, STEP)
          expect(leanOf(points)).toBeLessThan(0.01)
          expect(highest(points)).toBeGreaterThan(268)
          expect(hop.heights.rise).toBe(riseUnder(above, hop, HOME_LOOP_ARCH.openRoom))
        }
        // Under a third layer the room over the upper layer is the gap to it.
        const roofed = hopsThrough(trip, [{ ...onRing(0.5, trip), layer: 'upper' }], [TOP])
        expect(roofed.hops.map((hop) => hop.heights.rise)).toEqual(roofed.hops.map((hop) => riseUnder(roofed, hop, 240)))
      }
    })

    it('one layer below its home and its end: the hops come down to its top and rise again, held by the layer of the home: with each trip', () => {
      for (const trip of TRIPS) {
        const below = hopsThrough(trip, [onRing(0.5, trip)], [], PAIR.map((shape) => ({ ...shape, layer: 'upper' })))
        expect(feetOf(below)).toEqual([268, 28, 28, 268])
        expect(below.hops.map((hop) => hop.heights.rise)).toEqual(below.hops.map((hop) => riseUnder(below, hop, HOME_LOOP_ARCH.openRoom)))
      }
    })

    it('two on the upper layer: the hop between them is held by the upper layer, and the others climb to it and come down from it: with each trip', () => {
      for (const trip of TRIPS) {
        const two = hopsThrough(trip, met([0.35, 0.65], trip).map((share) => ({ ...onRing(share, trip), layer: 'upper' })), [TOP])
        expect(feetOf(two)).toEqual([28, 268, 268, 268, 268, 28])
        expect(two.hops.map((hop) => hop.heights.rise)).toEqual(two.hops.map((hop) => riseUnder(two, hop, 240)))
        expect(highest(pointsOver(two.laid, two.hops[1].outside, two.hops[1].heights, STEP / 8))).toBeLessThanOrEqual(240 + 240 - ROOM_AIR)
      }
    })

    it('a hop whose two feet stand on the layer of the home is what it was, whatever layer another shape of the trip stands on', () => {
      for (const trip of TRIPS) {
        const shares = met([0.3, 0.6, 0.8], trip)
        const flat = hopsThrough(trip, shares.map((share) => onRing(share, trip)), [TOP])
        const lifted = hopsThrough(trip, shares.map((share, at) => ({ ...onRing(share, trip), ...(at === 2 && { layer: 'upper' }) })), [TOP])
        expect(lifted.hops.slice(0, 2)).toEqual(flat.hops.slice(0, 2))
      }
    })

    it('every number of every hop is finite with the layers as far apart and the shape as tall as a file may bring', () => {
      for (const trip of TRIPS) {
        for (const member of [{ height: 28 }, { height: EXTENT, lift: EXTENT }, { height: 0 }]) {
          const doc = passing(drawingOf([...PAIR, { id: 'm0', ...onRing(0.5, trip), width: 100, depth: 60, layer: 'upper', ...member }, TOP], [['h', 'e']]), 'h>e', trip === 'wayOut' ? 'h' : 'e', ['m0'])
          // The widest Spread that a file may bring.
          doc.settings.layerSpacing = 2000
          const laid = layoutHomeLoops(doc).get('h>e') as LaidHomeLoop
          const hops = archHops(laid, doc.nodes.h, doc.nodes.e, archHeights(doc, laid), passedHeights(doc, laid), trip)
          expect(hops).toHaveLength(2)
          for (const { outside, heights } of hops) {
            const points = pointsOver(laid, outside, heights, STEP)
            expect([outside.from, outside.to, heights.endTop, heights.homeTop, heights.rise, heights.endBase, ...points.flatMap(({ x, y, z }) => [x, y, z])].every(Number.isFinite)).toBe(true)
            expect(heights.rise).toBeGreaterThanOrEqual(0)
          }
        }
      }
    })

    it('the line on the floor is laid by the same numbers before and after the shape goes to another layer, and a shape that is not shown is not passed until it is shown again', () => {
      const numbers = (laid: LaidHomeLoop) => ({ ...laid, bend: laid.bend && { ...laid.bend, out: laid.bend.out.map(({ id }) => id), back: laid.bend.back.map(({ id }) => id) } })
      const before = hopsThrough('wayOut', [onRing(0.5, 'wayOut')])
      const after = hopsThrough('wayOut', [{ ...onRing(0.5, 'wayOut'), layer: 'upper' }])
      expect(numbers(after.laid)).toEqual(numbers(before.laid))
      expect(shownSpans(after.laid, after.doc.nodes.h, after.doc.nodes.e)).toEqual(shownSpans(before.laid, before.doc.nodes.h, before.doc.nodes.e))
      // The layer of the shape is hidden: the line runs as the loop of its two shapes, and the model keeps the shape.
      const hidden = layoutHomeLoops(after.doc, { shown: new Set(['h', 'e']) }).get('h>e') as LaidHomeLoop
      expect(hidden.bend).toBeUndefined()
      expect(numbers(hidden)).toEqual(numbers(layoutHomeLoops(drawingOf(PAIR, [['h', 'e']])).get('h>e') as LaidHomeLoop))
      expect(numbers(layoutHomeLoops(after.doc, { shown: new Set(['h', 'e', 'm0']) }).get('h>e') as LaidHomeLoop)).toEqual(numbers(after.laid))
    })
  })
})
