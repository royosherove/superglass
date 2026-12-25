import { describe, expect, it } from 'vitest'
import { radiusDrawn } from '../model/radiusWord'
import { cornerArcAt, roundForTitle, zoneSignSide, zoneTitle } from './zoneTitle'
import type { TitledZone } from './zoneTitle'

/*
 * In a zone too narrow for its sign, one letter of its title and the arcs of both north corners the arc gives
 * way: the sign and the first letter begin inside the edges of the zone wherever they do in the same zone with
 * no radius. Where the three stand between the arcs the title lies past the whole arc (zoneTitleRound.test.ts).
 */

const WIDTHS = [24, 40, 60, 80, 100, 120, 150, 200, 300, 400] as const
/** What the style of a zone says: no radius, a radius, or half the width of the zone. */
const RADII = [undefined, 14, 30, 60, 200, 'half'] as const
const LETTERS = [10, 14, 23, 200] as const
/** How high a line of a title is, in letters: a sign is as high as a line and a half. */
const LINE = 1.2
const { north: INSET } = zoneTitle({ width: 0, fontSize: 0 })
const GAP = zoneTitle({ width: 0, fontSize: 0 }, 1).west - INSET - 1

/** A zone of the table as its title is asked, the same zone with no radius, and the side of the sign before its title: 0 for none. */
interface Narrow {
  zone: TitledZone
  plain: TitledZone
  sign: number
}

const TABLE: Narrow[] = WIDTHS.flatMap((width) =>
  RADII.flatMap((says) =>
    LETTERS.flatMap((fontSize) =>
      [0, zoneSignSide(fontSize * LINE)].map((sign) => {
        // Twice as deep as wide: the corner that the zone draws is half its width at the most.
        const radius = radiusDrawn('zone', { width, depth: 2 * width }, { radius: says === 'half' ? width / 2 : says })
        return { zone: { width, fontSize, radius }, plain: { width, fontSize }, sign }
      }),
    ),
  ),
)

/** True where the sign and the first letter of the title lie between the west and the east edge of the zone. */
function inside(zone: TitledZone, sign: number): boolean {
  const title = zoneTitle(zone, sign)
  return title.sign >= 0 && title.west + zone.fontSize <= zone.width
}

/** How far in the sign or the title begins where it lies past the whole arc of the corner. */
const pastWholeArc = (zone: TitledZone): number => INSET + cornerArcAt(roundForTitle(zone.radius), INSET)

/** True where the sign, its gap and one letter of the title stand between the arcs of both north corners. */
function roomBetweenArcs(zone: TitledZone, sign: number): boolean {
  const edge = pastWholeArc(zone)
  return edge + (sign > 0 ? sign + GAP : 0) + zone.fontSize <= zone.width - edge
}

const said = ({ zone, sign }: Narrow): string => `a zone ${zone.width} wide at ${zone.radius ?? 'no radius'} with letters of ${zone.fontSize} and a sign of ${sign}`

describe('the title of a narrow zone with round corners', () => {
  it('holds the sign and the first letter inside the edges of every zone of the table that holds them inside with no radius', () => {
    const held = TABLE.filter(({ plain, sign }) => inside(plain, sign))
    expect(held.length).toBeGreaterThan(200)
    expect(held.filter(({ zone, sign }) => !inside(zone, sign)).map(said)).toEqual([])
  })

  it('lays a zone that is too narrow with no radius exactly as the zone with no radius, and begins no sign and no title west of where that zone begins it', () => {
    for (const one of TABLE) {
      const [round, plain] = [zoneTitle(one.zone, one.sign), zoneTitle(one.plain, one.sign)]
      expect(round.sign, said(one)).toBeGreaterThanOrEqual(plain.sign)
      expect(round.west, said(one)).toBeGreaterThanOrEqual(plain.west)
      if (!inside(one.plain, one.sign)) expect(round, said(one)).toEqual(plain)
    }
  })

  it('keeps the gap of a zone with no radius between the sign and the title in every zone of the table', () => {
    for (const one of TABLE) {
      const [round, plain] = [zoneTitle(one.zone, one.sign), zoneTitle(one.plain, one.sign)]
      expect(round.west - round.sign, said(one)).toBeCloseTo(plain.west - plain.sign, 9)
      expect(round.east, said(one)).toBe(round.sign)
    }
  })

  it('lies past the whole arc wherever the sign, its gap and one letter stand between both arcs, and gives way in 90 zones of the table', () => {
    const gaveWay = TABLE.filter(({ zone, sign }) => zoneTitle(zone, sign).sign !== pastWholeArc(zone))
    expect(gaveWay.filter(({ zone, sign }) => roomBetweenArcs(zone, sign)).map(said)).toEqual([])
    expect(gaveWay).toHaveLength(90)
  })

  it('gives way no further than the first letter asks: it ends at the east edge wherever the arc gave way and the zone with no radius has room to spare', () => {
    for (const one of TABLE) {
      const round = zoneTitle(one.zone, one.sign)
      if (round.sign === pastWholeArc(one.zone) || round.sign === INSET) continue
      expect(round.west + one.zone.fontSize, said(one)).toBeCloseTo(one.zone.width, 9)
    }
  })

  it('lays a zone 400 wide at a radius of 200 with letters of 200 and a sign of 360 as the zone with no radius: its title begins 378 in', () => {
    expect(zoneTitle({ width: 400, fontSize: 200, radius: 200 }, 360)).toEqual(zoneTitle({ width: 400, fontSize: 200 }, 360))
    expect(zoneTitle({ width: 400, fontSize: 200, radius: 200 }, 360).west).toBe(378)
  })

  it('ends the first letter of a zone 60 wide at a radius of 30 with letters of 15 and a sign of 27 at the east edge, as with no radius', () => {
    const title = zoneTitle({ width: 60, fontSize: 15, radius: 30 }, 27)
    expect(title.west + 15).toBe(60)
    expect(title.sign).toBe(INSET)
  })

  it('answers the edge of a zone whose width is no number as past the whole arc', () => {
    for (const width of [Number.NaN, Number.POSITIVE_INFINITY]) expect(zoneTitle({ width, fontSize: 14, radius: 60 }, 27).sign).toBe(pastWholeArc({ width, fontSize: 14, radius: 60 }))
    expect(zoneTitle({ width: Number.NEGATIVE_INFINITY, fontSize: 14, radius: 60 }, 27).sign).toBe(INSET)
    expect(zoneTitle({ width: -40, fontSize: 14, radius: 60 }, 27).sign).toBe(INSET)
  })
})
