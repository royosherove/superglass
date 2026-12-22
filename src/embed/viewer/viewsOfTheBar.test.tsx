// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installScreenStandIn } from '../../commands/screenStandIn'
import { storeys } from '../../model/testing/drawing'
import type { ArchDocument, CameraPose, SavedView } from '../../model/types'
import { LIMITS, serializeDocument } from '../../model/validate'
import { bridge } from '../../scene/bridge'
import type { CameraApi } from '../../scene/bridge'
import { stageView } from '../../scene/stage/viewState'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { stageWasSent } from './openingView'
import { ReaderBar } from './readerBar'
import { PAN_STEP } from './readerBarActs'
import { VIEW_WORDS } from './readerBarWords'
import { viewsToList, walkedTo } from './viewsOfTheBar'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

vi.mock('./openingView', async (standing) => ({ ...(await standing<typeof import('./openingView')>()), stageWasSent: vi.fn() }))
/** What the opening view was told of the stage, in the order of the telling: a view that the viewer went to is on it, or is on it no more. */
const told = () => vi.mocked(stageWasSent).mock.calls.map(([, sent]) => sent)

/** The whole screen of the browser, which jsdom has not. */
const screen = installScreenStandIn()
const onTheScreen = (on: boolean): void => act(() => screen.change(on ? document.documentElement : null))

/** A view that looks straight down, as the 2D view does, over the place `over` of the ground. */
const poseOver = (over: number, zoom = 1): CameraPose => ({ position: [over, 500, 0], target: [over, 0, 0], projection: 'orthographic', zoom })
const view = (id: string, name: string, over: number): SavedView => ({ id, name, pose: poseOver(over) })
const OVENS = view('v_ovens', 'The ovens', 100)
const COUNTER = view('v_counter', 'The counter', 200)
const YARD = view('v_yard', 'The yard', 300)
const withViews = (views: SavedView[], inside = false): ArchDocument => ({ ...storeys(inside), views })
/** A text made of code points, so that no mark of it stands in this file. */
const marks = (...points: number[]): string => String.fromCodePoint(...points)

/** Where the reader stood before any view: no saved view of the drawing. */
const STOOD = poseOver(-40, 2)
const camera = { getPose: vi.fn(() => STOOD), setPose: vi.fn(() => Promise.resolve()), panBy: vi.fn(), fit: vi.fn(), framingIsAutomatic: vi.fn(() => false) }
/** Where the camera was sent, in the order of the sending: the place over the ground, and whether it flew there. */
const sent = () => camera.setPose.mock.calls.map(([pose, how]: unknown[]) => [(pose as CameraPose).target[0], (how as { animate?: boolean }).animate])

/** The stage has taken the size of its frame, as it has at rest; `fills` false: it has another size still. */
const stageFillsTheFrame = (fills = true): void => void Object.assign(stageView, fills ? { width: window.innerWidth, height: window.innerHeight } : { width: 1, height: 1 })

let root: Root
function drawn(): void {
  root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => root.render(<ReaderBar />))
}

const bar = () => document.querySelector<HTMLElement>('[role="toolbar"]')!
const names = () => [...bar().querySelectorAll<HTMLElement>('[data-control]')].map((control) => control.dataset.control)
const word = () => bar().querySelector<HTMLButtonElement>('[data-control="views"]')
const list = () => bar().querySelector<HTMLElement>('[data-open-list="views"]')
const rows = () => [...(list()?.querySelectorAll<HTMLButtonElement>('[role="listitem"] > button') ?? [])]
/** The list as a reader meets it: each view by its name, with whether it is the one last gone to. */
const read = () => rows().map((row) => [row.querySelector('bdi')?.textContent, row.getAttribute('aria-current')])
const said = () => bar().querySelector('[aria-live]')
const press = (control: HTMLElement | null | undefined) => act(() => control?.click())
/** A key that comes down in the frame. Answers whether the frame took it from its page. */
function keyDown(typed: string, held: KeyboardEventInit = {}): boolean {
  const pressed = new KeyboardEvent('keydown', { key: typed, cancelable: true, ...held })
  act(() => void window.dispatchEvent(pressed))
  return pressed.defaultPrevented
}

