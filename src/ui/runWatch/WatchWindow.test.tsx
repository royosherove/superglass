// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act, createElement, Profiler } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getCommand, installHotkeys, isEnabled, isWidget, registerCommands, runCommand, unregisterCommands } from '../../commands/registry'
import { useRun } from '../../factory'
import { lineWithReviewer } from '../../factory/engine/testcases'
import { DAY, factoryDoc, scenario } from '../../factory/engine/testkit'
import { PLAY_KEY } from '../../factory/words/playKey'
import { WATCH_KEYS, WATCH_KEYS_HERE, WATCH_SAYS } from '../../factory/words/watch'
import { useUI } from '../../store/uiStore'
import type { WindowFrame } from '../kit'
import { WATCH, WATCH_AWAY, watchCommands } from './commands'
import { seenOnCard } from './follow'
import { watchGroups } from './groups'
import { watchRows } from './rows'
import type { WatchFacts } from './rows'
import { arrivalsThere, factsAt, madeRun, stopOf } from './testkit'
import { WatchWindow } from './WatchWindow'
import { useWatchWindow } from './windowKept'

const FRAME: WindowFrame = { corner: { x: 0, y: 0 }, box: { x: 8, y: 8, width: 544, height: 348 } }
const page = vi.hoisted(() => ({ stands: true, facts: null as unknown, within: (): unknown => null, stage: null as unknown }))
vi.mock('../../factory/breakStop', async (original) => ({ ...(await original<typeof import('../../factory/breakStop')>()), runStandsAtStop: () => page.stands }))
vi.mock('./facts', () => ({ stopFacts: () => (page.stands ? page.facts : null) }))
vi.mock('../phases/windowFrame', async (original) => ({ ...(await original<typeof import('../phases/windowFrame')>()), useStageFrame: () => page.within }))
vi.mock('../../scene/bridge', async (original) => ({ ...(await original<typeof import('../../scene/bridge')>()), stageOnPage: () => page.stage }))
vi.mock('./follow', async (original) => ({ ...(await original<typeof import('./follow')>()), seenOnCard: vi.fn() }))

/*
 * The watch window on a page without layout and without a scene: a made run stopped at the shape "agent" of a
 * line with a reviewer ("Coding agent"), the frame of the stage handed as the phases' file would hand it.
 */

const made = madeRun(factoryDoc(lineWithReviewer().shapes, lineWithReviewer().connectors), scenario({ load: 'stream', clock: { lasts: DAY } }))
const stops = arrivalsThere(made, 'agent')
const factsOf = (nth: number): WatchFacts => factsAt(made, stopOf(made, stops[nth]))
const facts = factsOf(3)
const list = watchRows(facts)
const KEY = 'superglass.watchWindow.v1'

const seat = () => document.querySelector<HTMLElement>('.watch-seat')
const shown = () => document.querySelector<HTMLElement>('.watch-window')
const grip = () => shown()!.querySelector<HTMLElement>('.k-window__grip')!
/** The window's name in its head: where a hand takes the window to move it. */
const title = () => shown()!.querySelector<HTMLElement>('.k-window__title')!
const x = () => shown()!.querySelector<HTMLElement>('.k-window__head > .k-iconbtn')!
const held = () => shown()!.querySelector<HTMLElement>('.k-window__held')!
/** The control that folds the window: the one control in what the head holds. */
const fold = () => held().querySelector<HTMLElement>('.k-iconbtn')!
const body = () => shown()!.querySelector<HTMLElement>('.k-window__body')!
/** The one box the body holds: what the window says, where the keyboard stands while the window keeps its keys. */
const rows = () => body().querySelector<HTMLElement>('.watch-window__rows')!
/** What the window says: each group's name with its rows. */
const said = (): Array<[string, string[]]> => [...shown()!.querySelectorAll('.watch-group')].map((group) => [group.querySelector('.watch-group__name')!.textContent!, [...group.querySelectorAll('.watch-group__row')].map((row) => row.textContent!)])
const asGrouped = (of: WatchFacts): Array<[string, string[]]> => watchGroups(watchRows(of).rows).map((group) => [group.name, group.rows.map((row) => row.words)])

let playhead = 0
/** The run's playhead moves: whoever hears the run asks again whether it stands at its stop. */
function runMoves(stands: boolean, at: WatchFacts | null = stands ? facts : null): void {
  act(() => {
    page.stands = stands
    page.facts = at
    useRun.setState({ time: (playhead += 1) })
  })
}

let host: HTMLElement
let root: Root
let drawn = 0
const mount = () => act(() => root.render(createElement(Profiler, { id: 'watch', onRender: () => void (drawn += 1) }, createElement(WatchWindow))))

beforeEach(() => {
  localStorage.clear()
  useWatchWindow.setState({ away: true, at: null, folded: false })
  useUI.setState({ appMode: 'factory', showUI: true, presenting: false, exporting: false })
  useRun.setState({ playing: false })
  page.stands = true
  page.facts = facts
  page.within = () => FRAME
  page.stage = null
  registerCommands(watchCommands())
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  mount()
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.mocked(seenOnCard).mockClear()
})

