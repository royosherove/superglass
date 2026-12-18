// @vitest-environment jsdom
import type { RootStore } from '@react-three/fiber'
import { readFileSync } from 'node:fs'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { untoast } from '../commands/context'
import { PRESENTING } from '../commands/present'
import { allCommands, registerCommands, runCommand } from '../commands/registry'
import { closedWithChanges } from '../docTabs/words'
import { sayNoRoom, sayTogether } from '../persistence/replace'
import { bridge } from '../scene/bridge'
import { CAPTION_LINES, captionHeight, captionMetrics, setTextBoxes } from '../scene/factory/stageText'
import { PHASES_BAR } from '../stageRoom/testkit'
import { startShell } from '../store/shellChoice'
import { messageLife, useUI } from '../store/uiStore'
import { barPlacedAnew } from './chrome/barPlaced'
import { asWhereNoFolderCame, folderHasCome, layDoors, OPEN_DIALOG } from './chrome/leanStands'
import { COPY_MESSAGE } from './chrome/ToastCopy'
import { CLEAR } from './chrome/toastPlace'
import type { WindowBox } from './chrome/toastPlace'
import { Toasts } from './Toasts'

/**
 * The messages on a page without layout: that the keys of presenting are up for three seconds counted from
 * when they are drawn (docs/design/ai-factory-spec.md, 2.8), whatever the store does with them meanwhile, and
 * go when presenting is over. The rules themselves are pure and tested in chrome/toastList.test.ts; this is
 * the wiring, with the app's own store and clock.
 */

/** What a row says is declared to the stage's room; while it says nothing, the room's own last pass. */
const declared = vi.hoisted(() => ({ things: null as readonly unknown[] | null }))
vi.mock('../scene/stageRoom/room', async (original) => {
  const real = await original<typeof import('../scene/stageRoom/room')>()
  return { ...real, room: { ...real.room, last: () => (declared.things ? { input: { things: declared.things }, places: new Map() } : real.room.last()) } }
})

let host: HTMLDivElement
let root: Root

/** What is on screen, top to bottom; a message on its way out is marked. */
const messages = (): string[] =>
  [...document.querySelectorAll('.chrome-toast')].map((el) => `${el.querySelector('.chrome-toast__text')?.textContent}${el.hasAttribute('data-leaving') ? ' (leaving)' : ''}`)

/** What starting to present does to the store, as `startPresenting()` does it: the interface hidden, presenting on, the keys said. */
function present(): void {
  act(() => useUI.setState({ appMode: 'factory', showUI: false, presenting: true }))
  act(() => useUI.getState().toast(PRESENTING))
}

/** The store lets go of every message it holds, as the command's own timer does with the keys. */
function storeLetsGo(): void {
  act(() => {
    for (const toast of useUI.getState().toasts) useUI.getState().dismissToast(toast.id)
  })
}

const pass = (ms: number): void => act(() => void vi.advanceTimersByTime(ms))

/** Presses the cross of a message that stays, as a pointer does: the cross is the one part of a message that takes a press. */
const closeByCross = (message: Element | null): void =>
  act(() => void message?.querySelector('.chrome-toast__close')?.dispatchEvent(new MouseEvent('click', { bubbles: true })))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Toasts />))
})

