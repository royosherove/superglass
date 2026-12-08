import { describe, expect, it } from 'vitest'
import { nothingYet, pointerRestsOn, standsFor } from './cardMemory'
import type { Remembered } from './cardMemory'

/*
 * Whether the pointer rests on the tutorial's card, from what the card remembers: where it was last put (in the
 * stage's own pixels), how low its foot reached, and where the pointer was last seen (in the window's).
 */

const STAGE = { left: 52, top: 80 }
/** The card over “Play” at 1280 x 720: 152, 387 on the stage, 520 wide, its foot at 545. */
const OVER_PLAY: Remembered = { ...nothingYet(), stands: { left: 152, top: 387, width: 520 }, foot: 545 }
/** The pointer on “Do it for me”, in the card's foot. */
const ON_ITS_BUTTON = { x: 52 + 600, y: 80 + 520 }

describe('pointerRestsOn', () => {
  it('holds for a pointer that came onto the card and was last seen inside the box the card was put in', () => {
    expect(pointerRestsOn({ ...OVER_PLAY, onCard: true, pointer: ON_ITS_BUTTON }, STAGE)).toBe(true)
  })

  it('counts the card’s place from the stage’s corner, and its edges as the card', () => {
    const corners = [
      { x: 52 + 152, y: 80 + 387 },
      { x: 52 + 672, y: 80 + 545 },
    ]
    const justOutside = [
      { x: 52 + 151, y: 80 + 387 },
      { x: 52 + 672, y: 80 + 546 },
    ]

    expect(corners.map((pointer) => pointerRestsOn({ ...OVER_PLAY, onCard: true, pointer }, STAGE))).toEqual([true, true])
    expect(justOutside.map((pointer) => pointerRestsOn({ ...OVER_PLAY, onCard: true, pointer }, STAGE))).toEqual([false, false])
  })

  it('does not hold for a card that came to stand under a pointer at rest: the pointer did not come onto it', () => {
    expect(pointerRestsOn({ ...OVER_PLAY, onCard: false, pointer: ON_ITS_BUTTON }, STAGE)).toBe(false)
  })

  it('does not hold for a card that has moved away from under the pointer since the pointer was on it', () => {
    const movedAway: Remembered = { ...OVER_PLAY, stands: { left: 20, top: 12, width: 520 }, foot: 170, onCard: true, pointer: ON_ITS_BUTTON }

    expect(pointerRestsOn(movedAway, STAGE)).toBe(false)
  })

  it('does not hold before the card was placed or the pointer seen', () => {
    expect([pointerRestsOn(nothingYet(), STAGE), pointerRestsOn({ ...OVER_PLAY, onCard: true }, STAGE)]).toEqual([false, false])
  })
})

describe('standsFor', () => {
  /** The card as it was last placed, for the first task of “First steps”. */
  const STOOD: Remembered = { ...OVER_PLAY, task: 'firstSteps select' }

  it('holds for the task the card was last placed for', () => {
    expect(standsFor(STOOD, 'firstSteps select')).toBe(true)
  })

  it('does not hold for another task, nor for a task of the same name in another tutorial', () => {
    expect([standsFor(STOOD, 'firstSteps name'), standsFor(STOOD, 'drawing select')]).toEqual([false, false])
  })

  it('does not hold with no task in hand, whatever the card remembers: an ended tutorial has another card', () => {
    expect([standsFor(STOOD, null), standsFor({ ...STOOD, task: null }, null)]).toEqual([false, false])
  })

  it('does not hold for a card that was never placed', () => {
    expect(standsFor({ ...nothingYet(), task: 'firstSteps select' }, 'firstSteps select')).toBe(false)
  })
})
