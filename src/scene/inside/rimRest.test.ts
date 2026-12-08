import { describe, expect, it } from 'vitest'
import { laidAnewUnder, moveToLookAt, restsOnStage, viewNow, viewWatch } from './rimRest'

/**
 * When the view has come to rest after it moved under a pointer at rest, the rim is what a press there would
 * find: the frame that sees the view stand again is told once, and the scene's look is
 * made where the pointer is, not where a wheel was heard.
 */

const LENS = Array.from({ length: 16 }, (_, i) => i / 16)
const at = (x: number): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 20, 30, 1]

describe('the view has come to rest after it moved', () => {
  it('a frame whose pose differs from the frame before finds the view moving', () => {
    const watch = viewWatch()
    viewNow(watch, at(0), LENS)
    viewNow(watch, at(0), LENS)
    expect(viewNow(watch, at(5), LENS)).toBe('moves')
    expect(viewNow(watch, at(9), LENS)).toBe('moves')
  })

  it('the first frame in which the pose stands again finds it come to rest, and says so once', () => {
    const watch = viewWatch()
    viewNow(watch, at(0), LENS)
    viewNow(watch, at(5), LENS)
    expect([viewNow(watch, at(5), LENS), viewNow(watch, at(5), LENS), viewNow(watch, at(5), LENS)]).toEqual(['rested', 'rests', 'rests'])
  })

  it('a rim that has just come to stand is told of the view as of one that moved: one look, then rest', () => {
    const watch = viewWatch()
    expect([viewNow(watch, at(0), LENS), viewNow(watch, at(0), LENS), viewNow(watch, at(0), LENS)]).toEqual(['moves', 'rested', 'rests'])
  })

  it('a change of the lens alone (a zoom of the flat view, a stage of another size) is a move', () => {
    const watch = viewWatch()
    viewNow(watch, at(0), LENS)
    viewNow(watch, at(0), LENS)
    expect(viewNow(watch, at(0), [...LENS.slice(0, 15), 2])).toBe('moves')
    expect(viewNow(watch, at(0), [...LENS.slice(0, 15), 2])).toBe('rested')
  })

  it('a glide that stands for a frame and goes on comes to rest twice', () => {
    const watch = viewWatch()
    const seen = [at(0), at(4), at(4), at(6), at(7), at(7), at(7)].map((pose) => viewNow(watch, pose, LENS))
    expect(seen).toEqual(['moves', 'moves', 'rested', 'moves', 'moves', 'rested', 'rests'])
  })
})

describe('the rim’s own lines are laid anew under a pointer at rest', () => {
  it('the line the pointer was on ends short of it in this frame, with no move between: laid anew, said once', () => {
    const watch = { under: 'e1.target link Go to CI pipeline', stirred: false }
    expect([laidAnewUnder(watch, null), laidAnewUnder(watch, null)]).toEqual([true, false])
  })

  it('a line comes to lie under a pointer that was on nothing: laid anew', () => {
    const watch = { under: null, stirred: false }
    expect(laidAnewUnder(watch, 'e1.target link Go to CI pipeline')).toBe(true)
  })

  it('the pointer moved onto another thing between the frames: the scene has heard that move itself', () => {
    const watch = { under: 'e1.target link Go to CI pipeline', stirred: true }
    expect(laidAnewUnder(watch, 'e2.target square The list: where this goes in.')).toBe(false)
    expect(watch).toEqual({ under: 'e2.target square The list: where this goes in.', stirred: false })
  })

  it('the same thing under the pointer frame after frame says nothing', () => {
    const watch = { under: 'e1.target link Go to CI pipeline', stirred: false }
    expect(laidAnewUnder(watch, 'e1.target link Go to CI pipeline')).toBe(false)
  })
})

describe('the look at rest is made where the pointer is', () => {
  const moved = { clientX: 315.5, clientY: 199.3, buttons: 0 }

  it('the scene last heard a wheel, in whole pixels, on the pointer’s pixel: the look is made with the pointer’s last move', () => {
    expect(moveToLookAt({ clientX: 315, clientY: 199, buttons: 0 }, moved)).toBe(moved)
  })

  it('a click on that pixel is heard in whole pixels too', () => {
    expect(moveToLookAt({ clientX: 316, clientY: 199, buttons: 0 }, moved)).toBe(moved)
  })

  it('what the scene heard last is that move: it stays', () => {
    expect(moveToLookAt(moved, moved)).toBeNull()
  })

  it('a button is held: the event is the press’s or the drag’s own and stays', () => {
    expect(moveToLookAt({ clientX: 315, clientY: 199, buttons: 1 }, moved)).toBeNull()
  })

  it('the wheel was heard elsewhere than the pointer last moved over the canvas: it stays', () => {
    expect(moveToLookAt({ clientX: 420, clientY: 199, buttons: 0 }, moved)).toBeNull()
  })

  it('no move of the pointer is kept (it left the canvas, a button was held), or the scene has heard nothing: nothing is put back', () => {
    expect(moveToLookAt({ clientX: 315, clientY: 199, buttons: 0 }, null)).toBeNull()
    expect(moveToLookAt(null, moved)).toBeNull()
  })
})

describe('where the pointer rests on the stage when a button has risen or a thing over the stage has gone', () => {
  const stage = { is: 'the canvas' }
  const menu = { is: 'a menu' }
  const rise = { clientX: 601.7, clientY: 134.2, buttons: 0 }

  it('a button rose over the bare stage: the pointer rests there', () => {
    expect(restsOnStage(rise, stage, () => stage)).toBe(true)
  })
  it('the page is asked for the very place of the rise, in parts of a pixel', () => {
    const asked: number[] = []
    restsOnStage(rise, stage, (x, y) => (asked.push(x, y), stage))
    expect(asked).toEqual([601.7, 134.2])
  })
  it('one button rose and another is still held: the drag goes on, the pointer does not rest', () => {
    expect(restsOnStage({ ...rise, buttons: 4 }, stage, () => stage)).toBe(false)
  })
  it('a menu stands over the stage at that place: the press there is the menu’s', () => {
    expect(restsOnStage(rise, stage, () => menu)).toBe(false)
  })
  it('the place is off the page (the button rose outside the window): nothing is there', () => {
    expect(restsOnStage(rise, stage, () => null)).toBe(false)
  })
  it('the page has said nothing of the pointer: it rests nowhere', () => {
    expect(restsOnStage(null, stage, () => stage)).toBe(false)
  })
})
