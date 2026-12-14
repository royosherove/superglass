import { describe, expect, it } from 'vitest'
import { homeLoopsOf } from '../model/homeLoop'
import { layerElevation } from '../model/layers'
import type { ArchDocument, Vec3 } from '../model/types'
import { loadSample } from '../samples/index'
import { archAngles, archAt, archHeights, archPoints, archSpan } from './homeLoopArch'
import type { ArchSpan } from './homeLoopArch'
import { layoutHomeLoops, ringPoint } from './homeLoopLayout'
import type { LaidHomeLoop } from './homeLoopLayout'
import { risenAt, risenPieces, risingWayBack, writeRisen } from './homeLoopRise'
import type { RisingWayBack } from './homeLoopRise'
import { drawingOf, passing } from './testing/homeLoops'
import type { Placed } from './testing/homeLoops'

/** The way back of a loop between the flat view and the 3D view: figures from drawings made of numbers. */

/** The cut of an arch in these rows: a sixteenth of a half turn. */
const STEP = Math.PI / 16
/** How far over the plane of its layer the flat way back lies in these rows. */
const LIFT = 4

/** The loop of a drawing with its way back for a switch, and the heights between which it goes. */
function risingOf(doc: ArchDocument, id: string) {
  const loop = homeLoopsOf(doc).find((one) => one.id === id)!
  const laid = layoutHomeLoops(doc).get(id) as LaidHomeLoop
  const [home, end] = [doc.nodes[loop.home], doc.nodes[loop.end]]
  const outside = archSpan(laid, home, end, 'wayBack') as ArchSpan
  const heights = archHeights(doc, laid)
  const floor = layerElevation(doc, home.layerId) + LIFT
  const rising = risingWayBack(laid, outside, heights, floor, STEP)
  return { laid, outside, heights, floor, rising, arch: archPoints(laid, home, end, heights, STEP, 'wayBack'), angles: archAngles(outside, STEP) }
}

/** A home at the middle, 28 high, and an end, with the loop between them. */
const pairOf = (end: Partial<Placed> & { x: number }, home: Partial<Placed> = {}) => risingOf(drawingOf([{ id: 'h', x: 0, z: 0, height: 28, ...home }, { id: 'e', z: 0, height: 28, ...end }], [['h', 'e']]), 'h>e')

/** The points of the way back at this much of the switch, from its foot at the end to its foot at the home. */
function pointsAt(rising: RisingWayBack, flat: number): Vec3[] {
  const pieces = new Float32Array(risenPieces(rising) * 6)
  writeRisen(rising, flat, pieces, 0)
  const point = (at: number): Vec3 => ({ x: pieces[at], y: pieces[at + 1], z: pieces[at + 2] })
  return [point(0), ...Array.from({ length: risenPieces(rising) }, (_, piece) => point(piece * 6 + 3))]
}

const closeTo = (point: Vec3, { x, y, z }: Vec3, digits = 3): void => {
  expect(point.x).toBeCloseTo(x, digits)
  expect(point.y).toBeCloseTo(y, digits)
  expect(point.z).toBeCloseTo(z, digits)
}

/** An end on the same layer, one on the layer above, one that is higher than its home, and one that stands over its home: its arch winds. */
const PAIRS = [{ x: 400 }, { x: 400, layer: 'upper' }, { x: 500, z: 300, height: 90 }, { x: 0, layer: 'upper' }]

