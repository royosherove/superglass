import { describe, expect, it } from 'vitest'
import type { Vec3 } from '../model/types'
import { FREEHAND } from './line'
import { freehandRun } from './run'
import { chance, seedOf, wave } from './seed'

const { runStep, runAmp, runApart, runApartTurns, runPiece, runRise } = FREEHAND

/** A level way along x from the origin: across it is +z. */
function levelWay(length: number): Vec3[] {
  return [
    { x: 0, y: 0, z: 0 },
    { x: length, y: 0, z: 0 },
  ]
}

/** The one number that a knot takes, by its seed text. */
function numberOf(id: string, k: number): number {
  return chance(seedOf(`${id}|run|${k}`))()
}

/** How far the second pass is asked off the first at a knot, before it is held within runAmp of the route. */
function offOf(id: string, k: number, short = 1): number {
  return runAmp * runApart * wave(numberOf(id, k) * 4 * runApartTurns) * short
}

/** The push of a knot, worked out here from its seed text; `short` is the share that a way shorter than a step keeps of the off. */
function knot(id: string, k: number, pass: 1 | 2 = 1, short = 1): number {
  const first = (numberOf(id, k) * 2 - 1) * runAmp
  if (pass === 1) return first
  const off = offOf(id, k, short)
  return Math.abs(first + off) > runAmp ? first - off : first + off
}

/** How the push goes from one knot to the next. */
function eased(t: number): number {
  return t * t * (3 - 2 * t)
}

/** The point that a line by hand has at a station of its way. */
function pointAt(id: string, way: readonly Vec3[], station: number, pass: 1 | 2 = 1): Vec3 {
  return freehandRun(id, way, station, station + 1, pass)[0]
}

/** How far a point stands from a way, both seen from above. */
function offWay(point: Vec3, way: readonly Vec3[]): number {
  let least = Infinity
  for (let i = 0; i + 1 < way.length; i++) {
    const [a, b] = [way[i], way[i + 1]]
    const [dx, dz] = [b.x - a.x, b.z - a.z]
    const along = dx * dx + dz * dz === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / (dx * dx + dz * dz)))
    least = Math.min(least, Math.hypot(point.x - a.x - dx * along, point.z - a.z - dz * along))
  }
  return least
}

/** A way of level stretches that turns left and right, about `length` long. */
function zigzag(length: number, stretch: number): Vec3[] {
  const way: Vec3[] = [{ x: 0, y: 0, z: 0 }]
  for (let i = 0; i * stretch < length; i++) {
    const last = way[way.length - 1]
    way.push(i % 2 === 0 ? { x: last.x + stretch, y: 0, z: last.z } : { x: last.x, y: 0, z: last.z + (i % 4 === 1 ? stretch : -stretch) })
  }
  return way
}