describe('the saved views that a reader can go to', () => {
  it('are those of the drawing in its order, each named on one line within the bound of a name in a row: a long name is cut, and a break in it is a blank', () => {
    const [first, long, broken] = viewsToList([OVENS, view('v_long', 'w'.repeat(300), 0), view('v_broken', `north${marks(0x0a)}wing`, 0)])
    expect([first, long.name.length, long.name.endsWith('…'), broken.name]).toEqual([{ view: OVENS, name: 'The ovens' }, 80, true, 'north wing'])
  })

  it('a name that shows nothing is said as the view by its number in the order of the drawing', () => {
    // A mark of no width, a mark that turns the line, and blanks.
    const empty = [marks(0x200b), marks(0x202e), '   ']
    expect(viewsToList([OVENS, ...empty.map((name, at) => view(`v_${at}`, name, 0))]).map(({ name }) => name)).toEqual(['The ovens', 'View 2', 'View 3', 'View 4'])
  })

  it('a walk goes one view on or back and stops at the last and at the first; before any view one on is the first, and the first is the first from anywhere', () => {
    expect([walkedTo(0, 1, 3), walkedTo(2, 1, 3), walkedTo(1, -1, 3), walkedTo(0, -1, 3), walkedTo(-1, 1, 3), walkedTo(-1, -1, 3), walkedTo(2, 'first', 3), walkedTo(0, 'first', 3), walkedTo(-1, 'first', 3)]).toEqual([
      1,
      undefined,
      0,
      undefined,
      0,
      undefined,
      0,
      0,
      0,
    ])
  })
})

