import { describe, expect, it } from 'vitest'
import { bodyOutlines } from '../geometry/shapes3d'
import type { Vec2 } from '../model/types'
import { freehandLoop } from './loop'
import { freehandOutline } from './outline'

/** The ring of a box, clockwise on screen from its upper left corner, a point every `piece` units. */
function boxRing(width: number, depth: number, piece: number): Vec2[] {
  const hw = width / 2
  const hd = depth / 2
  const across = Math.round(width / piece)
  const down = Math.round(depth / piece)
  const out: Vec2[] = []
  for (let k = 0; k < across; k++) out.push({ x: -hw + (k * width) / across, z: -hd })
  for (let k = 0; k < down; k++) out.push({ x: hw, z: -hd + (k * depth) / down })
  for (let k = 0; k < across; k++) out.push({ x: hw - (k * width) / across, z: hd })
  for (let k = 0; k < down; k++) out.push({ x: -hw, z: hd - (k * depth) / down })
  return out
}

/** The ring that the app hands in for an ellipse of this size. */
function ellipseRing(width: number, depth: number): Vec2[] {
  return bodyOutlines('ellipse', width, depth)[0]!
}

/** A cross of four arms: its two places nearest the upper left corner of its box are equally near. */
const CROSS: Vec2[] = [
  { x: -10, z: -30 }, { x: 10, z: -30 }, { x: 10, z: -10 }, { x: 30, z: -10 }, { x: 30, z: 10 }, { x: 10, z: 10 },
  { x: 10, z: 30 }, { x: -10, z: 30 }, { x: -10, z: 10 }, { x: -30, z: 10 }, { x: -30, z: -10 }, { x: -10, z: -10 },
]

/** Numbers from 0 to under 1 that are the same at every run, each kept as it is taken. */
function numbers(from = 1) {
  let state = from >>> 0
  const taken: number[] = []
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    taken.push(state / 4294967296)
    return taken[taken.length - 1]!
  }
  return { next, taken }
}

/** Every number the same: 0.5 moves nothing, 0.75 moves everything half of its reach. */
const always = (x: number) => () => x

function loopOf(ring: readonly Vec2[], next: () => number, second = false, calm = 1): number[] {
  const out: number[] = []
  freehandLoop(ring, next, second, calm, out)
  return out
}

/** The knots of a loop: where each cubic begins, and where the last one ends. */
function knotsOf(loop: readonly number[]): Vec2[] {
  const knots: Vec2[] = []
  for (let i = 0; i < loop.length; i += 8) knots.push({ x: loop[i]!, z: loop[i + 1]! })
  knots.push({ x: loop[loop.length - 2]!, z: loop[loop.length - 1]! })
  return knots
}

const apart = (a: Vec2, b: Vec2) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2)

/** How far a point stands from the nearest place on a closed ring. */
function offRing(ring: readonly Vec2[], p: Vec2): number {
  let least = Infinity
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!
    const b = ring[(i + 1) % ring.length]!
    const span = (b.x - a.x) ** 2 + (b.z - a.z) ** 2
    const t = span === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / span))
    least = Math.min(least, apart(p, { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }))
  }
  return least
}

/** The points of a loop as it is drawn: each cubic at 16 places along it, and its end. */
function drawn(loop: readonly number[], from = 0, to = loop.length / 8): Vec2[] {
  const places: Vec2[] = []
  for (let c = from; c < to; c++) {
    const [x0, z0, x1, z1, x2, z2, x3, z3] = loop.slice(c * 8, c * 8 + 8) as [number, number, number, number, number, number, number, number]
    for (let k = 0; k <= 16; k++) {
      const t = k / 16
      const u = 1 - t
      places.push({ x: u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, z: u * u * u * z0 + 3 * u * u * t * z1 + 3 * u * t * t * z2 + t * t * t * z3 })
    }
  }
  return places
}

/** The most that a drawn loop stands off its ring. */
function strays(ring: readonly Vec2[], loop: readonly number[]): number {
  return Math.max(...drawn(loop).map((place) => offRing(ring, place)))
}

/** Whether a loop has a knot at a place. */
function hasKnotAt(loop: readonly number[], place: Vec2, within = 1e-9): boolean {
  return knotsOf(loop).some((knot) => apart(knot, place) < within)
}

/** A square of 200 with ten teeth a side, each 10 wide and 6 high: 80 corners, 40 of them dents. */
function toothedRing(): Vec2[] {
  const out: Vec2[] = []
  const sides: [Vec2, Vec2][] = [
    [{ x: -100, z: -100 }, { x: 1, z: 0 }],
    [{ x: 100, z: -100 }, { x: 0, z: 1 }],
    [{ x: 100, z: 100 }, { x: -1, z: 0 }],
    [{ x: -100, z: 100 }, { x: 0, z: -1 }],
  ]
  for (const [from, way] of sides) {
    for (let k = 0; k < 10; k++) {
      const x = from.x + way.x * 20 * k
      const z = from.z + way.z * 20 * k
      // the outside of a way (dx, dz) lies toward (dz, -dx)
      out.push({ x, z }, { x: x + way.x * 10 + way.z * 6, z: z + way.z * 10 - way.x * 6 })
    }
  }
  return out
}