describe('the push of a line by hand along its way', () => {
  const way = levelWay(1_000)

  it('is the push of a knot where a knot stands: one every runStep, by the seed of its number', () => {
    for (let k = 1; k <= 9; k++) {
      const point = pointAt('c1', way, k * runStep)
      expect(point.x).toBe(k * runStep)
      expect(point.y).toBe(0)
      expect(point.z).toBeCloseTo(knot('c1', k), 12)
      expect(Math.abs(point.z)).toBeLessThanOrEqual(runAmp)
    }
  })

  it('goes from one knot to the next by t x t x (3 - 2t)', () => {
    for (const t of [0.25, 0.5, 0.8]) {
      const [before, after] = [knot('c1', 3), knot('c1', 4)]
      expect(pointAt('c1', way, (3 + t) * runStep).z).toBeCloseTo(before + (after - before) * eased(t), 12)
    }
  })

  it('has the knots of its second pass where the first has its own, by the same number, off them by half the push at the most', () => {
    expect(runApart).toBe(0.5)
    for (let k = 1; k <= 9; k++) {
      const [first, second] = [pointAt('c1', way, k * runStep).z, pointAt('c1', way, k * runStep, 2).z]
      expect(second).toBeCloseTo(knot('c1', k, 2), 12)
      expect(Math.abs(second - first)).toBeCloseTo(Math.abs(offOf('c1', k)), 12)
      expect(Math.abs(second - first)).toBeLessThanOrEqual(runAmp * runApart)
      expect(Math.abs(second)).toBeLessThanOrEqual(runAmp)
    }
    expect(pointAt('c1', way, 1.75 * runStep, 2).z).toBeCloseTo(knot('c1', 1, 2) + (knot('c1', 2, 2) - knot('c1', 1, 2)) * eased(0.75), 12)
    expect(pointAt('c1', way, 1.5 * runStep, 2).z).not.toBeCloseTo(pointAt('c1', way, 1.5 * runStep).z, 6)
  })

  it('is nought at the two ends of the whole way and rises over runRise', () => {
    const whole = freehandRun('c1', way, 0, 1_000, 1)
    expect(whole[0]).toEqual({ x: 0, y: 0, z: 0 })
    expect(whole[whole.length - 1]).toEqual({ x: 1_000, y: 0, z: 0 })
    const half = runRise / 2
    const nearStart = knot('c1', 0) + (knot('c1', 1) - knot('c1', 0)) * eased(half / runStep)
    expect(pointAt('c1', way, half).z).toBeCloseTo(nearStart * eased(0.5), 12)
    const nearEnd = knot('c1', 9) + (knot('c1', 10) - knot('c1', 9)) * eased(1 - half / runStep)
    expect(pointAt('c1', way, 1_000 - half).z).toBeCloseTo(nearEnd * eased(0.5), 12)
    expect(pointAt('c1', way, runRise).z).toBeCloseTo(knot('c1', 0) + (knot('c1', 1) - knot('c1', 0)) * eased(runRise / runStep), 12)
  })

  it('counts its knots along the way as seen from above and leaves every height as it was', () => {
    const slope: Vec3[] = [
      { x: 0, y: 0, z: 0 },
      { x: 300, y: 40, z: 400 },
    ]
    const length = Math.hypot(300, 40, 400)
    const atKnot = pointAt('c1', slope, length / 5)
    expect(atKnot.x).toBeCloseTo(60 - 0.8 * knot('c1', 1), 9)
    expect(atKnot.y).toBeCloseTo(8, 9)
    expect(atKnot.z).toBeCloseTo(80 + 0.6 * knot('c1', 1), 9)
    for (const point of freehandRun('c1', slope, 0, length, 1)) {
      const along = (point.x * 300 + point.z * 400) / 250_000
      expect(point.y).toBeCloseTo(along * 40, 9)
      expect(offWay(point, slope)).toBeLessThanOrEqual(runAmp + 1e-9)
    }
  })

  it('widens its step beyond 6,400 units of way, and past its last knot that push holds', () => {
    const long = levelWay(12_800)
    expect(pointAt('c1', long, 200).z).toBeCloseTo(knot('c1', 1), 12)
    expect(pointAt('c1', long, 63 * 200).z).toBeCloseTo(knot('c1', 63), 12)
    expect(pointAt('c1', long, 63 * 200 + 150).z).toBeCloseTo(knot('c1', 63), 12)
    expect(pointAt('c1', levelWay(6_400), 6_350).z).toBeCloseTo(knot('c1', 63), 12)
  })

  it('is the same line at every call and another line for another connector', () => {
    expect(freehandRun('c1', way, 0, 1_000, 1)).toEqual(freehandRun('c1', way, 0, 1_000, 1))
    expect(freehandRun('c1', way, 0, 1_000, 2)).not.toEqual(freehandRun('c1', way, 0, 1_000, 1))
    expect(freehandRun('c2', way, 0, 1_000, 1)).not.toEqual(freehandRun('c1', way, 0, 1_000, 1))
  })
})

