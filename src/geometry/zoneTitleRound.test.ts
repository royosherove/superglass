import { describe, expect, it } from 'vitest'
import { radiusDrawn } from '../model/radiusWord'
import { cornerArcAt, roundForTitle, zoneTitle } from './zoneTitle'
import type { TitledZone, ZoneTitle } from './zoneTitle'

/** A zone as a drawing says it: its sides, the radius that its style says and the size of its title's letters. */
interface SaidZone {
  width: number
  depth: number
  says: number
  fontSize: number
}

/** The zone as its title is asked: with the radius that it draws, at most half its short side. */
const asked = ({ width, depth, says, fontSize }: SaidZone): TitledZone => ({ width, fontSize, radius: radiusDrawn('zone', { width, depth }, { radius: says }) })

/** How far outside the arc of a north corner a point lies, `in` from the side of that corner and `under` the north edge: nothing or less where it is inside. */
function outsideArc(radius: number, into: number, under: number): number {
  if (into >= radius || under >= radius) return 0
  return Math.hypot(radius - into, radius - under) - radius
}

/** Whole numbers from a seed, the same at every run. */
function numbersFrom(seed: number): () => number {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

const finite = (title: ZoneTitle): boolean => Object.values(title).every(Number.isFinite)

describe('how far in the arc of a round corner lies under the north edge', () => {
  it('lies a radius in at the edge itself and nothing in from a depth of the radius on', () => {
    expect(cornerArcAt(60, 0)).toBe(60)
    expect(cornerArcAt(60, 60)).toBe(0)
    expect(cornerArcAt(60, 400)).toBe(0)
  })

  it('lies 24 in at a depth of 12 for a radius of 60, and 131.8 for a radius of 200', () => {
    expect(cornerArcAt(60, 12)).toBeCloseTo(24, 9)
    expect(cornerArcAt(200, 12)).toBeCloseTo(131.8, 1)
  })

  it.each([undefined, 0, -3, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])('answers nothing for the radius %s, which is no length', (radius) => {
    expect(cornerArcAt(radius, 5)).toBe(0)
  })

  it('answers a finite length for a depth that is none', () => {
    for (const depth of [-4, Number.NaN, Number.POSITIVE_INFINITY]) expect(Number.isFinite(cornerArcAt(60, depth))).toBe(true)
  })
})

describe('where the title of a zone with round corners lies', () => {
  it('lies where the title of a zone with no radius lies while the zone says none', () => {
    const plain = { west: 12, sign: 12, north: 12, east: 12, width: 276 }
    expect(zoneTitle({ width: 300, fontSize: 15, radius: undefined })).toEqual(plain)
    expect(zoneTitle({ width: 300, fontSize: 15, radius: 0 })).toEqual(plain)
    expect(zoneTitle({ width: 300, fontSize: 15, radius: Number.NaN }, 24)).toEqual(zoneTitle({ width: 300, fontSize: 15 }, 24))
  })

  it('begins 36 in at a radius of 60 and 143.8 in at a radius of 200, and ends as far before the east edge', () => {
    const [sixty, twoHundred] = [zoneTitle({ width: 600, fontSize: 14, radius: 60 }), zoneTitle({ width: 600, fontSize: 14, radius: 200 })]
    expect(sixty.west).toBeCloseTo(36, 9)
    expect(sixty.east).toBeCloseTo(36, 9)
    expect(sixty.width).toBeCloseTo(600 - 72, 9)
    expect(twoHundred.west).toBeCloseTo(143.8, 1)
    expect(twoHundred.east).toBe(twoHundred.west)
    expect(twoHundred.width).toBeCloseTo(600 - 2 * twoHundred.west, 9)
    expect([sixty.north, twoHundred.north]).toEqual([12, 12])
  })

  it('takes a little for a radius just over the corner that a zone has by itself', () => {
    expect([roundForTitle(14), roundForTitle(13), roundForTitle(Number.NaN), roundForTitle(14.5)]).toEqual([undefined, undefined, undefined, 14.5])
    const west = zoneTitle({ width: 300, fontSize: 15, radius: 14.5 }).west
    expect(west).toBeGreaterThan(12)
    expect(west).toBeLessThan(12.5)
  })

  it.each([14, 13, 12, 11.5, 3, 0.1])('takes nothing for a radius of %s: the title lies inside the corner that a zone has by itself', (radius) => {
    expect(zoneTitle({ width: 300, fontSize: 15, radius })).toEqual(zoneTitle({ width: 300, fontSize: 15 }))
  })

  it('seats a sign at the arc and the title a side and a gap further', () => {
    const [plain, signed] = [zoneTitle({ width: 600, fontSize: 14, radius: 60 }), zoneTitle({ width: 600, fontSize: 14, radius: 60 }, 27)]
    expect(signed.sign).toBe(plain.west)
    expect(signed.west - signed.sign).toBe(27 + 6)
    expect(plain.width - signed.width).toBeCloseTo(27 + 6, 9)
    expect(signed.east).toBe(plain.east)
  })

  it('keeps the first letter and the east end of the first row inside the arcs of 600 zones of every size, radius and sign', () => {
    const next = numbersFrom(20261224)
    let round = 0
    for (let nth = 0; nth < 600; nth += 1) {
      const sides = [60, 400, 2_000, 100_000, 600]
      const width = 1 + next() * sides[nth % sides.length]
      const depth = 1 + next() * sides[(nth + 2) % sides.length]
      // Up to half the short side, and for every third zone past it.
      const says = (Math.min(width, depth) / 2) * next() * (nth % 3 === 0 ? 4 : 1)
      const zone = asked({ width, depth, says, fontSize: 8 + next() * 40 })
      const sign = nth % 4 === 0 ? next() * 60 : 0
      const title = zoneTitle(zone, sign)
      const radius = zone.radius ?? 0
      if (radius > title.north) round += 1
      expect(finite(title), `zone ${nth}`).toBe(true)
      expect(title.width, `zone ${nth}`).toBeGreaterThanOrEqual(zone.fontSize)
      expect(outsideArc(radius, title.sign, title.north), `the sign of zone ${nth}`).toBeLessThanOrEqual(1e-6)
      expect(outsideArc(radius, title.west, title.north), `the first letter of zone ${nth}`).toBeLessThanOrEqual(1e-6)
      expect(outsideArc(radius, title.east, title.north), `the east end of zone ${nth}`).toBeLessThanOrEqual(1e-6)
    }
    expect(round).toBeGreaterThan(300)
  })

  it.each<[string, SaidZone, number]>([
    ['a zone 1 by 1 that says 50,000', { width: 1, depth: 1, says: 50_000, fontSize: 14 }, 0],
    ['a zone 100,000 wide and deep at half its side', { width: 100_000, depth: 100_000, says: 50_000, fontSize: 14 }, 0],
    ['a square zone at half its side', { width: 400, depth: 400, says: 200, fontSize: 14 }, 0],
    ['a zone narrower than twice what the arc takes', { width: 40, depth: 900, says: 20, fontSize: 14 }, 0],
    ['a zone narrower than its sign and the arcs', { width: 120, depth: 120, says: 60, fontSize: 30 }, 68],
    ['a radius of the least number', { width: 300, depth: 200, says: 5e-324, fontSize: 14 }, 0],
  ])('answers finite numbers and a room of one letter at the least for %s', (_name, zone, sign) => {
    const title = zoneTitle(asked(zone), sign)
    expect(finite(title)).toBe(true)
    expect(title.width).toBeGreaterThanOrEqual(zone.fontSize)
    expect(title.north).toBe(12)
    expect(title.west).toBeGreaterThanOrEqual(12)
  })
})
