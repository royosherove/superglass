import { describe, expect, it } from 'vitest'
import { fitIsWorked, MOST_GIVEN, roomFit, TOOLS_BAND } from './fit'
import { BAR, PHASES_BAR, PIN_ROOM } from './testkit'
import type { RoomBox } from './types'

/** The stages of the table's six windows with the dock open (the looks' figures: 1024 and 1280 x 720 share one height), and the 50 px the foot's bars take. */
const STAGES = [
  { width: 676, height: 414 },
  { width: 932, height: 414 },
  { width: 1018, height: 462 },
  { width: 1092, height: 474 },
  { width: 1164, height: 514 },
  { width: 1572, height: 734 },
]
const freeOf = (stage: { width: number; height: number }) => ({ x: 0, y: 0, width: stage.width, height: stage.height - 50 })
const footOf = (box: { y: number; height: number }) => box.y + box.height

describe('the sum: what a fit frames the drawing in', () => {
  it('is the free part, to the px, while nothing declared keeps a fit out', () => {
    const free = { x: 3, y: 41, width: 900, height: 333 }
    expect(roomFit(STAGES[1], free, [BAR], null)).toBe(free)
  })

  it('keeps the tools band over the foot bars at each of the six windows', () => {
    for (const stage of STAGES) expect(footOf(roomFit(stage, freeOf(stage), [BAR, PHASES_BAR], null))).toBe(stage.height - 50 - TOOLS_BAND)
  })

  it('counts the phases bar at its tallest and a pin under it, whatever size the bar shows (fault 4)', () => {
    const stage = STAGES[3]
    const atRest = { ...PHASES_BAR, sizes: [PHASES_BAR.sizes[1]] as const }
    expect(roomFit(stage, freeOf(stage), [PHASES_BAR], null).y).toBe(12 + 126 + PIN_ROOM)
    expect(roomFit(stage, freeOf(stage), [atRest], null).y).toBe(12 + 92 + PIN_ROOM)
  })

  it('gives up the pin room, never the tallest size, where the top does not fit', () => {
    const stage = STAGES[1]
    expect(12 + 126 + PIN_ROOM).toBeGreaterThan(stage.height * MOST_GIVEN)
    expect(roomFit(stage, freeOf(stage), [PHASES_BAR], null).y).toBe(12 + 126)
  })

  it('gives up the band first where the foot does not fit, and keeps what the top kept', () => {
    const stage = { width: 932, height: 250 }
    const fit = roomFit(stage, freeOf(stage), [PHASES_BAR], null)
    expect(footOf(fit)).toBe(200)
    expect(fit.y).toBe(12 + 126)
  })

  it('counts a thing that keeps its size as it is at the size of its own last place, at rest its smallest', () => {
    const stage = STAGES[3]
    const asIs = { ...PHASES_BAR, keeps: 'asIs' as const }
    const grown = new Map([['phases-bar' as const, { box: { x: 0, y: 0, width: 640, height: 126 }, side: null, size: 0, gave: '' as const, hidden: false, said: null, stood: null }]])
    expect(roomFit(stage, freeOf(stage), [asIs], null).y).toBe(12 + 92 + PIN_ROOM)
    expect(roomFit(stage, freeOf(stage), [asIs], grown).y).toBe(12 + 126 + PIN_ROOM)
  })

  it('a thing that gives its room up (`room: none`) keeps the view framing the drawing itself, and the fit is the free part: no room at the top, no band', () => {
    const stage = STAGES[1]
    const noRoom = { ...PHASES_BAR, room: 'none' } as const
    expect(fitIsWorked([BAR, noRoom])).toBe(true)
    expect(roomFit(stage, freeOf(stage), [BAR, noRoom], null)).toEqual(freeOf(stage))
  })

  it('beside a thing that keeps its room, one that gives its own up changes nothing: that room and the band stay', () => {
    const stage = STAGES[1]
    const noRoom = { ...PHASES_BAR, key: 'second', sizes: [{ width: 640, height: 300 }], room: 'none' } as const
    expect(roomFit(stage, freeOf(stage), [BAR, PHASES_BAR, noRoom], null)).toEqual(roomFit(stage, freeOf(stage), [BAR, PHASES_BAR], null))
  })

  it('never has a height under 0', () => {
    const stage = { width: 300, height: 120 }
    expect(roomFit(stage, { x: 0, y: 0, width: 300, height: 70 }, [PHASES_BAR], null).height).toBe(0)
  })
})

describe('each side of the stage by itself, as the view "Phases" declares it on the page', () => {
  const BARE = 12 + 126
  /** The free part right of the card (372 px at 1280 x 720, 304 at 1024 x 720), over the 50 px of the foot's bars: the tree's page, the dock open. */
  const low = (height: number, width = 932, left = 372): RoomBox => roomFit({ width, height }, { x: left, y: 0, width: width - left, height: height - 50 }, [BAR, PHASES_BAR], null)

  it('at 414 px the fit is 138 to 292, at 1280 x 720 and at 1024 x 720, as the page said it: the band kept, no pin room', () => {
    expect(low(414)).toEqual({ x: 372, y: 138, width: 560, height: 154 })
    expect(low(414, 676, 304)).toEqual({ x: 304, y: 138, width: 372, height: 154 })
  })

  it.each([414, 420, 431])('a stage of %i px, whose top wants more than its side gives: the top gives up the pin room, and the foot keeps the band all the same', (height) => {
    expect(BARE + PIN_ROOM).toBeGreaterThan(height * MOST_GIVEN)
    expect(low(height)).toEqual({ x: 372, y: BARE, width: 560, height: height - 50 - TOOLS_BAND - BARE })
  })

  it.each([432, 462])('a stage of %i px, whose sides both fit: the pin room and the band are both kept', (height) => {
    expect(BARE + PIN_ROOM).toBeLessThanOrEqual(height * MOST_GIVEN)
    expect(low(height)).toEqual({ x: 372, y: BARE + PIN_ROOM, width: 560, height: height - 50 - TOOLS_BAND - BARE - PIN_ROOM })
  })

  it('keeps the band whole or not at all, whatever the stage', () => {
    for (let height = 200; height <= 800; height++) expect([height - 50, height - 50 - TOOLS_BAND]).toContain(footOf(low(height)))
  })
})
