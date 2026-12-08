// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../commands/meta'
import { registerCommands, runCommand, unregisterCommands } from '../../commands/registry'
import { useUI } from '../../store/uiStore'
import { chooseCardStay, resetCardStay } from '../settings/cardStayChoices'
import { cardStands, handCameFrom, handsNow, letGoOfPointed, lookAgainUnderPointer, movedUnderPointer, onHands, restedElsewhere, restStillAhead } from './hands'
import { CARD_STAYS, USUAL_STAY_MS } from './staysFor'

/*
 * What a person's hands did last, heard from the page itself: real events on the window, and the registry
 * telling that a command ran. The commands here stand in for the real ones by their ids; what each selects is
 * the test's own.
 */

const select = (nodeIds: string[], edgeIds: string[] = []) => useUI.setState({ selection: { nodeIds, edgeIds } })

const COMMANDS = splitDefs([
  { id: 'select.next', title: 'Select the next shape', group: 'Select', run: () => select(['b']) },
  { id: 'select.left', title: 'Select the shape to the left', group: 'Select', run: () => select(['c']) },
  { id: 'select.all', title: 'Select all', group: 'Select', run: () => select(['a', 'b', 'c']) },
  { id: 'edit.duplicate', title: 'Duplicate', group: 'Edit', run: () => select(['d']) },
])

const press = (type: 'keydown' | 'pointerdown' | 'pointerup' | 'wheel') => window.dispatchEvent(new Event(type))
const movePointerTo = (clientX: number, clientY: number, buttons = 0) => window.dispatchEvent(new MouseEvent('pointermove', { clientX, clientY, buttons }))
const pointAt = (nodeId: string | null) => useUI.getState().setHovered({ nodeId })

let heard: ReturnType<typeof vi.fn<() => void>>
let stop: () => void

beforeEach(() => {
  registerCommands(COMMANDS)
  select([])
  pointAt(null)
  heard = vi.fn<() => void>()
  stop = onHands(heard)
})

afterEach(() => {
  stop()
  unregisterCommands(COMMANDS.map((command) => command.id))
  select([])
  pointAt(null)
})

describe('where the hand came from', () => {
  it('is nowhere before the hand has gone any way', () => {
    expect(handCameFrom()).toBeNull()

    movePointerTo(100, 100)
    movePointerTo(104, 102)

    expect(handCameFrom()).toBeNull()
  })

  it('is a place the pointer left a moment before it came to rest, some way behind it however small its last moves were', () => {
    movePointerTo(100, 100)
    movePointerTo(140, 100)
    movePointerTo(180, 100)
    movePointerTo(181, 100)
    movePointerTo(182, 101)

    expect(handCameFrom()).toEqual({ x: 140, y: 100 })
  })

  it('is forgotten once nobody asks about the hands', () => {
    movePointerTo(100, 100)
    movePointerTo(140, 100)
    stop()

    expect(handCameFrom()).toBeNull()
    stop = onHands(heard)
  })
})

describe('the shape a walk by keys arrived at', () => {
  it.each([
    ['select.next', 'b'],
    ['select.left', 'c'],
  ])('is the one selected shape after %s', (command, shape) => {
    runCommand(command)

    expect(handsNow().walkedTo).toBe(shape)
    expect(heard).toHaveBeenCalled()
  })

  it('is none after a command that is no walk, whatever it selects', () => {
    runCommand('edit.duplicate')

    expect(handsNow().walkedTo).toBeNull()
  })

  it('is none where the walk leaves more than one shape selected', () => {
    useUI.setState({ selection: { nodeIds: ['a'], edgeIds: ['e'] } })
    const selectsMore = splitDefs([{ id: 'select.previous', title: 'Select the previous shape', group: 'Select', run: () => select(['a', 'b']) }])
    registerCommands(selectsMore)

    runCommand('select.previous')

    expect(handsNow().walkedTo).toBeNull()
    unregisterCommands(['select.previous'])
  })

  it.each(['keydown', 'pointerdown', 'wheel'] as const)('is let go at the next %s', (type) => {
    runCommand('select.next')

    press(type)

    expect(handsNow().walkedTo).toBeNull()
  })

  it('is let go when the pointer moves, were it one pixel, and kept when a move of no distance comes from a page that changed under it', () => {
    movePointerTo(40, 40)
    runCommand('select.next')

    movePointerTo(40, 40)
    expect(handsNow().walkedTo).toBe('b')

    movePointerTo(41, 40)
    expect(handsNow().walkedTo).toBeNull()
  })
})