/** The rings that the app hands in, by what they are of: [the name, the ring, cubics and numbers of the first pass, of the second]. */
const RINGS_OF_THE_APP: [string, Vec2[], [number, number], [number, number]][] = [
  ['an ellipse of 160 by 80', ellipseRing(160, 80), [13, 29], [13, 29]],
  ['a cloud of 160 by 80', bodyOutlines('cloud', 160, 80)[0]!, [24, 36], [24, 36]],
  ['a cloud of 400 by 240', bodyOutlines('cloud', 400, 240)[0]!, [33, 56], [32, 54]],
  ['a rounded box of 160 by 80', bodyOutlines('roundedBox', 160, 80)[0]!, [18, 30], [18, 31]],
  ['a rounded box of 160 by 64', bodyOutlines('roundedBox', 160, 64)[0]!, [18, 30], [18, 31]],
  ['a rounded box of 400 by 240', bodyOutlines('roundedBox', 400, 240)[0]!, [32, 58], [31, 57]],
  ['a zone of 600 by 400', bodyOutlines('zone', 600, 400)[0]!, [34, 62], [33, 61]],
  ['a zone of 3,000 by 2,000', bodyOutlines('zone', 3000, 2000)[0]!, [33, 60], [33, 61]],
  ['the top of a cylinder of 120 by 80', bodyOutlines('cylinder', 120, 80)[0]!, [11, 25], [11, 25]],
  ['the head of a person of 80 by 100', bodyOutlines('person', 80, 100)[0]!, [9, 21], [9, 21]],
  ['the shoulders of a person of 80 by 100', bodyOutlines('person', 80, 100)[1]!, [10, 21], [9, 19]],
]

/**
 * An ellipse and a cloud as the app hands them in, from the usual size to far longer than deep: [the name, the
 * ring, its width and depth, the cubics of the first pass and of the second, how near the ring the curve stays
 * with nothing pushed].
 */
const LONG_RINGS: [string, Vec2[], [number, number], [number, number], number][] = (
  [
    ['an ellipse', 'ellipse', [160, 80], [13, 13], 1.5],
    ['an ellipse', 'ellipse', [400, 64], [26, 26], 1.5],
    ['an ellipse', 'ellipse', [2000, 64], [34, 31], 1.5],
    ['an ellipse', 'ellipse', [64, 2000], [36, 33], 1.5],
    ['an ellipse', 'ellipse', [100000, 64], [40, 37], 1.5],
    ['a cloud', 'cloud', [160, 80], [24, 24], 1.5],
    // not a long ring (23 steps of its own): it keeps the knots it had
    ['a cloud', 'cloud', [400, 64], [38, 38], 2],
    ['a cloud', 'cloud', [2000, 64], [48, 46], 1.5],
    ['a cloud', 'cloud', [64, 2000], [45, 45], 1.5],
    // the most knots of a pass hold a cloud of this length no nearer
    ['a cloud', 'cloud', [100000, 64], [49, 49], 2],
  ] as const
).map(([what, kind, [width, depth], cubics, near]) => [`${what} of ${width} by ${depth}`, bodyOutlines(kind, width, depth)[0]!, [width, depth], [...cubics], near])

/** The bytes of an outline as one number: two outlines that differ in one bit differ in it. */
function fingerprint(outline: Float64Array): string {
  let hash = 0x811c9dc5
  for (const byte of new Uint8Array(outline.buffer, outline.byteOffset, outline.byteLength)) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0
  return hash.toString(16).padStart(8, '0')
}

/** The same ring handed in the other way round, its list begun at another point. */
function otherWayRound(ring: readonly Vec2[], from: number): Vec2[] {
  return [...ring.slice(from), ...ring.slice(0, from)].reverse()
}

function expectSameLoop(a: readonly number[], b: readonly number[], within: number) {
  expect(a.length).toBe(b.length)
  expect(Math.max(...a.map((v, i) => Math.abs(v - b[i]!)))).toBeLessThan(within)
}

