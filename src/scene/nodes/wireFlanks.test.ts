import { describe, expect, it } from 'vitest'
import { bodyOutlines } from '../../geometry/shapes3d'
import type { ShapeKind, Vec2 } from '../../model/types'
import { FLANK_SLACK, SIGHT_FROM_SOUTH, flankPlaces, flanksMoved, sightOf, standFlanks } from './wireFlanks'
import type { Flanks, WireFlanks } from './wireFlanks'

/*
 * Where the two side lines of a round shape stand for an eye, and when they are stood anew: counts and
 * distances over a whole turn of the sight in steps of one degree.
 */

const DEGREE = Math.PI / 180

/** The round shapes of these rows: a kind, how wide and how deep. */
const ROUND: readonly (readonly [ShapeKind, number, number])[] = [
  ['cylinder', 130, 130],
  ['ellipse', 210, 120],
  ['roundedBox', 240, 90],
  ['roundedBox', 940, 70],
  ['cloud', 190, 110],
]

const ringOf = (kind: ShapeKind, width: number, depth: number): Vec2[] => bodyOutlines(kind, width, depth)[0]

/** The sight of an eye that has gone so many degrees round a shape, starting in the south. */
const sightAt = (degrees: number): Vec2 => ({ x: Math.sin(degrees * DEGREE), z: -Math.cos(degrees * DEGREE) })

/** How far to the right of a sight a place lies. */
const across = (place: Vec2, sight: Vec2): number => place.z * sight.x - place.x * sight.z

/** How far a place lies from the nearest piece of a ring. */
function offRing(place: Vec2, ring: readonly Vec2[]): number {
  return Math.min(
    ...ring.map((from, at) => {
      const to = ring[(at + 1) % ring.length]
      const length = Math.hypot(to.x - from.x, to.z - from.z)
      const along = Math.max(0, Math.min(length, ((place.x - from.x) * (to.x - from.x) + (place.z - from.z) * (to.z - from.z)) / length))
      return Math.hypot(place.x - from.x - ((to.x - from.x) * along) / length, place.z - from.z - ((to.z - from.z) * along) / length)
    }),
  )
}

const apart = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.z - b.z)

/** The places of a ring at every degree of a whole turn, and once more at the start. */
const turnOf = (ring: readonly Vec2[]): Flanks[] => Array.from({ length: 361 }, (_, degrees) => flankPlaces(ring, sightAt(degrees)))

