import { describe, expect, it } from 'vitest'
import type { ZoneFrame } from '../model/zoneWords'
import { ZONE_TAB, zoneTab } from './zoneTab'
import type { TabbedZone } from './zoneTab'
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

  it('goes round with a corner radius that it clears, and has none on a round zone, on a pill and where the corners are cut', () => {
    const round = zoneTab(yard({ radius: 24 }), WORDS)!
    expect(round.corners.northWest).toBe(24 - 6)
    expect(round.west).toBe(6)
    expect(zoneTab(yard({ radius: 60 }), WORDS)).toBeNull()
    expect(zoneTab(yard({ radius: 150 }), WORDS)).toBeNull()
    expect(zoneTab(yard({ cut: true }), WORDS)).toBeNull()
    expect(zoneTab(yard({ cut: true, radius: 24 }), WORDS)).toBeNull()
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

  it('writes nothing into what it is handed', () => {
    const zone = Object.freeze(yard({ size: Object.freeze({ width: 440, depth: 300, height: 4 }) }))
    expect(() => zoneTab(zone, Object.freeze({ ...WORDS }))).not.toThrow()
  })
})