describe('the second pass of a line by hand', () => {
  const ways: [string, (length: number) => Vec3[]][] = [
    ['level', levelWay],
    ['upright', (length) => [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: length }]],
    ['with a corner', (length) => [{ x: 0, y: 0, z: 0 }, { x: length / 2, y: 0, z: 0 }, { x: length / 2, y: 0, z: length / 2 }]],
  ]

  /** The most that the two passes of a way stand apart, point by point, over 300 seeds. */
  function mostApart(way: readonly Vec3[], length: number): number {
    let most = 0
    for (let seed = 0; seed < 300; seed++) {
      const [first, second] = [freehandRun(`c${seed}`, way, 0, length, 1), freehandRun(`c${seed}`, way, 0, length, 2)]
      expect(second).toHaveLength(first.length)
      first.forEach((point, at) => (most = Math.max(most, Math.hypot(second[at].x - point.x, second[at].y - point.y, second[at].z - point.z))))
    }
    return most
  }

  it.each([
    [40, 0.6],
    [60, 0.9],
    [120, 1.5],
    [400, 1.5],
    [2_000, 1.5],
  ])('stands off the first, on a way of %i, by %f at the most and nearly by that: level, upright and with a corner, over 300 seeds', (length, bound) => {
    expect(runAmp * runApart * Math.min(1, length / runStep)).toBeCloseTo(bound, 12)
    for (const [name, wayOf] of ways) {
      const most = mostApart(wayOf(length), length)
      expect(most, name).toBeLessThanOrEqual(bound + 1e-9)
      expect(most, name).toBeGreaterThan(bound * 0.8)
    }
  })

  it('crosses the first on three ways of 400 in four: one line gone over, not two lines side by side', () => {
    const way = levelWay(400)
    let crossed = 0
    for (let seed = 0; seed < 300; seed++) {
      const [first, second] = [freehandRun(`c${seed}`, way, 0, 400, 1), freehandRun(`c${seed}`, way, 0, 400, 2)]
      const sides = new Set(first.map((point, at) => Math.sign(second[at].z - point.z)).filter((side) => side !== 0))
      if (sides.size === 2) crossed += 1
    }
    expect(crossed).toBeGreaterThan(225)
  })

  it('is laid to the other side of the first where its off would carry it further than runAmp from the route', () => {
    const way = levelWay(1_000)
    let turned = 0
    for (let seed = 0; seed < 300; seed++) {
      const [first, second] = [pointAt(`c${seed}`, way, 5 * runStep).z, pointAt(`c${seed}`, way, 5 * runStep, 2).z]
      const off = offOf(`c${seed}`, 5)
      expect(Math.abs(second)).toBeLessThanOrEqual(runAmp)
      if (Math.abs(first + off) <= runAmp) {
        expect(second - first).toBeCloseTo(off, 12)
      } else {
        expect(second - first).toBeCloseTo(-off, 12)
        turned += 1
      }
    }
    expect(turned).toBeGreaterThan(20)
  })
})