describe('the way back of a loop through the switch between the views', () => {
  it('at 1 of the switch the points of a loop are those of the flat view and at 0 those of the 3D view, to the number', () => {
    for (const end of PAIRS) {
      const { laid, outside, heights, floor, rising, arch, angles } = pairOf(end)
      expect(arch.length).toBeGreaterThan(2)
      pointsAt(rising, 1).forEach((point, cut) => closeTo(point, { ...ringPoint(laid, angles[cut]), y: floor }))
      pointsAt(rising, 0).forEach((point, cut) => closeTo(point, arch[cut]))
      // A place between two cuts, and the way the line runs there: the ring's at 1, the arch's at 0.
      const [at, runs, onArch, archRuns] = [0, 0, 0, 0].map((): Vec3 => ({ x: 0, y: 0, z: 0 }))
      const angle = outside.from + 0.37 * (outside.to - outside.from)
      writeRisen(rising, 1, new Float32Array(risenPieces(rising) * 6), 0)
      risenAt(rising, angle, at, runs)
      closeTo(at, { ...ringPoint(laid, angle), y: floor }, 9)
      expect(runs.y).toBeCloseTo(0, 12)
      writeRisen(rising, 0, new Float32Array(risenPieces(rising) * 6), 0)
      const run = risenAt(rising, angle, at, runs)
      expect(run).toBeCloseTo(archAt(laid, outside, heights, angle, onArch, archRuns), 9)
      closeTo(at, onArch, 9)
      closeTo(runs, archRuns, 9)
    }
  })

  it('at half of the switch the way back stands half-way up: seen along the line between its feet each point is as far up as out, and as far from that line as half-way between the flat half and the arch', () => {
    const { laid, floor, rising, arch, angles } = pairOf({ x: 400 })
    // Both tops are 28 high: half-way, the line that it turns about is half-way between the flat line and the tops.
    const axis = (floor + 28) / 2
    const beside = (point: { x: number; z: number }): number => Math.abs((point.x - rising.foot.x) * rising.side.x + (point.z - rising.foot.z) * rising.side.z)
    const half = pointsAt(rising, 0.5)
    let free = 0
    half.forEach((point, cut) => {
      // A point that would stand higher than its place on the arch is held at that height: not one of this loop's.
      if (point.y >= arch[cut].y - 1e-6) return
      free++
      const [out, up] = [beside(point), point.y - axis]
      expect(up).toBeCloseTo(out, 3)
      expect(Math.hypot(out, up)).toBeCloseTo((beside(ringPoint(laid, angles[cut])) + arch[cut].y - 28) / 2, 3)
    })
    expect(free).toBe(half.length)
  })

  it('the same number gives the same drawing on the way to the 3D view and on the way back', () => {
    for (const end of PAIRS) {
      const { rising } = pairOf(end)
      const down = [1, 0.8, 0.5, 0.2, 0].map((flat) => pointsAt(rising, flat))
      const back = [0, 0.2, 0.5, 0.8, 1].map((flat) => pointsAt(rising, flat)).reverse()
      expect(back).toEqual(down)
    }
  })

  it('no point leaves the two feet behind: seen from above the ends of the line stay where they are, and every point stays between them along the line between the feet', () => {
    for (const end of PAIRS.slice(0, 3)) {
      const { rising, arch } = pairOf(end)
      for (let flat = 1; flat >= 0; flat -= 0.125) {
        const points = pointsAt(rising, flat)
        expect(points[0].x).toBeCloseTo(arch[0].x, 3)
        expect(points[0].z).toBeCloseTo(arch[0].z, 3)
        expect(points.at(-1)!.x).toBeCloseTo(arch.at(-1)!.x, 3)
        expect(points.at(-1)!.z).toBeCloseTo(arch.at(-1)!.z, 3)
        for (const point of points) {
          const along = ((point.x - rising.foot.x) * rising.run.x + (point.z - rising.foot.z) * rising.run.z) / rising.reach
          expect(along).toBeGreaterThan(-1e-6)
          expect(along).toBeLessThan(1 + 1e-6)
        }
      }
    }
  })

  it('the rise never swells: on the longest loop of the first example and on a loop whose arch is lower than its flat half is wide no point is ever higher than where it ends, and none comes down on its way up', () => {
    const first = loadSample('five-loops') as ArchDocument
    const longest = [...layoutHomeLoops(first)].reduce((most, one) => (one[1].rx > most[1].rx ? one : most))[0]
    // Two tall shapes under a near layer, far apart: the room caps the arch, and the flat half is wider than the arch is high.
    const low = pairOf({ x: 1600, height: 180 }, { height: 180 })
    const capped = risingOf(drawingOf([{ id: 'h', x: 0, z: 0, height: 180 }, { id: 'e', x: 1600, z: 0, height: 180 }, { id: 'roof', x: 0, z: 900, layer: 'upper' }], [['h', 'e']]), 'h>e')
    const wider = (one: typeof low): boolean => one.angles.some((angle, cut) => Math.abs((ringPoint(one.laid, angle).x - one.rising.foot.x) * one.rising.side.x + (ringPoint(one.laid, angle).z - one.rising.foot.z) * one.rising.side.z) > one.arch[cut].y - 180 + 1)
    expect(wider(capped)).toBe(true)
    for (const { rising, arch } of [risingOf(first, longest), low, capped]) {
      let before = pointsAt(rising, 1)
      for (let step = 1; step <= 50; step++) {
        const now = pointsAt(rising, 1 - step / 50)
        now.forEach((point, cut) => {
          expect(point.y).toBeLessThanOrEqual(arch[cut].y + 1e-3)
          expect(point.y).toBeGreaterThanOrEqual(before[cut].y - 1e-3)
        })
        before = now
      }
      before.forEach((point, cut) => closeTo(point, arch[cut]))
    }
  })

  it('a place asked of the line lies on the line as it was last written, and the way it runs there is the way from a little before to a little after', () => {
    for (const end of PAIRS) {
      const { outside, rising, angles } = pairOf(end)
      const points = pointsAt(rising, 0.4)
      const [at, runs, behind, ahead, unread] = [0, 0, 0, 0, 0].map((): Vec3 => ({ x: 0, y: 0, z: 0 }))
      angles.forEach((angle, cut) => {
        risenAt(rising, angle, at, runs)
        closeTo(at, points[cut])
      })
      for (const share of [0.1, 0.37, 0.5, 0.8]) {
        const angle = outside.from + share * (outside.to - outside.from)
        const run = risenAt(rising, angle, at, runs)
        risenAt(rising, angle - 1e-5, behind, unread)
        risenAt(rising, angle + 1e-5, ahead, unread)
        const far = Math.hypot(ahead.x - behind.x, ahead.y - behind.y, ahead.z - behind.z)
        expect(run).toBeCloseTo(far / 2e-5, 2)
        closeTo(runs, { x: (ahead.x - behind.x) / far, y: (ahead.y - behind.y) / far, z: (ahead.z - behind.z) / far }, 4)
        expect(Math.hypot(runs.x, runs.y, runs.z)).toBeCloseTo(1, 9)
      }
    }
  })

  it('the way the turning line of a loop of two runs is to the number what it was: at five angles of its way back and at two moments of the switch', () => {
    const { outside, rising } = pairOf({ x: 500, z: 300, height: 90 })
    const [at, runs] = [0, 0].map((): Vec3 => ({ x: 0, y: 0, z: 0 }))
    const said: number[] = []
    for (const flat of [0.75, 0.3]) {
      pointsAt(rising, flat)
      for (const share of [0.05, 0.25, 0.5, 0.7, 0.95]) said.push(risenAt(rising, outside.from + share * (outside.to - outside.from), at, runs), runs.x, runs.y, runs.z)
    }
    expect(said).toMatchInlineSnapshot(`
      [
        166.53746701832054,
        -0.8382146375540159,
        0.3101229589257624,
        0.4485754916815222,
        221.65811505808858,
        -0.9809968078138154,
        0.15194636565204012,
        -0.12065473477755057,
        256.71131381195096,
        -0.8415991013985784,
        -0.02186450265047308,
        -0.5396599818857728,
        229.4007336518404,
        -0.5942685372427785,
        -0.1659941142374921,
        -0.7869503540134147,
        165.242633708879,
        0.119758957538834,
        -0.3804878985225253,
        -0.9169987738089534,
        168.21256547810577,
        -0.5360661449105785,
        0.8181456654711204,
        0.2080162454029208,
        224.65407013125017,
        -0.8712937250193175,
        0.4116477808439373,
        -0.2671953391588705,
        270.2526329844775,
        -0.8403757420654355,
        -0.05815307843604468,
        -0.5388755251599201,
        248.31092461316794,
        -0.6467393570877478,
        -0.4247510434067448,
        -0.6334940845174547,
        193.4126231884794,
        -0.009140227789795665,
        -0.8740609773227399,
        -0.48573023805150073,
      ]
    `)
  })

  it('where the line of a loop is bent to a shape that it passes, the turning line runs the way from a little before to a little after', () => {
    const shapes = [{ id: 'h', x: 0, z: 0, height: 28 }, { id: 'e', x: 560, z: 0, height: 28 }, { id: 't', x: 280, z: 260, height: 28 }]
    const { laid, outside, rising } = risingOf(passing(drawingOf(shapes, [['h', 'e']]), 'h>e', 'e', ['t']), 'h>e')
    expect(laid.bend?.back).toHaveLength(1)
    pointsAt(rising, 0.7)
    const [at, runs, behind, ahead, unread] = [0, 0, 0, 0, 0].map((): Vec3 => ({ x: 0, y: 0, z: 0 }))
    for (const share of [0.1, 0.3, 0.45, 0.6, 0.9]) {
      const angle = outside.from + share * (outside.to - outside.from)
      const run = risenAt(rising, angle, at, runs)
      risenAt(rising, angle - 1e-5, behind, unread)
      risenAt(rising, angle + 1e-5, ahead, unread)
      const far = Math.hypot(ahead.x - behind.x, ahead.y - behind.y, ahead.z - behind.z)
      expect(run, `at ${share} of the way back`).toBeCloseTo(far / 2e-5, 2)
      closeTo(runs, { x: (ahead.x - behind.x) / far, y: (ahead.y - behind.y) / far, z: (ahead.z - behind.z) / far }, 4)
    }
  })
})