describe('the pointed shape whose card was let go', () => {
  it.each(['keydown', 'pointerdown', 'pointerup', 'wheel'] as const)('is the shape the pointer is on at a %s', (type) => {
    pointAt('a')

    press(type)

    expect(handsNow().letGoAt).toBe('a')
  })

  it('stays let go while the pointer moves about on that shape', () => {
    pointAt('a')
    press('keydown')

    movePointerTo(12, 12)

    expect(handsNow().letGoAt).toBe('a')
  })

  it('is forgotten when the hand takes the pointer off the shape: to none, or to another', () => {
    pointAt('a')
    press('keydown')
    movePointerTo(12, 12)
    pointAt(null)
    expect(handsNow().letGoAt).toBeNull()

    pointAt('a')
    press('keydown')
    movePointerTo(90, 12)
    pointAt('b')
    expect(handsNow().letGoAt).toBeNull()
  })

  it('stays let go through a press that takes the hover for a moment and gives it back', () => {
    pointAt('a')
    press('pointerdown')

    pointAt(null)
    pointAt('a')
    press('pointerup')

    expect(handsNow().letGoAt).toBe('a')
  })

  it('a shape that comes under a pointer at rest is let go as well: after a zoom, after a walk’s slide', () => {
    pointAt('a')
    press('wheel')

    pointAt('b')

    expect(handsNow().letGoAt).toBe('b')
  })

  it('a shape a drag ends on was not pointed at', () => {
    pointAt(null)
    press('pointerdown')
    movePointerTo(200, 80, 1)
    pointAt('c')
    press('pointerup')

    expect(handsNow().letGoAt).toBe('c')
  })
})

/*
 * The scene looks again where the pointer rests when it is asked to (`lookAgainUnderPointer`): here the test
 * says what it finds there, as the scene does through the store.
 */
describe('what the scene finds when it looks again under a pointer at rest', () => {
  beforeEach(() => {
    movePointerTo(12, 12)
    pointAt('a')
    lookAgainUnderPointer()
  })

  it('lets nothing go where the shape is still there, or where nothing is', () => {
    expect(handsNow().letGoAt).toBeNull()

    pointAt(null)
    expect(handsNow().letGoAt).toBeNull()
  })

  it('another shape there was not pointed at: it is let go, though the hand moved before the scene was asked', () => {
    pointAt('b')

    expect(handsNow().letGoAt).toBe('b')
  })

  it('the smallest move of the hand points at the shape that came under the pointer: one pixel', () => {
    pointAt('b')

    movePointerTo(13, 12)

    expect(handsNow().letGoAt).toBeNull()
  })

  it('a move of no distance is not the hand’s: the shape stays let go, and so does one the scene finds at it', () => {
    pointAt('b')

    movePointerTo(12, 12)
    expect(handsNow().letGoAt).toBe('b')

    pointAt('c')
    expect(handsNow().letGoAt).toBe('c')
  })

  it('the hand’s first move counts where the scene has not looked yet: one pixel, and the shape under the pointer then is pointed at', () => {
    movePointerTo(13, 12)
    pointAt('b')
    movePointerTo(15, 12)

    expect(handsNow().letGoAt).toBeNull()
  })

  it('a click on the shape that came under the pointer makes it the hand’s own: it stays let go while the pointer moves about on it', () => {
    pointAt('b')
    press('pointerdown')
    press('pointerup')

    movePointerTo(14, 12)

    expect(handsNow().letGoAt).toBe('b')
  })
})