describe('the cut of a line by hand', () => {
  const way = levelWay(1_000)
  const whole = freehandRun('c1', way, 0, 1_000, 1)

  it('has no piece longer than runPiece', () => {
    expect(whole).toHaveLength(61)
    for (let i = 1; i < whole.length; i++) expect(whole[i].x - whole[i - 1].x).toBeLessThanOrEqual(runPiece + 1e-9)
  })

  it('stands on the way and not on where the line begins: a trimmed line has the points of the whole one, to the bit', () => {
    for (const [from, to] of [
      [37, 412],
      [0, 500],
      [499.5, 1_000],
      [120, 130],
    ]) {
      const trimmed = freehandRun('c1', way, from, to, 1)
      expect(trimmed[0].x).toBe(from)
      expect(trimmed[trimmed.length - 1].x).toBe(to)
      expect(trimmed.slice(1, -1)).toEqual(whole.filter((point) => point.x > from && point.x < to))
    }
  })

  it('gives a knot the same push whatever from and to are', () => {
    const asked = [
      freehandRun('c1', way, 300, 1_000, 1)[0],
      freehandRun('c1', way, 300, 301, 1)[0],
      freehandRun('c1', way, 0, 300, 1)[18],
      freehandRun('c1', way, 299, 300, 1)[1],
    ]
    for (const point of asked) expect(point).toEqual({ x: 300, y: 0, z: asked[0].z })
    expect(asked[0].z).toBeCloseTo(knot('c1', 3), 12)
  })

  const bent: Vec3[] = [
    { x: 0, y: 0, z: 0 },
    { x: 200, y: 0, z: 0 },
    { x: 200, y: 0, z: 200 },
  ]

  it('has every sample of the way between from and to, moved by the push at its station', () => {
    const corner = freehandRun('c1', bent, 0, 400, 1)[12]
    const push = knot('c1', 2)
    expect(corner.x).toBeCloseTo(200 - push * Math.SQRT1_2, 9)
    expect(corner.z).toBeCloseTo(push * Math.SQRT1_2, 9)
    expect(freehandRun('c1', bent, 200, 400, 1)[0]).toEqual(corner)
  })

  it('reads a station a hair off a sample as that sample: a painter may have measured the way by another sum', () => {
    const fromCorner = freehandRun('c1', bent, 200, 400, 1)
    const toCorner = freehandRun('c1', bent, 0, 200, 1)
    for (const hair of [-1e-11, 1e-11]) {
      expect(freehandRun('c1', bent, 200 + hair, 400, 1)).toEqual(fromCorner)
      expect(freehandRun('c1', bent, 0, 200 + hair, 1)).toEqual(toCorner)
    }
    expect(freehandRun('c1', bent, 200, 200 + 1e-11, 1)).toEqual([])
  })

  it('holds from and to inside the way, and draws nothing where to is not past from', () => {
    expect(freehandRun('c1', way, -50, 1e9, 1)).toEqual(whole)
    expect(freehandRun('c1', way, 400, 400, 1)).toEqual([])
    expect(freehandRun('c1', way, 600, 400, 1)).toEqual([])
    expect(freehandRun('c1', way, 2_000, 3_000, 1)).toEqual([])
  })

  it('reads a sample that stands twice as one', () => {
    const twice: Vec3[] = [way[0], { ...way[0] }, way[1], { ...way[1] }]
    expect(freehandRun('c1', twice, 0, 1_000, 1)).toEqual(whole)
  })

  it('has 384 pieces at the most beyond the samples of its way: six for each of its 64 knots', () => {
    expect(freehandRun('c1', levelWay(1_000_000), 0, 1_000_000, 1)).toHaveLength(385)
    expect(freehandRun('c1', levelWay(6_400), 0, 6_400, 1)).toHaveLength(385)
    expect(freehandRun('c1', levelWay(6_300), 0, 6_300, 1)).toHaveLength(379)
  })

  it('is cut into no more pieces than its drawing allows, and into as many as ever where that is no fewer', () => {
    const cut = (most?: number): number => freehandRun('c1', levelWay(6_000), 0, 6_000, 1, most).length - 1
    expect(cut()).toBe(360)
    expect([24, 100, 359, 360, 384, 1_000_000].map(cut)).toEqual([24, 100, 359, 360, 360, 360])
    // No number of pieces at all: the pen's own most.
    expect([0, -5, 0.5, Number.NaN, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY].map(cut)).toEqual([360, 360, 360, 360, 360, 360])
    expect(freehandRun('c1', levelWay(1_000_000), 0, 1_000_000, 2, 24)).toHaveLength(25)
  })

  it('keeps its knots and their pushes when it is cut into fewer pieces: a point that both lines have is the same point', () => {
    const [fine, coarse] = [freehandRun('c1', levelWay(6_000), 0, 6_000, 1), freehandRun('c1', levelWay(6_000), 0, 6_000, 1, 120)]
    expect(coarse).toHaveLength(121)
    // 120 pieces of 50 units and 360 of 100 / 6: every third point of the fine line is a point of the coarse one.
    const off = coarse.map((at, k) => Math.abs(at.x - fine[3 * k].x) + Math.abs(at.z - fine[3 * k].z))
    expect(Math.max(...off)).toBeLessThan(1e-6)
    expect(coarse.some((at) => Math.abs(at.z) > 0.5)).toBe(true)
  })
})