describe('where the two side lines of a round shape stand', () => {
  it.each(ROUND)('a %s of %i by %i: at every degree both stand on the outline, on opposite sides, and no point of the outline lies more than a unit further across the sight', (kind, width, depth) => {
    const ring = ringOf(kind, width, depth)
    turnOf(ring).forEach(([right, left], degrees) => {
      const sight = sightAt(degrees)
      expect(Math.max(offRing(right, ring), offRing(left, ring))).toBeLessThan(0.1)
      expect(across(right, sight)).toBeGreaterThan(0)
      expect(across(left, sight)).toBeLessThan(0)
      const reach = ring.map((point) => across(point, sight))
      expect(Math.max(...reach) - across(right, sight)).toBeLessThanOrEqual(1.001)
      expect(across(left, sight) - Math.min(...reach)).toBeLessThanOrEqual(1.001)
    })
  })

  it.each(ROUND)('a %s of %i by %i: a step of one degree moves a line across the sight by no more than the diagonal turned by a degree and two units, a hop between two bumps too', (kind, width, depth) => {
    const turn = turnOf(ringOf(kind, width, depth))
    const bound = Math.hypot(width, depth) * DEGREE + 2
    for (let degrees = 1; degrees <= 360; degrees++) {
      for (const side of [0, 1]) {
        const moved = { x: turn[degrees][side].x - turn[degrees - 1][side].x, z: turn[degrees][side].z - turn[degrees - 1][side].z }
        expect(Math.abs(across(moved, sightAt(degrees)))).toBeLessThanOrEqual(bound)
      }
    }
  })

  it.each([
    ['cylinder', 130, 130],
    ['ellipse', 210, 120],
  ] as const)('a %s of %i by %i: a step of one degree moves a line along the outline by no more than twice what its flattest stretch turns in a degree, and never by nothing', (kind, width, depth) => {
    const turn = turnOf(ringOf(kind, width, depth))
    const flattest = Math.max(width, depth) ** 2 / (2 * Math.min(width, depth))
    for (let degrees = 1; degrees <= 360; degrees++) {
      for (const side of [0, 1]) {
        const step = apart(turn[degrees][side], turn[degrees - 1][side])
        expect(step).toBeLessThanOrEqual(2 * flattest * DEGREE)
        expect(step).toBeGreaterThan(0)
      }
    }
  })

  it('a rounded box: a line slides along a straight side while the side lies along the sight, from one corner through its middle to the next, and stands on a corner otherwise', () => {
    const [width, depth] = [240, 90]
    const ring = ringOf('roundedBox', width, depth)
    const south = ring.filter((point) => point.z === depth / 2)
    const straight = Math.max(...south.map((point) => point.x)) - Math.min(...south.map((point) => point.x))
    expect(straight).toBeGreaterThan(200)
    // An eye in the west looks east along the south side, which is then the edge to its right.
    const along = 90
    const middle = flankPlaces(ring, sightAt(along))[0]
    expect(middle.z).toBe(depth / 2)
    expect(middle.x).toBeCloseTo(0, 6)
    const slide = Array.from({ length: 33 }, (_, at) => flankPlaces(ring, sightAt(along - 4 + at / 4))[0])
    slide.slice(1).forEach((place, at) => expect(place.x).toBeLessThanOrEqual(slide[at].x))
    expect([slide[0].x > straight / 2, slide[32].x < -straight / 2]).toEqual([true, true])
    expect(slide.filter((place) => place.z === depth / 2 && Math.abs(place.x) < straight / 2).length).toBeGreaterThan(12)
  })

  it('a cloud: a line hops from one bump to the next, and stays on the outline', () => {
    const turn = turnOf(ringOf('cloud', 190, 110))
    const hops = turn.slice(1).filter((places, at) => apart(places[0], turn[at][0]) > 20)
    expect(hops.length).toBeGreaterThan(2)
    expect(hops.length).toBeLessThan(24)
  })

  it.each([
    ['nought', { x: 0, z: 0 }],
    ['a number that is no number', { x: Number.NaN, z: 1 }],
    ['a width without end', { x: Number.POSITIVE_INFINITY, z: 0 }],
    ['a depth without end', { x: 1, z: Number.NEGATIVE_INFINITY }],
  ])('a sight of %s answers the places of the sight from the south: no number that is none', (_, sight) => {
    for (const [kind, width, depth] of ROUND) {
      const ring = ringOf(kind, width, depth)
      const places = flankPlaces(ring, sight)
      expect(places).toEqual(flankPlaces(ring, SIGHT_FROM_SOUTH))
      expect(places.flatMap((place) => [place.x, place.z]).every(Number.isFinite)).toBe(true)
      // From the south the right is the east.
      expect([places[0].x > 0, places[1].x < 0]).toEqual([true, true])
    }
  })

  it('a sight twice as long is the same sight', () => {
    const ring = ringOf('ellipse', 210, 120)
    expect(flankPlaces(ring, { x: 6, z: -8 })).toEqual(flankPlaces(ring, { x: 3, z: -4 }))
  })
})

/** A frame that stands at a place of the world, turned about its upright by so many quarters and so many times as large. */
function frameAt(x: number, y: number, z: number, quarters = 0, scale = 1): number[] {
  const [cos, sin] = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ][quarters]
  return [cos * scale, 0, -sin * scale, 0, 0, scale, 0, 0, sin * scale, 0, cos * scale, 0, x, y, z, 1]
}

describe('the sight of a camera in the frame of a wire', () => {
  it('through a lens it is the line on the ground from the eye to the middle of the frame', () => {
    const sight = sightOf(frameAt(100, 20, 50), frameAt(100, 400, 650), true)
    expect([sight.x + 0, sight.z]).toEqual([0, -600])
    const fromEast = sightOf(frameAt(100, 20, 50), frameAt(900, 400, 50), true)
    expect([fromEast.x, fromEast.z + 0]).toEqual([-800, 0])
  })

  it('by a parallel camera it is the way the camera looks, wherever the camera stands', () => {
    // A camera that looks north and down: its own z axis points south and up.
    const camera = [1, 0, 0, 0, 0, 0.8, -0.6, 0, 0, 0.6, 0.8, 0, 5000, 300, -70, 1]
    const sight = sightOf(frameAt(100, 20, 50), camera, false)
    expect([sight.x + 0, sight.z]).toEqual([0, -0.8])
  })

  it('a frame turned by a quarter has the sight turned back by a quarter, and one twice as large the same direction', () => {
    const turned = sightOf(frameAt(0, 0, 0, 1), frameAt(0, 400, 600), true)
    expect([turned.x, turned.z + 0]).toEqual([600, 0])
    const large = sightOf(frameAt(0, 0, 0, 1, 2), frameAt(0, 400, 600), true)
    expect(flankPlaces(ringOf('ellipse', 210, 120), large)).toEqual(flankPlaces(ringOf('ellipse', 210, 120), turned))
  })

  it('straight above a shape through a lens the sight is nought, and the lines stand as from the south', () => {
    const ring = ringOf('cylinder', 130, 130)
    expect(flankPlaces(ring, sightOf(frameAt(40, 0, 40), frameAt(40, 900, 40), true))).toEqual(flankPlaces(ring, SIGHT_FROM_SOUTH))
  })
})

