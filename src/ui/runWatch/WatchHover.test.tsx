// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { Mesh } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCommands, runCommand } from '../../commands/registry'
import { lineWithReviewer } from '../../factory/engine/testcases'
import { DAY, factoryDoc, scenario } from '../../factory/engine/testkit'
import { setBreakMarks } from '../../scene/breakpoints/markAt'
import { setTextBoxes } from '../../scene/factory/stageText'
import { TO_BREAKPOINT } from '../breakpoints/ids'
import type { Box } from '../kit/placement'
import { cardStaysMs } from '../settings/cardStayChoices'
import { AGENT, card, now, onWindow, pointAt, rest, says, sceneSays, theCardOnAPage, wait } from '../whatIs/testing/cardOnPage'
import { shortRows, watchRows } from './rows'
import type { WatchFacts } from './rows'
import { arrivalsThere, factsAt, madeRun, stopOf } from './testkit'
import { WatchHover } from './WatchHover'

const page = vi.hoisted(() => ({ stands: true, facts: null as unknown, stage: null as unknown, shape: null as unknown }))
vi.mock('../../factory/breakStop', async (original) => ({ ...(await original<typeof import('../../factory/breakStop')>()), runStandsAtStop: () => page.stands }))
vi.mock('../../scene/interaction/stage', async (original) => ({ ...(await original<typeof import('../../scene/interaction/stage')>()), isOnStage: () => true, stageOrigin: () => ({ left: 0, top: 0 }) }))
vi.mock('./facts', () => ({ stopFacts: () => (page.stands ? page.facts : null) }))
vi.mock('../whatIs/onStage', async (original) => ({ ...(await original<typeof import('../whatIs/onStage')>()), stageOnScreen: () => page.stage, shapeOnScreen: () => page.shape }))
vi.mock('../layerSign/box', () => ({ layerSignBox: (): Box | null => null }))
// The maker of the small picture is src/ui/diagramPicture's own to test: here a row draws its empty plate.
vi.mock('../diagramPicture/usePicture', () => ({ loadPictureMaker: async () => () => null, usePicture: () => null }))

/*
 * The hover of a paused breakpoint and the rows on the stopped shape's card, on a page without layout and
 * without a scene: the card "What … is" as its own tests mount it, the hover beside it, the mark handed over as
 * BreakMarks hands it, and a made run stopped at the shape "agent" of the page's drawing ("Coding agent").
 */

const made = madeRun(factoryDoc(lineWithReviewer().shapes, lineWithReviewer().connectors), scenario({ load: 'stream', clock: { lasts: DAY } }))
const facts: WatchFacts = factsAt(made, stopOf(made, arrivalsThere(made, 'agent')[3]))
const list = watchRows(facts)

/** The mark of the stop: 34 x 33 px at (300, 200). */
function markDrawn(): void {
  const mesh = new Mesh()
  mesh.userData.standing = { shape: 'agent' }
  mesh.userData.box = { x: 300, y: 200, width: 34, height: 33 }
  setBreakMarks([], mesh)
}
const ontoMark = () => onWindow(new MouseEvent('pointermove', { clientX: 317, clientY: 216 }))
const hover = () => document.querySelector<HTMLElement>('.watch-hover')
const linesOf = (within: Element | null): string[] => [...(within?.querySelectorAll('.watch-row') ?? [])].map((row) => row.textContent ?? '')

theCardOnAPage()

