import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../model/types'
import { loopPlateStand, plateBox } from './loopPlate'
import type { AroundPlate, OnPage, PlateStand } from './loopPlate'

/**
 * Where the plate of a square of a picked loop stands, by numbers alone: a square on the page, the way out of
 * its loop there, the lines and the squares that the plate keeps off, and the room that the bars leave.
 */

const UP: Vec2 = { x: 0, z: -1 }
const DOWN: Vec2 = { x: 0, z: 1 }
const ROOM = { left: 0, top: 0, right: 1280, bottom: 800 }
/** The letters of a plate in hand, which is one line, and of a plate at rest, which is three. */
const IN_HAND = 'Width 120'.length
const AT_REST = 'Width 120. Drag in for thinner, out for rounder.'.length

/** The upper square of a loop that lies from west to east, 12 px outside the middle of its arch, with its line and its other square. */
const UPPER: OnPage = { x: 400, y: 300 }
const level = (y: number, from = 200, to = 600): OnPage[] => [{ x: from, y }, { x: to, y }]
const around = (others: OnPage[][] = [], room = ROOM): AroundPlate => ({ lines: [level(312), ...others], squares: [UPPER, { x: 400, y: 404 }], room })

describe('where the plate of a square of a loop stands', () => {
  it.each([
    ['up', UP, { place: 'above', out: 0 }],
    ['west', { x: -1, z: 0 }, { place: 'aboveLeft', out: 0 }],
    ['east', { x: 1, z: 0 }, { place: 'beside', out: 0 }],
    ['down', DOWN, { place: 'beside', out: 32 }],
  ] as const)('with nothing under it, where the way out of the loop leads %s: its usual stand', (_way, outward, stand) => {
    expect(loopPlateStand(UPPER, outward, AT_REST, { lines: [], squares: [UPPER], room: ROOM })).toEqual(stand)
  })

  it('a line of another loop under its usual stand: the next stand that is free', () => {
    expect(loopPlateStand(UPPER, UP, IN_HAND, around([[{ x: 430, y: 250 }, { x: 500, y: 290 }]]))).toEqual({ place: 'aboveLeft', out: 0 })
  })

  it('the line of its own loop under its usual stand, on a loop that lies on a slant: a stand clear of it', () => {
    const outward = { x: -0.6, z: -0.8 }
    const onLine = { x: UPPER.x + 0.6 * 12, y: UPPER.y + 0.8 * 12 }
    const own = [-200, 200].map((far) => ({ x: onLine.x + 0.8 * far, y: onLine.y - 0.6 * far }))
    expect(loopPlateStand(UPPER, outward, IN_HAND, { lines: [own], squares: [UPPER], room: ROOM })).toEqual({ place: 'aboveLeft', out: 0 })
  })

  it('no stand free: its usual stand', () => {
    expect(loopPlateStand(UPPER, UP, IN_HAND, around([level(276, 0, 1280), level(300, 410, 1280)]))).toEqual({ place: 'above', out: 0 })
  })

  it('the foot of the room under the lower square of a loop: a stand inside the room, off the line of the loop', () => {
    const lower = { x: 400, y: 500 }
    const stand = loopPlateStand(lower, DOWN, IN_HAND, { lines: [level(488)], squares: [lower, { x: 400, y: 396 }], room: { ...ROOM, bottom: 530 } })
    const box = plateBox(lower, DOWN, stand, IN_HAND)
    expect(stand.place).toBe('beside')
    expect([box.top > 488, box.bottom <= 530]).toEqual([true, true])
  })

  it('one line in hand and three lines at rest take the room of their lines: a line that the plate in hand clears turns the plate at rest away', () => {
    const near = around([level(250, 420, 590)])
    expect(loopPlateStand(UPPER, UP, IN_HAND, near)).toEqual({ place: 'above', out: 0 })
    expect(loopPlateStand(UPPER, UP, AT_REST, near)).toEqual({ place: 'aboveLeft', out: 0 })
    const [hand, rest] = [IN_HAND, AT_REST].map((letters) => plateBox(UPPER, UP, { place: 'above', out: 0 }, letters))
    expect([hand.bottom - hand.top, rest.bottom - rest.top]).toEqual([16 + 8, 3 * 16 + 8])
  })

  /** How often the plate changes its stand while the square is dragged up by a pixel a move, each move handed the stand of the move before. */
  function changes(moves: number, others: OnPage[][]): number {
    let [held, count]: [PlateStand | null, number] = [null, 0]
    for (let move = 0; move < moves; move++) {
      const square = { x: UPPER.x, y: UPPER.y - move }
      const stand = loopPlateStand(square, UP, IN_HAND, { lines: [level(square.y + 12), ...others], squares: [square], room: ROOM }, held)
      if (held && stand.place !== held.place) count++
      held = stand
    }
    return count
  }

  it('over a drag of thirty moves it keeps its stand where nothing comes under it, and leaves it once where a line does: it does not go back while the stand it took is free', () => {
    expect(changes(30, [])).toBe(0)
    // A line on the right of the square that the plate meets from the tenth move to the thirty-sixth.
    expect(changes(50, [level(255, 420, 600)])).toBe(1)
  })
})
