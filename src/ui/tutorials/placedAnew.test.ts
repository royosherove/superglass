import { describe, expect, it } from 'vitest'
import type { Ringed } from './placeByRing'
import { drawingFirstSeen, drawingOnItsWay, drawingSeenAgain, drawnAtThisLook, frameIsLate, placedAnew, putOffForDrawing, putOffWhileHeld, ringOnItsWay } from './placedAnew'
import type { Coming, Looked } from './placedAnew'

/*
 * When the tutorial's card is placed anew, and by which ring: as a task begins, when the ring has come to rest
 * somewhere else by more than its own size, and when the stage changes size; never by a ring that is on its way.
 * And when a card that has come onto the page is first drawn: once what it is placed by has come.
 */

const ringed = (left: number, top: number, right: number, bottom: number): Ringed => ({ box: { left, top, right, bottom }, halo: 17 })
/** “Play” on the bar at the stage’s foot, the same button after the bar has moved, and a shape. */
const PLAY = ringed(395, 566, 429, 600)
const PLAY_MOVED = ringed(74, 566, 108, 600)
const SHAPE = ringed(563, 275, 935, 481)
/** The row “To the right” of an open menu, and the new shape that row adds: the two rings meet. */
const ROW_OF_MENU = ringed(357, 460, 576, 492)
const NEW_SHAPE = ringed(546, 290, 885, 462)

/** The ring is looked at while the task in hand goes on, on a stage of the same size. */
const SAME: Looked = { taskBegan: false, onItsWay: false, resized: false }

describe('a frame that began long before it is drawn', () => {
  it('is too late for the card’s glide to begin in: what began 60 ms ago has lost that much of a quarter of a second', () => {
    expect([frameIsLate(1000, 1004, 0), frameIsLate(1000, 1060, 0), frameIsLate(1000, 1260, 1)]).toEqual([false, true, true])
  })

  it('is passed over twice in a row at the most: on a page that is always late the card is placed all the same', () => {
    expect(frameIsLate(1000, 1260, 2)).toBe(false)
  })
})

describe('placedAnew', () => {
  it('places the card anew by a ring that came where none was, and by none once the ring is gone', () => {
    expect(placedAnew(null, PLAY, SAME)).toEqual({ anew: true, by: PLAY, waits: false })
    expect(placedAnew(PLAY, null, SAME)).toEqual({ anew: true, by: null, waits: false })
  })

  it('places it anew by a ring that has come to rest somewhere else by more than its own size', () => {
    expect(placedAnew(PLAY, PLAY_MOVED, SAME)).toEqual({ anew: true, by: PLAY_MOVED, waits: false })
  })

  it('keeps the ring it was placed by while the ring has moved by less than its own size: the card stays', () => {
    const nudged = ringed(405, 570, 439, 604)

    expect(placedAnew(PLAY, nudged, SAME)).toEqual({ anew: false, by: PLAY, waits: false })
    expect(placedAnew(null, null, SAME)).toEqual({ anew: false, by: null, waits: false })
  })

  describe('by a ring round a thing that gives way to the card', () => {
    /** The legend's own button, and the same after the legend took the room the card left it: 43 px lower, more than its own height. */
    const BUTTON: Ringed = { ...ringed(14, 378, 148, 408), givesWay: true }
    const BUTTON_LOWER: Ringed = { ...ringed(14, 421, 148, 451), givesWay: true }

    it('is not placed anew however far that ring has moved: the legend moved its button because the card moved', () => {
      expect(placedAnew(ringed(14, 378, 148, 408), ringed(14, 421, 148, 451), SAME).anew).toBe(true)
      expect(placedAnew(BUTTON, BUTTON_LOWER, SAME).anew).toBe(false)
    })

    it('keeps off that ring where it stands now: what the card is placed by is the ring as it was looked at last', () => {
      expect(placedAnew(BUTTON, BUTTON_LOWER, SAME).by).toBe(BUTTON_LOWER)
    })

    it('is placed for it as a task begins, when the stage changes size, and when the ring comes or goes', () => {
      expect([
        placedAnew(BUTTON, BUTTON_LOWER, { ...SAME, taskBegan: true }),
        placedAnew(BUTTON, BUTTON_LOWER, { ...SAME, resized: true }),
        placedAnew(null, BUTTON, SAME),
        placedAnew(BUTTON, null, SAME),
      ]).toEqual([
        { anew: true, by: BUTTON_LOWER, waits: false },
        { anew: true, by: BUTTON_LOWER, waits: false },
        { anew: true, by: BUTTON, waits: false },
        { anew: true, by: null, waits: false },
      ])
    })
  })

  it('places it anew as a task begins, also where the new ring meets the one before: the card had stood on the new shape', () => {
    expect(placedAnew(ROW_OF_MENU, NEW_SHAPE, SAME).anew).toBe(false)
    expect(placedAnew(ROW_OF_MENU, NEW_SHAPE, { ...SAME, taskBegan: true })).toEqual({ anew: true, by: NEW_SHAPE, waits: false })
    // And for a task with nothing to ring, or a ring round a whole part of the window.
    expect(placedAnew(null, null, { ...SAME, taskBegan: true })).toEqual({ anew: true, by: null, waits: false })
  })

  it('places it anew when the stage changes size, by the ring as it is then', () => {
    expect(placedAnew(PLAY, PLAY, { ...SAME, resized: true })).toEqual({ anew: true, by: PLAY, waits: false })
    expect(placedAnew(null, null, { ...SAME, resized: true })).toEqual({ anew: true, by: null, waits: false })
  })

  it('moves nothing for a ring that is on its way: the card keeps its place, and the task that began still waits to be placed for', () => {
    // As “Type a name for it” begins the new shape's ring is on the page and not shown until the shape rests.
    expect(placedAnew(PLAY, null, { taskBegan: true, onItsWay: true, resized: false })).toEqual({ anew: false, by: PLAY, waits: true })
    // Once it shows the card goes to it: one move a task, where it went to no ring's place and back.
    expect(placedAnew(PLAY, SHAPE, { taskBegan: true, onItsWay: false, resized: false })).toEqual({ anew: true, by: SHAPE, waits: false })
  })

  it('gives a ring up that never shows: the card is then placed with none', () => {
    expect(placedAnew(PLAY, null, { taskBegan: true, onItsWay: false, resized: false })).toEqual({ anew: true, by: null, waits: false })
  })

  it('moves nothing either while the app is at work and the ring of the task it does still shows: the card waits for the ring of the task that follows', () => {
    expect(placedAnew(PLAY, PLAY_MOVED, { taskBegan: true, onItsWay: true, resized: false })).toEqual({ anew: false, by: PLAY, waits: true })
  })
})

