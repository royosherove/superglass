// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installScreenStandIn } from '../../commands/screenStandIn'
import { advanceFlow, useSim } from '../../sim/simStore'
import { docOf } from '../../sim/testkit'
import { freeOf } from '../../scene/stage/freeNow'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { LEAVE_FULL_SCREEN, MODES } from '../../ui/modes/words'
import { SENTENCES } from '../loader/viewerSentences'
import { hearPlayTurned, playByItself } from './playOfTheBar'
import { ReaderBar } from './readerBar'
import { TOUCH_STANDS } from './readerBarShows'
import { BAR_NAME } from './readerBarWords'
import { StageBoundary } from './stageBoundary'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let root: Root

/** The whole screen of the browser, which jsdom has not. Outside the rows of its control it is one that gives none, as a frame meets it where its page allows none. */
const screen = installScreenStandIn()
const screenCanBeGiven = (can: boolean): void => void Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => can })

/** The bar drawn in a page, beside whatever stands for the stage. */
function drawn(stage: React.ReactNode = <p>A drawing.</p>, stays?: boolean): void {
  root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() =>
    root.render(
      <StageBoundary why={() => 'no diagram'} failed={() => {}}>
        {stage}
        <ReaderBar stays={stays} />
      </StageBoundary>,
    ),
  )
}

const bar = () => document.querySelector<HTMLElement>('[role="toolbar"]')
const controls = () => [...document.querySelectorAll<HTMLButtonElement>('[role="toolbar"] button')]
const stands = () => bar()?.style.opacity === '1'
/** What stands in the frame beside the stage, by its role. */
const beside = () => [...(bar()?.parentElement?.children ?? [])].map((part) => part.getAttribute('role'))
/** A wheel turned in the frame with no key held, and whether its default was refused by the time it left the frame. */
function wheelRefused(): boolean {
  const wheel = new Event('wheel', { bubbles: true, cancelable: true })
  act(() => void document.body.dispatchEvent(wheel))
  return wheel.defaultPrevented
}

/** The frame hears a thing of its reader: on its root, or on its window where `at` says so. */
function heard(kind: string, more: object = {}, at: EventTarget = document.documentElement): void {
  act(() => void at.dispatchEvent(Object.assign(new Event(kind, { bubbles: true, cancelable: true }), more)))
}
/** A finger comes down on the frame. */
const touched = () => heard('pointerdown', { pointerType: 'touch' }, window)
const keyDown = (typed: string, code: string) => act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: typed, code, cancelable: true })))