describe('the watch window comes when it is asked for, and says the stop', () => {
  it('is not there in a browser that never asked, at a stop', () => {
    expect(shown()).toBeNull()
    expect(seat()).toBeNull()
  })

  it('after “Watch this stop”: a group named for the shape, the piece of work in its head, every row under the name of what it is about', () => {
    act(() => void runCommand(WATCH))
    expect(shown()!.getAttribute('role')).toBe('group')
    expect(shown()!.getAttribute('aria-label')).toBe('Watch: Coding agent')
    expect(shown()!.querySelector('.k-window__held')!.textContent).toBe(list.head.work)
    expect(list.head.work).not.toBe('')
    expect(said()).toEqual(asGrouped(facts))
    expect(said().map(([name]) => name)).toEqual(['The shape now', 'The piece of work that stopped here', 'What happens next here', 'The run so far'])
    expect(said().flatMap(([, rows]) => rows)).toEqual(list.rows.map((row) => row.words))
    expect(x().getAttribute('aria-label')).toBe('Put the watch window away')
    expect(grip().getAttribute('aria-label')).toBe('Move the watch window')
  })

  it('says the next stop by itself, with no command', () => {
    act(() => void runCommand(WATCH))
    const next = factsOf(4)
    runMoves(true, next)
    expect(said()).toEqual(asGrouped(next))
    expect(shown()!.querySelector('.k-window__held')!.textContent).toBe(watchRows(next).head.work)
  })

  it('is not on the page while the run goes on, and is still wanted: at the next stop it is back', () => {
    act(() => void runCommand(WATCH))
    runMoves(false)
    expect(shown()).toBeNull()
    expect(useWatchWindow.getState().away).toBe(false)
    runMoves(true)
    expect(shown()).not.toBeNull()
  })

  it('is gone in the drawing the run begins to play, though the playhead still stands at the stop for its first frames', () => {
    act(() => void runCommand(WATCH))
    act(() => useRun.setState({ playing: true }))
    expect(shown()).toBeNull()
    expect(useWatchWindow.getState().away).toBe(false)
    act(() => useRun.setState({ playing: false }))
    expect(shown()).not.toBeNull()
  })

  it('its x puts it away: none at the next stop, and the browser keeps that', () => {
    act(() => void runCommand(WATCH))
    act(() => x().click())
    expect(shown()).toBeNull()
    expect(useWatchWindow.getState().away).toBe(true)
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ away: true, at: null })
    runMoves(false)
    runMoves(true, factsOf(4))
    expect(shown()).toBeNull()
  })

  it.each([
    ['while presenting', { presenting: true }],
    ['in Basic', { appMode: 'basic' }],
    ['while a picture or a film is made', { exporting: true }],
    ['with the interface hidden', { showUI: false }],
  ] as const)('is not there %s, and is still wanted', (_when, ui) => {
    act(() => void runCommand(WATCH))
    expect(shown()).not.toBeNull()
    act(() => useUI.setState(ui))
    expect(shown()).toBeNull()
    expect(useWatchWindow.getState().away).toBe(false)
    act(() => useUI.setState({ appMode: 'factory', showUI: true, presenting: false, exporting: false }))
    expect(shown()).not.toBeNull()
  })

  it('does not count as “the values were seen”: the stop’s message keeps its hint', () => {
    act(() => void runCommand(WATCH))
    runMoves(true, factsOf(4))
    expect(seenOnCard).not.toHaveBeenCalled()
  })
})

