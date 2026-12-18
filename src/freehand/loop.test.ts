import { describe, expect, it } from 'vitest'
import { bodyOutlines } from '../geometry/shapes3d'
import type { Vec2 } from '../model/types'
import { freehandLoop } from './loop'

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

  it('a ring of 100,000 by 100,000 is 25 cubics a pass, the most there is', () => {
    expect(loopOf(boxRing(100_000, 100_000, 500), numbers().next).length / 8).toBe(25)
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
  it('with nothing pushed the knots stand a step apart on the ring from its upper left, and the last 1.28 inside', () => {
    // 200 by 200: 20 knots round 800 units, a step of 40; the 22nd knot is 40 past the start, 0.8 x 1.6 inward
    const knots = knotsOf(loopOf(boxRing(200, 200, 1), always(0.5)))
    expect(knots.length).toBe(22)
    expect(apart(knots[0]!, { x: -100, z: -100 })).toBeLessThan(1e-9)
    expect(apart(knots[3]!, { x: 20, z: -100 })).toBeLessThan(1e-9)
    expect(apart(knots[20]!, { x: -100, z: -100 })).toBeLessThan(1e-9)
    expect(apart(knots[21]!, { x: -60, z: -98.72 })).toBeLessThan(1e-9)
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

  it('a knot is moved along the ring by a tenth of a step at the most, the start by as much, and pushed outward', () => {
    // every number 0.75: the start 2 on, the knot 2 more, pushed half of 1.6 out of the ring
    expect(apart(knotsOf(loopOf(boxRing(200, 200, 1), always(0.75)))[1]!, { x: -56, z: -100.8 })).toBeLessThan(1e-9)
  })

  it('the second pass pushes 0.6 as far', () => {
    expect(apart(knotsOf(loopOf(boxRing(200, 200, 1), always(0.75), true))[1]!, { x: 80, z: -100.48 })).toBeLessThan(1e-9)
  })

  it('the push is a twelfth of the shorter side at the most, times the calm', () => {
    const whole = knotsOf(loopOf(boxRing(60, 12, 1), always(0.75)))[1]!
    const calmed = knotsOf(loopOf(boxRing(60, 12, 1), always(0.75), false, 0.5))[1]!
    expect(whole.z).toBeCloseTo(-6.5, 9)
    expect(calmed.z).toBeCloseTo(-6.25, 9)
  })

  it.each([
    ['an ellipse', ellipseRing(160, 80), 1.6],
    ['a rounded box', bodyOutlines('roundedBox', 160, 80)[0]!, 1.6],
    ['a cloud', bodyOutlines('cloud', 160, 80)[0]!, 1.6],
    ['a small ellipse', ellipseRing(12, 12), 1],
  ])('no knot of %s is further from the ring than its own push', (_name, ring, push) => {
    const { next, taken } = numbers(3)
    const knots = knotsOf(loopOf(ring, next))
    knots.forEach((knot, k) => {
      const pushed = (2 * taken[2 + 2 * k]! - 1) * push - (k === knots.length - 1 ? 0.8 * push : 0)
      expect(offRing(ring, knot)).toBeLessThanOrEqual(Math.abs(pushed) + 1e-9)
    })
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

  it('the controls of a cubic are a sixth of the way between the knots on either side', () => {
    const knots = knotsOf(loop)
    const at = 4 * 8
    expect(loop[at + 2]).toBeCloseTo(knots[4]!.x + (knots[5]!.x - knots[3]!.x) / 6, 12)
    expect(loop[at + 3]).toBeCloseTo(knots[4]!.z + (knots[5]!.z - knots[3]!.z) / 6, 12)
    expect(loop[at + 4]).toBeCloseTo(knots[5]!.x - (knots[6]!.x - knots[4]!.x) / 6, 12)
    expect(loop[at + 5]).toBeCloseTo(knots[5]!.z - (knots[6]!.z - knots[4]!.z) / 6, 12)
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
    expect(loop.length).toBe(9 * 8)
    expect(loop.every(Number.isFinite)).toBe(true)
  })

  it('a calm of nought leaves every knot on the ring', () => {
    const knots = knotsOf(loopOf(ring, numbers().next, false, 0))
    expect(knots.length).toBe(14)
    for (const knot of knots) expect(offRing(ring, knot)).toBeLessThan(1e-9)
  })

  it('a ring a tenth of a unit wide is a loop of finite numbers within its own push of the ring', () => {
    const small = boxRing(0.1, 0.1, 0.005)
    const knots = knotsOf(loopOf(small, numbers().next))
    expect(knots.length).toBe(10)
    for (const knot of knots) expect(offRing(small, knot)).toBeLessThanOrEqual((1.8 * 0.1) / 12 + 1e-12)
  })
})
