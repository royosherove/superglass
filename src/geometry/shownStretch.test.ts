import { describe, expect, it } from 'vitest'
import type { Vec3 } from '../model/types'
import { measurePath, pointAtDistance } from './path'
import { ROUTE_METRICS } from './routing'
import { HALF_AT_FOOT, HALF_CLIMB, HALF_LEAST_LENGTH, HALF_MOST, shownStretch, strengthAt, strengthAtFoot } from './shownStretch'
import type { ShownStretch } from './shownStretch'

/** Layers 240 apart; a connector meets a shape 12 above its sheet. */
const SPREAD = 240
const LEAD = ROUTE_METRICS.stub
const IN_3D = { flat: false, spread: SPREAD, sheet: 0 }
const FLAT = { ...IN_3D, flat: true }

const at = (x: number, y: number): Vec3 => ({ x, y, z: 0 })

/** Level for `run` units from a shape on the sheet at 0, then straight up or down by `rise`, then level again. */
function risered(run: number, rise: number) {
  return measurePath([at(0, 12), at(run, 12), at(run, 12 + rise), at(run + 100, 12 + rise)])
}

/** A straight route: 400 units long, climbing 240 evenly. */
function straight() {
  return measurePath([at(0, 12), at(320, 252)])
}

/** One shape over the other: from the top of a shape 28 tall to the underside of the one above it. */
function stacked() {
  return measurePath([at(0, 28), at(0, 240)])
}

/** A curved route: level where it leaves and arrives, a smooth climb between. */
function curved(length: number, rise: number) {
  const samples: Vec3[] = []
  for (let x = 0; x <= length; x += 5) {
    const t = x / length
    samples.push(at(x, 12 + rise * t * t * (3 - 2 * t)))
  }
  return measurePath(samples)
}

/** The four places, each to nine decimals: they are sums and shares of the path's own measures. */
function expectStretch(stretch: ShownStretch | null, places: ShownStretch): void {
  expect(stretch).not.toBeNull()
  for (const place of ['full', 'foot', 'gone', 'mark'] as const) expect(stretch![place], place).toBeCloseTo(places[place], 9)
}

describe('how far a connector is drawn from its shown end, in 3D', () => {
  it('a route that runs level and then climbs: full for the lead, a foot where it leaves its sheet, gone three quarters of the way up', () => {
    expectStretch(shownStretch(risered(100, 240), 'source', IN_3D), { full: LEAD, foot: 101, gone: 100 + HALF_CLIMB * SPREAD, mark: (101 + 280) / 2 })
  })

  it('a route that sinks: the same, downward', () => {
    expectStretch(shownStretch(risered(100, -240), 'source', IN_3D), { full: LEAD, foot: 101, gone: 280, mark: 190.5 })
  })

  it('across three layers it climbs no further than three quarters of ONE spread', () => {
    expect(shownStretch(risered(100, 3 * SPREAD), 'source', IN_3D)?.gone).toBeCloseTo(100 + HALF_CLIMB * SPREAD, 9)
  })

  it('a rise of less than a spread: three quarters of the rise', () => {
    expect(shownStretch(risered(100, 100), 'source', IN_3D)?.gone).toBeCloseTo(100 + HALF_CLIMB * 100, 9)
  })

  it('counts from the end that is shown: the target as well as the source', () => {
    // The very same path, seen from its far end: a shape on the sheet at 240 whose connector comes up from below.
    expectStretch(shownStretch(risered(100, 240), 'target', { ...IN_3D, sheet: 240 }), { full: LEAD, foot: 101, gone: 280, mark: 190.5 })
  })

  it('a straight route climbs from its first unit: one even fall, gone where it has climbed three quarters', () => {
    expectStretch(shownStretch(straight(), 'source', IN_3D), { full: LEAD, foot: 300, gone: 300, mark: (LEAD + 300) / 2 })
  })

  it('a curved route: the same, by the height it has reached', () => {
    const path = curved(600, 240)
    const stretch = shownStretch(path, 'source', IN_3D)!
    expect(stretch.foot).toBe(stretch.gone)
    expect(pointAtDistance(path, stretch.gone).y - 12).toBeCloseTo(HALF_CLIMB * SPREAD, 6)
    expect(stretch.full).toBe(LEAD)
  })

  it('one shape over the other: up the upright line', () => {
    expectStretch(shownStretch(stacked(), 'source', IN_3D), { full: LEAD, foot: 159, gone: 159, mark: (LEAD + 159) / 2 })
  })

  it('a riser nearer than the lead: no foot of its own, an even fall up the riser', () => {
    expectStretch(shownStretch(risered(20, 240), 'source', IN_3D), { full: LEAD, foot: 200, gone: 200, mark: (LEAD + 200) / 2 })
  })

  it('a shape that stands off its sheet: gone 12 short of the next sheet’s level', () => {
    const path = measurePath([at(0, 100), at(100, 100), at(100, 500), at(200, 500)])
    const stretch = shownStretch(path, 'source', IN_3D)!
    expect(pointAtDistance(path, stretch.gone).y).toBeCloseTo(SPREAD - 12, 9)
  })

  it('a lead of a third of the stretch where the stretch is short', () => {
    expectStretch(shownStretch(risered(20, 40), 'source', IN_3D), { full: 50 / 3, foot: 21, gone: 50, mark: (21 + 50) / 2 })
  })
})