describe('its first place is the top left corner of its frame', () => {
  it('the seat is laid on the corner of the frame’s box, and laid again when the frame is another', () => {
    act(() => void runCommand(WATCH))
    expect([seat()!.style.left, seat()!.style.top]).toEqual(['8px', '8px'])
    expect(shown()!.hasAttribute('data-moved')).toBe(false)
    page.within = () => ({ corner: { x: 0, y: 0 }, box: { x: 380, y: 52, width: 544, height: 300 } })
    mount()
    expect([seat()!.style.left, seat()!.style.top]).toEqual(['380px', '52px'])
  })

  it('a frame that is another by the time the window is on the page (a card that comes back as presenting ends): the seat is laid by the frame as it then is', () => {
    const later: WindowFrame = { corner: { x: 0, y: 0 }, box: { x: 380, y: 8, width: 544, height: 348 } }
    // As the window is drawn the page's frame is one; once it is on the page, another.
    page.within = () => (seat() ? later : FRAME)
    act(() => void runCommand(WATCH))
    expect([seat()!.style.left, seat()!.style.top]).toEqual(['380px', '8px'])
  })

  it('moved by a person, the seat stays in the corner and the kit is handed the place', () => {
    act(() => useWatchWindow.setState({ away: false, at: { x: 208, y: 168 } }))
    expect([seat()!.style.left, seat()!.style.top]).toEqual(['8px', '8px'])
    expect(shown()!.hasAttribute('data-moved')).toBe(true)
    expect(shown()!.style.transform).toBe('translate(208px, 168px)')
  })

  it('its body is at the most six tenths of the stage tall', () => {
    page.stage = { width: 900, height: 410, toPage: (px: number, py: number) => ({ x: px, y: py }) }
    act(() => void runCommand(WATCH))
    expect(shown()!.querySelector<HTMLElement>('.k-window__body')!.style.maxHeight).toBe('246px')
  })

  it('is not there where there is no stage to measure', () => {
    page.within = () => null
    act(() => void runCommand(WATCH))
    expect(shown()).toBeNull()
  })

  it('the seat takes no press: its sheet says so with the class doubled, over the overlay’s rule for its children', () => {
    const sheet = readFileSync('src/ui/runWatch/watchWindow.css', 'utf8')
    expect(sheet).toMatch(/\.watch-seat\.watch-seat \{[^}]*pointer-events: none;/)
    expect(sheet).toMatch(/\.watch-window \{[^}]*width: 324px;[^}]*pointer-events: auto;/)
    expect(sheet).not.toMatch(/\.watch-seat[^{]*\{[^}]*(width|right|bottom):/)
  })

  it('where the window’s name is long the piece of work takes a line of its own under it: the head wraps, whole it asks 120 px or the next line, and the x is laid at the head’s upper right with its column kept free', () => {
    const sheet = readFileSync('src/ui/runWatch/watchWindow.css', 'utf8')
    expect(sheet).toMatch(/\.watch-window > \.k-window__head \{[^}]*flex-wrap: wrap;[^}]*padding-right: calc\(var\(--sp-1\) \+ var\(--control-h-sm\) \+ var\(--sp-2\)\);/)
    expect(sheet).toMatch(/\.watch-window > \.k-window__head > \.k-iconbtn \{[^}]*position: absolute;[^}]*top: var\(--sp-1\);[^}]*right: var\(--sp-1\);/)
    // The window's name is as tall as the x beside it: alone on the head's first line it stands where it stands on a head of one line, clear of the grip.
    expect(sheet).toMatch(/\.watch-window > \.k-window__head > \.k-window__title \{[^}]*line-height: var\(--control-h-sm\);/)
    // Folded, what the head holds is the control alone and asks no width: the head is one line whatever the names are.
    expect(sheet).toMatch(/\.watch-window:not\(\[data-folded\]\) \.k-window__held \{[^}]*flex-basis: 120px;/)
    expect(sheet).not.toMatch(/\.watch-window\[data-folded\][^{]*\{[^}]*flex-basis/)
  })
})

describe('it folds by a person’s press on the one control in its head beside its x, and never by itself', () => {
  it('whole: “Fold the watch window” stands in what the head holds, after the piece’s name and before the x, and the head still says the piece’s name alone', () => {
    act(() => void runCommand(WATCH))
    expect(fold().getAttribute('aria-label')).toBe('Fold the watch window')
    expect(fold().getAttribute('aria-expanded')).toBe('true')
    expect(fold().getAttribute('title')).toBe('')
    expect(fold().previousElementSibling?.className).toBe('watch-window__work')
    expect([...shown()!.querySelectorAll('.k-window__head button')]).toEqual([grip(), fold(), x()])
    expect(held().textContent).toBe(list.head.work)
    expect(shown()!.hasAttribute('data-folded')).toBe(false)
  })

  it('pressed: no group and no row; the head holds the control and no word, the piece’s name stands in the body; the control is the same element, named for the way back; the window is not moved', () => {
    act(() => useWatchWindow.setState({ away: false, at: { x: 208, y: 168 } }))
    const control = fold()
    const stood = [seat()!.style.left, seat()!.style.top, shown()!.style.transform]
    act(() => control.click())
    expect(shown()!.hasAttribute('data-folded')).toBe(true)
    expect(shown()!.querySelectorAll('.watch-group, .watch-group__row')).toHaveLength(0)
    expect(held().textContent).toBe('')
    expect([...body().children].map((box) => [box.className, [...box.children].map((child) => [child.className, child.textContent])])).toEqual([['watch-window__rows', [['watch-window__work', list.head.work]]]])
    expect(fold()).toBe(control)
    expect(fold().getAttribute('aria-label')).toBe('Unfold the watch window')
    expect(fold().getAttribute('aria-expanded')).toBe('false')
    expect(shown()!.getAttribute('aria-label')).toBe('Watch: Coding agent')
    expect([seat()!.style.left, seat()!.style.top, shown()!.style.transform]).toEqual(stood)
    expect(useWatchWindow.getState()).toEqual({ away: false, at: { x: 208, y: 168 }, folded: true })
  })

  it('pressed again: the groups and rows to the letter, and the piece’s name back in the head', () => {
    act(() => void runCommand(WATCH))
    const control = fold()
    act(() => control.click())
    act(() => control.click())
    expect(shown()!.hasAttribute('data-folded')).toBe(false)
    expect(said()).toEqual(asGrouped(facts))
    expect(held().textContent).toBe(list.head.work)
    expect(body().querySelector('.watch-window__work')).toBeNull()
    expect(fold()).toBe(control)
    expect(fold().getAttribute('aria-label')).toBe('Fold the watch window')
  })

  it('the next stop under a folded window: folded, its name and its piece that stop’s, with no command', () => {
    act(() => void runCommand(WATCH))
    act(() => fold().click())
    runMoves(false)
    const next = factsAt(made, stopOf(made, arrivalsThere(made, 'reviewer')[0]))
    runMoves(true, next)
    expect(shown()!.hasAttribute('data-folded')).toBe(true)
    expect(shown()!.getAttribute('aria-label')).toBe('Watch: Reviewer')
    expect(body().textContent).toBe(watchRows(next).head.work)
    expect(watchRows(next).head.work).not.toBe(list.head.work)
    expect(shown()!.querySelectorAll('.watch-group')).toHaveLength(0)
  })

  it('a stop whose run lists no piece of work, folded: the body holds nothing, and the head the control alone', () => {
    act(() => void runCommand(WATCH))
    act(() => fold().click())
    runMoves(true, factsAt(made, { ...facts.stop, case: 999_999 }))
    expect(shown()!.hasAttribute('data-folded')).toBe(true)
    expect(body().childNodes).toHaveLength(0)
    expect(held().textContent).toBe('')
    expect(fold().getAttribute('aria-label')).toBe('Unfold the watch window')
  })

  it('its x, then “Watch this stop”: whole, with every row', () => {
    act(() => void runCommand(WATCH))
    act(() => fold().click())
    act(() => x().click())
    expect(shown()).toBeNull()
    expect(useWatchWindow.getState().folded).toBe(true)
    act(() => void runCommand(WATCH))
    expect(shown()!.hasAttribute('data-folded')).toBe(false)
    expect(said()).toEqual(asGrouped(facts))
  })

  it('folded, it is in sight for its two commands: the first cannot run, the second puts it away', () => {
    act(() => void runCommand(WATCH))
    act(() => fold().click())
    expect([isEnabled(getCommand(WATCH)!), isEnabled(getCommand(WATCH_AWAY)!)]).toEqual([false, true])
    act(() => void runCommand(WATCH_AWAY))
    expect(shown()).toBeNull()
  })

  it('a press on the control tells the kit no place: at its first place the window stays there, folded and unfolded', () => {
    act(() => void runCommand(WATCH))
    for (const folded of [true, false]) {
      act(() => fold().click())
      expect(useWatchWindow.getState()).toEqual({ away: false, at: null, folded })
      expect(shown()!.hasAttribute('data-moved')).toBe(false)
      expect(shown()!.style.transform).toBe('')
    }
  })
})