describe('when the two side lines are stood anew', () => {
  /** How many of 2,000 cans a pan of the eye by 20 units stands anew: those whose sight it turns far enough, the near ones. */
  const PANNED = 49
  const ring = ringOf('cylinder', 130, 130)
  const home = flankPlaces(ring, SIGHT_FROM_SOUTH)

  it('a line that would move by more than a quarter of its width is; one that would move by less is not', () => {
    expect(FLANK_SLACK).toBe(0.25)
    const by = (x: number): Flanks => [{ x: home[0].x + x, z: home[0].z }, home[1]]
    expect([flanksMoved(home, home, 2), flanksMoved(home, by(0.49), 2), flanksMoved(home, by(0.51), 2), flanksMoved(home, by(0.51), 4)]).toEqual([false, false, true, false])
    expect(flanksMoved(home, [home[0], { x: home[1].x, z: home[1].z - 0.51 }], 2)).toBe(true)
    expect(flanksMoved(home, by(Number.NaN), 2)).toBe(true)
  })

  it('standing them writes the ground numbers of the two lines alone, each line moved whole from its home', () => {
    const flanks: WireFlanks = { ring, home, each: 12 }
    // Two pieces of a foot, then a line of two pieces at each home.
    const foot = [1, 0, 2, 3, 0, 4, 3, 0, 4, 5, 0, 6]
    const line = (place: Vec2): number[] => [place.x + 0.5, 0, place.z - 0.25, place.x - 0.5, 30, place.z, place.x - 0.5, 30, place.z, place.x, 61, place.z + 0.25]
    const pieces = [...foot, ...line(home[0]), ...line(home[1])]
    const out = pieces.map(() => -7)
    const places: Flanks = [
      { x: 10, z: 20 },
      { x: -30, z: 40 },
    ]
    expect(standFlanks(pieces, flanks, places, out)).toBe(16)
    expect(out.slice(0, 12)).toEqual(foot.map(() => -7))
    const stood = [...line(places[0]), ...line(places[1])]
    out.slice(12).forEach((number, at) => (at % 3 === 1 ? expect(number).toBe(-7) : expect(number).toBeCloseTo(stood[at], 9)))
  })

  /** 2,000 cans, 50 by 40, each 130 wide with a line of 2, and how many of them an eye that moves stands anew. */
  function stoodAnew(eyeBefore: Vec2, eyeAfter: Vec2): number {
    let anew = 0
    for (let at = 0; at < 2000; at++) {
      const middle = { x: (at % 50) * 260, z: Math.floor(at / 50) * 260 }
      const sight = (eye: Vec2): Vec2 => ({ x: middle.x - eye.x, z: middle.z - eye.z })
      if (flanksMoved(flankPlaces(ring, sight(eyeBefore)), flankPlaces(ring, sight(eyeAfter)), 2)) anew++
    }
    return anew
  }

  it('2,000 round shapes through a lens: a frame at rest writes 0 numbers, a turn of the eye by five degrees those of every shape, a pan by 20 units those of the near shapes alone', () => {
    const middle = { x: 25 * 260, z: 20 * 260 }
    const eye = { x: middle.x, z: middle.z + 6000 }
    const turned = { x: middle.x + 6000 * Math.sin(5 * DEGREE), z: middle.z + 6000 * Math.cos(5 * DEGREE) }
    const each = 2 * 6 * 6
    const written = (shapes: number): number => shapes * standFlanks(new Array<number>(each * 2).fill(0), { ring, home, each }, home, [])
    expect(written(1)).toBe(96)
    expect(written(stoodAnew(eye, eye))).toBe(0)
    expect(written(stoodAnew(eye, turned))).toBe(192_000)
    const panned = stoodAnew(eye, { x: eye.x + 20, z: eye.z })
    expect(panned).toBeGreaterThan(0)
    expect(panned).toBeLessThan(2000)
    expect(written(panned)).toBe(PANNED * 96)
  })
})