describe('a loop by hand: how many knots, cubics and numbers', () => {
  it.each([
    [160, 80, 12],
    [150, 110, 13],
    [20, 20, 8],
    [2000, 2000, 24],
  ])('a ring of %i by %i has %i knots round it: one cubic more, and 1 + 2 x (knots + 2) numbers a pass', (width, depth, knots) => {
    const { next, taken } = numbers()
    expect(loopOf(ellipseRing(width, depth), next).length).toBe((knots + 1) * 8)
    expect(taken.length).toBe(1 + 2 * (knots + 2))
  })

  it('the second pass takes as many numbers and lays as many cubics as the first', () => {
    const { next, taken } = numbers()
    expect(loopOf(ellipseRing(160, 80), next, true).length).toBe(13 * 8)
    expect(taken.length).toBe(29)
  })

  it('a thousand loops of 160 by 80 are exactly 13,000 cubics for 29,000 numbers', () => {
    const { next, taken } = numbers()
    const ring = ellipseRing(160, 80)
    const out: number[] = []
    for (let k = 0; k < 1000; k++) freehandLoop(ring, next, false, 1, out)
    expect(out.length / 8).toBe(13_000)
    expect(taken.length).toBe(29_000)
  })

  it('a ring of 100,000 by 100,000 is 25 cubics a pass: its size alone asks for 24 steps at the most', () => {
    expect(loopOf(boxRing(100_000, 100_000, 500), numbers().next).length / 8).toBe(25)
  })

  it.each(RINGS_OF_THE_APP)('%s: the cubics and the numbers of each pass are held', (_name, ring, first, second) => {
    for (const [pass, [cubics, taken]] of [first, second].entries()) {
      const counted = numbers()
      expect(loopOf(ring, counted.next, pass === 1).length / 8).toBe(cubics)
      expect(counted.taken.length).toBe(taken)
    }
  })

  it('a pass takes one number for its start, one for each knot and one more for each knot laid by length', () => {
    // a rounded box of 160 by 80: 19 knots, 9 of them at points of the ring (the ends of its corners, one twice)
    const counted = numbers()
    expect(knotsOf(loopOf(bodyOutlines('roundedBox', 160, 80)[0]!, counted.next)).length).toBe(19)
    expect(counted.taken.length).toBe(1 + 19 + (19 - 9))
  })

  it('a thousand loops of a rounded box of 160 by 80 are exactly 18,000 cubics for 30,000 numbers', () => {
    const { next, taken } = numbers()
    const ring = bodyOutlines('roundedBox', 160, 80)[0]!
    const out: number[] = []
    for (let k = 0; k < 1000; k++) freehandLoop(ring, next, false, 1, out)
    expect(out.length / 8).toBe(18_000)
    expect(taken.length).toBe(30_000)
  })

  it('a ring that asks for more than 48 knots round keeps evenly spaced ones: 49 cubics a pass, the most there is', () => {
    for (const second of [false, true]) {
      const counted = numbers()
      const loop = loopOf(toothedRing(), counted.next, second)
      expect(loop.length / 8).toBe(49)
      expect(counted.taken.length).toBeLessThanOrEqual(1 + 2 * 50)
      expect(loop.every(Number.isFinite)).toBe(true)
    }
  })

  it('the count of numbers does not go by the numbers: 300 seeds take as many', () => {
    const ring = bodyOutlines('cloud', 400, 240)[0]!
    for (let seed = 1; seed <= 300; seed++) {
      const counted = numbers(seed)
      expect(loopOf(ring, counted.next).length / 8).toBe(33)
      expect(counted.taken.length).toBe(56)
    }
  })

  it('a ring twice as large, where the count of knots is held, takes as many numbers and has its knots at the same shares', () => {
    for (const side of [20, 2000]) {
      const small = numbers()
      const large = numbers()
      loopOf(boxRing(side, side, side / 40), small.next)
      loopOf(boxRing(side * 2, side * 2, side / 20), large.next)
      expect(large.taken.length).toBe(small.taken.length)
      // the last knot is left out: it is pulled inward by a length, not by a share
      const knots = knotsOf(loopOf(boxRing(side, side, side / 40), always(0.5))).slice(0, -1)
      const twice = knotsOf(loopOf(boxRing(side * 2, side * 2, side / 20), always(0.5))).slice(0, -1)
      expect(twice.length).toBe(knots.length)
      twice.forEach((knot, k) => expect(apart(knot, { x: knots[k]!.x * 2, z: knots[k]!.z * 2 })).toBeLessThan(1e-9))
    }
  })

  it('a ring cut twice as fine is the same loop from the same numbers', () => {
    expectSameLoop(loopOf(boxRing(160, 80, 0.5), numbers().next), loopOf(boxRing(160, 80, 1), numbers().next), 1e-6)
  })

  it('the same ring and the same numbers are the same loop to the bit', () => {
    expect(loopOf(ellipseRing(160, 80), numbers(7).next)).toEqual(loopOf(ellipseRing(160, 80), numbers(7).next))
  })
})