describe('the saved views in the bar of a reader', () => {
  beforeEach(() => {
    screen.reset()
    useDoc.getState().setDocument(withViews([OVENS, COUNTER, YARD]))
    useUI.getState().setViewMode('2d')
    bridge.camera = camera as unknown as CameraApi
    stageFillsTheFrame()
  })
  afterEach(() => {
    act(() => root.unmount())
    bridge.camera = null
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  it('are not offered in the small frame, whatever the drawing holds, and no key is taken from the page there', () => {
    drawn()
    const taken = ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'PageDown', 'PageUp', 'Home'].map((typed) => keyDown(typed))
    expect([names().includes('views'), list(), said(), taken.includes(true), sent(), camera.panBy.mock.calls]).toEqual([false, null, null, false, [], []])
  })

  it('on the whole screen the bar has the word after Layers and before the control of the screen, after a rule, where the open diagram has two saved views or more; with one it has none', () => {
    drawn()
    onTheScreen(true)
    const three = [names(), word()?.textContent, word()?.getAttribute('aria-label'), word()?.getAttribute('aria-expanded'), word()?.parentElement?.previousElementSibling?.tagName, word()?.getAttribute('aria-keyshortcuts')]
    act(() => useDoc.getState().setDocument(withViews([OVENS])))
    expect([three, names()]).toEqual([
      [['flat', 'space', 'fit', 'zoomOut', 'zoomIn', 'layers', 'views', 'find', 'screen'], VIEW_WORDS.shows, VIEW_WORDS.does, 'false', 'SPAN', null],
      ['flat', 'space', 'fit', 'zoomOut', 'zoomIn', 'layers', 'find', 'screen'],
    ])
  })

  it('the bar of the whole screen may fold onto a second row and its place keeps no room at the sides, with the word and without it; the bar of the small frame stays on one row', () => {
    const folds = () => [bar().style.flexWrap, bar().parentElement?.style.padding]
    drawn()
    const small = folds()
    onTheScreen(true)
    const withTheWord = folds()
    act(() => useDoc.getState().setDocument(withViews([OVENS])))
    expect([small, withTheWord, folds()]).toEqual([
      ['', '0px 12px'],
      ['wrap', '0px'],
      ['wrap', '0px'],
    ])
  })

  it('a press on the word opens a list of the views by name in the order of the drawing, none marked; a press on a name flies there as the app does, marks the view and says its name once, politely; a press more on the word closes the list', () => {
    drawn()
    onTheScreen(true)
    press(word())
    const open = [word()?.getAttribute('aria-expanded'), word()?.nextElementSibling === list(), list()?.querySelector('[role="list"]') !== null, read(), rows().every((row) => row.type === 'button'), said()?.textContent]
    press(rows()[1])
    const gone = [read(), sent(), said()?.textContent, said()?.getAttribute('aria-live'), said()?.getAttribute('role'), document.querySelectorAll('[aria-live]').length]
    press(word())
    expect([open, gone, word()?.getAttribute('aria-expanded'), list()]).toEqual([
      ['true', true, true, [['The ovens', null], ['The counter', null], ['The yard', null]], true, ''],
      [[['The ovens', null], ['The counter', 'true'], ['The yard', null]], [[200, true]], 'The counter', 'polite', null, 1],
      'false',
      null,
    ])
  })

  it('one list is open at the most: a press on Layers closes the list of views and opens its own, a press on Views the other way, and each word says of its own list alone that it is open', () => {
    const layers = () => bar().querySelector<HTMLButtonElement>('[data-control="layers"]')
    const open = () => [[...bar().querySelectorAll<HTMLElement>('[data-open-list]')].map((one) => one.dataset.openList), layers()?.getAttribute('aria-expanded'), word()?.getAttribute('aria-expanded')]
    drawn()
    onTheScreen(true)
    press(word())
    const views = open()
    press(layers())
    const ticks = open()
    press(word())
    expect([views, ticks, open()]).toEqual([
      [['views'], 'false', 'true'],
      [['layers'], 'true', 'false'],
      [['views'], 'false', 'true'],
    ])
  })

  it('the name of a view is text in an element of its own, whatever it spells: no element is made of it, and its hint is the same text', () => {
    const [lt, gt] = [marks(0x3c), marks(0x3e)]
    const spelled = `${lt}img src=x onerror=alert(1)${gt}${lt}b${gt}bold`
    act(() => useDoc.getState().setDocument(withViews([view('v_spelled', spelled, 0), OVENS])))
    drawn()
    onTheScreen(true)
    press(word())
    press(rows()[0])
    expect([read()[0], rows()[0].title, list()?.querySelectorAll('img, b').length, said()?.textContent, said()?.children.length]).toEqual([[spelled, 'true'], spelled, 0, spelled, 0])
  })

  it('Right and Page Down go to the next view, Left and Page Up to the one before and Home to the first, each key taken from the page; they stop at the last and at the first, and a key held down walks one view', () => {
    drawn()
    onTheScreen(true)
    const taken = [keyDown('ArrowRight'), keyDown('PageDown'), keyDown('ArrowRight', { repeat: true }), keyDown('ArrowRight'), keyDown('ArrowRight'), keyDown('PageUp'), keyDown('ArrowLeft'), keyDown('ArrowLeft'), keyDown('PageDown'), keyDown('Home')]
    expect([taken, sent().map(([over]) => over), said()?.textContent]).toEqual([[true, true, false, true, true, true, true, true, true, true], [100, 200, 300, 200, 100, 200, 100], 'The ovens'])
  })

  it('with two views or more Up and Down are left to the page, and so is every key that is held with Shift, Ctrl, Cmd or Alt', () => {
    drawn()
    onTheScreen(true)
    const taken = [keyDown('ArrowUp'), keyDown('ArrowDown'), keyDown('End'), ...['shiftKey', 'ctrlKey', 'metaKey', 'altKey'].map((held) => keyDown('ArrowRight', { [held]: true }))]
    expect([taken.includes(true), sent(), camera.panBy.mock.calls]).toEqual([false, [], []])
  })

  it('where the open diagram has fewer than two saved views the four arrows move the drawing by the step of the app, again and again while held, and the Page keys and Home are left to the page', () => {
    act(() => useDoc.getState().setDocument(withViews([OVENS])))
    drawn()
    onTheScreen(true)
    const taken = [keyDown('ArrowLeft'), keyDown('ArrowRight'), keyDown('ArrowUp'), keyDown('ArrowDown'), keyDown('ArrowDown', { repeat: true }), keyDown('PageDown'), keyDown('PageUp'), keyDown('Home')]
    expect([taken, camera.panBy.mock.calls, sent()]).toEqual([
      [true, true, true, true, true, false, false, false],
      [
        [-PAN_STEP, 0],
        [PAN_STEP, 0],
        [0, -PAN_STEP],
        [0, PAN_STEP],
        [0, PAN_STEP],
      ],
      [],
    ])
  })

  it('leaving the whole screen lays back what the small frame showed, without a flight, and takes the word, its list and the mark away; a reader who went to no view is moved nowhere', () => {
    drawn()
    onTheScreen(true)
    onTheScreen(false)
    const untouched = sent()
    onTheScreen(true)
    press(word())
    press(rows()[2])
    keyDown('ArrowLeft')
    onTheScreen(false)
    const back = [names().includes('views'), list(), sent()]
    onTheScreen(true)
    press(word())
    expect([untouched, back, read().map(([, marked]) => marked)]).toEqual([[], [false, null, [[300, true], [200, true], [-40, false]]], [null, null, null]])
  })

  it('what the small frame showed is read when its window takes the size of the screen, before the stage hears of that size and moves its view, and is laid back as it was shown whatever the whole screen showed: round after round', () => {
    drawn()
    const laid: unknown[] = []
    for (const onTheWholeScreen of [poseOver(-40, 4), poseOver(-90, 5), poseOver(-40, 4)]) {
      // The window has the size of the screen and the frame hears so; then the stage hears and moves its view; the page is told last.
      screen.element = document.documentElement
      act(() => void window.dispatchEvent(new Event('resize')))
      camera.getPose.mockReturnValue(onTheWholeScreen)
      onTheScreen(true)
      keyDown('ArrowRight')
      onTheScreen(false)
      camera.getPose.mockReturnValue(STOOD)
      laid.push(camera.setPose.mock.calls.at(-1))
    }
    expect(laid).toEqual(Array.from({ length: 3 }, () => [STOOD, { animate: false }]))
  })

  it('a view is laid back once the stage has taken the size of its frame again, and after thirty pictures at the latest; a frame that has the screen again by then keeps what it shows', () => {
    const pictures: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((next) => pictures.push(next))
    const nextPicture = (): void => act(() => pictures.shift()?.(0))
    /** The reader goes to a view on the whole screen and leaves it while the stage has the size of the screen still. */
    const left = (): void => {
      onTheScreen(true)
      keyDown('ArrowRight')
      camera.setPose.mockClear()
      stageFillsTheFrame(false)
      onTheScreen(false)
    }
    drawn()
    left()
    nextPicture()
    const waited = [sent(), pictures.length]
    stageFillsTheFrame()
    nextPicture()
    const once = [sent(), pictures.length]
    left()
    let looked = 0
    for (; pictures.length > 0; looked += 1) nextPicture()
    const atTheLatest = [looked, sent()]
    left()
    onTheScreen(true)
    nextPicture()
    expect([waited, once, atTheLatest, sent(), pictures.length]).toEqual([[[], 1], [[[-40, false]], 0], [30, [[-40, false]]], [], 0])
    vi.restoreAllMocks()
  })

  it('a drawing that the stage had framed by itself in the small frame is framed by the stage again once its view is back, without a flight; one that its reader had placed is not framed anew', async () => {
    drawn()
    onTheScreen(true)
    keyDown('ArrowRight')
    await act(async () => screen.change(null))
    const placed = camera.fit.mock.calls.length
    camera.framingIsAutomatic.mockReturnValueOnce(true)
    onTheScreen(true)
    keyDown('ArrowRight')
    await act(async () => screen.change(null))
    expect([placed, camera.fit.mock.calls, sent().at(-1)]).toEqual([0, [['all', { animate: false }]], [-40, false]])
  })

  it('the list is of the open diagram: it is read again when the reader goes inside a shape and comes out, the view gone to is no longer marked then, and where the diagram inside has one view the word waits outside', () => {
    drawn()
    onTheScreen(true)
    press(word())
    press(rows()[0])
    const outside = read()
    act(() => useDoc.getState().setDocument(withViews([{ ...YARD, id: OVENS.id }, COUNTER], true)))
    const inside = read()
    act(() => useDoc.getState().setDocument(withViews([YARD], true)))
    const alone = [names().includes('views'), list()]
    act(() => useDoc.getState().setDocument(withViews([OVENS, COUNTER, YARD])))
    expect([outside, inside, alone, read()]).toEqual([
      [['The ovens', 'true'], ['The counter', null], ['The yard', null]],
      [['The yard', null], ['The counter', null]],
      [false, null],
      [['The ovens', null], ['The counter', null], ['The yard', null]],
    ])
  })

  it('a view is kept for its diagram: leaving the whole screen inside a shape lays nothing back where the reader went to no view there, and never the view of the diagram around it; where they went to a view inside, the diagram inside stands as it stood before', () => {
    drawn()
    onTheScreen(true)
    keyDown('ArrowRight')
    act(() => useDoc.getState().setDocument(withViews([YARD, COUNTER], true)))
    onTheScreen(false)
    const neverInside = sent().length
    act(() => useDoc.getState().setDocument(withViews([OVENS, COUNTER, YARD])))
    onTheScreen(true)
    act(() => useDoc.getState().setDocument(withViews([YARD, COUNTER], true)))
    camera.getPose.mockReturnValueOnce(poseOver(-70))
    keyDown('ArrowRight')
    onTheScreen(false)
    expect([neverInside, sent().slice(1)]).toEqual([1, [[300, true], [-70, false]]])
  })

  it('what is kept of the diagram around stays kept when the screen is left inside a shape: a reader who comes out in the small frame meets that diagram as the small frame showed it, once the stage is at rest, and once only', async () => {
    const [outside, inside] = [withViews([OVENS, COUNTER, YARD]), withViews([YARD, COUNTER], true)]
    const opens = (drawing: ArchDocument): Promise<void> => act(async () => useDoc.getState().setDocument(drawing))
    drawn()
    onTheScreen(true)
    keyDown('ArrowRight')
    await opens(inside)
    onTheScreen(false)
    const leftInside = sent()
    await opens(outside)
    const cameOut = sent().slice(1)
    await opens(inside)
    await opens(outside)
    expect([leftInside, cameOut, sent().length]).toEqual([[[100, true]], [[-40, false]], 2])
  })

  it('the opening view is told that a view of the diagram which the small frame showed is not of the reader’s placing, and that it is on the stage no more once the screen is left or the reader goes inside a shape; of a view inside it is told nothing', () => {
    drawn()
    vi.mocked(stageWasSent).mockClear()
    onTheScreen(true)
    const before = told()
    keyDown('ArrowRight')
    const outside = told()
    act(() => useDoc.getState().setDocument(withViews([YARD, COUNTER], true)))
    keyDown('ArrowRight')
    const inside = told()
    onTheScreen(false)
    expect([before, outside, inside, told()]).toEqual([[], [true], [true, false], [true, false, false]])
  })

  it('before the stage has a camera a press on a view and a key go nowhere, mark nothing and throw nothing', () => {
    bridge.camera = null
    drawn()
    onTheScreen(true)
    press(word())
    press(rows()[1])
    keyDown('ArrowRight')
    expect([read().map(([, marked]) => marked), said()?.textContent]).toEqual([[null, null, null], ''])
  })

  it('as many views as a drawing may hold are all in the list, which moves inside itself under the wheel, and the drawing is the same after a walk through them', () => {
    const many = Array.from({ length: LIMITS.views }, (_, at) => view(`v_${at}`, `Stop ${at + 1}`, at))
    act(() => useDoc.getState().setDocument(withViews(many)))
    const before = serializeDocument(useDoc.getState().doc)
    drawn()
    onTheScreen(true)
    press(word())
    const room = list()!.firstElementChild as HTMLElement
    Object.defineProperties(room, { clientHeight: { value: 378 }, scrollHeight: { value: 34 * LIMITS.views } })
    act(() => void room.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true })))
    keyDown('ArrowRight')
    keyDown('ArrowRight')
    expect([rows().length, room.scrollTop, read()[1], serializeDocument(useDoc.getState().doc) === before]).toEqual([LIMITS.views, 120, ['Stop 2', 'true'], true])
  })
})