beforeEach(() => {
  vi.useFakeTimers()
  useUI.getState().setViewMode('2d')
  screen.reset()
  screenCanBeGiven(false)
})
afterEach(() => {
  act(() => root.unmount())
  vi.useRealTimers()
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

describe('the bar of a reader over an embedded diagram', () => {
  it('is a toolbar with a name and five controls, each named by what it does, with its key in its hint', () => {
    drawn()
    expect([bar()?.getAttribute('aria-label'), controls().map((control) => control.textContent)]).toEqual([BAR_NAME, ['2D', '3D', 'Fit', '−', '+']])
    expect(controls().map((control) => [control.getAttribute('aria-label'), control.title, control.getAttribute('aria-keyshortcuts')])).toEqual([
      ['2D view', '2D view (2)', '2'],
      ['3D view', '3D view (3)', '3'],
      ['Fit the diagram', 'Fit the diagram (1)', '1'],
      ['Zoom out', 'Zoom out (-)', '-'],
      ['Zoom in', 'Zoom in (=)', '= Shift+='],
    ])
  })

  it('is not drawn and meets no press until the pointer is over the frame, and goes when the pointer leaves', () => {
    drawn()
    const before = [stands(), bar()?.style.pointerEvents]
    heard('pointerenter')
    const over = [stands(), bar()?.style.pointerEvents]
    heard('pointerleave')
    expect([before, over, stands()]).toEqual([[false, 'none'], [true, 'auto'], false])
  })

  it('stands for a pointer that was over the frame before the bar was, at its first move', () => {
    drawn()
    heard('pointermove')
    expect(stands()).toBe(true)
  })

  it.each([
    ['the keyboard', true],
    ['a press', false],
  ])('a control that %s gave the focus holds the bar: %s; and the bar goes when the focus leaves it', (_, ringed) => {
    drawn()
    // The browser says which focus it shows with a ring; these rows say it in its place.
    vi.spyOn(Element.prototype, 'matches').mockImplementation((asked) => asked === ':focus-visible' && ringed)
    act(() => controls()[0].focus())
    const held = stands()
    act(() => controls()[0].blur())
    expect([held, stands()]).toEqual([ringed, false])
  })

  it('in a browser that does not know which focus it shows with a ring, any focus on a control holds the bar', () => {
    drawn()
    vi.spyOn(Element.prototype, 'matches').mockImplementation(() => {
      throw new SyntaxError('The selector is not known.')
    })
    act(() => controls()[0].focus())
    expect(stands()).toBe(true)
  })

  it('stands after a touch for a while and no longer; the pointer that a touch brings is no pointer over the frame', () => {
    drawn()
    heard('pointerenter', { pointerType: 'touch' })
    const entered = stands()
    heard('pointerdown', { pointerType: 'touch' }, window)
    act(() => void vi.advanceTimersByTime(TOUCH_STANDS - 1))
    const touched = stands()
    act(() => void vi.advanceTimersByTime(1))
    expect([entered, touched, stands()]).toEqual([false, true, false])
  })

  it('the touch that brings the bar presses no control: its press on 3D leaves the view as it was, and the press of the next touch turns it', () => {
    drawn()
    touched()
    act(() => controls()[1].click())
    const first = [stands(), useUI.getState().viewMode]
    touched()
    act(() => controls()[1].click())
    expect([first, useUI.getState().viewMode]).toEqual([[true, '2d'], '3d'])
  })

  it('one press is let go and no more: the press that follows it without a touch, as a key on a control makes it, is taken', () => {
    drawn()
    touched()
    act(() => controls()[1].click())
    act(() => controls()[1].click())
    expect(useUI.getState().viewMode).toBe('3d')
  })

  it.each([
    ['a mouse that comes over the frame', () => heard('pointermove')],
    ['a control that the keyboard gave the focus', () => act(() => controls()[2].focus())],
    ['the rest of the bar', () => act(() => void vi.advanceTimersByTime(TOUCH_STANDS))],
  ])('after the touch that brought the bar and %s, a press on a control is taken', (_, then) => {
    drawn()
    touched()
    then()
    act(() => controls()[1].click())
    expect(useUI.getState().viewMode).toBe('3d')
  })

  it('says which view is in use to a screen reader, and a press on 3D and on 2D turns it', () => {
    drawn()
    const pressed = () => controls().map((control) => control.getAttribute('aria-pressed'))
    const first = pressed()
    act(() => controls()[1].click())
    const turned = [useUI.getState().viewMode, pressed()]
    act(() => controls()[0].click())
    expect([first, turned, useUI.getState().viewMode]).toEqual([['true', 'false', null, null, null], ['3d', ['false', 'true', null, null, null]], '2d'])
  })

  it('hears its keys at the window of the frame, and takes them from the browser', () => {
    drawn()
    const pressed = new KeyboardEvent('keydown', { key: '3', code: 'Digit3', cancelable: true })
    const other = new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', cancelable: true })
    act(() => void window.dispatchEvent(pressed))
    act(() => void window.dispatchEvent(other))
    expect([useUI.getState().viewMode, pressed.defaultPrevented, other.defaultPrevented]).toEqual(['3d', true, false])
  })

  it('leaves Space and the keys that scroll a page to the browser, and listens to no other word of a key than its coming down', () => {
    const listened = vi.spyOn(window, 'addEventListener')
    drawn()
    const words = listened.mock.calls.map(([word]) => word).filter((word) => word.startsWith('key'))
    const left = [' ', 'PageDown', 'PageUp', 'End', 'Home', 'ArrowDown', 'ArrowUp'].map((typed) => {
      const pressed = new KeyboardEvent('keydown', { key: typed, code: typed === ' ' ? 'Space' : typed, cancelable: true })
      act(() => void window.dispatchEvent(pressed))
      return pressed.defaultPrevented
    })
    expect([words, left, useUI.getState().viewMode]).toEqual([['keydown'], [false, false, false, false, false, false, false], '2d'])
  })

  it('keeps the page from scrolling under a plain wheel for as long as it stands, and says nothing at any wheel: the bar stands alone', () => {
    drawn()
    const refused = [wheelRefused(), wheelRefused()]
    expect([refused, beside()]).toEqual([[true, true], ['toolbar']])
  })

  it('goes with a stage that throws: the sentence stands alone, a wheel is left to the page and a key turns nothing', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    drawn(<Throws />)
    const refused = wheelRefused()
    keyDown('3', 'Digit3')
    expect([document.body.textContent, bar(), refused, useUI.getState().viewMode]).toEqual([SENTENCES['no diagram'], null, false, '2d'])
  })
})

function Throws(): never {
  throw new Error('The stage threw.')
}

describe('the control of Play', () => {
  const play = () => bar()?.querySelector<HTMLButtonElement>('[data-control="play"]')
  /** What the control says and shows: its name, its hint, whether it is pressed, and which of the two pictures it wears. */
  const face = () => [play()?.getAttribute('aria-label'), play()?.title, play()?.getAttribute('aria-pressed'), /lucide-(play|square)/.exec(play()?.querySelector('svg')?.getAttribute('class') ?? '')?.[1]]
  const plays = () => useSim.getState().playing
  const space = (on: EventTarget = window) => {
    const pressed = new KeyboardEvent('keydown', { key: ' ', code: 'Space', cancelable: true, bubbles: true })
    act(() => void on.dispatchEvent(pressed))
    return pressed.defaultPrevented
  }

  const told: boolean[] = []
  beforeEach(() => {
    told.length = 0
    hearPlayTurned((plays) => void told.push(plays))
    useDoc.getState().setDocument(docOf([{ id: 'a' }, { id: 'b', x: 300 }], [{ id: 'e', source: 'a', target: 'b' }]))
  })
  afterEach(() => {
    useSim.getState().stop()
    useDoc.getState().setDocument(createDocument('Nothing drawn'))
  })

  it('stands after the zooms where the diagram has something to play, and plays nothing until it is pressed', () => {
    drawn()
    heard('pointermove')
    expect([controls().map((control) => control.dataset.control), face(), play()?.getAttribute('aria-keyshortcuts'), plays()]).toEqual([['flat', 'space', 'fit', 'zoomOut', 'zoomIn', 'play'], ['Play the diagram', 'Play the diagram (Space)', null, 'play'], 'Space', false])
  })

  it('plays at a press and says that it does; a second press stops it, and nothing of the drawing has changed', () => {
    const { doc, revision, dirty } = useDoc.getState()
    drawn()
    act(() => play()?.click())
    const playing = [plays(), face()]
    act(() => advanceFlow(1))
    act(() => play()?.click())
    const after = useDoc.getState()
    expect([playing, plays(), face()[0], useSim.getState().stats.inFlight]).toEqual([[true, ['Stop playing', 'Stop playing (Space)', null, 'square']], false, 'Play the diagram', 0])
    expect([after.doc === doc, after.revision, after.dirty]).toEqual([true, revision, dirty])
  })

  it('has the space bar for its key, taken from the page; on a control the space bar presses that control and no other', () => {
    drawn()
    const taken = [space(), plays()]
    const onAControl = [space(controls()[2]), plays()]
    expect([taken, onAControl, space(), plays()]).toEqual([[true, true], [false, true], true, false])
  })

  it('starts nothing by itself where the reader had stopped the diagram in the frame before, nor where they stopped it before the picture came', () => {
    const before = [playByItself(true), plays()]
    drawn(undefined, true)
    act(() => play()?.click())
    act(() => play()?.click())
    expect([before, told, playByItself(), plays()]).toEqual([[true, false], [true, false], true, false])
  })

  it('of a diagram that plays by itself stands with its Stop in sight; one press stops it, and nothing starts it again', () => {
    const offered = playByItself()
    drawn(undefined, true)
    const opened = [offered, plays(), stands(), face()[0]]
    act(() => play()?.click())
    act(() => useUI.getState().setViewMode('3d'))
    heard('pointerleave')
    expect([opened, plays(), stands(), face()[0]]).toEqual([[true, true, true, 'Stop playing'], false, true, 'Play the diagram'])
  })

  it('starts nothing by itself where less motion is asked, and can be pressed; where nothing would play it says so', () => {
    vi.stubGlobal('matchMedia', (asked: string) => ({ matches: asked.includes('reduce') }))
    const still = [playByItself(), plays()]
    vi.unstubAllGlobals()
    act(() => useDoc.getState().setDocument(docOf([{ id: 'a' }])))
    expect([still, playByItself(), plays()]).toEqual([[true, false], false, false])
  })

  it('takes the room of a bar that stays from the drawing, and gives it back', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ x: 100, y: 8, width: 300, height: 40 } as DOMRect)
    useUI.getState().setPresenting(true)
    const frame = { width: 500, height: 400 }
    drawn()
    const away = freeOf(frame)
    act(() => root.unmount())
    drawn(undefined, true)
    const stood = freeOf(frame)
    // A frame that grew narrow folds the bar.
    vi.mocked(Element.prototype.getBoundingClientRect).mockReturnValue({ x: 0, y: 8, width: 260, height: 76 } as DOMRect)
    act(() => void window.dispatchEvent(new Event('resize')))
    const folded = freeOf({ width: 260, height: 400 })
    act(() => root.unmount())
    expect([away, stood, folded, freeOf(frame)]).toEqual([null, { x: 0, y: 48, width: 500, height: 352 }, { x: 0, y: 84, width: 260, height: 316 }, null])
    useUI.getState().setPresenting(false)
    drawn()
  })

  it('is not there where nothing would play, and then the space bar is the page’s', () => {
    act(() => useDoc.getState().setDocument(docOf([{ id: 'a' }, { id: 'b', x: 300 }])))
    drawn()
    expect([play(), space(), plays()]).toEqual([null, false, false])
  })

  it('is not there where no dot may be alive, nor where the reader took every layer off', () => {
    drawn()
    const doc = useDoc.getState().doc
    act(() => useDoc.getState().setDocument({ ...doc, settings: { ...doc.settings, sim: { ...doc.settings.sim, maxPackets: 0 } } }))
    const none = play()
    act(() => useDoc.getState().setDocument(doc))
    const some = play() !== null
    const all = doc.layers.map(({ id }) => id)
    act(() => useUI.getState().setLayersAside(all, all))
    const away = play()
    act(() => useUI.getState().setLayersAside([]))
    expect([none, some, away]).toEqual([null, true, null])
  })

  it('stays while the diagram plays though the reader goes where nothing would, so that it can be stopped', () => {
    drawn()
    act(() => play()?.click())
    act(() => useDoc.setState((held) => ({ doc: { ...held.doc, edges: {} } })))
    const stays = face()[0]
    vi.spyOn(Element.prototype, 'matches').mockImplementation((asked) => asked === ':focus-visible')
    act(() => play()?.focus())
    const held = stands()
    act(() => play()?.click())
    // Stop goes with the keyboard on it, which tells nobody: the bar goes too.
    expect([stays, held, play(), plays(), stands()]).toEqual(['Stop playing', true, null, false, false])
  })
})

