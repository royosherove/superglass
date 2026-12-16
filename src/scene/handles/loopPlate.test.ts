import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../model/types'
import { loopPlateStand, plateBox } from './loopPlate'
import type { AroundPlate, OnPage, PlateStand } from './loopPlate'
import { loopWidthText } from './readoutText'

/**
 * Where the plate of a square of a picked loop stands, by numbers alone: a square on the page, the way out of
 * its loop there, the lines and the squares that the plate keeps off, and the room that the bars leave.
 */

const UP: Vec2 = { x: 0, z: -1 }
const DOWN: Vec2 = { x: 0, z: 1 }
const ROOM = { left: 0, top: 0, right: 1280, bottom: 800 }
/** What a plate says in hand, which is one line, and at rest, which is two. */
const IN_HAND = loopWidthText(120, 'dragged')
const AT_REST = loopWidthText(120, 'atRest')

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

  it('a bar of the stage under its usual stand: the next stand that is free', () => {
    const bars = [{ left: 450, top: 260, right: 700, bottom: 300 }]
    expect(loopPlateStand(UPPER, UP, IN_HAND, { ...around(), bars })).toEqual({ place: 'aboveLeft', out: 0 })
  })

  it('the line of its own loop under its usual stand, on a loop that lies on a slant: a stand clear of it', () => {
    const outward = { x: -0.6, z: -0.8 }
    const onLine = { x: UPPER.x + 0.6 * 12, y: UPPER.y + 0.8 * 12 }
    const own = [-200, 200].map((far) => ({ x: onLine.x + 0.8 * far, y: onLine.y - 0.6 * far }))
    expect(loopPlateStand(UPPER, outward, IN_HAND, { lines: [own], squares: [UPPER], room: ROOM })).toEqual({ place: 'aboveLeft', out: 0 })
  })

  it('no stand free: its usual stand', () => {
    expect(loopPlateStand(UPPER, UP, IN_HAND, around([level(276, 0, 1280), level(300, 410, 1280), level(330)]))).toEqual({ place: 'above', out: 0 })
  })

  it('the foot of the room under the lower square of a loop: a stand inside the room, off the line of the loop', () => {
    const lower = { x: 400, y: 500 }
    const stand = loopPlateStand(lower, DOWN, IN_HAND, { lines: [level(488)], squares: [lower, { x: 400, y: 396 }], room: { ...ROOM, bottom: 530 } })
    const box = plateBox(lower, DOWN, stand, IN_HAND)
    expect(stand.place).toBe('beside')
    expect([box.top > 488, box.bottom <= 530]).toEqual([true, true])
  })

  it('one line in hand and two lines at rest take the room of their lines: a line that the plate in hand clears turns the plate at rest away', () => {
    const near = around([level(250, 420, 590)])
    expect(loopPlateStand(UPPER, UP, IN_HAND, near)).toEqual({ place: 'above', out: 0 })
    expect(loopPlateStand(UPPER, UP, AT_REST, near)).toEqual({ place: 'aboveLeft', out: 0 })
    const [hand, rest] = [IN_HAND, AT_REST].map((says) => plateBox(UPPER, UP, { place: 'above', out: 0 }, says))
    expect([hand.bottom - hand.top, rest.bottom - rest.top]).toEqual([16 + 6, 2 * 16 + 6])
  })

  it('lines of other loops on every side outside its loop and room inside it: a stand inside, between the two lines of its loop', () => {
    const taken = { lines: [level(312), level(392), level(285, 0, 1280)], squares: [UPPER, { x: 400, y: 404 }], room: ROOM }
    const stand = loopPlateStand(UPPER, UP, AT_REST, taken)
    const box = plateBox(UPPER, UP, stand, AT_REST)
    expect(stand.place).toBe('beside')
    expect([box.top > 312, box.bottom < 392, box.left - UPPER.x]).toEqual([true, true, 16])
  })

  it('in hand it takes no stand inside its loop: its usual stand', () => {
    const taken = { lines: [level(312), level(392), level(285, 0, 1280), level(262, 0, 1280)], squares: [UPPER, { x: 400, y: 404 }], room: ROOM }
    expect(loopPlateStand(UPPER, UP, IN_HAND, taken, null, true)).toEqual({ place: 'above', out: 0 })
  })

  it.each([
    ['in hand', loopWidthText(333, 'dragged'), 1, 64],
    ['in hand, of two figures', loopWidthText(68, 'dragged'), 1, 58],
    ['held by another loop', loopWidthText(105, 'neighbour'), 1, 168],
    ['at rest', loopWidthText(105, 'atRest'), 2, 168],
    ['at rest on a loop that says a width', loopWidthText(206, 'atRestShaped'), 3, 168],
  ])('the plate %s is as large as the page draws it', (_when, says, lines, wide) => {
    const box = plateBox(UPPER, UP, { place: 'above', out: 0 }, says)
    expect([box.bottom - box.top, box.right - box.left]).toEqual([lines * 16 + 6, wide])
  })

  it('the sentence at rest beside a line that it clears as it is drawn: its usual stand', () => {
    expect(loopPlateStand(UPPER, UP, AT_REST, around([level(240, 420, 590)]))).toEqual({ place: 'above', out: 0 })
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