afterEach(() => {
  storeLetsGo()
  act(() => useUI.setState({ presenting: false, showUI: true }))
  pass(1000)
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('the keys of presenting are said for three seconds', () => {
  it('stay their three seconds when the command takes them back in the store a little early', () => {
    present()
    expect(messages()).toEqual([PRESENTING])
    pass(2900)
    storeLetsGo()
    expect(messages()).toEqual([PRESENTING])
    pass(99)
    expect(messages()).toEqual([PRESENTING])
    pass(1)
    expect(messages()).toEqual([`${PRESENTING} (leaving)`])
    pass(200)
    expect(messages()).toEqual([])
  })

  it('go after three seconds while the store still holds them, and the store forgets them', () => {
    present()
    pass(2999)
    expect(messages()).toEqual([PRESENTING])
    pass(1)
    expect(messages()).toEqual([`${PRESENTING} (leaving)`])
    expect(useUI.getState().toasts).toEqual([])
  })

  it('go the moment presenting is over: with the change itself, not a timer later', () => {
    present()
    pass(1000)
    act(() => useUI.setState({ presenting: false }))
    expect(messages()).toEqual([`${PRESENTING} (leaving)`])
  })

  it('go at once as well when the store had let go of them before presenting ended', () => {
    present()
    pass(2900)
    storeLetsGo()
    pass(50)
    expect(messages()).toEqual([PRESENTING])
    act(() => useUI.setState({ presenting: false }))
    expect(messages()).toEqual([`${PRESENTING} (leaving)`])
  })

  it('leave every other message its own time: four seconds for a short one said while someone presents', () => {
    present()
    act(() => useUI.getState().toast('Step 3 of 14.'))
    pass(3000)
    expect(messages()).toEqual([`${PRESENTING} (leaving)`, 'Step 3 of 14.'])
    pass(999)
    expect(messages()).toEqual(['Step 3 of 14.'])
    pass(1)
    expect(messages()).toEqual(['Step 3 of 14. (leaving)'])
  })

  it('leave the message about the hidden interface up until the interface is back, and it goes with that change', () => {
    const HIDDEN = 'The interface is hidden. Press Ctrl+\\ to bring it back.'
    act(() => useUI.setState({ appMode: 'factory', showUI: false }))
    act(() => useUI.getState().toast(HIDDEN))
    pass(9000)
    expect(messages()).toEqual([HIDDEN])
    act(() => useUI.setState({ showUI: true }))
    expect(messages()).toEqual([`${HIDDEN} (leaving)`])
  })

  it('still give a message whose time ran out under the pointer a moment more', () => {
    act(() => useUI.getState().toast('Copied.'))
    const list = document.querySelector('.chrome-toasts') as HTMLElement
    // React hears a pointer entering and leaving as `pointerover` and `pointerout`.
    act(() => void list.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    pass(6000)
    expect(messages()).toEqual(['Copied.'])
    act(() => void list.dispatchEvent(new MouseEvent('pointerout', { bubbles: true })))
    expect(messages()).toEqual(['Copied.'])
    pass(1499)
    expect(messages()).toEqual(['Copied.'])
    pass(1)
    expect(messages()).toEqual(['Copied. (leaving)'])
  })

  it('are not held by a pointer that rests on them: three seconds, and the stage is bare', () => {
    present()
    const list = document.querySelector('.chrome-toasts') as HTMLElement
    act(() => void list.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    pass(2999)
    expect(messages()).toEqual([PRESENTING])
    pass(1)
    expect(messages()).toEqual([`${PRESENTING} (leaving)`])
    pass(200)
    expect(messages()).toEqual([])
  })

  it('leave every other message held under that same pointer, as anywhere', () => {
    present()
    act(() => useUI.getState().toast('Step 3 of 14.'))
    const list = document.querySelector('.chrome-toasts') as HTMLElement
    act(() => void list.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    pass(3000)
    expect(messages()).toEqual([`${PRESENTING} (leaving)`, 'Step 3 of 14.'])
    pass(200)
    pass(9000)
    expect(messages()).toEqual(['Step 3 of 14.'])
  })

  it('take what was being said off a stage that is to be bare, the moment presenting starts', () => {
    act(() => useUI.getState().toast('Full screen. Alt+Enter leaves it.'))
    // The store lets go of a message before the page does: from here on only the page can take it down.
    pass(3500)
    expect(useUI.getState().toasts).toEqual([])
    expect(messages()).toEqual(['Full screen. Alt+Enter leaves it.'])
    present()
    expect(messages()).toEqual(['Full screen. Alt+Enter leaves it. (leaving)', PRESENTING])
  })

  it('leave an error up when presenting starts: it waits to be dismissed', () => {
    act(() => useUI.getState().toast('The file could not be read.', 'error'))
    present()
    expect(messages()).toEqual(['The file could not be read.', PRESENTING])
  })

  it('give the same words their reading time when nobody presents', () => {
    act(() => useUI.getState().toast(PRESENTING))
    pass(3300)
    expect(messages()).toEqual([PRESENTING])
    pass(PRESENTING.length * 60 - 3300)
    expect(messages()).toEqual([`${PRESENTING} (leaving)`])
  })
})

/**
 * Where the messages stand, on a page without layout: the boxes are handed in the way a browser would report
 * them. The rule itself is pure and tested in chrome/toastPlace.test.ts; this is that the page is read and the
 * sheet is told. That the sheet moves the messages by what it is told is seen on the running app.
 */
describe('the messages keep clear of an open dialog, of the bar over a selection and of the caption in Story', () => {
  /** One message where the sheet puts it in a window of 1280 x 720, and the stage it stands on. */
  const USUAL: WindowBox = { left: 370, top: 560, right: 666, bottom: 592 }
  const STAGE: WindowBox = { left: 52, top: 80, right: 984, bottom: 696 }
  /** A caption of two lines and a title as the scene draws it there, above the playback bar: pixels of the stage. */
  const CAPTION = { x: 293, y: 478, width: 346, height: 74 }
  const asRect = (box: WindowBox): DOMRect => ({ ...box, width: box.right - box.left, height: box.bottom - box.top }) as DOMRect
  const list = (): HTMLElement => document.querySelector<HTMLElement>('.chrome-toasts')!
  /** How far up the sheet is told to move the messages. */
  const lift = (): number => Number.parseFloat(list().style.getPropertyValue('--chrome-toasts-lift')) || 0
  const opened: HTMLElement[] = []

  /** Something of the page that reports this box, until the test has ended. */
  function onPage(element: HTMLElement, box: WindowBox): HTMLElement {
    element.getBoundingClientRect = () => asRect(box)
    document.body.append(element)
    opened.push(element)
    return element
  }
  function openDialog(box: WindowBox): HTMLElement {
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    dialog.setAttribute('aria-modal', 'true')
    return onPage(dialog, box)
  }
  const say = (): void => act(() => useUI.getState().toast('Names are drawn as the diagram has them.'))
  const inView = (factoryView: 'build' | 'story' | 'simulate'): void => act(() => useUI.setState({ appMode: 'factory', factoryView }))

  beforeEach(() => {
    // As a browser reports a list the sheet has moved: up by the lift it was told.
    list().getBoundingClientRect = () => asRect({ ...USUAL, top: USUAL.top - lift(), bottom: USUAL.bottom - lift() })
    const canvas = document.createElement('canvas')
    canvas.getBoundingClientRect = () => asRect(STAGE)
    bridge.store = { getState: () => ({ gl: { domElement: canvas }, invalidate: () => {} }) } as unknown as RootStore
  })

  afterEach(() => {
    for (const element of opened.splice(0)) element.remove()
    setTextBoxes('caption', [])
    setTextBoxes('here', [])
    bridge.store = null
    inView('build')
  })

  it('stand where the sheet puts them with no dialog open, in Build', () => {
    inView('build')
    say()
    expect(lift()).toBe(0)
  })

  describe('in the view “Phases”, flat, with a row of bars along the foot of the stage', () => {
    const FOOT_BARS: WindowBox = { left: 445, top: 646, right: 972, bottom: 684 }

    beforeEach(() => {
      const canvas = document.createElement('canvas')
      canvas.getBoundingClientRect = () => asRect(STAGE)
      const size = { width: STAGE.right - STAGE.left, height: STAGE.bottom - STAGE.top }
      bridge.store = { getState: () => ({ gl: { domElement: canvas }, invalidate: () => {}, size }) } as unknown as RootStore
      const overlay = onPage(document.createElement('div'), STAGE)
      overlay.className = 'app__overlay'
      const bars = document.createElement('div')
      bars.setAttribute('role', 'toolbar')
      bars.getBoundingClientRect = () => asRect(FOOT_BARS)
      overlay.append(bars)
      act(() => useUI.setState({ appMode: 'factory', factoryView: 'phases' }))
    })

    afterEach(() => {
      declared.things = null
    })

    it('stand under the drawing, their foot the gap over the bars, while the view keeps the band of a selection’s tools free there', () => {
      declared.things = [PHASES_BAR]
      say()
      expect(USUAL.bottom - lift()).toBe(FOOT_BARS.top - CLEAR)
    })

    it('stand where the sheet puts them where the view keeps no band', () => {
      declared.things = [{ ...PHASES_BAR, room: 'none' }]
      say()
      expect(lift()).toBe(0)
    })

    it('stand where the sheet puts them, over an open dialog, while a dialog is open', () => {
      declared.things = [PHASES_BAR]
      act(() => useUI.getState().openDialog('examples'))
      say()
      expect(lift()).toBe(0)
    })
  })

  it('stand above the top edge of an open dialog they would lie on, from the moment they come', () => {
    const dialog = { left: 256, top: 180, right: 1024, bottom: 600 }
    openDialog(dialog)
    say()
    expect(USUAL.bottom - lift()).toBe(dialog.top - CLEAR)
  })

  it('go above a dialog that opens while they are up, and come back when it has closed', () => {
    say()
    expect(lift()).toBe(0)
    const dialog = openDialog({ left: 256, top: 180, right: 1024, bottom: 600 })
    pass(250)
    expect(USUAL.bottom - lift()).toBe(180 - CLEAR)
    dialog.remove()
    pass(250)
    expect(lift()).toBe(0)
  })

  it('stand above the bar over a selection that they would lie on', () => {
    const bar = document.createElement('div')
    bar.className = 'seltool'
    onPage(bar, { left: 241, top: 534, right: 976, bottom: 572 })
    say()
    expect(USUAL.bottom - lift()).toBe(534 - CLEAR)
  })

  it('stand above the card that steps a piece of work, which they would lie on', () => {
    const card = document.createElement('section')
    card.className = 'run-debug__card'
    onPage(card, { left: 392, top: 504, right: 952, bottom: 632 })
    say()
    expect(USUAL.bottom - lift()).toBe(504 - CLEAR)
  })

  it('stand above the open card that says what a shape is, whose tiles they would lie on', () => {
    const card = document.createElement('div')
    card.className = 'k-popover whatis-open'
    onPage(card, { left: 420, top: 300, right: 744, bottom: 620 })
    say()
    expect(USUAL.bottom - lift()).toBe(300 - CLEAR)
  })

  it('stand above the card that came to a resting pointer where its parts are pressed', () => {
    const card = document.createElement('div')
    card.className = 'whatis'
    card.setAttribute('data-pressable', '')
    onPage(card, { left: 420, top: 340, right: 744, bottom: 620 })
    say()
    expect(USUAL.bottom - lift()).toBe(340 - CLEAR)
  })

  it('leave a card that came to a resting pointer and is only read where it is: nothing of it is pressed', () => {
    const card = document.createElement('div')
    card.className = 'whatis'
    onPage(card, { left: 420, top: 340, right: 744, bottom: 620 })
    say()
    expect(lift()).toBe(0)
  })

  it('look the moment the bar over a selection is placed anew, and stand above it where it lies then', () => {
    const bar = document.createElement('div')
    bar.className = 'seltool'
    onPage(bar, { left: 241, top: 300, right: 976, bottom: 338 })
    say()
    expect(lift()).toBe(0)
    // The follower writes the bar a place the messages lie on, and says so (chrome/barPlaced.ts).
    bar.getBoundingClientRect = () => asRect({ left: 241, top: 534, right: 976, bottom: 572 })
    barPlacedAnew()
    expect(USUAL.bottom - lift()).toBe(534 - CLEAR)
  })

  it('listen to the bar no longer once the last message has gone', () => {
    const bar = document.createElement('div')
    bar.className = 'seltool'
    onPage(bar, { left: 241, top: 534, right: 976, bottom: 572 })
    say()
    storeLetsGo()
    pass(6000)
    expect(messages()).toEqual([])
    barPlacedAnew()
    expect(list().style.getPropertyValue('--chrome-toasts-lift')).toBe('')
  })

  it("stand above the caption's room in Story: the tallest caption where the caption is drawn, by whole pixels", () => {
    inView('story')
    setTextBoxes('caption', [CAPTION])
    say()
    const tallest = captionHeight(captionMetrics(STAGE.bottom - STAGE.top, false), CAPTION_LINES, true)
    const roomTop = STAGE.top + CAPTION.y + CAPTION.height - tallest
    expect(lift()).toBe(Math.ceil(USUAL.bottom - (roomTop - CLEAR)))
  })

  it('stand above the marker on what is selected where they would lie on it: a plate of the stage, as the caption is', () => {
    inView('build')
    const marker = { x: USUAL.left - STAGE.left + 40, y: USUAL.top - STAGE.top - 20, width: 32, height: 42 }
    setTextBoxes('here', [marker])
    say()
    expect(USUAL.bottom - lift()).toBe(STAGE.top + marker.y - CLEAR)
  })

  it('leave a marker to itself that stands beside them', () => {
    inView('build')
    setTextBoxes('here', [{ x: USUAL.right - STAGE.left + 60, y: USUAL.top - STAGE.top - 20, width: 32, height: 42 }])
    say()
    expect(lift()).toBe(0)
  })

  it('stand where the sheet puts them in Story while no caption is drawn', () => {
    inView('story')
    say()
    expect(lift()).toBe(0)
  })

  it('leave a caption to itself that another view than Story draws: the rule names Story', () => {
    inView('simulate')
    setTextBoxes('caption', [CAPTION])
    say()
    expect(lift()).toBe(0)
  })

  describe('at the top of a bare stage, where the sheet stands them while someone presents', () => {
    /** One message as the sheet puts it there in a window of 1280 x 720, and the presenting bar, from the right. */
    const AT_TOP: WindowBox = { left: 558, top: 16, right: 723, bottom: 48 }
    const BAR: WindowBox = { left: 682, top: 12, right: 1268, bottom: 48 }

    beforeEach(() => {
      // The sheet's word for the top of the stage (chrome.css), which a page without layout does not read.
      list().style.alignSelf = 'start'
      list().getBoundingClientRect = () => asRect({ ...AT_TOP, top: AT_TOP.top - lift(), bottom: AT_TOP.bottom - lift() })
    })

    afterEach(() => {
      list().style.alignSelf = ''
    })

    function presentingBar(box: WindowBox): HTMLElement {
      const bar = document.createElement('div')
      bar.className = 'modes-note'
      return onPage(bar, box)
    }

    it('stand under the presenting bar that they would lie on, by the gap', () => {
      presentingBar(BAR)
      say()
      expect(AT_TOP.top - lift()).toBe(BAR.bottom + CLEAR)
    })

    it('stand where the sheet puts them beside a presenting bar that does not reach them', () => {
      presentingBar({ ...BAR, left: 760 })
      say()
      expect(list().style.getPropertyValue('--chrome-toasts-lift')).toBe('')
    })

    it('stand under the chip that counts what others changed, which comes with the message of an agent, at the top middle', () => {
      const chip = document.createElement('div')
      chip.className = 'flag-count'
      onPage(chip, { left: 494, top: 12, right: 786, bottom: 50 })
      presentingBar(BAR)
      say()
      expect(AT_TOP.top - lift()).toBe(50 + CLEAR)
    })

    /** The bar as it is in the page while nobody is to see it (ui/modes/modes.css), and what the browser says runs on it. */
    function fadedBar(running: Animation[] = []): HTMLElement {
      const bar = presentingBar(BAR)
      bar.style.opacity = '0'
      bar.getAnimations = () => running
      return bar
    }
    const windowSays = (word: string): void => act(() => void window.dispatchEvent(new Event(word)))

    it('stand where the sheet puts them over a presenting bar that is faded out: it is not in sight', () => {
      fadedBar()
      say()
      expect(list().style.getPropertyValue('--chrome-toasts-lift')).toBe('')
    })

    it('go under the presenting bar the moment its fade begins, before it is drawn with any opacity, and back when it has faded out', () => {
      const bar = fadedBar()
      say()
      bar.getAnimations = () => [{ playState: 'running' } as Animation]
      windowSays('transitionrun')
      expect(AT_TOP.top - lift()).toBe(BAR.bottom + CLEAR)
      bar.getAnimations = () => []
      windowSays('transitionend')
      expect(lift()).toBe(0)
    })

    it('keep off a room that the sheet hides: it stands for an item of the stage that is in sight (ui/suggest/MadeRoom.tsx)', () => {
      const room = document.createElement('div')
      room.className = 'offers offers--made'
      room.style.visibility = 'hidden'
      onPage(room, BAR)
      say()
      expect(AT_TOP.top - lift()).toBe(BAR.bottom + CLEAR)
    })

    it('come back to the top when presenting is over and the bar has gone', () => {
      const bar = presentingBar(BAR)
      say()
      expect(lift()).toBeLessThan(0)
      bar.remove()
      pass(250)
      expect(lift()).toBe(0)
    })
  })

  it('tell the sheet nothing once the last message has gone', () => {
    openDialog({ left: 256, top: 180, right: 1024, bottom: 600 })
    say()
    expect(lift()).toBeGreaterThan(0)
    storeLetsGo()
    pass(6000)
    expect(messages()).toEqual([])
    expect(list().style.getPropertyValue('--chrome-toasts-lift')).toBe('')
  })
})

/**
 * The button that copies a message's words: beside every message that stays, which every error does, so that a
 * person can paste what it said somewhere else.
 */
describe('a message that stays can be copied', () => {
  const copyButton = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>('.chrome-toast-copy')
  const press = async (): Promise<void> => {
    await act(async () => copyButton()?.click())
  }
  /** The clipboard as a browser has it: it takes the text, or refuses. */
  const clipboard = (takes: boolean) => {
    const writeText = vi.fn(() => (takes ? Promise.resolve() : Promise.reject(new Error('refused'))))
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    return writeText
  }

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard')
  })

  it('has a button named "Copy this message" beside it, which is no part of the message', () => {
    act(() => useUI.getState().toast('The file could not be read.', 'error'))
    const button = copyButton()
    expect(button?.getAttribute('aria-label')).toBe(COPY_MESSAGE)
    expect(COPY_MESSAGE).toBe('Copy this message')
    expect(button?.closest('.chrome-toast, [role="alert"]')).toBeNull()
    // Tab goes from the message to its button: the button follows the message on the page.
    expect(document.querySelector('.chrome-toast')?.compareDocumentPosition(button as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('leaves a message that goes by itself as it was: no button', () => {
    act(() => useUI.getState().toast('Opened "Payments".'))
    expect(messages()).toEqual(['Opened "Payments".'])
    expect(copyButton()).toBeNull()
  })

  it('puts the words on the clipboard and says "Copied" in the button itself for a moment, by no second message', async () => {
    const writeText = clipboard(true)
    act(() => useUI.getState().toast('The file could not be read.', 'error'))
    await press()
    expect(writeText).toHaveBeenCalledWith('The file could not be read.')
    expect(copyButton()?.textContent).toBe('Copied')
    expect(copyButton()?.getAttribute('aria-label')).toBe('Copied')
    expect(messages()).toEqual(['The file could not be read.'])
    pass(2000)
    expect(copyButton()?.textContent).toBe('')
    expect(copyButton()?.getAttribute('aria-label')).toBe(COPY_MESSAGE)
  })

  it('says "Not copied" in the button where the browser forbids the clipboard, and the message stays', async () => {
    clipboard(false)
    act(() => useUI.getState().toast('The file could not be read.', 'error'))
    await press()
    expect(copyButton()?.textContent).toBe('Not copied')
    expect(copyButton()?.getAttribute('aria-label')).toBe('Not copied: the browser did not allow it')
    expect(messages()).toEqual(['The file could not be read.'])
  })

  it('is on every message that was brought back to be read again, and gone with a message on its way out', () => {
    act(() => useUI.getState().toast('Opened "Payments".'))
    pass(6000)
    pass(200)
    expect(messages()).toEqual([])
    act(() => void runCommand('help.messages'))
    const staying = (): string[] => messages().filter((message) => !message.endsWith(' (leaving)'))
    const before = staying().length
    expect(staying()).toContain('Opened "Payments".')
    expect(document.querySelectorAll('.chrome-toast-copy')).toHaveLength(before)
    closeByCross(document.querySelector('.chrome-toast:not([data-leaving])'))
    expect(staying()).toHaveLength(before - 1)
    expect(document.querySelectorAll('.chrome-toast-copy')).toHaveLength(before - 1)
  })
})

/**
 * The messages about diagrams that left the list of recent diagrams (the reading of 26 November: the fifth such
 * message pushed the oldest off unread): one is up at a time, and it names all that left since it was closed.
 */
describe('a message that says anew what one on screen said takes its place', () => {
  let made = 0
  /** Said of a diagram the browser has no room for: each a diagram of its own, as it is said once of each. */
  const refused = (name: string): void => sayNoRoom('here', { id: `d_refused_${made++}`, name })
  const staying = (): string[] => messages().filter((message) => !message.endsWith(' (leaving)'))
  const madeWay = (): string[] => staying().filter((message) => message.includes('has no room left'))

  afterEach(() => {
    // Closed as a person closes them: the next case starts anew.
    document.querySelectorAll('.chrome-toast:not([data-leaving])').forEach(closeByCross)
    pass(200)
  })

  it('shows one message for five acts, with all that left in it, long after the store let go of the first', () => {
    for (const name of ['One', 'Two', 'Three', 'Four', 'Five']) {
      act(() => refused(name))
      pass(15_000)
    }
    expect(madeWay()).toHaveLength(1)
    expect(madeWay()[0]).toContain('to keep "Five", "Four", "Three" and 2 more once this window is closed: to keep them')
    expect(document.querySelectorAll('.chrome-toast-copy')).toHaveLength(1)
  })

  it('leaves the other messages that stay where they are', () => {
    act(() => useUI.getState().toast('The file could not be read.', 'error'))
    act(() => refused('One'))
    act(() => refused('Two'))
    pass(200)
    expect(staying()).toHaveLength(2)
    expect(staying()[0]).toBe('The file could not be read.')
    expect(staying()[1]).toContain('to keep "Two" and "One" once this window is closed')
  })

  it('starts anew once a person has closed it, and "Show recent messages" brings back the last one alone', () => {
    act(() => refused('One'))
    act(() => refused('Two'))
    pass(200)
    closeByCross(document.querySelector('.chrome-toast:not([data-leaving])'))
    pass(200)
    expect(madeWay()).toEqual([])
    act(() => refused('Three'))
    expect(madeWay()).toHaveLength(1)
    expect(madeWay()[0]).toContain('to keep "Three" once this window is closed: to keep it')
    closeByCross(document.querySelector('.chrome-toast:not([data-leaving])'))
    pass(200)
    act(() => void runCommand('help.messages'))
    expect(madeWay()).toHaveLength(1)
    expect(madeWay()[0]).toContain('to keep "Three" once this window is closed')
  })

  it('says three closed tabs in one message whose reading time begins anew, and begins anew once it has gone', () => {
    const closed = (name: string): void => act(() => sayTogether((tabs) => closedWithChanges(name, tabs)))
    closed('One')
    pass(3000)
    closed('Two')
    closed('Three')
    pass(200)
    expect(messages()).toEqual([closedWithChanges('Three', 3)])
    // Its own time, from when it came: the first one's has run out by now.
    pass(3000)
    expect(messages()).toEqual([closedWithChanges('Three', 3)])
    pass(9000)
    pass(200)
    expect(messages()).toEqual([])
    closed('Four')
    expect(messages()).toEqual([closedWithChanges('Four')])
    pass(9000)
  })
})

/**
 * A message only says something (after a double click on the stage fell on a message and
 * added no shape): the pointer goes through it, but for the cross of one that stays and the button that copies
 * it. That the sheet says so is src/ui/chrome/toastPress.css.test.ts's; that a double click on a message adds a
 * shape to the stage under it is e2e/recent-messages.spec.ts's. Here: the cross.
 */
describe('the cross of a message is what a pointer presses', () => {
  it('draws the cross on a message that stays, where a press closes it; one that goes by itself has none', () => {
    act(() => useUI.getState().toast('Opened "Payments".'))
    expect(document.querySelector('.chrome-toast__close')).toBeNull()
    act(() => useUI.getState().toast('The file could not be read.', 'error'))
    closeByCross(document.querySelector('.chrome-toast[data-sticky]'))
    expect(messages()).toEqual(['Opened "Payments".', 'The file could not be read. (leaving)'])
  })
})

describe('the picture before a message’s words', () => {
  it('begins a plain message with its words, with no picture before them; a deed done keeps its tick and an error its triangle, each before its words', () => {
    act(() => useUI.getState().toast('Opened "Payments".'))
    act(() => useUI.getState().toast('Saved "Payments".', 'success'))
    act(() => useUI.getState().toast('The file could not be read.', 'error'))
    /** What a message begins with: its words, or the picture of its tone by the name of its drawing. */
    const begins = [...document.querySelectorAll('.chrome-toast')].map((message) => {
      const first = message.firstElementChild!
      return first.classList.contains('chrome-toast__icon') ? ['lucide-circle-check', 'lucide-triangle-alert'].filter((name) => first.classList.contains(name)) : first.className
    })
    expect(begins).toEqual(['chrome-toast__text', ['lucide-circle-check'], ['lucide-triangle-alert']])
    expect([...document.querySelectorAll('.chrome-toast')].map((message) => message.querySelector('.chrome-toast__icon + .chrome-toast__text') !== null)).toEqual([false, true, true])
    expect(messages()).toEqual(['Opened "Payments".', 'Saved "Payments".', 'The file could not be read.'])
  })
})

/**
 * The store lets go of a message whose time is up and of one the app takes back (`untoast`) by the same action,
 * and says which it was (`toastsRunningOut`). The page goes by that: one
 * taken back is off it at once, however long it stood; one whose time ran out in the store stays to be read.
 */
describe('a message the app takes back leaves the page at once, however long it stood', () => {
  const STOP = 'Paused at Review agent: pull request 3. Rest the pointer on the red stop sign to see what the run has here.'
  /** As the stop of a run says its sentence, again and again for as long as the run stands there (src/ui/breakpoints/onStop.ts). */
  const say = (): void => act(() => useUI.getState().toast(STOP))

  it('lets go at once of one that is older than any message the store times out: five seconds old, with a second and more of its reading time left', () => {
    say()
    pass(messageLife(STOP) / 2)
    say()
    pass(5000 - messageLife(STOP) / 2)
    expect(messages()).toEqual([STOP])
    act(() => untoast(STOP))
    expect(messages()).toEqual([`${STOP} (leaving)`])
    pass(200)
    expect(messages()).toEqual([])
  })

  it('lets go at once of one taken back at the very moment a life in the store would have ended', () => {
    say()
    pass(messageLife(STOP) / 2)
    say()
    pass(messageLife(STOP) / 2)
    expect(messages()).toEqual([STOP])
    act(() => untoast(STOP))
    expect(messages()).toEqual([`${STOP} (leaving)`])
  })

  it('lets go at once of one the store has already let go of, which was still up to be read', () => {
    act(() => useUI.getState().toast('Text size: large.'))
    pass(3500)
    expect(useUI.getState().toasts).toEqual([])
    expect(messages()).toEqual(['Text size: large.'])
    act(() => untoast('Text size: large.'))
    expect(messages()).toEqual(['Text size: large. (leaving)'])
  })

  it('still keeps to its reading time a message that the store’s own timer let go of, said once or said twice', () => {
    act(() => useUI.getState().toast('Copied.'))
    act(() => useUI.getState().toast('Saved to the workspace.'))
    pass(300)
    act(() => useUI.getState().toast('Copied.'))
    pass(3000)
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['Copied.'])
    pass(300)
    expect(useUI.getState().toasts).toEqual([])
    expect(messages()).toEqual(['Copied.', 'Saved to the workspace.'])
    pass(500)
    expect(messages().filter((message) => !message.endsWith('(leaving)'))).toEqual([])
  })
})

/**
 * The store lets go of a short message after 3.2 seconds and the page keeps it for four, so the same thing said
 * again about four seconds after the first meets the moment at which the page lets the earlier one go. What is
 * due is judged of the list as it stands when the page lets go: the going of the earlier one never takes the new
 * one with it.
 */
describe('a message said again as its time on screen runs out is still shown', () => {
  const SIZE = 'Text size: large.'
  const say = (): void => useUI.getState().toast(SIZE)
  /** The clock moves and no timer of the page runs: a busy page, whose timers are late. */
  const lateBy = (ms: number): void => void vi.setSystemTime(Date.now() + ms)
  const held = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

  /** Said once: the store has let go of it, and one millisecond of its four seconds on screen is left. */
  beforeEach(() => {
    act(say)
    pass(3999)
    expect([messages(), held()]).toEqual([[SIZE], []])
  })

  /** It is up, the store holds it, and it goes four seconds after it was said again. */
  function staysAsLongAgain(): void {
    expect([messages(), held()]).toEqual([[SIZE], [SIZE]])
    pass(3999)
    expect(messages()).toEqual([SIZE])
    pass(1)
    expect(messages()).toEqual([`${SIZE} (leaving)`])
  }

  it('keeps it up for as long again when it is said again in the turn in which its time runs out', () => {
    act(() => {
      lateBy(1)
      say()
    })
    staysAsLongAgain()
  })

  it('keeps it up for as long again when it is said again just after its time ran out, before a late timer let it go', () => {
    act(() => lateBy(20))
    act(say)
    staysAsLongAgain()
  })

  it('keeps it up for as long again when it is said again a moment before its time runs out', () => {
    act(say)
    staysAsLongAgain()
  })

  it('shows it as a new message when it is said again while the earlier one is leaving', () => {
    pass(1)
    expect(messages()).toEqual([`${SIZE} (leaving)`])
    act(say)
    expect([messages(), held()]).toEqual([[`${SIZE} (leaving)`, SIZE], [SIZE]])
    pass(200)
    expect([messages(), held()]).toEqual([[SIZE], [SIZE]])
  })

  it('lets the earlier one go as before when a different message is said in that turn', () => {
    act(() => {
      lateBy(1)
      useUI.getState().toast('Copied.')
    })
    expect([messages(), held()]).toEqual([[`${SIZE} (leaving)`, 'Copied.'], ['Copied.']])
  })
})

/*
 * The simple UI (UI-v2): where its place line speaks, what the app says stands at that line's right
 * (src/ui/lean) and no pop-up is drawn; who speaks is asked of ./chrome/leanStands.ts. Each case ends with the
 * classic UI in use, no folder come and no door laid, so no case above ever meets the simple UI.
 */
describe('the pop-ups and the place line of the simple UI', () => {
  /** The place line speaks: the simple UI in use, its folder come, the strip's part shown, no dialog open. */
  const lineSpeaks = (): void =>
    act(() => {
      useUI.setState({ appMode: 'factory', showUI: true, buildOnly: false, dialog: null })
      startShell('lean')
      folderHasCome()
    })

  afterEach(() => {
    act(() => {
      startShell(null)
      asWhereNoFolderCame()
      useUI.setState({ dialog: null })
    })
  })

  it('draws a message, keeps it and lets it go as before with no line speaking: in the classic UI, and in the simple UI until its folder has come (a guard)', () => {
    act(() => useUI.getState().toast('Text size: large.'))
    expect(messages()).toEqual(['Text size: large.'])
    act(() => startShell('lean'))
    act(() => useUI.getState().toast('Copied.'))
    expect(messages()).toEqual(['Text size: large.', 'Copied.'])
    pass(3500)
    expect(useUI.getState().toasts).toEqual([])
    expect(messages()).toEqual(['Text size: large.', 'Copied.'])
  })

  it('draws no message while the place line speaks: the list on the screen is empty, the store keeps the message by its own timer, and “Show recent messages” remembers it', () => {
    lineSpeaks()
    act(() => useUI.getState().toast('Text size: large.'))
    act(() => useUI.getState().toast('This file could not be opened.', 'error'))
    expect(messages()).toEqual([])
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['Text size: large.', 'This file could not be opened.'])
    pass(3500)
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['This file could not be opened.'])
    expect(messages()).toEqual([])
    // Remembered: where no line speaks the command brings both back, the last of the few it keeps.
    act(() => startShell(null))
    act(() => void runCommand('help.messages'))
    expect(messages().slice(-2)).toEqual(['Text size: large.', 'This file could not be opened.'])
  })

  it('hands over what stood as a pop-up the moment the line speaks: it is gone at once, not on its way out, and the store was not told to forget it; said while a dialog is open, and in the turn that hides the interface, a message is drawn', () => {
    const handed: string[][] = []
    layDoors({ handedOver: (popups) => void handed.push(popups.map((popup) => `${popup.message} / ${popup.tone} / ${popup.waits ? 'waits' : 'goes'}`)) })
    act(() => useUI.getState().toast('Text size: large.'))
    act(() => useUI.getState().toast('This file could not be opened.', 'error'))
    expect(messages()).toHaveLength(2)
    lineSpeaks()
    expect(messages()).toEqual([])
    expect(handed).toEqual([['Text size: large. / info / goes', 'This file could not be opened. / error / waits']])
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['Text size: large.', 'This file could not be opened.'])
    // A dialog of the store is open: the line does not speak under it, and the message pops over the dialog.
    act(() => useUI.getState().openDialog('export'))
    act(() => useUI.getState().toast('Exported 1 file.'))
    expect(messages()).toEqual(['Exported 1 file.'])
    act(() => useUI.getState().openDialog(null))
    expect(messages()).toEqual([])
    // The deed that hides the interface lays its state and says its sentence in one turn.
    act(() => {
      useUI.getState().setShowUI(false)
      useUI.getState().toast('The interface is hidden. Press ⌘\\ to bring it back.')
    })
    expect(messages()).toEqual(['The interface is hidden. Press ⌘\\ to bring it back.'])
    expect(handed).toHaveLength(2)
  })

  it('opens the door of “Said earlier” by “Show recent messages” where the line speaks, and brings the last five back where it does not; the command’s id, title and group are what they were', () => {
    let opened = 0
    layDoors({ saidEarlier: () => void (opened += 1) })
    act(() => useUI.getState().toast('Text size: large.'))
    pass(9000)
    pass(500)
    expect(messages()).toEqual([])
    const command = allCommands().find((one) => one.id === 'help.messages')
    expect([command?.title, command?.group, command?.keywords]).toEqual(['Show recent messages', 'Help', 'toast notification missed read again history said earlier'])
    lineSpeaks()
    act(() => void runCommand('help.messages'))
    expect([opened, messages()]).toEqual([1, []])
    act(() => startShell(null))
    act(() => void runCommand('help.messages'))
    expect([opened, messages().at(-1)]).toEqual([1, 'Text size: large.'])
  })

  it('tells the key of a pop-up that a person pressed away', () => {
    const pressed: number[] = []
    layDoors({ pressedAway: (key) => void pressed.push(key) })
    act(() => useUI.getState().toast('This file could not be opened.', 'error'))
    const [held] = useUI.getState().toasts
    closeByCross(document.querySelector('.chrome-toast'))
    expect(pressed).toEqual([held.id])
  })

  it('names an open dialog, at the head of the list of what a message never lies under, by the one selector that says who has the voice: one string in two files, held here to the letter (the list stays one literal in single quotes, which the stage’s room reads)', () => {
    const line = /^const NEVER_UNDER = '([^']+)'$/m.exec(readFileSync('src/ui/Toasts.tsx', 'utf8'))
    expect(line?.[1].startsWith(`${OPEN_DIALOG}, `)).toBe(true)
  })
})

describe('a message that offers a command', () => {
  const offer = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>('.chrome-toast-offer')

  it('has the button of that command beside it, which is no part of the message: it says the command, a press runs it once, and it is gone when the command cannot run', () => {
    let can = true
    const run = vi.fn()
    registerCommands([{ id: 'test.instead', title: 'Do it instead', group: 'Edit', run, enabled: () => can }])
    act(() => useUI.getState().toast('Made it.', 'info', { action: 'test.instead' }))
    expect([offer()?.textContent, offer()?.getAttribute('data-command'), offer()?.closest('.chrome-toast')]).toEqual(['Do it instead', 'test.instead', null])
    expect(document.querySelector('.chrome-toast')?.compareDocumentPosition(offer() as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    act(() => offer()?.click())
    expect(run).toHaveBeenCalledTimes(1)
    can = false
    act(() => useUI.getState().toast('Something else.'))
    expect(offer()).toBeNull()
    expect(messages()).toEqual(['Made it.', 'Something else.'])
  })

  it('leaves a message that offers none as it was: no such button', () => {
    act(() => useUI.getState().toast('Opened "Payments".'))
    expect(offer()).toBeNull()
  })
})