describe('how far a line by hand stands off its route', () => {
  it('is 3 at the most: a dot of a run, 18 wide, covers both passes of a line 6 wide or less', () => {
    expect(runAmp).toBe(3)
    expect(runAmp + 6 / 2).toBeLessThanOrEqual(18 / 2)
  })

  it('is never further than runAmp, for a way of 100,000 that is straight', () => {
    const way = levelWay(100_000)
    let most = 0
    for (let seed = 0; seed < 40; seed++) {
      for (const pass of [1, 2] as const) {
        for (const point of freehandRun(`c${seed}`, way, 0, 100_000, pass)) most = Math.max(most, Math.abs(point.z))
      }
    }
    expect(most).toBeLessThanOrEqual(runAmp)
    expect(most).toBeGreaterThan(runAmp * 0.9)
  })

  it('is never further than runAmp, for a way of 100,000 that turns 400 times', () => {
    const way = zigzag(100_000, 250)
    const total = 100_000
    for (let seed = 0; seed < 4; seed++) {
      for (const pass of [1, 2] as const) {
        const line = freehandRun(`z${seed}`, way, 0, total, pass)
        expect(line.length).toBeGreaterThan(400)
        const near = (point: Vec3): Vec3[] => way.filter((sample) => Math.abs(sample.x - point.x) <= 260 && Math.abs(sample.z - point.z) <= 260)
        for (const point of line) expect(offWay(point, near(point))).toBeLessThanOrEqual(runAmp + 1e-9)
      }
    }
  })
})

describe('a stretch of a way that stands on end', () => {
  const way: Vec3[] = [
    { x: 0, y: 0, z: 0 },
    { x: 250, y: 0, z: 0 },
    { x: 250, y: 120, z: 0 },
    { x: 500, y: 120, z: 0 },
  ]

  it('stays straight and keeps the push of its foot', () => {
    const riser = freehandRun('c1', way, 250, 370, 1)
    const foot = riser[0]
    expect(foot.x).toBe(250)
    expect(foot.z).toBeCloseTo(knot('c1', 2) + (knot('c1', 3) - knot('c1', 2)) * eased(0.5), 12)
    expect(foot.z).not.toBe(0)
    expect(riser).toHaveLength(9)
    riser.forEach((point, at) => {
      expect([point.x, point.z]).toEqual([foot.x, foot.z])
      expect(point.y).toBeCloseTo((at * 120) / 8, 9)
    })
  })

  it('does not move the knots: the way beyond it goes on from the station of its foot', () => {
    expect(pointAt('c1', way, 370 + 50).z).toBeCloseTo(knot('c1', 3), 12)
  })

  it('takes the push of the level stretch after it where none is before it', () => {
    const up: Vec3[] = [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 90, z: 0 },
      { x: 0, y: 90, z: 300 },
    ]
    const line = freehandRun('c1', up, 0, 390, 1)
    for (const point of line.slice(0, 7)) expect([point.x, point.z]).toEqual([0, 0])
    expect(line.some((point) => point.x !== 0)).toBe(true)
  })

  it('is the clean way, cut, where the whole way stands on end', () => {
    const line = freehandRun('c1', [way[1], way[2]], 0, 120, 2)
    expect(line).toHaveLength(9)
    for (const point of line) expect([point.x, point.z]).toEqual([250, 0])
  })
})

describe('a way that cannot be drawn by hand', () => {
  const way = levelWay(300)

  it('comes back clean and whole: a way of one point or of none', () => {
    const one: Vec3[] = [{ x: 4, y: 5, z: 6 }]
    const back = freehandRun('c1', one, 0, 10, 1)
    expect(back).toEqual(one)
    expect(back[0]).not.toBe(one[0])
    expect(freehandRun('c1', [], 0, 10, 1)).toEqual([])
  })

  it('comes back clean and whole: a station that is not finite', () => {
    for (const station of [Number.NaN, Infinity, -Infinity]) {
      expect(freehandRun('c1', way, station, 200, 1)).toEqual(way)
      expect(freehandRun('c1', way, 100, station, 2)).toEqual(way)
    }
  })

  it('comes back clean and whole: a number of the way that is not finite', () => {
    for (const bad of [Number.NaN, Infinity]) {
      const broken: Vec3[] = [way[0], { x: 150, y: bad, z: 0 }, way[1]]
      expect(freehandRun('c1', broken, 0, 300, 1)).toEqual(broken)
    }
  })
})

