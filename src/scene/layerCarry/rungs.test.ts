import { describe, expect, it } from 'vitest'
import { ladderOf, rungAt } from './rungs'

/**
 * A stack of three layers with one more sheet beyond each end, as the carry hands it over: five places along
 * the stack's direction on the screen, the shape's own in the middle (index 2).
 */
const OWN = 2

type Sheets = readonly (number | null)[]

/**
 * The travel, to the pixel, at which the target changes for a pointer that walks slowly away from the press, up
 * the stack (or down it): one for each further rung.
 */
function changesOnTheWay(sheets: Sheets, own: number, direction: 1 | -1 = 1): number[] {
  const ladder = ladderOf(sheets, own)
  const changes: number[] = []
  let rung = own
  for (let travel = 0; travel <= 1400; travel++) {
    const meant = rungAt(ladder, travel * direction, rung)
    if (meant !== rung) changes.push(travel)
    rung = meant
  }
  return changes
}

/** The travel, to the pixel, at which the target first changes from the shape's own rung, going up and going down. */
function changesAt(sheets: Sheets): { up: number; down: number } {
  return { up: changesOnTheWay(sheets, OWN, 1)[0], down: changesOnTheWay(sheets, OWN, -1)[0] }
}

describe('where the rungs stand', () => {
  it('puts a rung where its sheet stands, measured from the shape own sheet', () => {
    expect(ladderOf([-140, -70, 0, 88, 186], OWN).rungs).toEqual([-140, -70, 0, 88, 186])
    expect(ladderOf([860, 930, 1000, 1088, 1186], OWN).rungs).toEqual([-140, -70, 0, 88, 186])
  })

  it('never puts a rung nearer than 48 px to the one before it, counted outward from the own', () => {
    expect(ladderOf([-40, -20, 0, 20, 40], OWN).rungs).toEqual([-96, -48, 0, 48, 96])
    // The second sheet up stands far enough from the rung before it: it is a rung where it stands.
    expect(ladderOf([-40, -20, 0, 20, 100], OWN).rungs).toEqual([-96, -48, 0, 48, 100])
  })

  it('puts a rung where its sheet stands however far apart the sheets are', () => {
    expect(ladderOf([-827, -351, 0, 351, 827], OWN).rungs).toEqual([-827, -351, 0, 351, 827])
  })

  it('stands the rungs 48 px apart at Spread 0, where every sheet is in one place', () => {
    expect(ladderOf([0, 0, 0, 0, 0], OWN).rungs).toEqual([-96, -48, 0, 48, 96])
  })

  it('gives a sheet behind the camera the least distance', () => {
    expect(ladderOf([null, -70, 0, 88, null], OWN).rungs).toEqual([-118, -70, 0, 88, 136])
  })

  it('keeps the rungs in order where a sheet is seen on the wrong side of the one before it', () => {
    expect(ladderOf([30, -70, 0, 88, 20], OWN).rungs).toEqual([-118, -70, 0, 88, 136])
  })

  it('counts from the own sheet wherever it is in the stack', () => {
    expect(ladderOf([-80, 0, 70, 140, 228], 1).rungs).toEqual([-80, 0, 70, 140, 228])
    expect(ladderOf([0, 70, 140, 228, 320], 3).rungs).toEqual([-228, -158, -88, 0, 92])
  })
})