describe('while a run plays it costs nothing', () => {
  it('a hundred moves of the playhead with no stop draw it 0 times, wanted or not', () => {
    runMoves(false)
    for (const wanted of [false, true]) {
      act(() => useWatchWindow.setState({ away: !wanted }))
      const before = drawn
      for (let move = 0; move < 100; move += 1) runMoves(false)
      expect(drawn - before, wanted ? 'wanted' : 'never asked').toBe(0)
    }
  })

  it('a hundred moves of the playhead with no stop draw a folded window 0 times', () => {
    act(() => void runCommand(WATCH))
    act(() => fold().click())
    runMoves(false)
    const before = drawn
    for (let move = 0; move < 100; move += 1) runMoves(false)
    expect(drawn - before).toBe(0)
  })
})

describe('it goes by itself, and the keyboard may be inside it', () => {
  const press = (on: HTMLElement, key: string, shiftKey = false) => act(() => void on.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })))

  it('the arrows on the grip, then the run goes on: the place the arrows left is kept, the keyboard is on the stage, and the window stands there at the next stop', () => {
    act(() => void runCommand(WATCH))
    act(() => grip().focus())
    press(grip(), 'ArrowRight', true)
    press(grip(), 'ArrowDown', true)
    expect(useWatchWindow.getState().at).toBeNull()
    runMoves(false)
    expect(shown()).toBeNull()
    const left = useWatchWindow.getState().at
    expect(left).not.toBeNull()
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ away: false, at: left })
    expect(document.activeElement).toBe(document.body)
    runMoves(true, factsOf(4))
    expect(shown()!.hasAttribute('data-moved')).toBe(true)
    expect(useWatchWindow.getState().at).toEqual(left)
  })

  it('the x pressed by a key leaves the keyboard on the stage', () => {
    act(() => void runCommand(WATCH))
    act(() => x().focus())
    expect(document.activeElement).toBe(x())
    act(() => x().click())
    expect(shown()).toBeNull()
    expect(document.activeElement).toBe(document.body)
  })
})