describe('a shape that was let go at a press and then carried from under the pointer', () => {
  it('is pointed at again when the hand goes to where it stands now', () => {
    movePointerTo(12, 12)
    pointAt('a')
    press('pointerdown')
    press('pointerup')
    lookAgainUnderPointer()
    pointAt(null)
    expect(handsNow().letGoAt).toBe('a')

    movePointerTo(40, 12)
    pointAt('a')

    expect(handsNow().letGoAt).toBeNull()
  })
})

describe('listening to the page', () => {
  it('ends when nobody asks any more: the hands are at rest and the page is no longer heard', () => {
    pointAt('a')
    press('keydown')
    stop()

    expect(handsNow()).toEqual({ letGoAt: null, walkedTo: null, keptAt: null })
    runCommand('select.next')
    press('keydown')
    expect(handsNow()).toEqual({ letGoAt: null, walkedTo: null, keptAt: null })

    // Asked again for the tests that follow: `afterEach` stops it once more.
    stop = onHands(heard)
  })
})

describe('a card that can be pressed, which the pointer may go onto', () => {
  let card: HTMLElement
  let gone: () => void

  /** The shape whose card is kept. */
  const kept = () => {
    const at = handsNow().keptAt
    return at && 'node' in at ? at.node : null
  }
  const enter = () => card.dispatchEvent(new Event('pointerenter'))
  const leave = () => card.dispatchEvent(new Event('pointerleave'))
  const pressOn = (target: Element | null, type: 'pointerdown' | 'pointerup') => target?.dispatchEvent(new MouseEvent(type, { bubbles: true }))

  beforeEach(() => {
    vi.useFakeTimers()
    card = document.body.appendChild(document.createElement('div'))
    card.appendChild(document.createElement('button'))
    // Where the card stands in the window: 60 px under the pointer's rest on its shape, as in 3D, where the shape's name lies between the two.
    card.getBoundingClientRect = () => ({ left: 100, top: 100, right: 400, bottom: 220 }) as DOMRect
    // The hand brought the pointer to the shape: it is pointed at.
    movePointerTo(250, 40)
    pointAt('a')
    gone = cardStands({ node: 'a' }, card)
  })

  afterEach(() => {
    gone()
    card.remove()
    vi.useRealTimers()
  })

  it('is not kept while the pointer is still on its shape', () => {
    expect(kept()).toBeNull()
  })

  it('nothing changes for as long as the pointer is on its shape: no clock runs there', () => {
    const before = handsNow()
    vi.advanceTimersByTime(20 * USUAL_STAY_MS)

    expect(handsNow()).toBe(before)
  })

  it('goes once the pointer has been away from both its shape and the card for a second, and not before', () => {
    pointAt(null)
    vi.advanceTimersByTime(USUAL_STAY_MS - 1)
    expect(kept()).toBe('a')

    vi.advanceTimersByTime(1)
    expect(kept()).toBeNull()
  })

  it('stays where the pointer comes back onto its shape before the second is over: the clock is forgotten, and begins anew when the pointer leaves again', () => {
    pointAt(null)
    vi.advanceTimersByTime(USUAL_STAY_MS - 100)
    pointAt('a')
    vi.advanceTimersByTime(20 * USUAL_STAY_MS)
    expect(kept()).toBe('a')

    pointAt(null)
    vi.advanceTimersByTime(USUAL_STAY_MS - 1)
    expect(kept()).toBe('a')
    vi.advanceTimersByTime(1)
    expect(kept()).toBeNull()
  })

  it('is kept for as long as the pointer is inside it', () => {
    pointAt(null)
    enter()
    vi.advanceTimersByTime(20 * USUAL_STAY_MS)

    expect(kept()).toBe('a')
  })

  it('a hand that pauses on its way to the card loses nothing: it may take all but the last moment of the second', () => {
    pointAt(null)
    vi.advanceTimersByTime(USUAL_STAY_MS - 1)
    enter()
    vi.advanceTimersByTime(20 * USUAL_STAY_MS)

    expect(kept()).toBe('a')
  })

  it('goes a second after the pointer has left the card, and stays where the pointer comes back into it before that', () => {
    pointAt(null)
    enter()
    leave()
    vi.advanceTimersByTime(USUAL_STAY_MS - 1)
    expect(kept()).toBe('a')
    enter()
    vi.advanceTimersByTime(20 * USUAL_STAY_MS)
    expect(kept()).toBe('a')

    leave()
    vi.advanceTimersByTime(USUAL_STAY_MS)
    expect(kept()).toBeNull()
  })

  it('off the card and onto its shape the pointer is still on one of the two: no clock runs until it has left the shape as well', () => {
    pointAt(null)
    enter()
    pointAt('a')
    leave()
    vi.advanceTimersByTime(20 * USUAL_STAY_MS)
    expect(kept()).toBe('a')

    pointAt(null)
    vi.advanceTimersByTime(USUAL_STAY_MS - 1)
    expect(kept()).toBe('a')
    vi.advanceTimersByTime(1)
    expect(kept()).toBeNull()
  })

  it('is not brought back by a move toward it once it has gone', () => {
    pointAt(null)
    vi.advanceTimersByTime(USUAL_STAY_MS)
    movePointerTo(250, 90)

    expect(kept()).toBeNull()
  })

  it('is kept while the pointer goes on to another shape, and gives way at once when the pointer has rested there', () => {
    pointAt('b')
    expect(kept()).toBe('a')

    restedElsewhere()
    expect(kept()).toBeNull()
  })

  it('does not give way to what lies under it while the pointer is inside it', () => {
    pointAt(null)
    enter()
    restedElsewhere()

    expect(kept()).toBe('a')
  })

  describe('a hand on its way to the card', () => {
    /** Where the pointer leaves its shape: 106 px to the right of the card, as far as a card stands from its shape in 3D. */
    const FAR = { x: 506, y: 160 }
    /** The pointer goes `px` nearer to the card (further from it where `px` is under zero) every `ms`, `steps` times, from `from`. */
    const walks = (steps: number, px: number, ms: number, from = FAR.x): void => {
      for (let step = 1; step <= steps; step++) {
        movePointerTo(from - step * px, FAR.y)
        vi.advanceTimersByTime(ms)
      }
    }

    beforeEach(() => {
      movePointerTo(FAR.x, FAR.y)
      pointAt(null)
    })

    it('arrives after a walk of three seconds: every move nearer to the card begins the second anew', () => {
      walks(53, 2, 57)
      expect(kept()).toBe('a')

      enter()
      vi.advanceTimersByTime(20 * USUAL_STAY_MS)
      expect(kept()).toBe('a')
    })

    it('that stops for longer than the second loses the card: the second runs from its last move nearer', () => {
      walks(10, 4, 50)
      vi.advanceTimersByTime(USUAL_STAY_MS - 50 - 1)
      expect(kept()).toBe('a')

      vi.advanceTimersByTime(1)
      expect(kept()).toBeNull()
    })

    it('that walks away from the card loses it a second after it left the shape, however it moves', () => {
      walks(9, -10, 100)
      vi.advanceTimersByTime(USUAL_STAY_MS - 900 - 1)
      expect(kept()).toBe('a')

      vi.advanceTimersByTime(1)
      expect(kept()).toBeNull()
    })

    it('that trembles by a pixel or two where it stands is not on its way: the second runs', () => {
      for (let move = 0; move < 9; move++) {
        movePointerTo(FAR.x - (move % 2 === 0 ? 2 : 0), FAR.y + (move % 2))
        vi.advanceTimersByTime(100)
      }
      vi.advanceTimersByTime(USUAL_STAY_MS - 900 - 1)
      expect(kept()).toBe('a')

      vi.advanceTimersByTime(1)
      expect(kept()).toBeNull()
    })

    it('that turns back toward the card after it went away is on its way again: nearer than it was, not nearer than it ever came', () => {
      walks(5, -10, 100)
      walks(3, 4, 100, FAR.x + 50)
      vi.advanceTimersByTime(USUAL_STAY_MS - 100 - 1)
      expect(kept()).toBe('a')

      vi.advanceTimersByTime(1)
      expect(kept()).toBeNull()
    })

    describe('does not rest on what it crosses, nor on what lies under a pause on its way: how much longer the rest on another item is', () => {
      afterEach(() => resetCardStay())

      it('the whole second the card stays at a move nearer to the card, and less of it the longer the pointer has stopped since: none at the moment the card goes', () => {
        walks(3, 4, 50)
        expect(restStillAhead()).toBe(USUAL_STAY_MS - 50)

        vi.advanceTimersByTime(USUAL_STAY_MS - 50 - 1)
        expect(restStillAhead()).toBe(1)
        vi.advanceTimersByTime(1)
        expect(restStillAhead()).toBe(0)
        expect(kept()).toBeNull()
      })

      it('the time a person chose in Settings: two seconds', () => {
        chooseCardStay('two')
        walks(3, 4, 50)

        expect(restStillAhead()).toBe(2000 - 50)
      })

      it('no end by the clock where the card stays until the person moves on: no pause on the way gives it away', () => {
        chooseCardStay('untilMovedOn')
        walks(3, 4, 50)
        vi.advanceTimersByTime(600 * USUAL_STAY_MS)

        expect(restStillAhead()).toBe(Infinity)
        expect(kept()).toBe('a')
      })

      it('none once the hand has turned away from the card by more than a tremble, however slowly: it rests on what it lies on', () => {
        walks(3, 4, 10)
        movePointerTo(FAR.x - 12 + 2, FAR.y)
        expect(restStillAhead()).toBeGreaterThan(0)

        walks(3, -1, 10, FAR.x - 12)
        expect(restStillAhead()).toBe(0)
      })

      it('none for a hand that goes away from the card and then trembles where it stands: it rests on what it lies on from its arrival', () => {
        walks(4, -10, 50)
        movePointerTo(FAR.x + 40 - 2, FAR.y + 1)

        expect(restStillAhead()).toBe(0)
      })

      it.each([
        ['is in the card', () => enter()],
        ['is back on the card’s shape', () => pointAt('a')],
        ['has rested on another shape, which took the card', () => restedElsewhere()],
        ['pressed a key, which let the card go', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))],
        ['stopped until the card went', () => vi.advanceTimersByTime(USUAL_STAY_MS)],
      ])('none once the hand %s', (_what, then) => {
        walks(3, 4, 10)
        expect(restStillAhead()).toBeGreaterThan(0)

        then()
        expect(restStillAhead()).toBe(0)
      })
    })
  })

  describe('with the time a person chose in Settings', () => {
    afterEach(() => resetCardStay())

    it.each(CARD_STAYS.flatMap((stay) => (stay.ms === null ? [] : [[stay.label, stay.value, stay.ms] as const])))(
      '“%s” runs by the one rule: a move nearer to the card begins that time anew',
      (_label, choice, ms) => {
        chooseCardStay(choice)
        pointAt(null)
        vi.advanceTimersByTime(ms - 1)
        movePointerTo(250, 50)
        vi.advanceTimersByTime(ms - 1)
        expect(kept()).toBe('a')

        vi.advanceTimersByTime(1)
        expect(kept()).toBeNull()
      },
    )

    it('“Until I move on to something else”: a walk toward the card and away from it starts no clock', () => {
      chooseCardStay('untilMovedOn')
      pointAt(null)
      movePointerTo(250, 60)
      movePointerTo(250, 10)
      vi.advanceTimersByTime(600 * USUAL_STAY_MS)

      expect(kept()).toBe('a')
    })

    it('stays for that time: two seconds, and not a moment less', () => {
      chooseCardStay('two')
      pointAt(null)
      vi.advanceTimersByTime(2000 - 1)
      expect(kept()).toBe('a')

      vi.advanceTimersByTime(1)
      expect(kept()).toBeNull()
    })

    it('“Until I move on to something else”: no clock takes it away, a key does', () => {
      chooseCardStay('untilMovedOn')
      pointAt(null)
      vi.advanceTimersByTime(600 * USUAL_STAY_MS)
      expect(kept()).toBe('a')

      press('keydown')
      expect(kept()).toBeNull()
    })
  })

  it.each(['keydown', 'pointerdown', 'wheel'] as const)('a person’s own act elsewhere still takes it at once, well inside the second: %s', (deed) => {
    pointAt(null)
    expect(kept()).toBe('a')

    press(deed)
    expect(kept()).toBeNull()
  })

  it('a press and its release inside the card are no "let go": they press what they are on', () => {
    pointAt(null)
    enter()
    pressOn(card.firstElementChild, 'pointerdown')
    pressOn(card.firstElementChild, 'pointerup')

    expect(kept()).toBe('a')
    expect(handsNow().letGoAt).toBeNull()
  })

  it.each(['keydown', 'pointerdown', 'pointerup', 'wheel'] as const)('goes at once at a %s elsewhere', (type) => {
    pointAt(null)
    enter()
    press(type)

    expect(kept()).toBeNull()
  })

  it('leaves a turn of the wheel inside it to the card, which hands the turn to the stage: it goes at that turn, heard elsewhere', () => {
    pointAt(null)
    enter()
    card.dispatchEvent(new Event('wheel', { bubbles: true }))
    expect(kept()).toBe('a')

    press('wheel')

    expect(kept()).toBeNull()
  })

  it('goes when it asks to be let go: a press on it that was the stage’s', () => {
    pointAt(null)
    enter()
    letGoOfPointed()

    expect(kept()).toBeNull()
  })

  it('goes when its shape has moved away from where the card was put', () => {
    pointAt(null)
    enter()
    lookAgainUnderPointer()

    expect(kept()).toBeNull()
  })

  it('is not kept when the scene finds its shape carried from under a pointer at rest: the hand did not leave it', () => {
    movedUnderPointer()
    pointAt('b')

    expect(kept()).toBeNull()
  })

  it('is kept for the hand that jumps from the shape onto it, though the scene says so before the move is heard and its word was in doubt', () => {
    lookAgainUnderPointer()
    pointAt(null)
    expect(kept()).toBe('a')

    enter()
    vi.advanceTimersByTime(20 * USUAL_STAY_MS)
    expect(kept()).toBe('a')
  })

  it('is kept again once the hand has moved after its shape moved under the pointer: the next leaving is the hand’s', () => {
    movedUnderPointer()
    movePointerTo(251, 40)
    pointAt(null)

    expect(kept()).toBe('a')
  })

  it('is no longer kept once it has left the page, and a clock that was running ends nothing later', () => {
    pointAt(null)
    gone()
    expect(kept()).toBeNull()

    pointAt('a')
    const next = cardStands({ node: 'a' }, card)
    pointAt(null)
    enter()
    vi.advanceTimersByTime(USUAL_STAY_MS)
    expect(kept()).toBe('a')
    next()
  })

  it('a card with nothing to press was never said to stand: nothing is kept when the pointer leaves its shape', () => {
    gone()
    pointAt('a')
    pointAt(null)

    expect(kept()).toBeNull()
  })
})