describe('which rung the pointer means', () => {
  const ladder = ladderOf([-140, -70, 0, 88, 186], OWN)

  it('stays on the rung in hand until the pointer is 8 px past the half-way point', () => {
    expect(rungAt(ladder, 51, OWN)).toBe(OWN)
    expect(rungAt(ladder, 52, OWN)).toBe(OWN + 1)
    expect(rungAt(ladder, -42, OWN)).toBe(OWN)
    expect(rungAt(ladder, -43, OWN)).toBe(OWN - 1)
  })

  it('holds the same 8 px on the way back', () => {
    expect(rungAt(ladder, 37, OWN + 1)).toBe(OWN + 1)
    expect(rungAt(ladder, 36, OWN + 1)).toBe(OWN)
  })

  it('counts a travel a hair short of the hold as the hold: the stack is seldom exactly straight up the screen', () => {
    // Sheets 240 px apart: the shape's own rung reaches 60 px, so the target changes 68 px from the press.
    const far = ladderOf([null, -240, 0, 240, null], OWN)
    expect(rungAt(far, 67.9999, OWN)).toBe(OWN + 1)
    expect(rungAt(far, -67.9999, OWN)).toBe(OWN - 1)
    expect(rungAt(far, 67.7, OWN)).toBe(OWN)
    expect(rungAt(far, -67.7, OWN)).toBe(OWN)
  })

  it('goes to the rung the pointer is at however far it went in one move', () => {
    expect(rungAt(ladder, 180, OWN)).toBe(OWN + 2)
    expect(rungAt(ladder, -1000, OWN + 2)).toBe(0)
    expect(rungAt(ladder, 5000, OWN)).toBe(4)
  })

  it('has one rung beyond each end of the stack, where a layer would be made', () => {
    const short = ladderOf([-80, 0, 88], 1)
    expect(rungAt(short, 300, 1)).toBe(2)
    expect(rungAt(short, -300, 1)).toBe(0)
  })

  it('changes the target where it is settled to, for sheets as they were measured', () => {
    // 1280 x 800 in Basic: the next sheet 88 px up and 80 down.
    expect(changesAt([null, -80, 0, 88, null])).toEqual({ up: 52, down: 48 })
    // A first trial in AI factory: 72 and 65.
    expect(changesAt([null, -65, 0, 72, null])).toEqual({ up: 44, down: 41 })
    // From low: 94 and 89. From the front: 103 both ways.
    expect(changesAt([null, -89, 0, 94, null])).toEqual({ up: 55, down: 53 })
    expect(changesAt([null, -103, 0, 103, null])).toEqual({ up: 60, down: 60 })
    // Sheets under 48 px apart.
    expect(changesAt([null, -20, 0, 30, null])).toEqual({ up: 32, down: 32 })
  })
})

describe('the pointer on a sheet means that sheet’s layer, however far apart the sheets stand', () => {
  it('answers the first layer above with sheets at 0, 351 and 702 px and a travel of 351', () => {
    expect(rungAt(ladderOf([-351, 0, 351, 702, 1053], 1), 351, 1)).toBe(2)
  })

  it('answers the next layer, not a new one, with sheets 204 px apart and a travel of 204', () => {
    expect(rungAt(ladderOf([-204, 0, 204, 476], 1), 204, 1)).toBe(2)
  })

  it('means the nearer of two layers between their sheets, with the hold each way', () => {
    // Half way between the sheets at 351 and 702 px is 526.5.
    const ladder = ladderOf([-351, 0, 351, 702, 1053], 1)
    expect(rungAt(ladder, 534, 2)).toBe(2)
    expect(rungAt(ladder, 535, 2)).toBe(3)
    expect(rungAt(ladder, 519, 3)).toBe(3)
    expect(rungAt(ladder, 518, 3)).toBe(2)
  })

  it('leaves the shape own layer after 68 px at the most, however far away the next sheet stands', () => {
    expect(changesAt([null, -188, 0, 240, null])).toEqual({ up: 68, down: 68 })
    expect(changesAt([-702, -351, 0, 351, 702])).toEqual({ up: 68, down: 68 })
  })

  it('offers a new layer only past the last sheet: 68 px past it at the most', () => {
    // A layer stands above the shape's own, and nothing above that: the pointer is on that layer's sheet at 204 px.
    expect(changesOnTheWay([-204, 0, 204, 476], 1)).toEqual([68, 272])
    // Sheets 88 and 98 px apart: half way to where the new layer would stand comes first.
    expect(changesOnTheWay([-140, -70, 0, 88, 186], OWN)).toEqual([52, 145])
  })

  it('changes the target as far from the press as the sheets stand, for the stacks the look measured', () => {
    // "Tiny" as it opens at 1920 x 1080, a second layer made: its sheet 351 px up, a new one would stand at 827.
    expect(changesOnTheWay([-290, 0, 351, 827], 1)).toEqual([68, 419])
    // "Kitchen sink" at 1920 x 1080 after one press of =: up from Shapes, and down from Upper.
    expect(changesOnTheWay([-170, 0, 206, 454], 1)).toEqual([68, 274])
    expect(changesOnTheWay([-380, -206, 0, 248], 2, -1)).toEqual([68, 274])
    // "Layered system" at 1920 x 1080 after two: from Data, Services at 193 px and Experience at 426.
    expect(changesOnTheWay([-160, 0, 193, 426, 700], 1)).toEqual([68, 318, 494])
    // "Agent platform 2027" as it opens: sheets 31 px apart, so the rungs stand 48 apart, as they did.
    expect(changesOnTheWay([-31, 0, 31, 62, 93], 1)).toEqual([32, 80, 128])
  })
})