describe('a loop by hand: where its knots stand', () => {
  it('with nothing pushed the knots stand a step apart on the ring from its upper left, and the last 0.7 of the push inside', () => {
    // 200 by 200: 20 knots round 800 units, a step of 40; the 22nd knot is 40 past the start, 0.7 x 2.56 inward
    const knots = knotsOf(loopOf(boxRing(200, 200, 1), always(0.5)))
    expect(knots.length).toBe(22)
    expect(apart(knots[0]!, { x: -100, z: -100 })).toBeLessThan(1e-9)
    expect(apart(knots[3]!, { x: 20, z: -100 })).toBeLessThan(1e-9)
    expect(apart(knots[20]!, { x: -100, z: -100 })).toBeLessThan(1e-9)
    expect(apart(knots[21]!, { x: -60, z: -100 + 0.7 * 2.56 })).toBeLessThan(1e-9)
  })

  it('the start is the place on the ring nearest the upper left corner of its box', () => {
    const corner = -100 * Math.sqrt(0.5)
    expect(apart(knotsOf(loopOf(ellipseRing(200, 200), always(0.5)))[0]!, { x: corner, z: corner })).toBeLessThan(0.1)
  })

  it('of two places equally near that corner the upper one is the start, however the ring is handed in', () => {
    for (const ring of [CROSS, otherWayRound(CROSS, 0), otherWayRound(CROSS, 9), [...CROSS.slice(9), ...CROSS.slice(0, 9)]]) {
      expect(apart(knotsOf(loopOf(ring, always(0.5)))[0]!, { x: -10, z: -30 })).toBeLessThan(1e-9)
    }
  })

  it('the second pass starts 0.17 of the length further on', () => {
    expect(apart(knotsOf(loopOf(boxRing(200, 200, 1), always(0.5), true))[0]!, { x: 36, z: -100 })).toBeLessThan(1e-9)
  })

  it('a knot is moved along the ring by a tenth of a step at the most, the start by as much, and pushed outward from the bow of its side', () => {
    // every number 0.75: the start 2 on, the knot 2 more: 44 of the 200 of a side that bows by half of 2.56 at its middle; pushed half of 2.56 out of that
    expect(apart(knotsOf(loopOf(boxRing(200, 200, 1), always(0.75)))[1]!, { x: -56, z: -100 - 1.28 * 4 * 0.22 * 0.78 - 1.28 })).toBeLessThan(1e-9)
  })

  it('the second pass pushes as far as the first, and a knot nearer than a step to its neighbour moves and is pushed less by that share', () => {
    // from (36, -100) the corner is 64 on: two spans of 32, so 0.8 of a step: 3.2 on and 0.8 x 1.28 out of its side, which bows by 1.28 at its middle
    expect(apart(knotsOf(loopOf(boxRing(200, 200, 1), always(0.75), true))[1]!, { x: 71.2, z: -100 - 1.28 * 4 * 0.856 * 0.144 - 0.8 * 1.28 })).toBeLessThan(1e-9)
  })

  it('an ellipse keeps the knots of its steps and no more: they stand a step apart round it', () => {
    const ring = ellipseRing(160, 80)
    const knots = knotsOf(loopOf(ring, always(0.5)))
    expect(knots.length).toBe(14)
    let round = 0
    ring.forEach((p, i) => (round += apart(p, ring[(i + 1) % ring.length]!)))
    for (let k = 1; k < 13; k++) expect(apart(knots[k]!, knots[k - 1]!)).toBeLessThanOrEqual(round / 12 + 1e-9)
  })

  it('a rounded box has a knot at each end of every corner and one in its middle', () => {
    const loop = loopOf(bodyOutlines('roundedBox', 160, 80)[0]!, always(0.5))
    const middle = 16 - 16 * Math.sqrt(0.5)
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      expect(hasKnotAt(loop, { x: 64 * x, z: 40 * z }, 1e-6)).toBe(true)
      expect(hasKnotAt(loop, { x: 80 * x, z: 24 * z }, 1e-6)).toBe(true)
      // the middle of the corner stands on a piece of the ring, a hair inside the true circle
      expect(hasKnotAt(loop, { x: (80 - middle) * x, z: (40 - middle) * z }, 0.1)).toBe(true)
    }
  })

  it.each([
    ['a rounded box of 400 by 240', bodyOutlines('roundedBox', 400, 240)[0]!, 184, 120],
    ['a zone of 3,000 by 2,000', bodyOutlines('zone', 3000, 2000)[0]!, 1486, 1000],
  ])('with nothing pushed the long sides of %s are drawn straight', (_name, ring, halfSide, halfDepth) => {
    const loop = loopOf(ring, always(0.5))
    // the last knot is pulled inward: the cubic that ends at it is left out
    const onSides = drawn(loop, 0, loop.length / 8 - 1).filter((place) => Math.abs(place.x) <= halfSide)
    expect(onSides.length).toBeGreaterThan(100)
    for (const place of onSides) expect(Math.abs(Math.abs(place.z) - halfDepth)).toBeLessThan(1e-9)
  })

  it.each([
    ['160 by 80', bodyOutlines('cloud', 160, 80)[0]!],
    ['400 by 240', bodyOutlines('cloud', 400, 240)[0]!],
  ])('a cloud of %s has a knot in every dent between two lobes', (_name, ring) => {
    const dents = ring.filter((p, i) => {
      const a = ring[(i + ring.length - 1) % ring.length]!
      const b = ring[(i + 1) % ring.length]!
      return (p.x - a.x) * (b.z - p.z) - (p.z - a.z) * (b.x - p.x) < 0
    })
    expect(dents.length).toBe(13)
    for (const second of [false, true]) for (const dent of dents) expect(hasKnotAt(loopOf(ring, always(0.5), second), dent)).toBe(true)
  })

  it('a sharp corner has a knot of its own, and the curve turns there as the ring does', () => {
    const shoulders = bodyOutlines('person', 80, 100)[1]!
    const west = shoulders[0]!
    const east = shoulders[shoulders.length - 1]!
    const loop = loopOf(shoulders, always(0.5))
    expect(hasKnotAt(loop, west)).toBe(true)
    expect(hasKnotAt(loop, east)).toBe(true)
    // the flat base between the two corners is drawn flat
    const knots = knotsOf(loop)
    const from = knots.findIndex((knot) => apart(knot, east) < 1e-9)
    const to = knots.findIndex((knot) => apart(knot, west) < 1e-9)
    expect(to).toBeGreaterThan(from)
    for (const place of drawn(loop, from, to)) expect(Math.abs(place.z - west.z)).toBeLessThan(1e-9)
  })

  it('a span that turns too far gets a knot where it turns: a flat ellipse has two more than its steps', () => {
    expect(loopOf(ellipseRing(400, 40), numbers().next).length / 8).toBe(22 + 2 + 1)
  })

  it('the push of a ring whose shorter side is under 51.2 is a twentieth of that side, times the calm', () => {
    // every number 0.75: the knot stands 21.8 along a side of 60 that bows by half the push, and is pushed half the push out of that; the push is 12 / 20
    const out = (0.5 + 0.5 * 4 * (21.8 / 60) * (1 - 21.8 / 60)) * 0.6
    const whole = knotsOf(loopOf(boxRing(60, 12, 1), always(0.75)))[1]!
    const calmed = knotsOf(loopOf(boxRing(60, 12, 1), always(0.75), false, 0.5))[1]!
    expect(whole.z).toBeCloseTo(-6 - out, 9)
    expect(calmed.z).toBeCloseTo(-6 - out / 2, 9)
  })

  it.each([
    ['an ellipse', ellipseRing(160, 80), 2.56, 0],
    ['a rounded box', bodyOutlines('roundedBox', 160, 80)[0]!, 2.56, 2.56],
    ['a cloud', bodyOutlines('cloud', 160, 80)[0]!, 2.56, 0],
    ['a small ellipse', ellipseRing(12, 12), 0.6, 0],
  ])('no knot of %s is further from the ring than the push and the bow of its side, the last than the push', (_name, ring, push, bow) => {
    for (let seed = 1; seed <= 50; seed++) {
      const knots = knotsOf(loopOf(ring, numbers(seed).next, seed % 2 === 0))
      knots.forEach((knot, k) => expect(offRing(ring, knot)).toBeLessThanOrEqual(push + (k === knots.length - 1 ? 0 : bow) + 1e-9))
    }
  })

  it('a straight side bows by a parabola: nought at its two corners, and at its middle what the first number of the pass says', () => {
    // the first number 0.75 and nothing else pushed: the start 2 on, so every knot 2 past its step; the side met first bows by half of 2.56
    let taken = 0
    const knots = knotsOf(loopOf(boxRing(200, 200, 1), () => (taken++ === 0 ? 0.75 : 0.5)))
    expect(apart(knots[5]!, { x: 100, z: -100 })).toBeLessThan(1e-9)
    for (let k = 1; k < 5; k++) {
      const share = (40 * k + 2) / 200
      expect(apart(knots[k]!, { x: -100 + 40 * k + 2, z: -100 - 1.28 * 4 * share * (1 - share) })).toBeLessThan(1e-9)
    }
  })

  it('the sides of a ring bow each by a share of its own, in the order in which the pass meets them', () => {
    // the first number 0.55 and nothing else pushed: the sides bow outward by 0.3, 0.5, 0.7 and 0.9 of 2.56, the side met first the least
    const middles = (second: boolean) => {
      let taken = 0
      const loop = drawn(loopOf(boxRing(200, 200, 1), () => (taken++ === 0 ? 0.55 : 0.5), second))
      const nearest = (to: Vec2) => loop.reduce((best, place) => (apart(place, to) < apart(best, to) ? place : best))
      // the upper side, the right, the lower, the left: how far outside the ring the line stands at the middle of each
      return [-100 - nearest({ x: 0, z: -100 }).z, nearest({ x: 100, z: 0 }).x - 100, nearest({ x: 0, z: 100 }).z - 100, -100 - nearest({ x: -100, z: 0 }).x]
    }
    middles(false).forEach((bow, k) => expect(bow).toBeCloseTo([0.3, 0.5, 0.7, 0.9][k]! * 2.56, 1))
    // the second pass starts on the upper side, so it meets that side's first corner last
    middles(true).forEach((bow, k) => expect(bow).toBeCloseTo([0.9, 0.3, 0.5, 0.7][k]! * 2.56, 1))
  })

  it('a side bows by 0.016 of its length at the most, as a line of its length does: a short side stays a side', () => {
    // 200 by 60, the first number 0.55 and nothing else pushed: the right side, met second, bows by half of 0.016 x 60 and not by half of the push
    let taken = 0
    const loop = drawn(loopOf(boxRing(200, 60, 1), () => (taken++ === 0 ? 0.55 : 0.5)))
    const middle = loop.reduce((best, place) => (apart(place, { x: 100, z: 0 }) < apart(best, { x: 100, z: 0 }) ? place : best))
    expect(middle.x - 100).toBeCloseTo(0.5 * 0.016 * 60, 1)
  })

  it('the first and the last knot of a pass stand inside the ring by the push at the most: no tail hangs into the shape as a hook', () => {
    for (let seed = 1; seed <= 300; seed++) {
      for (const second of [false, true]) {
        const knots = knotsOf(loopOf(boxRing(200, 200, 1), numbers(seed).next, second))
        for (const knot of [knots[0]!, knots[knots.length - 1]!]) expect(100 - Math.max(Math.abs(knot.x), Math.abs(knot.z))).toBeLessThanOrEqual(2.56 + 1e-9)
        const last = knots[knots.length - 1]!
        expect(100 - Math.max(Math.abs(last.x), Math.abs(last.z))).toBeGreaterThanOrEqual(-2.56 - 1e-9)
      }
    }
  })

  it('a ring handed in the other way round has the same knots, pushed outward as before', () => {
    const ring = ellipseRing(160, 80)
    expectSameLoop(loopOf(otherWayRound(ring, 5), numbers().next), loopOf(ring, numbers().next), 1e-6)
  })
})

