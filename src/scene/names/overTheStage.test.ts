import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HandedToTheStage } from '../readersStage'

/** A frame as wide as a column of text, with the bar that comes over its head and a plate that stays at its left. */
const COLUMN = { width: 624, height: 390 }
const edges = (left: number, top: number, width: number, height: number) => ({ left, top, right: left + width, bottom: top + height })
const handed: HandedToTheStage = { comes: () => [edges(300, 8, 310, 40)], stays: () => [edges(8, 8, 120, 30)] }
const BAR = { x: 300, y: 8, width: 310, height: 40 }
const NOTHING = { walls: [], avoided: [], clearAfter: false }
const PLATE = { x: 8, y: 8, width: 120, height: 30 }

/** The stage is a reader's from here on, so each row has modules of its own. */
let overTheStage: typeof import('./overTheStage').overTheStage
beforeEach(async () => {
  vi.resetModules()
  ;(await import('../readersStage')).aReaderLooks()
  overTheStage = (await import('./overTheStage')).overTheStage
})
afterEach(() => vi.resetModules())

describe('what lies over the stage of a reader', () => {
  it('in the 3D view of every drawing is to be avoided and costs no name: the bar that comes, the plate that stays and the cube', () => {
    const { walls, avoided, clearAfter } = overTheStage(handed, true, COLUMN)
    expect([walls, clearAfter]).toEqual([[], true])
    expect(avoided.slice(0, 2)).toEqual([PLATE, BAR])
    // The cube has the corner at the foot on the right.
    expect(avoided).toHaveLength(3)
    expect([avoided[2].x + avoided[2].width, avoided[2].y + avoided[2].height]).toEqual([COLUMN.width, COLUMN.height])
  })

  it('in the flat view of a drawing that is not framed close keeps no room', () => {
    expect(overTheStage(handed, false, COLUMN)).toEqual(NOTHING)
  })

  it('in a drawing that is framed close is a wall where it stays, and to be avoided where it comes and goes, flat too', () => {
    expect(overTheStage({ ...handed, close: true }, false, COLUMN)).toEqual({ walls: [PLATE], avoided: [BAR], clearAfter: false })
    expect(overTheStage({ ...handed, close: true }, true, COLUMN).avoided).toHaveLength(2)
  })

  it('on the canvas of the app, where nothing is handed in, is nothing', () => {
    expect([overTheStage({}, true, COLUMN), overTheStage({}, false, COLUMN)]).toEqual([NOTHING, NOTHING])
  })
})