describe('a line by hand that lies still before an end', () => {
  const IDS = ['a', 'b', 'c', 'd', 'e', 'f']
  const WAY = levelWay(400)

  it('is the line that it was where no still end is said, and where both are nought', () => {
    for (const id of IDS) for (const pass of [1, 2] as const) expect(freehandRun(id, WAY, 0, 400, pass, undefined, [0, 0])).toEqual(freehandRun(id, WAY, 0, 400, pass))
  })

  it.each([
    ['its last sample', [0, 20], (x: number) => 400 - x],
    ['its first sample', [20, 0], (x: number) => x],
  ] as const)('has no push for 20 before %s, rises from there, and keeps every point further along', (_, still, fromEnd) => {
    let moved = 0
    for (const id of IDS) {
      for (const pass of [1, 2] as const) {
        const before = freehandRun(id, WAY, 0, 400, pass)
        const calm = freehandRun(id, WAY, 0, 400, pass, undefined, still)
        expect(calm.map((at) => at.x)).toEqual(before.map((at) => at.x))
        calm.forEach((at, i) => {
          if (fromEnd(at.x) <= 20) expect(Math.abs(at.z)).toBe(0)
          if (fromEnd(at.x) >= 20 + runRise) expect(at.z).toBe(before[i].z)
          expect(Math.abs(at.z)).toBeLessThanOrEqual(runAmp)
          if (at.z !== before[i].z) moved++
        })
      }
    }
    // The pen did push there before: the row holds something.
    expect(moved).toBeGreaterThan(IDS.length)
  })

  it('is the exact line where the two still ends meet', () => {
    for (const id of IDS) expect(freehandRun(id, WAY, 0, 400, 1, undefined, [250, 150]).every((at) => at.z === 0)).toBe(true)
  })

  it('counts the still end along a way that bends, as the way goes', () => {
    const bent: Vec3[] = [
      { x: 0, y: 0, z: 0 },
      { x: 300, y: 0, z: 0 },
      { x: 300, y: 0, z: 10 },
    ]
    const onTheWay = (at: Vec3): boolean => (at.z === 0 && at.x <= 300) || (at.x === 300 && at.z >= 0 && at.z <= 10)
    for (const id of IDS) {
      const calm = freehandRun(id, bent, 0, 310, 1, undefined, [0, 30])
      // Still from 280 along x on: 20 before the corner and the 10 after it.
      expect(calm.filter((at) => at.x >= 280).every(onTheWay)).toBe(true)
      expect(calm.some((at) => at.x < 280 && !onTheWay(at))).toBe(true)
    }
  })

  it.each([
    ['a length under nought', [-5, -5]],
    ['a length that is no number', [Number.NaN, Number.NaN]],
  ] as const)('reads %s as nought', (_, still) => {
    expect(freehandRun('a', WAY, 0, 400, 1, undefined, still)).toEqual(freehandRun('a', WAY, 0, 400, 1))
  })
})