describe('a loop by hand: the curve through its knots', () => {
  const loop = loopOf(ellipseRing(160, 80), numbers().next)

  it('each cubic begins where the one before ended, to the bit', () => {
    for (let i = 8; i < loop.length; i += 8) {
      expect(Object.is(loop[i], loop[i - 2])).toBe(true)
      expect(Object.is(loop[i + 1], loop[i - 1])).toBe(true)
    }
  })

  it('the loop runs once round, past its start, and does not close', () => {
    const knots = knotsOf(loop)
    const step = apart(knots[5]!, knots[6]!)
    expect(apart(knots[12]!, knots[0]!)).toBeLessThan(step / 2)
    expect(apart(knots[13]!, knots[0]!)).toBeGreaterThan(step / 2)
  })

  it('the controls of a cubic stand a third of the way to the next knot, along the ring at each knot', () => {
    // a circle of 200 with nothing pushed: along the ring is across the line from the middle, within a piece's turn
    const round = loopOf(ellipseRing(200, 200), always(0.5))
    const knots = knotsOf(round)
    for (let c = 0; c < round.length / 8 - 1; c++) {
      const third = apart(knots[c]!, knots[c + 1]!) / 3
      const first = { x: round[c * 8 + 2]!, z: round[c * 8 + 3]! }
      const second = { x: round[c * 8 + 4]!, z: round[c * 8 + 5]! }
      expect(apart(first, knots[c]!)).toBeCloseTo(third, 9)
      expect(apart(second, knots[c + 1]!)).toBeCloseTo(third, 9)
      expect(Math.abs((first.x - knots[c]!.x) * knots[c]!.x + (first.z - knots[c]!.z) * knots[c]!.z)).toBeLessThan(third * 100 * 0.05)
      expect(Math.abs((second.x - knots[c + 1]!.x) * knots[c + 1]!.x + (second.z - knots[c + 1]!.z) * knots[c + 1]!.z)).toBeLessThan(third * 100 * 0.05)
    }
  })
})