describe('how far a connector is drawn from its shown end, in the flat view', () => {
  it('is gone where the route leaves its level: seen from above nothing beyond has a length', () => {
    expectStretch(shownStretch(risered(100, 240), 'source', FLAT), { full: LEAD, foot: 101, gone: 101, mark: 101 })
  })

  it('a head in flight stands at the end of the line: two lines that reach one riser from either side point down what they share, never at each other', () => {
    // Toward each other along x, then together along z to the riser that sinks to the layer that is not shown.
    const toRiser = (x: number) => measurePath([{ x, y: 12, z: 0 }, { x: 0, y: 12, z: 0 }, { x: 0, y: 12, z: 40 }, { x: 0, y: -228, z: 40 }])
    for (const path of [toRiser(-100), toRiser(100)]) {
      const stretch = shownStretch(path, 'source', FLAT)!
      expect(stretch.mark).toBe(stretch.gone)
      const head = pointAtDistance(path, stretch.mark)
      expect(head.x).toBeCloseTo(0, 9)
      expect(head.z).toBeCloseTo(40, 9)
    }
  })

  it('never runs further than 240 units', () => {
    expectStretch(shownStretch(risered(600, 240), 'source', FLAT), { full: LEAD, foot: HALF_MOST, gone: HALF_MOST, mark: HALF_MOST })
  })

  it('a straight route: half its length', () => {
    expect(shownStretch(straight(), 'source', FLAT)?.gone).toBeCloseTo(200, 9)
  })

  it('a curved route: half its length, and never more than 240', () => {
    const path = curved(300, 240)
    expect(shownStretch(path, 'source', FLAT)?.gone).toBeCloseTo(path.length / 2, 9)
    expect(shownStretch(curved(900, 240), 'target', FLAT)?.gone).toBe(HALF_MOST)
  })

  it('a riser nearer than the lead: gone at the riser, full for a third of the way', () => {
    expectStretch(shownStretch(risered(20, 240), 'source', FLAT), { full: 7, foot: 21, gone: 21, mark: 21 })
  })

  it('one shape over the other: nothing, from above it has no length', () => {
    expect(shownStretch(stacked(), 'source', FLAT)).toBeNull()
  })
})

describe('a route with nothing to climb (a spread of 0), in both views', () => {
  it('is gone at half its length, a head in flight at its end', () => {
    const level = measurePath([at(0, 12), at(300, 12)])
    for (const view of [IN_3D, FLAT]) {
      expectStretch(shownStretch(level, 'source', { ...view, spread: 0 }), { full: LEAD, foot: 150, gone: 150, mark: 150 })
    }
  })

  it('and never further than 240 units', () => {
    const long = measurePath([at(0, 12), at(1000, 12)])
    for (const view of [IN_3D, FLAT]) expect(shownStretch(long, 'target', { ...view, spread: 0 })?.gone).toBe(HALF_MOST)
  })
})

describe('a stretch that would be shorter than 12 units', () => {
  it('is not drawn at all', () => {
    expect(shownStretch(risered(HALF_LEAST_LENGTH - 2, 240), 'source', FLAT)).toBeNull()
    expect(shownStretch(measurePath([at(0, 12), at(20, 12)]), 'source', IN_3D)).toBeNull()
    expect(shownStretch(risered(HALF_LEAST_LENGTH + 2, 240), 'source', FLAT)).not.toBeNull()
  })
})

describe('how strong the line is along its stretch', () => {
  const stretch = { full: 28, foot: 128, gone: 308, mark: 218 }

  it('is whole for its lead', () => {
    expect(strengthAt(stretch, 0)).toBe(1)
    expect(strengthAt(stretch, 28)).toBe(1)
  })

  it('is at 0.45 of itself where it leaves its sheet: the figure the pictures settled', () => {
    expect(HALF_AT_FOOT).toBe(0.45)
  })

  it('falls evenly to its strength at the foot', () => {
    expect(strengthAt(stretch, 78)).toBeCloseTo((1 + HALF_AT_FOOT) / 2, 12)
    expect(strengthAt(stretch, 128)).toBeCloseTo(HALF_AT_FOOT, 12)
    expect(strengthAtFoot(stretch)).toBe(HALF_AT_FOOT)
  })

  it('and from there evenly to nothing', () => {
    expect(strengthAt(stretch, 218)).toBeCloseTo(HALF_AT_FOOT / 2, 12)
    expect(strengthAt(stretch, 308)).toBe(0)
    expect(strengthAt(stretch, 1000)).toBe(0)
  })

  it('is one even fall from the lead to nothing where the line never runs level on its sheet', () => {
    const even = { full: 28, foot: 228, gone: 228, mark: 128 }
    expect(strengthAtFoot(even)).toBe(0)
    expect(strengthAt(even, 128)).toBeCloseTo(0.5, 12)
    expect(strengthAt(even, 227)).toBeCloseTo(0.005, 12)
    expect(strengthAt(even, 228)).toBe(0)
  })
})