describe('a strand by hand on the trunk of its cable', () => {
  const SEED = 'c-first'
  /** On a trunk the second pass stands a third as far off the first as beside it: half a unit at the most. */
  const NEAR = 1 / 3
  /** A level strand along x on the line z, with what its cable says of it. The trunk lies between x = 150 and x = 450. */
  function strand(id: string, fromX: number, toX: number, z: number): { id: string; way: Vec3[]; cable: { seed: string; lane: number; turned: boolean; from: number; to: number } } {
    const turned = toX < fromX
    const from = Math.abs((turned ? 450 : 150) - fromX)
    return { id, way: [{ x: fromX, y: 0, z }, { x: toX, y: 0, z }], cable: { seed: SEED, lane: z / 4, turned, from, to: from + 300 } }
  }
  const FIRST = strand('c-first', 0, 600, 0)
  const SECOND = strand('c-second', -50, 700, 4)
  const BACK = strand('c-back', 650, 0, 8)
  const STRANDS = [FIRST, SECOND, BACK]

  /** How far the line of a strand stands off its way at a place x, toward +z. */
  function offAt({ id, way, cable }: typeof FIRST, x: number, pass: 1 | 2 = 1): number {
    const station = Math.abs(x - way[0].x)
    return freehandRun(id, way, station, station + 1, pass, undefined, undefined, cable)[0].z - way[0].z
  }

  it('has the push of the knots of its cable, counted from where the trunk begins: the same for every strand at the same place', () => {
    for (const pass of [1, 2] as const) {
      expect(offAt(FIRST, 150, pass)).toBeCloseTo(knot(SEED, 0, pass, NEAR), 9)
      expect(offAt(FIRST, 250, pass)).toBeCloseTo(knot(SEED, 1, pass, NEAR), 9)
      expect(offAt(FIRST, 400, pass)).toBeCloseTo(knot(SEED, 2, pass, NEAR) + (knot(SEED, 3, pass, NEAR) - knot(SEED, 2, pass, NEAR)) * eased(0.5), 9)
      for (let x = 150; x <= 450; x += 12.5) expect(offAt(SECOND, x, pass)).toBeCloseTo(offAt(FIRST, x, pass), 9)
    }
    // The pen does push there: the row holds something.
    expect(Math.max(...[150, 250, 350, 450].map((x) => Math.abs(offAt(FIRST, x))))).toBeGreaterThan(0.3)
  })

  it('is pushed to the side of its neighbours where it runs against the trunk', () => {
    for (const pass of [1, 2] as const) for (let x = 150; x <= 450; x += 12.5) expect(offAt(BACK, x, pass)).toBeCloseTo(offAt(FIRST, x, pass), 9)
  })

  it('is the line of its connector alone, to the bit, up to 40 before the trunk and from 40 after it', () => {
    for (const { id, way, cable } of STRANDS) {
      const length = Math.abs(way[1].x - way[0].x)
      for (const pass of [1, 2] as const) {
        for (const [from, to] of [[0, cable.from - 40], [cable.to + 40, length]]) {
          expect(freehandRun(id, way, from, to, pass, undefined, undefined, cable)).toEqual(freehandRun(id, way, from, to, pass))
        }
      }
    }
    // And on the trunk it is another line than the connector's own.
    expect(offAt(SECOND, 300)).not.toBeCloseTo(freehandRun(SECOND.id, SECOND.way, 350, 351, 1)[0].z - 4, 3)
  })

  it('comes from its own push to that of its cable, and back, without a step and without a kink', () => {
    for (const strand of STRANDS) {
      for (const [from, to] of [[90, 170], [430, 510]]) {
        const offs: number[] = []
        for (let x = from; x <= to; x += 0.25) offs.push(offAt(strand, x))
        const steps = offs.slice(1).map((off, i) => off - offs[i])
        // The steepest that the ease of 40 can be between two pushes 6 apart, beside the ease between two knots.
        expect(Math.max(...steps.map(Math.abs))).toBeLessThan(0.08)
        expect(Math.max(...steps.slice(1).map((step, i) => Math.abs(step - steps[i])))).toBeLessThan(0.004)
      }
    }
  })

  it('has its second pass within half a unit of its first on the trunk', () => {
    const apart = (strand: typeof FIRST, x: number): number => Math.abs(offAt(strand, x, 2) - offAt(strand, x, 1))
    for (const strand of STRANDS) {
      const onTrunk = Array.from({ length: 121 }, (_, i) => apart(strand, 150 + i * 2.5))
      expect(Math.max(...onTrunk)).toBeLessThanOrEqual(0.5 + 1e-9)
      // One line gone over twice still: somewhere the two passes stand apart.
      expect(Math.max(...onTrunk)).toBeGreaterThan(0.05)
    }
  })

  it('never stands further off its way than runAmp', () => {
    for (const strand of STRANDS) for (const pass of [1, 2] as const) for (let x = 2.5; x < 600; x += 2.5) expect(Math.abs(offAt(strand, x, pass))).toBeLessThanOrEqual(runAmp)
  })

  it.each([
    ['has no length', { from: 200, to: 200 }],
    ['ends before it begins', { from: 300, to: 200 }],
    ['has a number that is not finite', { from: Number.NaN, to: 400 }],
    ['has no end', { from: 200, to: Number.POSITIVE_INFINITY }],
  ])('is the line of its connector alone where the trunk %s', (_, trunk) => {
    const whole = freehandRun(FIRST.id, FIRST.way, 0, 600, 1, undefined, undefined, { ...FIRST.cable, ...trunk })
    expect(whole).toEqual(freehandRun(FIRST.id, FIRST.way, 0, 600, 1))
  })
})