describe('ringOnItsWay: whether the ring the card goes to next is still to come', () => {
  const AT_REST = { onPage: true, shown: true, age: 5000, atWork: false }

  it('is not, for a ring that is shown, nor with no ring on the page and the app at rest', () => {
    expect([ringOnItsWay(AT_REST), ringOnItsWay({ ...AT_REST, onPage: false, shown: false })]).toEqual([false, false])
  })

  it('is, for a ring that is on the page and not shown yet, and is given up after 600 ms', () => {
    expect([ringOnItsWay({ ...AT_REST, shown: false, age: 599 }), ringOnItsWay({ ...AT_REST, shown: false, age: 600 })]).toEqual([true, false])
  })

  it('is, for as long as the app is at work: with no ring on the page (“Do it for me” puts the drawing back for seconds), and with the ring of the task it does', () => {
    expect([ringOnItsWay({ onPage: false, shown: false, age: 4000, atWork: true }), ringOnItsWay({ ...AT_REST, atWork: true })]).toEqual([true, true])
  })
})

describe('the card’s looks at the drawing: whether it is still on its way', () => {
  /** The looks one after the other, each `[the drawing, when]`, from a first look at rest; whether the drawing is on its way after the last. */
  const onItsWayAfter = (...looks: Array<[string, number]>): boolean => {
    const [last] = looks.slice(-1)
    return drawingOnItsWay(looks.reduce((seen, [now, at]) => drawingSeenAgain(seen, now, at), drawingFirstSeen('at rest', 0)), last[1])
  }

  it('rests as it is first found, and while every look finds it there', () => {
    expect(onItsWayAfter(['at rest', 400])).toBe(false)
  })

  it('is on its way once a look finds it elsewhere: the view glides', () => {
    expect(onItsWayAfter(['gliding 1', 200])).toBe(true)
  })

  it('is on its way still at a look that comes at once after another: one look is no rest', () => {
    expect(onItsWayAfter(['gliding 1', 200], ['gliding 1', 216])).toBe(true)
  })

  it('has come to rest once two looks a tenth of a second apart find it the same', () => {
    expect(onItsWayAfter(['gliding 1', 200], ['gliding 2', 450], ['gliding 2', 550])).toBe(false)
  })

  it('is given up after a second and a half: a drawing that never rests does not keep the card from its task', () => {
    const everElsewhere = (until: number): Array<[string, number]> => Array.from({ length: until / 250 }, (_, look) => [`gliding ${look}`, 250 * (look + 1)])

    expect([onItsWayAfter(...everElsewhere(1500)), onItsWayAfter(...everElsewhere(1750))]).toEqual([true, false])
  })
})