describe('a loop by hand: how near the ring it stays', () => {
  it.each(RINGS_OF_THE_APP)('with nothing pushed the curve of %s stays within 1.5 of the ring and its tail within 1.9, in both passes', (_name, ring) => {
    for (const second of [false, true]) {
      const loop = loopOf(ring, always(0.5), second)
      expect(Math.max(...drawn(loop, 0, loop.length / 8 - 1).map((place) => offRing(ring, place)))).toBeLessThanOrEqual(1.5)
      expect(strays(ring, loop)).toBeLessThanOrEqual(1.9)
    }
  })

  it.each(RINGS_OF_THE_APP)('with 300 seeds and both passes the curve of %s stays within twice its push of 2.56 and 1.5 more', (_name, ring) => {
    let most = 0
    for (let seed = 1; seed <= 300; seed++) for (const second of [false, true]) most = Math.max(most, strays(ring, loopOf(ring, numbers(seed).next, second)))
    expect(most).toBeLessThanOrEqual(2 * 2.56 + 1.5)
  })
})

describe('a loop by hand: a ring far longer than deep keeps its line on its outline', () => {
  it.each(LONG_RINGS)('%s: the cubics of each pass are held, 49 at the most', (_name, ring, _size, cubics) => {
    expect([false, true].map((second) => loopOf(ring, numbers().next, second).length / 8)).toEqual(cubics)
    expect(Math.max(...cubics)).toBeLessThanOrEqual(49)
  })

  it.each(LONG_RINGS)('with nothing pushed the curve of %s stays as near the ring as a ring of the usual size, in both passes', (_name, ring, _size, _cubics, near) => {
    for (const second of [false, true]) {
      const loop = loopOf(ring, always(0.5), second)
      expect(Math.max(...drawn(loop, 0, loop.length / 8 - 1).map((place) => offRing(ring, place)))).toBeLessThanOrEqual(near)
      expect(strays(ring, loop)).toBeLessThanOrEqual(Math.max(1.9, near))
    }
  })

  it.each(LONG_RINGS)('with 300 seeds and both passes the curve of %s stays within twice its push of 2.56 and 1.5 more, and within twice its push of its box', (_name, ring, [width, depth]) => {
    let off = 0
    let past = 0
    for (let seed = 1; seed <= 300; seed++) {
      for (const second of [false, true]) {
        for (const place of drawn(loopOf(ring, numbers(seed).next, second))) {
          off = Math.max(off, offRing(ring, place))
          past = Math.max(past, Math.abs(place.x) - width / 2, Math.abs(place.z) - depth / 2)
        }
      }
    }
    expect(off).toBeLessThanOrEqual(2 * 2.56 + 1.5)
    expect(past).toBeLessThanOrEqual(2 * 2.56)
  })

  it('the count of numbers of a long ring does not go by the numbers: 300 seeds take as many', () => {
    const ring = bodyOutlines('ellipse', 2000, 64)[0]!
    const counts = new Set<number>()
    for (let seed = 1; seed <= 300; seed++) {
      const counted = numbers(seed)
      loopOf(ring, counted.next)
      counts.add(counted.taken.length)
    }
    expect(counts.size).toBe(1)
  })
})