describe('a connector’s card that can be pressed', () => {
  const pointAtConnector = (edgeId: string | null) => useUI.getState().setHovered({ nodeId: null, edgeId })
  const WIRE = { connector: 'wire' }
  let card: HTMLElement
  let gone: () => void

  beforeEach(() => {
    vi.useFakeTimers()
    card = document.body.appendChild(document.createElement('div'))
    card.getBoundingClientRect = () => ({ left: 100, top: 100, right: 400, bottom: 220 }) as DOMRect
    movePointerTo(250, 40)
    pointAtConnector('wire')
    gone = cardStands(WIRE, card)
  })

  afterEach(() => {
    gone()
    card.remove()
    pointAtConnector(null)
    vi.useRealTimers()
  })

  it('is kept for a second after the pointer has left its connector, as a shape’s is, and no longer', () => {
    pointAtConnector(null)
    vi.advanceTimersByTime(USUAL_STAY_MS - 1)
    expect(handsNow().keptAt).toBe(WIRE)

    vi.advanceTimersByTime(1)
    expect(handsNow().keptAt).toBeNull()
  })

  it('is kept for as long as the pointer is inside it', () => {
    pointAtConnector(null)
    card.dispatchEvent(new Event('pointerenter'))
    vi.advanceTimersByTime(20 * USUAL_STAY_MS)

    expect(handsNow().keptAt).toBe(WIRE)
  })
})
