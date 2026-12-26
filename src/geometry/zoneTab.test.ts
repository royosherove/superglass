import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../model/types'
import type { ZoneFrame } from '../model/zoneWords'
import { cornerRadius } from './outline'
import { ZONE_TAB, zoneTab } from './zoneTab'
import type { TabbedZone, ZoneTab } from './zoneTab'
import { zoneTitle } from './zoneTitle'
import { NO_ZONE_WALLS, ZONE_WALLS_USUAL, zoneFrameDrawn, zoneWallOrders } from './zoneWall'

/** A zone of 440 by 300 with the letters and the line of its kind, level, with brackets unless `words` say otherwise. */
const yard = (words: Partial<TabbedZone> = {}): TabbedZone => ({
  size: { width: 440, depth: 300, height: 4 },
  rotation: 0,
  fontSize: 15,
  signWidth: 0,
  radius: undefined,
  cut: false,
  lineWidth: 2,
  walls: ZONE_WALLS_USUAL,
  frame: 'brackets',
  ...words,
})

/** Blocks of words as a drawer may measure them: two letters, two words, three lines. */
const LETTERS = { width: 21, height: 18 }
const WORDS = { width: 118, height: 18 }
const LINES = { width: 160, height: 54 }

describe('the plate under the title of a zone', () => {
  it('goes 12 past the widest line and 6 under the last, its free corner round by 6, and is drawn after every wall and before every line', () => {
    expect([ZONE_TAB.past, ZONE_TAB.under, ZONE_TAB.round]).toEqual([12, 6, 6])
    for (const rank of [0, 1, 7, 49, 500]) {
      expect(ZONE_TAB.order, String(rank)).toBeGreaterThan(zoneWallOrders(rank).wall)
      expect(ZONE_TAB.order, String(rank)).toBeLessThan(zoneWallOrders(rank).line)
    }
  })

  it.each([
    ['two letters', LETTERS],
    ['two words', WORDS],
    ['three lines', LINES],
  ])('lies round a title of %s where the rule of the title has it: the title is not moved', (_what, block) => {
    const title = zoneTitle({ width: 440, fontSize: 15 })
    expect(zoneTab(yard(), block)).toEqual({
      west: 6,
      north: 6,
      east: title.west + block.width + 12,
      south: title.north + block.height + 6,
      corners: { northWest: 8, northEast: 0, southEast: 6, southWest: 0 },
    })
  })

  const FRAMES: [what: string, frame: ZoneFrame | undefined, walls: number, lineWidth: number, inset: number][] = [
    ['a wall', undefined, ZONE_WALLS_USUAL, 2, 16],
    ['dashes', 'dashed', ZONE_WALLS_USUAL, 2, 6],
    ['dots', 'dotted', ZONE_WALLS_USUAL, 2, 6],
    ['brackets', 'brackets', ZONE_WALLS_USUAL, 2, 6],
    ['a wall of half the size', undefined, 0.5, 2, 8],
    ['a line, with walls not shown', undefined, NO_ZONE_WALLS, 2, 2],
    ['brackets as wide as the line, with walls not shown', 'brackets', NO_ZONE_WALLS, 3, 3],
    ['no frame at all', 'dashed', NO_ZONE_WALLS, 0, 0],
  ]

  it.each(FRAMES)('begins west and north where the floor is free of %s, never on the frame, and its corner there goes round with the floor', (_what, frame, walls, lineWidth, inset) => {
    const zone = yard({ frame, walls, lineWidth })
    expect(zoneFrameDrawn(zone.size, lineWidth, walls, frame).inset).toBe(inset)
    const tab = zoneTab(zone, WORDS)!
    expect([tab.west, tab.north]).toEqual([inset, inset])
    expect(tab.corners.northWest).toBe(Math.max(0, 14 - inset))
    // East and south it is laid by the title alone, whatever the frame.
    expect([tab.east, tab.south]).toEqual([12 + 118 + 12, 12 + 18 + 6])
  })

  it('holds a sign before the title: it goes on past the title that the sign moved east, and under a sign taller than one row', () => {
    const title = zoneTitle({ width: 440, fontSize: 15 }, 27)
    const tab = zoneTab(yard({ signWidth: 27 }), WORDS)!
    expect(title.west).toBeGreaterThan(12 + 27)
    expect(tab.east).toBe(title.west + 118 + 12)
    expect(tab.south).toBe(12 + 27 + 6)
    // Under three lines the sign is the shorter of the two.
    expect(zoneTab(yard({ signWidth: 27 }), LINES)!.south).toBe(12 + 54 + 6)
  })

  it('never passes the floor: under a title as wide as its zone it is a band across the top, round at both corners of the floor', () => {
    const tab = zoneTab(yard(), { width: 416, height: 18 })!
    expect(tab.east).toBe(440 - 6)
    expect(tab.corners).toEqual({ northWest: 8, northEast: 8, southEast: 0, southWest: 0 })
    // And under a title taller than its zone it ends at the south edge of the floor.
    const tall = zoneTab(yard(), { width: 118, height: 400 })!
    expect(tall.south).toBe(300 - 6)
    expect(tall.corners).toEqual({ northWest: 8, northEast: 0, southEast: 0, southWest: 8 })
  })

  it.each([0, 90, 180, 270, -90, 360, 1080, Number.NaN])('a zone turned by %s degrees has it: level, or turned by quarter turns', (rotation) => {
    expect(zoneTab(yard({ rotation }), WORDS)).toEqual(zoneTab(yard(), WORDS))
  })

  it.each([45, 30, -12, 89.5, 90.01, 0.5])('a zone turned by %s degrees has none: its title is as it is today', (rotation) => {
    expect(zoneTab(yard({ rotation }), WORDS)).toBeNull()
  })

  it('goes round with a corner radius that it clears, by its four sides alone, and has none where the corners are cut', () => {
    const round = zoneTab(yard({ radius: 24 }), WORDS)!
    expect(round.corners.northWest).toBe(24 - 6)
    expect(round.west).toBe(6)
    expect(round.cut).toBeUndefined()
    expect(zoneTab(yard({ cut: true }), WORDS)).toBeNull()
    expect(zoneTab(yard({ cut: true, radius: 24 }), WORDS)).toBeNull()
    expect(zoneTab(yard({ cut: true, radius: 150 }), WORDS)).toBeNull()
  })

  it('has none under a title of no size', () => {
    for (const block of [{ width: 0, height: 18 }, { width: 118, height: 0 }, { width: Number.NaN, height: 18 }]) expect(zoneTab(yard(), block)).toBeNull()
  })

  it('on the least zone it is a chip in the corner, inside the floor', () => {
    const tab = zoneTab(yard({ size: { width: 120, depth: 80, height: 4 } }), LETTERS)!
    expect(tab).toMatchObject({ west: 6, north: 6, east: 45, south: 36 })
    expect(tab.east).toBeLessThan(120 - 6)
    expect(tab.south).toBeLessThan(80 - 6)
  })

  /** How far a point lies outside the floor of a zone inside its frame: nothing for a point on the floor. */
  const pastFloor = (zone: TabbedZone, p: Vec2): number => {
    const free = zoneFrameDrawn(zone.size, zone.lineWidth, zone.walls, zone.frame).inset
    const round = Math.max(0, cornerRadius('zone', zone.size.width, zone.size.depth, zone.radius) - free)
    const beside = (at: number, long: number): number => Math.max(free + round - at, at - (long - free - round), 0)
    return Math.max(0, Math.hypot(beside(p.x, zone.size.width), beside(p.z, zone.size.depth)) - round)
  }
  /** Twice the area that an outline goes round, above 0 where it runs clockwise as seen from above, and its least turn: under 0 where it bends back. */
  const walked = (outline: readonly Vec2[]) => {
    const turns = outline.map((p, at) => {
      const [q, r] = [outline[(at + 1) % outline.length], outline[(at + 2) % outline.length]]
      return (q.x - p.x) * (r.z - q.z) - (q.z - p.z) * (r.x - q.x)
    })
    const area = outline.reduce((sum, p, at) => sum + p.x * outline[(at + 1) % outline.length].z - outline[(at + 1) % outline.length].x * p.z, 0)
    return { area, leastTurn: Math.min(...turns) }
  }
  /** What every cut plate holds: its outline lies within its four sides and on the floor, runs clockwise and bends one way. */
  const holdsOnFloor = (zone: TabbedZone, tab: ZoneTab, what: string): void => {
    const cut = tab.cut as Vec2[]
    expect(cut.length, what).toBeGreaterThanOrEqual(3)
    for (const p of cut) {
      expect(pastFloor(zone, p), what).toBeLessThan(1e-6)
      expect([p.x >= tab.west - 1e-6, p.x <= tab.east + 1e-6, p.z >= tab.north - 1e-6, p.z <= tab.south + 1e-6], what).toEqual([true, true, true, true])
    }
    expect(walked(cut).area, what).toBeGreaterThan(0)
    expect(walked(cut).leastTurn, what).toBeGreaterThan(-1e-6)
    expect(tab.corners, what).toEqual({ northWest: 0, northEast: 0, southEast: 0, southWest: 0 })
  }
  const span = (cut: readonly Vec2[]) => ({
    west: Math.min(...cut.map((p) => p.x)),
    east: Math.max(...cut.map((p) => p.x)),
    north: Math.min(...cut.map((p) => p.z)),
    south: Math.max(...cut.map((p) => p.z)),
  })

  it('in a round corner it is a wedge cut to the floor: the four sides that the title asks, the arc of the floor in the place of its west end', () => {
    const zone = yard({ radius: 60 })
    const title = zoneTitle({ width: 440, fontSize: 15, radius: 60 })
    const tab = zoneTab(zone, WORDS)!
    expect([tab.west, tab.north, tab.east, tab.south]).toEqual([6, 6, title.west + 118 + 12, 12 + 18 + 6])
    holdsOnFloor(zone, tab, 'a radius of 60')
    const sides = span(tab.cut!)
    expect([sides.east, sides.north, sides.south]).toEqual([tab.east, 6, tab.south])
    // The floor's corner is round by 54 about (60, 60): 36 under the north edge its arc lies 11.6 in, and the chord of the outline a little more.
    expect(sides.west).toBeGreaterThan(60 - Math.sqrt(54 ** 2 - 24 ** 2))
    expect(sides.west).toBeLessThan(13)
    // The corner that lies free on the floor is round by 6, as on a plate that is not cut.
    for (const p of tab.cut!) expect(Math.hypot(Math.max(0, p.x - (tab.east - 6)), Math.max(0, p.z - (tab.south - 6)))).toBeLessThan(6 + 1e-6)
    expect(tab.cut!.some((p) => p.x > tab.east - 6 && p.x < tab.east && p.z > tab.south - 6 && p.z < tab.south)).toBe(true)
  })

  it('on a pill it is a wedge in the round end, and under a title as wide as the pill a band between both ends', () => {
    const pill = yard({ radius: 150 })
    const wedge = zoneTab(pill, WORDS)!
    holdsOnFloor(pill, wedge, 'a pill')
    expect(span(wedge.cut!).east).toBe(wedge.east)
    const band = zoneTab(pill, { width: 400, height: 18 })!
    expect(band.east).toBe(440 - 6)
    holdsOnFloor(pill, band, 'a pill under a wide title')
    // Both ends are round there: the band ends before the east side of the floor at its south edge.
    expect(span(band.cut!).east).toBeLessThan(440 - 6 - 50)
  })

  it('on a circle it is a cap under the north of the floor, and the least zone has its chip inside its round ends', () => {
    const circle = yard({ size: { width: 300, depth: 300, height: 4 }, radius: 150 })
    const cap = zoneTab(circle, WORDS)!
    holdsOnFloor(circle, cap, 'a circle')
    expect(span(cap.cut!).north).toBeCloseTo(6, 6)
    const least = yard({ size: { width: 120, depth: 80, height: 4 }, radius: 40 })
    const chip = zoneTab(least, LETTERS)!
    holdsOnFloor(least, chip, 'the least zone')
    // With the wall of its kind the floor is smaller, and the chip with it.
    const walled = yard({ size: { width: 120, depth: 80, height: 4 }, radius: 40, frame: undefined })
    holdsOnFloor(walled, zoneTab(walled, LETTERS)!, 'the least zone with a wall')
  })

  it('a side that ends within the arc of a corner that the plate clears is cut there too, and one that ends before it is not', () => {
    const zone = yard({ radius: 24 })
    const title = zoneTitle({ width: 440, fontSize: 15, radius: 24 })
    const before = zoneTab(zone, { width: 440 - 6 - 18 - 12 - title.west, height: 18 })!
    expect(before.east).toBe(440 - 6 - 18)
    expect(before.cut).toBeUndefined()
    const within = zoneTab(zone, { width: 440 - 6 - 9 - 12 - title.west, height: 18 })!
    expect(within.east).toBeCloseTo(440 - 6 - 9, 6)
    holdsOnFloor(zone, within, 'east within the arc')
    const south = zoneTab(zone, { width: 118, height: 300 - 6 - 9 - 6 - 12 })!
    holdsOnFloor(zone, south, 'south within the arc')
  })

  it('whatever the size, the radius, the frame and the words: no plate, four sides that lie on the floor, or an outline cut to it', () => {
    let cut = 0
    let whole = 0
    for (const [width, depth] of [[120, 80], [80, 120], [300, 300], [440, 300], [1660, 260], [200, 2000]]) {
      for (const radius of [undefined, 0, 8, 14, 20, 40, 60, 130, 150, 1000]) {
        for (const [frame, walls, lineWidth] of FRAMES.map((row) => [row[1], row[2], row[3]] as const)) {
          for (const block of [LETTERS, WORDS, LINES, { width: width - 24, height: 18 }, { width: 2000, height: 2000 }]) {
            const zone = yard({ size: { width, depth, height: 4 }, radius, frame, walls, lineWidth })
            const tab = zoneTab(zone, block)
            const what = JSON.stringify({ width, depth, radius, frame, walls, lineWidth, block })
            if (!tab) throw new Error(`no plate: ${what}`)
            expect(Object.values(tab).flat().every((n) => typeof n !== 'number' || Number.isFinite(n)), what).toBe(true)
            if (tab.cut) {
              cut++
              holdsOnFloor(zone, tab, what)
            } else {
              whole++
              // Each corner of the four sides lies on the floor: a round one goes round with it, a square one is clear of every arc.
              const { west, north, east, south, corners } = tab
              const at = (x: number, z: number, round: number, inX: number, inZ: number): Vec2 => ({ x: x + inX * round * (1 - Math.SQRT1_2), z: z + inZ * round * (1 - Math.SQRT1_2) })
              for (const p of [at(west, north, corners.northWest, 1, 1), at(east, north, corners.northEast, -1, 1), at(east, south, corners.southEast, -1, -1), at(west, south, corners.southWest, 1, -1)]) {
                expect(pastFloor(zone, p), what).toBeLessThan(1e-6)
              }
            }
          }
        }
      }
    }
    expect([cut > 400, whole > 400]).toEqual([true, true])
  })

  it('writes nothing into what it is handed', () => {
    const zone = Object.freeze(yard({ size: Object.freeze({ width: 440, depth: 300, height: 4 }) }))
    expect(() => zoneTab(zone, Object.freeze({ ...WORDS }))).not.toThrow()
  })
})