describe('putOffForDrawing: whether a move of the card waits for the drawing to rest', () => {
  /** A card that has stood for a second, as a look finds the drawing on its way. */
  const GLIDING = { onItsWay: true, underPointer: false, resized: false, sinceLeft: 1000 }

  it('waits while the drawing is on its way: one move a task, when the shapes have come to rest', () => {
    expect(putOffForDrawing(GLIDING)).toBe(true)
  })

  it('does not wait for a drawing at rest', () => {
    expect(putOffForDrawing({ ...GLIDING, onItsWay: false })).toBe(false)
  })

  it('does not wait where the stage has another size: the card may lie outside it', () => {
    expect(putOffForDrawing({ ...GLIDING, resized: true })).toBe(false)
  })

  it('does not wait under a resting pointer: the card stays by that rule', () => {
    expect(putOffForDrawing({ ...GLIDING, underPointer: true })).toBe(false)
  })

  it('does not wait while the card’s glide still runs: the new place turns the same move', () => {
    expect([putOffForDrawing({ ...GLIDING, sinceLeft: 250 }), putOffForDrawing({ ...GLIDING, sinceLeft: 251 })]).toEqual([false, true])
  })
})

describe('drawnAtThisLook: whether a card that has come onto the page is drawn', () => {
  /** A look a moment after the interface came back: all the card is placed by has come, and the ring stands where it stood a look ago. */
  const ROUND_PLAY = 'left: 447px; top: 646px;'
  const COME: Coming = { age: 80, underPointer: false, keyboardComes: false, came: true, ring: ROUND_PLAY, ringBefore: ROUND_PLAY }

  it('is not, while the ring it goes to next is on its way or the camera still draws for the stage as it was', () => {
    expect(drawnAtThisLook({ ...COME, came: false, ringBefore: null })).toBe(false)
  })

  it('is not at the first look at which all has come: a ring round a shape follows the camera a frame behind', () => {
    expect([drawnAtThisLook({ ...COME, ringBefore: null }), drawnAtThisLook({ ...COME, ringBefore: 'left: 247px; top: 646px;' })]).toEqual([false, false])
  })

  it('is, once all has come and the ring has stood in one place for two looks running; with no ring to show as with one', () => {
    expect([drawnAtThisLook(COME), drawnAtThisLook({ ...COME, ring: '', ringBefore: '' })]).toEqual([true, true])
  })

  it('is at once under a pointer that rests where it stood, whatever is still to come: the next press must find it', () => {
    expect(drawnAtThisLook({ age: 0, underPointer: true, keyboardComes: false, came: false, ring: '', ringBefore: null })).toBe(true)
  })

  it('is at once when the keyboard comes to it, whatever is still to come: a card that is not drawn takes no keyboard, and the key is not lost', () => {
    expect(drawnAtThisLook({ age: 0, underPointer: false, keyboardComes: true, came: false, ring: '', ringBefore: null })).toBe(true)
  })

  it('is after 600 ms at the latest: what has not come by then is given up', () => {
    const never: Coming = { ...COME, came: false, ringBefore: null }

    expect([drawnAtThisLook({ ...never, age: 599 }), drawnAtThisLook({ ...never, age: 600 })]).toEqual([false, true])
  })
})

describe('putOffWhileHeld: a placing that is due while the pointer rests on the card', () => {
  it('is put off for as long as the pointer rests there, and owed', () => {
    expect(putOffWhileHeld(true, true, false)).toEqual({ anew: false, owed: true })
    expect(putOffWhileHeld(false, true, true)).toEqual({ anew: false, owed: true })
  })

  it('is done once the pointer has left the card, and owed no longer', () => {
    expect(putOffWhileHeld(false, false, true)).toEqual({ anew: true, owed: false })
  })

  it('changes nothing for a card no pointer rests on', () => {
    expect([putOffWhileHeld(true, false, false), putOffWhileHeld(false, false, false), putOffWhileHeld(false, true, false)]).toEqual([
      { anew: true, owed: false },
      { anew: false, owed: false },
      { anew: false, owed: false },
    ])
  })
})