describe('a loop by hand: a shape of a usual size is the line it was, to the bit', () => {
  it.each([
    ['box', 'ec5d9553', '52684699', 'c96ef479'],
    ['roundedBox', '8839948a', '6bb012a4', 'c38198ca'],
    ['diamond', 'c4bf0f87', '00b26b7d', '066c05cd'],
    ['ellipse', '1f864c1a', '3cff4c8c', '2775dd43'],
    ['hexagon', '371eb877', 'ff4288df', 'b02cc3f2'],
    ['parallelogram', '4feada74', 'f6947ca0', '5e22e97f'],
    ['cloud', '420b5217', '451f1025', '3932aac5'],
  ] as const)('a %s of 160 by 64, of 160 by 80 and of 120 by 120, both passes', (kind, ...held) => {
    const sizes = [[160, 64], [160, 80], [120, 120]] as const
    expect(sizes.map(([width, depth]) => fingerprint(freehandOutline('n1', bodyOutlines(kind, width, depth), 2)))).toEqual(held)
  })

  it('a zone of 600 by 400, both passes', () => {
    expect(fingerprint(freehandOutline('n1', bodyOutlines('zone', 600, 400), 2))).toBe('12221620')
  })
})

describe('a loop by hand: a small shape is drawn calmer', () => {
  it.each([
    ['a rounded box of 40 by 24', bodyOutlines('roundedBox', 40, 24)[0]!, 24],
    ['an ellipse of 16 by 16', ellipseRing(16, 16), 16],
    ['a cloud of 60 by 40', bodyOutlines('cloud', 60, 40)[0]!, 40],
  ])('the curve of %s stands off its ring by a tenth of its shorter side at the most, over 300 seeds and both passes', (_name, ring, shorter) => {
    let most = 0
    for (let seed = 1; seed <= 300; seed++) for (const second of [false, true]) most = Math.max(most, strays(ring, loopOf(ring, numbers(seed).next, second)))
    expect(most).toBeLessThanOrEqual(shorter / 10)
    expect(most).toBeGreaterThan(shorter / 40)
  })
})

