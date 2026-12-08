import { describe, expect, it } from 'vitest'
import type { RoomBox } from '../../stageRoom'
import { cutBeneath } from './beneath'

/** The short sign where the look of the voice found it at 1280 x 720 in the view "Phases", in px of the stage. */
const SIGN: RoomBox = { x: 12, y: 126, width: 235, height: 66 }

/** The boxes of a cut, as the path names them: left, top, right, bottom, from the sign's corner. */
function partsOf(cut: string): number[][] {
  return [...cut.matchAll(/M(-?\d+) (-?\d+)H(-?\d+)V(-?\d+)H-?\d+Z/g)].map((part) => part.slice(1).map(Number))
}

const holds = (part: number[], x: number, y: number): boolean => x >= part[0] && x < part[2] && y >= part[1] && y < part[3]

/** How many parts of a cut hold a point of the stage: 1 where the sign is drawn and takes a press, 0 where it is cut. */
const drawnAt = (cut: string, x: number, y: number): number => partsOf(cut).filter((part) => holds(part, x - SIGN.x, y - SIGN.y)).length

describe('the sign beneath what lies on it: cut where a thing that takes a press covers it', () => {
  it('is not cut where nothing lies on it', () => {
    expect(cutBeneath(SIGN, [])).toBe('')
  })

  it("is cut where the phases' window covers it and whole beside it: a press on the window's button is the window's, one on what shows of the sign the sign's", () => {
    // The window dropped 80 px lower than its first place: its left end lies on the sign's right half.
    const cut = cutBeneath(SIGN, [{ x: 146, y: 92, width: 640, height: 126 }])
    expect(cut.startsWith('path("M')).toBe(true)
    expect(drawnAt(cut, 185, 146)).toBe(0)
    expect(drawnAt(cut, 146, 126)).toBe(0)
    expect(drawnAt(cut, 145, 150)).toBe(1)
    expect(drawnAt(cut, 60, 150)).toBe(1)
    // Under the window's lower edge the sign shows again, and its shadow round it is kept.
    expect(drawnAt(cut, 200, 218)).toBe(1)
    expect(drawnAt(cut, 5, 195)).toBe(1)
  })

  it('draws no point twice and cuts every point that any of several things covers, also where they lie on each other', () => {
    const things = [{ x: 100, y: 100, width: 80, height: 60 }, { x: 150, y: 140, width: 200, height: 30 }]
    const cut = cutBeneath(SIGN, things)
    const covered = (x: number, y: number): boolean => things.some((box) => x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height)
    for (let x = SIGN.x; x < SIGN.x + SIGN.width; x += 7) for (let y = SIGN.y; y < SIGN.y + SIGN.height; y += 5) expect([x, y, drawnAt(cut, x, y)]).toEqual([x, y, covered(x, y) ? 0 : 1])
  })

  it('cuts on whole px that hold the thing: nothing of the sign is painted over a thing whose edge lies between two px', () => {
    const cut = cutBeneath(SIGN, [{ x: 100.4, y: 150.6, width: 50.2, height: 200 }])
    expect([drawnAt(cut, 99, 160), drawnAt(cut, 100, 160), drawnAt(cut, 150, 160), drawnAt(cut, 151, 160), drawnAt(cut, 120, 149), drawnAt(cut, 120, 150)]).toEqual([1, 0, 0, 1, 1, 0])
  })

  it('cuts all of a sign that a thing covers whole', () => {
    expect(cutBeneath(SIGN, [{ x: -100, y: -100, width: 2000, height: 2000 }])).toBe('path("M0 0Z")')
  })
})