describe('it keeps its keys: with the keyboard on its rows the arrows and the Page keys are the window’s, and none of them reaches the stage', () => {
  interface Held {
    shift?: boolean
    alt?: boolean
    meta?: boolean
    ctrl?: boolean
    repeat?: boolean
  }
  /** A key as a browser sends it, with what is held; handed back so that a case can ask whether it was prevented. */
  function press(on: HTMLElement, key: string, held: Held = {}, code = key): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, code, shiftKey: held.shift, altKey: held.alt, metaKey: held.meta, ctrlKey: held.ctrl, repeat: held.repeat, bubbles: true, cancelable: true })
    act(() => void on.dispatchEvent(event))
    return event
  }
  /** A press of the pointer on the control that folds: its click says a pointer made it, where a key's says none. */
  const foldByPointer = () => act(() => void fold().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })))
  /** The mouse's press as the kit's own case sends it (src/ui/kit/FloatWindow.test.tsx): on the head the kit prevents it wherever it is not on a control. */
  const pressOn = (on: Element, button = 0) => act(() => void on.dispatchEvent(new MouseEvent('mousedown', { button, bubbles: true, cancelable: true })))
  const toThePage = () => act(() => (document.activeElement as HTMLElement).blur())
  /** jsdom lays nothing out: the body is handed its height in sight and the height of what it holds. */
  function sized(inSight: number, whole: number): HTMLElement {
    Object.defineProperty(body(), 'clientHeight', { value: inSight, configurable: true })
    Object.defineProperty(body(), 'scrollHeight', { value: whole, configurable: true })
    return body()
  }

  const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']
  const WITH: Held[] = [{}, { shift: true }, { meta: true }, { ctrl: true }, { alt: true }, { alt: true, meta: true }]
  /** Every key the window takes for itself, with what is held: each prevented, none heard where the commands listen. */
  const TAKEN: Array<[string, Held]> = [
    ...ARROWS.flatMap((arrow) => WITH.map((held): [string, Held] => [arrow, held])),
    ...['PageUp', 'PageDown', 'Home', 'End', 'Enter', 'Backspace', 'Delete'].flatMap((key): Array<[string, Held]> => [[key, {}], [key, { shift: true }]]),
    ['Escape', {}],
  ]

  /** What a listener on `window` hears as the key bubbles: where the commands' own stands (src/commands/registry.ts). One row installs the hotkeys for itself. */
  let heard: string[] = []
  const hears = (event: KeyboardEvent): void => void heard.push(event.key)
  beforeEach(() => {
    heard = []
    window.addEventListener('keydown', hears)
  })
  afterEach(() => {
    window.removeEventListener('keydown', hears)
    vi.restoreAllMocks()
  })

  it('whole: the body holds one box, the rows’: Tab stops at it and the commands’ rule leaves it its keys; a group named for what it holds, which says its keys to the status bar; no kit control', () => {
    act(() => void runCommand(WATCH))
    expect([...body().children]).toEqual([rows()])
    expect([rows().getAttribute('tabindex'), rows().getAttribute('role'), rows().getAttribute('aria-label'), rows().getAttribute('data-status-hint')]).toEqual(['0', 'group', WATCH_SAYS, WATCH_KEYS])
    expect([...rows().children].map((group) => group.className)).toEqual(['watch-group', 'watch-group', 'watch-group', 'watch-group'])
    expect(isWidget(rows())).toBe(true)
    expect(rows().hasAttribute('data-k-control')).toBe(false)
  })

  it.each([
    ['the rows’ box', rows],
    ['the kit’s body itself', body],
  ] as const)('pressed on %s: the arrows with anything held, the Page keys, Home, End, Enter, Backspace, Delete and Escape are prevented and not heard where the commands listen; Tab is not heard and not prevented', (_where, on) => {
    act(() => void runCommand(WATCH))
    for (const [key, held] of TAKEN) expect(press(on(), key, held).defaultPrevented, `${key} ${JSON.stringify(held)}`).toBe(true)
    for (const shift of [false, true]) expect(press(on(), 'Tab', { shift }).defaultPrevented, 'Tab').toBe(false)
    expect(heard).toEqual([])
  })

  it('the scroll, the body 248 px in sight of 318: an arrow 40 px; a Page key, and Option with an arrow, the height in sight less 40; End, Home, and Cmd or Ctrl with an arrow, the foot and the top; every other key of the window’s leaves it', () => {
    act(() => void runCommand(WATCH))
    const box = sized(248, 318)
    const after = (key: string, held: Held = {}, code = key): number => {
      press(rows(), key, held, code)
      return box.scrollTop
    }
    // jsdom does not stop at the foot as a browser does: 80 after the second arrow, where a browser stands at 70.
    expect([after('ArrowDown'), after('ArrowDown'), after('ArrowUp'), after('ArrowDown', { shift: true })]).toEqual([40, 80, 40, 80])
    expect([after('PageDown'), after('PageUp')]).toEqual([288, 80])
    expect([after('ArrowDown', { alt: true }), after('ArrowUp', { alt: true })]).toEqual([288, 80])
    expect([after('End'), after('Home')]).toEqual([318, 0])
    expect([after('ArrowDown', { meta: true }), after('ArrowUp', { meta: true }), after('ArrowDown', { ctrl: true })]).toEqual([318, 0, 318])
    const LEAVE: Array<[string, Held, string?]> = [['ArrowLeft', {}], ['ArrowRight', {}], ['ArrowLeft', { meta: true }], ['ArrowRight', { alt: true }], ['ArrowDown', { alt: true, meta: true }], ['ArrowUp', { alt: true, ctrl: true }], ['Enter', {}], ['Backspace', {}], ['Delete', {}], [' ', {}, 'Space']]
    for (const [key, held, code] of LEAVE) expect(after(key, held, code), `${key} ${JSON.stringify(held)}`).toBe(318)
  })

  it('a page is never less than an arrow’s 40 px: the body 50 px in sight', () => {
    act(() => void runCommand(WATCH))
    const box = sized(50, 318)
    press(rows(), 'PageDown')
    expect(box.scrollTop).toBe(40)
  })

  it('Space on the rows is no key of the window: left alone here, heard where the commands listen, and handed on by the rows, so that it plays once for a held key and nothing is scrolled', () => {
    act(() => void runCommand(WATCH))
    const box = sized(248, 318)
    act(() => rows().focus())
    expect(press(rows(), ' ', {}, 'Space').defaultPrevented).toBe(false)
    expect(heard).toEqual([' '])
    // Through the page's hotkeys, with one command on the key: it runs once, and the key and its repeat are cancelled.
    let played = 0
    registerCommands([{ id: 'test.play', title: 'Play', group: 'Factory', keys: [PLAY_KEY], run: () => void played++ }])
    const uninstall = installHotkeys(window)
    const keys = [press(rows(), ' ', {}, 'Space'), press(rows(), ' ', { repeat: true }, 'Space')]
    uninstall()
    unregisterCommands(['test.play'])
    expect([played, keys.map((key) => key.defaultPrevented), box.scrollTop]).toEqual([1, [true, true], 0])
  })

  it('Escape with the keyboard on the rows gives it back to the stage; the window stands, whole', () => {
    act(() => void runCommand(WATCH))
    act(() => rows().focus())
    expect(document.activeElement).toBe(rows())
    press(rows(), 'Escape')
    expect(document.activeElement).toBe(document.body)
    expect(said()).toEqual(asGrouped(facts))
  })

  it('the run goes on with the keyboard on the rows: it is on the stage while the run plays, and at the next stop the rows take it again; given back by Escape, it stays on the stage at the stop after', () => {
    act(() => void runCommand(WATCH))
    act(() => rows().focus())
    runMoves(false)
    expect(shown()).toBeNull()
    expect(document.activeElement).toBe(document.body)
    runMoves(true, factsOf(4))
    expect(said()).toEqual(asGrouped(factsOf(4)))
    expect(document.activeElement).toBe(rows())
    press(rows(), 'Escape')
    runMoves(false)
    runMoves(true, factsOf(5))
    expect(document.activeElement).toBe(document.body)
  })

  it('the run goes to its next pause at once (the stop is written a moment after the run, and the window never leaves the page) with the keyboard on the rows: they hold it at that stop, the same box', () => {
    act(() => void runCommand(WATCH))
    const box = rows()
    act(() => box.focus())
    act(() => {
      page.stands = false
      useRun.setState({ time: (playhead += 1) })
      page.stands = true
      page.facts = factsOf(4)
      useRun.setState({ time: (playhead += 1) })
    })
    expect(said()).toEqual(asGrouped(factsOf(4)))
    expect(rows()).toBe(box)
    expect(document.activeElement).toBe(box)
  })

  it('after a press of the pointer anywhere on the page while the run plays on, the rows do not take the keyboard at the next stop; what hears that press is laid as the window goes and taken off by the press', () => {
    const [laid, taken] = [vi.spyOn(window, 'addEventListener'), vi.spyOn(window, 'removeEventListener')]
    const hearings = (): number[] => [laid, taken].map((spy) => spy.mock.calls.filter(([type]) => type === 'pointerdown').length)
    act(() => void runCommand(WATCH))
    act(() => rows().focus())
    const before = hearings()
    runMoves(false)
    const whilePlaying = hearings()
    // A press: down and up, as the kit's own rule of Escape hears both.
    for (const type of ['pointerdown', 'pointerup']) act(() => void document.body.dispatchEvent(new MouseEvent(type, { bubbles: true })))
    const afterThePress = hearings()
    runMoves(true, factsOf(4))
    expect(shown()).not.toBeNull()
    expect(document.activeElement).toBe(document.body)
    expect([before, whilePlaying, afterThePress], 'listeners laid and taken off: before the run goes on, while it plays, after the press').toEqual([[0, 0], [1, 0], [1, 1]])
  })

  it('it takes the keyboard by itself only where a person had put it on its rows as the run went on: not from the page, not from the grip, not where another thing holds it by the next stop, and not where the window went with the run still at its stop', () => {
    const field = document.body.appendChild(document.createElement('input'))
    act(() => void runCommand(WATCH))
    for (const [where, before, meanwhile] of [
      ['the page', () => undefined, () => undefined],
      ['the grip', () => grip().focus(), () => undefined],
      ['the rows, then a field', () => rows().focus(), () => field.focus()],
    ] as const) {
      act(before)
      runMoves(false)
      act(meanwhile)
      const kept = document.activeElement
      runMoves(true)
      expect(shown(), where).not.toBeNull()
      expect(document.activeElement, where).toBe(kept)
      act(() => field.blur())
    }
    act(() => rows().focus())
    act(() => useUI.setState({ presenting: true }))
    expect(shown()).toBeNull()
    act(() => useUI.setState({ presenting: false }))
    expect(shown()).not.toBeNull()
    expect(document.activeElement, 'after presenting').toBe(document.body)
    field.remove()
  })

  it('folded: the box is the same element and holds the piece’s name alone', () => {
    act(() => void runCommand(WATCH))
    const box = rows()
    act(() => fold().click())
    expect(rows()).toBe(box)
    expect([...box.children].map((child) => [child.className, child.textContent])).toEqual([['watch-window__work', list.head.work]])
  })

  it('a press on the fold by the pointer leaves the keyboard on the rows, folded and whole again; pressed by a key the control keeps it', () => {
    act(() => void runCommand(WATCH))
    act(() => fold().focus())
    foldByPointer()
    expect(shown()!.hasAttribute('data-folded')).toBe(true)
    expect(document.activeElement).toBe(rows())
    foldByPointer()
    expect(shown()!.hasAttribute('data-folded')).toBe(false)
    expect(document.activeElement).toBe(rows())
    act(() => fold().focus())
    act(() => fold().click())
    expect(shown()!.hasAttribute('data-folded')).toBe(true)
    expect(document.activeElement).toBe(fold())
  })

  it('unfolded by the pointer at a stop whose run lists no piece of work, where the folded window held nothing: the rows take the keyboard as they come', () => {
    act(() => void runCommand(WATCH))
    act(() => fold().click())
    runMoves(true, factsAt(made, { ...facts.stop, case: 999_999 }))
    expect(body().childNodes).toHaveLength(0)
    foldByPointer()
    expect(shown()!.hasAttribute('data-folded')).toBe(false)
    expect(document.activeElement).toBe(rows())
  })

  it('a press of the pointer on the head with the keyboard on the page puts it on the rows: on the window’s name, on the piece of work, on the grip, by the first button and by another; folded too', () => {
    act(() => void runCommand(WATCH))
    const PRESSES: Array<[string, () => Element, number]> = [['the name', title, 0], ['the piece of work', () => held().querySelector('.watch-window__work')!, 0], ['the grip', grip, 0], ['the name, by the right button', title, 2]]
    for (const [where, on, button] of PRESSES) {
      pressOn(on(), button)
      expect(document.activeElement, where).toBe(rows())
      toThePage()
    }
    act(() => fold().click())
    pressOn(title())
    expect(shown()!.hasAttribute('data-folded')).toBe(true)
    expect(document.activeElement, 'folded').toBe(rows())
  })

  it('a press of the pointer on the bar of the box that scrolls, with the keyboard on the page, puts it on the rows', () => {
    act(() => void runCommand(WATCH))
    pressOn(body())
    expect(document.activeElement).toBe(rows())
  })

  it('a guard: a press on the head takes the keyboard from nothing that holds it: a field, the grip, the fold and the x each hold it after a press on the window’s name, and the grip’s arrows go on moving the window', () => {
    const field = document.body.appendChild(document.createElement('input'))
    act(() => void runCommand(WATCH))
    for (const [where, holder] of [['a field', () => field], ['the grip', grip], ['the fold', fold], ['the x', x]] as const) {
      act(() => holder().focus())
      pressOn(title())
      expect(document.activeElement, where).toBe(holder())
    }
    act(() => grip().focus())
    pressOn(title())
    press(grip(), 'ArrowRight')
    expect(shown()!.style.transform, 'the window after Arrow Right on the grip').not.toBe('')
    expect(heard, 'the grip’s arrow where the commands listen').toEqual([])
    field.remove()
  })

  it('a guard: a press of the pointer on the fold, on the x or on a line of the rows is not the head’s: the mouse’s press leaves the keyboard on the page', () => {
    act(() => void runCommand(WATCH))
    for (const [where, on] of [['the fold', fold], ['the x', x], ['a line of the rows', () => rows().querySelector('.watch-group__row')!]] as const) {
      pressOn(on())
      expect(document.activeElement, where).toBe(document.body)
    }
  })

  it('a guard: folded at a stop whose run lists no piece of work, where the window holds nothing, a press on the head leaves the keyboard on the page', () => {
    act(() => void runCommand(WATCH))
    act(() => fold().click())
    runMoves(true, factsAt(made, { ...facts.stop, case: 999_999 }))
    expect(body().childNodes).toHaveLength(0)
    pressOn(title())
    expect(document.activeElement).toBe(document.body)
  })

  it('the sheet: the rows’ box reaches the body’s edges and draws no ring of its own; the ring is inside the body, the box that stands still, and an outline inside it where colours are forced', () => {
    const sheet = readFileSync('src/ui/runWatch/watchWindow.css', 'utf8')
    expect(sheet).toMatch(/\.watch-window__rows \{[^}]*margin: calc\(-1 \* var\(--sp-1\)\) calc\(-1 \* var\(--sp-2\)\);[^}]*padding: var\(--sp-1\) var\(--sp-2\);[^}]*outline: none;/)
    expect(sheet).toMatch(/\.watch-window \.watch-window__rows:focus-visible \{[^}]*outline: none;[^}]*box-shadow: none;/)
    const ring = String.raw`\.watch-window > \.k-window__body:has\(> \.watch-window__rows:focus\),\s*\.watch-window > \.k-window__body:focus-visible \{`
    expect(sheet).toMatch(new RegExp(String.raw`${ring}[^}]*--watch-ring-wide: 2px;[^}]*--watch-ring: var\(--accent\);[^}]*box-shadow: inset 0 0 0 var\(--watch-ring-wide\) var\(--watch-ring\);`))
    expect(sheet).toMatch(new RegExp(String.raw`@media \(forced-colors: active\) \{\s*${ring}[^}]*--watch-ring: Highlight;[^}]*outline: var\(--watch-ring-wide\) solid var\(--watch-ring\);[^}]*outline-offset: calc\(-1 \* var\(--watch-ring-wide\)\);`))
    expect(sheet).not.toContain('var(--focus-ring)')
  })

  it('the sheet: while the rows hold the keyboard two bands of theirs stay at the body’s top and at its foot, each the ring’s line and the rest of the rows’ padding of the window’s ground; they are laid in the flow and give their room back; nothing of the rows is laid over them', () => {
    const sheet = readFileSync('src/ui/runWatch/watchWindow.css', 'utf8')
    const bands = String.raw`\.watch-window__rows:focus::before,\s*\.watch-window__rows:focus::after \{`
    expect(sheet).toMatch(new RegExp(String.raw`${bands}[^}]*position: sticky;[^}]*display: block;[^}]*height: var\(--sp-1\);[^}]*margin-inline: calc\(var\(--watch-ring-wide\) - var\(--sp-2\)\);[^}]*border: 0 solid var\(--watch-ring\);[^}]*background: var\(--bg-panel\);[^}]*content: '';`))
    expect(sheet).toMatch(/\.watch-window__rows:focus::before \{[^}]*top: calc\(-1 \* var\(--sp-1\)\);[^}]*margin-top: calc\(-1 \* var\(--sp-1\)\);[^}]*border-top-width: var\(--watch-ring-wide\);/)
    expect(sheet).toMatch(/\.watch-window__rows:focus::after \{[^}]*bottom: calc\(-1 \* var\(--sp-1\)\);[^}]*margin-bottom: calc\(-1 \* var\(--sp-1\)\);[^}]*border-bottom-width: var\(--watch-ring-wide\);/)
    // The bands are over the letters because they are laid by `position` and the letters are not: the sheet gives no order of layers, a press on a band is a press on the rows, and nothing inside the rows is laid by `position` or is a layer of its own (it would be painted over the top band).
    expect(sheet).not.toContain('z-index')
    expect(sheet).not.toMatch(/\.watch-window__rows:focus::(before|after)[^{]*\{[^}]*pointer-events: none/)
    expect(sheet).not.toMatch(/\.watch-group[^{]*\{[^}]*(position|opacity|transform|filter):/)
  })

  it('whole, the first group’s name carries the window’s own line of its keys and no other name does; it is no child and no control; folded, nothing carries it', () => {
    act(() => void runCommand(WATCH))
    const names = [...shown()!.querySelectorAll('.watch-group__name')]
    expect(names.map((name) => name.getAttribute('data-keys-here'))).toEqual([WATCH_KEYS_HERE, null, null, null])
    expect(names[0].children).toHaveLength(0)
    expect([...body().children]).toEqual([rows()])
    expect([...rows().children].map((group) => group.className)).toEqual(['watch-group', 'watch-group', 'watch-group', 'watch-group'])
    expect([...shown()!.querySelectorAll('button')]).toEqual([grip(), fold(), x()])
    act(() => fold().click())
    expect(shown()!.querySelectorAll('[data-keys-here]')).toHaveLength(0)
  })

  it('the sheet: while the rows hold the keyboard the name that carries the window’s line shows it at the right end of its own line, in the ring’s colour; the line is one line tall, and where the words do not fit beside the name the name’s letters go under its cut', () => {
    const sheet = readFileSync('src/ui/runWatch/watchWindow.css', 'utf8')
    const name = String.raw`\.watch-window__rows:focus \.watch-group__name\[data-keys-here\]`
    expect(sheet).toMatch(new RegExp(String.raw`${name} \{[^}]*display: flex;[^}]*flex-flow: row-reverse wrap;[^}]*justify-content: space-between;[^}]*column-gap: var\(--sp-2\);[^}]*height: 1lh;[^}]*overflow: hidden;[^}]*white-space: nowrap;`))
    expect(sheet).toMatch(new RegExp(String.raw`${name}::before \{[^}]*min-width: 0;[^}]*overflow: hidden;[^}]*color: var\(--watch-ring\);[^}]*text-overflow: ellipsis;[^}]*content: attr\(data-keys-here\);`))
  })

  it('a guard: the run’s keys and the app’s chords pressed on a row are left alone, heard where the commands listen', () => {
    act(() => void runCommand(WATCH))
    const row = shown()!.querySelector<HTMLElement>('.watch-group__row')!
    const LEFT: Array<[string, Held, string]> = [['p', {}, 'KeyP'], ['j', { alt: true }, 'KeyJ'], ['k', { meta: true }, 'KeyK'], ['%', { shift: true }, 'Digit5'], ['Enter', { meta: true }, 'Enter']]
    for (const [key, held, code] of LEFT) expect(press(row, key, held, code).defaultPrevented, key).toBe(false)
    expect(heard).toEqual(LEFT.map(([key]) => key))
  })

  it.each([
    ['the fold', fold],
    ['the x', x],
  ] as const)('a guard: with the keyboard on %s the arrows and the Page keys are not the window’s, and Escape there is the kit’s own', (_where, control) => {
    act(() => void runCommand(WATCH))
    act(() => control().focus())
    const LEFT: Array<[string, Held]> = [['ArrowDown', {}], ['PageDown', {}], ['ArrowDown', { meta: true }]]
    for (const [key, held] of LEFT) expect(press(control(), key, held).defaultPrevented, key).toBe(false)
    expect(heard).toEqual(LEFT.map(([key]) => key))
    expect(press(control(), 'Escape').defaultPrevented).toBe(true)
    expect(heard).toHaveLength(LEFT.length)
    expect(document.activeElement).toBe(document.body)
    expect(shown()).not.toBeNull()
  })
})