let host: HTMLElement
let root: Root
beforeEach(() => {
  page.stands = true
  page.facts = facts
  page.stage = null
  page.shape = null
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(createElement(WatchHover)))
  act(markDrawn)
})
afterEach(() => {
  act(() => setBreakMarks([], null))
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

describe('the pointer at rest on the mark of the stop', () => {
  it('brings the hover with no press: the shape and the piece of work, then the short rows of the watch, to the letter', () => {
    ontoMark()
    expect(hover()).toBeNull()
    rest()
    expect(hover()?.querySelector('.watch-head__shape')?.textContent).toBe('Coding agent')
    expect(hover()?.querySelector('.watch-head__work')?.textContent).toBe(list.head.work)
    expect(list.head.work).not.toBe('')
    expect(linesOf(hover())).toEqual(shortRows(list.rows, { room: false }))
    expect(linesOf(hover())).toHaveLength(4)
    expect(hover()?.textContent).not.toContain('Paused')
  })

  it('no card of what lies under the mark comes: one pointer, one card', () => {
    ontoMark()
    sceneSays('agent')
    rest()
    expect(hover()).not.toBeNull()
    expect(card()).toBeNull()
  })

  it('before a room it has the room’s three rows and wears a caption’s sizes', () => {
    now({ presenting: true })
    ontoMark()
    rest()
    expect(linesOf(hover())).toEqual(shortRows(list.rows, { room: true }))
    expect(linesOf(hover()).length).toBeLessThanOrEqual(3)
    expect(hover()?.hasAttribute('data-audience')).toBe(true)
  })

  it('a key takes it away at once', () => {
    ontoMark()
    rest()
    onWindow(new KeyboardEvent('keydown', { key: 'p' }))
    expect(hover()).toBeNull()
  })

  it('it is gone the moment the run no longer stands at the stop', () => {
    ontoMark()
    rest()
    page.stands = false
    act(() => setBreakMarks([], null))
    expect(hover()).toBeNull()
  })
})

describe('the pointer at rest on the face of the stopped shape', () => {
  it('brings the card "What … is" with the same rows at its head under "At this stop", its own sentence under them, and no second card', () => {
    pointAt('agent')
    rest()
    const head = card()?.firstElementChild
    expect(head?.className).toBe('watch-stop')
    expect(head?.querySelector('.watch-at')?.textContent).toBe('At this stop')
    expect(linesOf(head ?? null)).toEqual(shortRows(list.rows, { room: false }))
    expect(says()).toEqual(AGENT)
    expect(hover()).toBeNull()
  })

  it('the card of another shape, and of this one once the run has gone on, is as it was', () => {
    pointAt('box')
    rest()
    expect(card()).not.toBeNull()
    expect(card()?.querySelector('.watch-stop')).toBeNull()
    page.stands = false
    pointAt('agent')
    rest()
    expect(says()).toEqual(AGENT)
    expect(card()?.querySelector('.watch-stop')).toBeNull()
  })

  it('from the face into the reach of the mark: the card goes, and after the rest the hover alone is on the page', () => {
    pointAt('agent')
    rest()
    expect(card()).not.toBeNull()
    ontoMark()
    expect(card()).toBeNull()
    expect(hover()).toBeNull()
    rest()
    expect(hover()).not.toBeNull()
    expect(card()).toBeNull()
  })

  it('from the mark onto the face: the card that comes takes the hover away', () => {
    ontoMark()
    rest()
    expect(hover()).not.toBeNull()
    pointAt('agent')
    rest()
    expect(card()?.querySelector('.watch-stop')).not.toBeNull()
    expect(hover()).toBeNull()
  })
})

describe('where the hover stands', () => {
  const sized = (width: number, height: number): void => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(width)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(height)
  }

  const stands = () => [hover()?.style.left, hover()?.style.top]
  // What a case put on the page goes with it, also where the case failed: the next one meets a page of its own.
  afterEach(() => {
    for (const left of document.querySelectorAll('.chrome-toast, .chrome-toasts')) left.remove()
    setTextBoxes('names', [])
  })
  /** The message of a stop as the chrome draws it: on all three places under the box round the shape and its mark. */
  const stopMessage = (box = new DOMRect(382, 300, 272, 32)): HTMLElement => {
    const message = document.createElement('div')
    message.className = 'chrome-toast'
    message.getBoundingClientRect = () => box
    return message
  }

  it('under the box round the stopped shape and its mark, at its middle, 8 px off, whole on the stage and on neither', () => {
    page.stage = { left: 0, top: 0, width: 1280, height: 720 }
    page.shape = { left: 320, top: 210, width: 120, height: 80 }
    sized(324, 100)
    ontoMark()
    rest()
    // The box round the two: 300 to 440 across, 200 to 290 down.
    expect([hover()?.style.left, hover()?.style.top]).toEqual(['208px', '298px'])
    expect(hover()?.hasAttribute('data-placing')).toBe(false)
    expect(hover()?.dataset.form).toBe('whole')
  })

  it('KEEPS OFF A MESSAGE OF THE APP: with the stop’s message on the places under the shape it stands above it, whole, and says every row', () => {
    page.stage = { left: 0, top: 0, width: 1280, height: 720 }
    page.shape = { left: 320, top: 210, width: 120, height: 80 }
    sized(324, 100)
    const message = stopMessage()
    document.body.append(message)
    ontoMark()
    rest()
    message.remove()
    // Above the box round the two (its top at 200), 8 px off, 100 px high.
    expect(stands()).toEqual(['208px', '92px'])
    expect(hover()?.dataset.form).toBe('whole')
    expect(linesOf(hover())).toEqual(shortRows(list.rows, { room: false, form: 'whole' }))
  })

  it('NEAR AN EDGE OF THE STAGE, with the message on the places under the shape and no room above or beside: it is pushed along under the shape until it is whole on the stage, clear of the message, and says every row', () => {
    // The stage begins 20 px above the shape and ends 112 px right of it: from the shape's left edge the hover would be cut by the stage's right edge.
    // On this stage the mark stands 190 px lower, at 390 to 423 down: the box round the two is 300 to 440 across, 210 to 423 down.
    page.stage = { left: 0, top: 190, width: 560, height: 500 }
    page.shape = { left: 320, top: 210, width: 120, height: 80 }
    sized(324, 100)
    // On the places under the shape's middle (208 to 532 across) and up to its right edge (116 to 440), near and further.
    const message = stopMessage(new DOMRect(100, 431, 120, 200))
    document.body.append(message)
    ontoMark()
    rest()
    message.remove()
    // Up to the stage's right edge, 8 px off it: 228 to 552 across, 8 px under the box round the shape and its mark.
    expect(stands()).toEqual(['228px', '431px'])
    expect(hover()?.dataset.form).toBe('whole')
  })

  it('NEVER SHORTENED FOR A MESSAGE: where no whole place is clear of the messages it keeps every row at the place it would take with none, drawn over the message', () => {
    page.stage = { left: 0, top: 0, width: 1280, height: 720 }
    page.shape = { left: 320, top: 210, width: 120, height: 80 }
    sized(324, 100)
    // A message on every place of the stage.
    const message = stopMessage(new DOMRect(0, 0, 1280, 720))
    document.body.append(message)
    ontoMark()
    rest()
    message.remove()
    expect(stands()).toEqual(['208px', '298px'])
    expect(hover()?.dataset.form).toBe('whole')
    // Over the message, never under it: its layer is the messages' and one more.
    expect(readFileSync('src/ui/runWatch/watch.css', 'utf8')).toMatch(/\.watch-hover \{[^}]*z-index: calc\(var\(--z-toast\) \+ 1\);/)
  })

  it('NEVER SHORTENED FOR THE STOPPED SHAPE’S OWN NAME: where that name alone is in the way of every row it is drawn over the name, which its head says', () => {
    // The stage ends 112 px right of the shape and 159 px under the mark: under the box round the two (300 to 440 across, 210 to 423 down) is the one row of places.
    page.stage = { left: 0, top: 190, width: 560, height: 400 }
    page.shape = { left: 320, top: 210, width: 120, height: 80 }
    sized(324, 100)
    // The shape's own name, in hand, hangs 3 px under that box, across every place under it (window: 250 to 490 across, 426 to 442 down).
    setTextBoxes('hand', [{ x: 250, y: 236, width: 240, height: 16 }])
    ontoMark()
    rest()
    setTextBoxes('hand', [])
    expect(stands()).toEqual(['208px', '431px'])
    expect(hover()?.dataset.form).toBe('whole')
  })

  it('a neighbour’s name that hangs at the stopped shape is still never lain on while a place is free: there a shorter form is asked for', () => {
    page.stage = { left: 0, top: 190, width: 560, height: 400 }
    page.shape = { left: 320, top: 210, width: 120, height: 80 }
    sized(324, 100)
    // The same box as the own name of the case above, but of the book of the other names: another shape's.
    setTextBoxes('names', [{ x: 250, y: 236, width: 240, height: 16 }])
    ontoMark()
    rest()
    setTextBoxes('names', [])
    expect(hover()?.dataset.form).toBe('nowOnly')
  })

  /** The list the chrome draws the app's messages in, on the page for one case. */
  const messageList = (): HTMLElement => {
    const messages = document.createElement('div')
    messages.className = 'chrome-toasts'
    document.body.append(messages)
    return messages
  }
  /** The stage and the shape of the cases above that leave room on every side, and those where a name that hangs under the shape takes the one row of places. */
  const roomy = (): void => {
    page.stage = { left: 0, top: 0, width: 1280, height: 720 }
    page.shape = { left: 320, top: 210, width: 120, height: 80 }
    sized(324, 100)
  }
  const narrow = (): void => {
    page.stage = { left: 0, top: 190, width: 560, height: 400 }
    page.shape = { left: 320, top: 210, width: 120, height: 80 }
    sized(324, 100)
  }
  const NEIGHBOURS_NAME = [{ x: 250, y: 236, width: 240, height: 16 }]

  it('A MESSAGE THAT COMES, IS MOVED OR GOES WHILE IT IS UP MOVES IT BY NO PIXEL AND TAKES NO ROW FROM IT: it keeps its place, the message under it', async () => {
    roomy()
    const messages = messageList()
    ontoMark()
    rest()
    expect(stands()).toEqual(['208px', '298px'])
    // The stop's message comes onto that very place, the chrome lifts its list, and the message goes.
    const message = stopMessage()
    await act(async () => messages.append(message))
    expect(stands()).toEqual(['208px', '298px'])
    await act(async () => void (messages.style.transform = 'translateY(-40px)'))
    expect(stands()).toEqual(['208px', '298px'])
    await act(async () => message.remove())
    expect(stands()).toEqual(['208px', '298px'])
    expect(linesOf(hover())).toEqual(shortRows(list.rows, { room: false, form: 'whole' }))
  })

  it('in a shorter form for a neighbour’s name that still hangs there, it keeps that form and its place when a message comes and goes', async () => {
    narrow()
    const messages = messageList()
    setTextBoxes('names', NEIGHBOURS_NAME)
    ontoMark()
    rest()
    const stood = stands()
    expect(hover()?.dataset.form).toBe('nowOnly')
    const message = stopMessage()
    await act(async () => messages.append(message))
    expect([hover()?.dataset.form, stands()]).toEqual(['nowOnly', stood])
    await act(async () => message.remove())
    expect([hover()?.dataset.form, stands()]).toEqual(['nowOnly', stood])
  })

  it('a new rest, after the pointer left for as long as a card stays, is placed anew: clear of a message that came meanwhile', () => {
    roomy()
    ontoMark()
    rest()
    expect(stands()).toEqual(['208px', '298px'])
    onWindow(new MouseEvent('pointermove', { clientX: 900, clientY: 600 }))
    wait(cardStaysMs() as number)
    expect(hover()).toBeNull()
    const message = stopMessage()
    document.body.append(message)
    ontoMark()
    rest()
    expect(stands()).toEqual(['208px', '92px'])
  })

  describe('"to the next pause" by its key where no work arrives at a breakpoint any more: the hover the command gives back', () => {
    // The command as the breakpoints' seat registers it, at the day's last stop: it finds none ahead and leaves the run where it is.
    beforeEach(() => registerCommands([{ id: TO_BREAKPOINT, title: 'To the next pause', group: 'Help', run: () => {} }]))
    /** The key and its command as a browser has them, in two drawings: the hover is off the page between them. */
    const keyThenCommand = (between: () => void): void => {
      onWindow(new KeyboardEvent('keydown', { key: 'j', altKey: true }))
      expect(hover()).toBeNull()
      between()
      act(() => void runCommand(TO_BREAKPOINT))
    }

    it('STANDS WHERE IT STOOD, with every row, though the command’s own message came onto that place meanwhile', () => {
      roomy()
      ontoMark()
      rest()
      expect(stands()).toEqual(['208px', '298px'])
      const message = stopMessage()
      keyThenCommand(() => document.body.append(message))
      expect(stands()).toEqual(['208px', '298px'])
      expect(hover()?.hasAttribute('data-placing')).toBe(false)
      expect(linesOf(hover())).toEqual(shortRows(list.rows, { room: false, form: 'whole' }))
    })

    it('HAS THE FORM IT HAD: one that stood in a shorter form is given back in that form at its place, though what it was shortened for has gone', () => {
      narrow()
      setTextBoxes('names', NEIGHBOURS_NAME)
      ontoMark()
      rest()
      const stood = stands()
      expect(hover()?.dataset.form).toBe('nowOnly')
      keyThenCommand(() => setTextBoxes('names', []))
      expect([hover()?.dataset.form, stands()]).toEqual(['nowOnly', stood])
      expect(hover()?.hasAttribute('data-placing')).toBe(false)
    })

    it('a rest after that hover has gone is placed anew, in the whole form', () => {
      narrow()
      setTextBoxes('names', NEIGHBOURS_NAME)
      ontoMark()
      rest()
      keyThenCommand(() => setTextBoxes('names', []))
      onWindow(new MouseEvent('pointermove', { clientX: 900, clientY: 600 }))
      wait(cardStaysMs() as number)
      expect(hover()).toBeNull()
      ontoMark()
      rest()
      expect(hover()?.dataset.form).toBe('whole')
    })
  })

  it('THE LAST RESORT IS A SHORTER FORM, NEVER NOTHING: with no free place it sheds the run so far, then all but the shape now, and stands', () => {
    page.stage = { left: 0, top: 0, width: 1280, height: 720 }
    // A shape that fills the stage: every place lies on it.
    page.shape = { left: 0, top: 0, width: 1280, height: 720 }
    sized(324, 100)
    ontoMark()
    rest()
    expect(hover()?.dataset.form).toBe('nowOnly')
    expect(linesOf(hover())).toEqual(shortRows(list.rows, { room: false, form: 'nowOnly' }))
    expect(hover()?.hasAttribute('data-placing')).toBe(false)
    expect(hover()?.querySelector('.watch-head__shape')?.textContent).toBe('Coding agent')
  })
})