describe('the control of the whole screen', () => {
  beforeEach(() => screenCanBeGiven(true))

  const names = () => controls().map((control) => control.dataset.control)
  const FIVE = ['flat', 'space', 'fit', 'zoomOut', 'zoomIn']
  const last = () => controls().at(-1)!
  /** What the control says and shows: its name, its hint, whether it is pressed, and which of the two pictures it wears. */
  const face = () => [last().getAttribute('aria-label'), last().title, last().getAttribute('aria-pressed'), /lucide-(expand|shrink)/.exec(last().querySelector('svg')?.getAttribute('class') ?? '')?.[1]]
  const press = () => act(async () => last().click())
  const ASKS = [MODES.fullScreen.title, MODES.fullScreen.title, 'false', 'expand']
  const LEAVES = [LEAVE_FULL_SCREEN, LEAVE_FULL_SCREEN, 'true', 'shrink']

  it('stands last, after a rule, with the name and the picture of the button of the app, and has no key: none in its hint, none said to a screen reader', () => {
    drawn()
    expect([names(), last().previousElementSibling?.tagName, bar()?.querySelectorAll('span').length]).toEqual([[...FIVE, 'screen'], 'SPAN', 3])
    expect([face(), last().getAttribute('aria-keyshortcuts'), last().textContent]).toEqual([ASKS, null, ''])
  })

  it('is not there where the browser could not give the whole screen, and no rule stands for it; the browser is asked once, before the bar is first drawn', () => {
    const could = vi.fn(() => false)
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: could })
    drawn()
    heard('pointermove')
    keyDown('3', 'Digit3')
    expect([names(), bar()?.querySelectorAll('span').length, could.mock.calls.length]).toEqual([FIVE, 2, 1])
  })

  it('asks for the screen inside its press and at nothing else: not when the bar is drawn, nor at the pointer, a key or the press of another control', () => {
    drawn()
    heard('pointermove')
    keyDown('f', 'KeyF')
    keyDown('Enter', 'Enter')
    act(() => controls()[2].click())
    const before = screen.asked.mock.calls.length
    let insideThePress = -1
    act(() => {
      last().click()
      insideThePress = screen.asked.mock.calls.length
    })
    expect([before, insideThePress]).toEqual([0, 1])
  })

  it('turns with the browser: on the screen it is pressed and named by what a press does then; a screen that the browser takes away turns it back, and a press on the screen leaves', async () => {
    drawn()
    const first = face()
    await press()
    const onTheScreen = face()
    act(() => screen.change(null))
    const takenAway = face()
    await press()
    await press()
    expect([first, onTheScreen, takenAway, face(), screen.left.mock.calls.length]).toEqual([ASKS, LEAVES, ASKS, ASKS, 1])
  })

  it('goes with its rule for the life of the frame after a press that the browser refuses all the same', async () => {
    screen.answer = 'refuse'
    drawn()
    await press()
    const refused = [names(), bar()?.querySelectorAll('span').length]
    screen.answer = 'give'
    heard('pointerleave')
    heard('pointermove')
    expect([refused, names()]).toEqual([[FIVE, 2], FIVE])
  })
})