describe('a loop by hand: its bounds', () => {
  it('a ring of 100,000 points is thinned to 2,048 before anything is reckoned', () => {
    const ring = boxRing(1000, 1000, 0.04)
    expect(ring.length).toBe(100_000)
    let read = 0
    const watched = new Proxy(ring, {
      get(target, key, receiver) {
        if (typeof key === 'string' && key !== 'length' && Number.isInteger(Number(key))) read++
        return Reflect.get(target, key, receiver)
      },
    })
    const thinned = Array.from({ length: 2048 }, (_, i) => ring[Math.floor((i * 100_000) / 2048)]!)
    expect(loopOf(watched, numbers().next)).toEqual(loopOf(thinned, numbers().next))
    expect(read).toBe(2048)
  })

  it.each<[string, Vec2[]]>([
    ['two points', [{ x: 0, z: 0 }, { x: 40, z: 0 }]],
    ['three points on one line', [{ x: 0, z: 0 }, { x: 20, z: 20 }, { x: 40, z: 40 }]],
    ['a ring with no area that goes there and back', [{ x: 0, z: 0 }, { x: 40, z: 0 }, { x: 40, z: 30 }, { x: 40, z: 0 }]],
    ['one point four times', [{ x: 5, z: 5 }, { x: 5, z: 5 }, { x: 5, z: 5 }, { x: 5, z: 5 }]],
    ['a point that is not a number', [{ x: 0, z: 0 }, { x: 40, z: Number.NaN }, { x: 40, z: 40 }, { x: 0, z: 40 }]],
    ['a point without end', [{ x: 0, z: 0 }, { x: Number.POSITIVE_INFINITY, z: 0 }, { x: 40, z: 40 }, { x: 0, z: 40 }]],
    ['a size beyond what a number holds', [{ x: -1e308, z: -1e308 }, { x: 1e308, z: -1e308 }, { x: 1e308, z: 1e308 }, { x: -1e308, z: 1e308 }]],
    ['a box under a twentieth wide', [{ x: 0, z: 0 }, { x: 0.04, z: 0 }, { x: 0.04, z: 50 }, { x: 0, z: 50 }]],
  ])('%s: nothing is appended and no number is taken', (_name, ring) => {
    const { next, taken } = numbers()
    const out = [7]
    freehandLoop(ring, next, false, 1, out)
    expect(out).toEqual([7])
    expect(taken.length).toBe(0)
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -1])('a calm of %d: nothing is appended', (calm) => {
    expect(loopOf(ellipseRing(160, 80), numbers().next, false, calm)).toEqual([])
  })

  it('a calm so large that the curve leaves what a number holds: nothing is appended', () => {
    const out = [7]
    freehandLoop(bodyOutlines('roundedBox', 160, 80)[0]!, numbers().next, false, 1e300, out)
    expect(out).toEqual([7])
  })

  it('a number of the generator that is not finite: nothing is appended', () => {
    let calls = 0
    expect(loopOf(ellipseRing(160, 80), () => (++calls === 9 ? Number.NaN : 0.5))).toEqual([])
  })
})

describe('a loop by hand: no division by nought', () => {
  const ring = boxRing(160, 80, 4)
  const plain = loopOf(ring, numbers().next)

  it('a point handed in twice in a row is read once', () => {
    expect(loopOf(ring.flatMap((p) => [p, { ...p }]), numbers().next)).toEqual(plain)
  })

  it('a ring closed by its first point again is the ring without it', () => {
    expect(loopOf([...ring, { ...ring[0]! }], numbers().next)).toEqual(plain)
  })

  it('two points nearer than a number can measure are no piece to divide by', () => {
    const at = ring.findIndex((p) => p.x === 0 && p.z === -40)
    const loop = loopOf([...ring.slice(0, at + 1), { x: 1e-200, z: -40 }, ...ring.slice(at + 1)], numbers().next)
    expectSameLoop(loop, plain, 1e-9)
  })

  it('a rounded box whose corners take its whole shorter side is a loop of finite numbers', () => {
    const loop = loopOf(bodyOutlines('roundedBox', 40, 2)[0]!, numbers().next)
    expect(loop.length).toBe(13 * 8)
    expect(loop.every(Number.isFinite)).toBe(true)
  })

  it('a ring that doubles back on itself is a loop of finite numbers', () => {
    // a box of 160 by 80 with a spike of no width on its upper side
    const spiked = [...boxRing(160, 80, 4)]
    spiked.splice(11, 0, { x: -40, z: -70 })
    const loop = loopOf(spiked, numbers().next)
    expect(loop.length).toBeGreaterThan(0)
    expect(loop.every(Number.isFinite)).toBe(true)
  })

  it('a calm of nought leaves every knot on the ring', () => {
    const knots = knotsOf(loopOf(ring, numbers().next, false, 0))
    expect(knots.length).toBe(14)
    for (const knot of knots) expect(offRing(ring, knot)).toBeLessThan(1e-9)
  })

  it('a ring a tenth of a unit wide is a loop of finite numbers within its own push and bow of the ring', () => {
    const small = boxRing(0.1, 0.1, 0.005)
    const knots = knotsOf(loopOf(small, numbers().next))
    expect(knots.length).toBe(10)
    for (const knot of knots) expect(offRing(small, knot)).toBeLessThanOrEqual((2 * 0.1) / 20 + 1e-12)
  })
})
