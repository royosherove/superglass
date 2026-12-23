// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installScreenStandIn } from '../../commands/screenStandIn'
import { indexItems } from '../../find/items'
import { searchSteps } from '../../geometry/path'
import { andMore, nothingCalled } from '../../find/words'
import { createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import { badgeHint } from '../../scene/nodes/badgeLayout'
import { storeys } from '../../model/testing/drawing'
import type { ArchDocument, CameraPose, ID, SavedView } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { bridge } from '../../scene/bridge'
import type { CameraApi } from '../../scene/bridge'
import { whenDiagramSteady } from '../../scene/diagramTransition'
import { aReaderLooks } from '../../scene/readersStage'
import { stageView } from '../../scene/stage/viewState'
import { holdReadOnly, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { surroundingsOf } from '../../ui/find/surroundings'
import { asRead } from '../../ui/wrap/words'
import { SENTENCES } from '../loader/viewerSentences.ts'
import { hearTheFrame } from './frameHearing'
import { laidInside, rowsOfFifty } from './insideTestkit'
import { asAsked, handed, MOST_NAMES, MOST_OF_A_WORD, MOST_READ, MOST_WORDS, namesFound, rowWalkedTo } from './nameFinder'
import { ReaderBar } from './readerBar'
import { SCREEN_KEYS, screenKeyShown } from './readerBarActs'
import { FIND_WORDS } from './readerBarWords'
import { SHAPES_BOUND } from './stillBound'
import { couldGoInside, goInside, goOut, takeBack, useWayInside } from './wayInside'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

vi.mock('./openingView', async (standing) => ({ ...(await standing<typeof import('./openingView')>()), stageWasSent: vi.fn() }))
/** The move of the app to a shape with its surroundings: what was asked, and whether it was sent. */
const send = vi.fn()
vi.mock('../../ui/find/surroundings', () => ({ surroundingsOf: vi.fn(() => ({ asks: 'framed', send })) }))
vi.mock('../../find/items', async (standing) => {
  const stands = await standing<typeof import('../../find/items')>()
  return { ...stands, indexItems: vi.fn(stands.indexItems) }
})

/** The way inside a shape as it stands, with what was asked of it written down. */
vi.mock('./wayInside', async (standing) => {
  const stands = await standing<typeof import('./wayInside')>()
  return { ...stands, couldGoInside: vi.fn(stands.couldGoInside), goInside: vi.fn(stands.goInside) }
})

/** The whole screen of the browser, which jsdom has not. */
const screen = installScreenStandIn()
const onTheScreen = (on: boolean): void => act(() => screen.change(on ? document.documentElement : null))

/** A text made of code points, so that no mark of it stands in this file. */
const marks = (...points: number[]): string => String.fromCodePoint(...points)

const poseOver = (over: number): CameraPose => ({ position: [over, 500, 0], target: [over, 0, 0], projection: 'orthographic', zoom: 1 })
const view = (id: string, name: string, over: number): SavedView => ({ id, name, pose: poseOver(over) })
const STOOD = poseOver(-40)
const camera = { getPose: vi.fn(() => STOOD), setPose: vi.fn(() => Promise.resolve()), panBy: vi.fn(), fit: vi.fn(), framingIsAutomatic: vi.fn(() => false) }

/** A bakery on the three layers of the test drawing: its shapes by name, one of them without a name, and the names inside the mill. */
const NAMES: Record<ID, string> = { a: 'Flour store', b: 'Mill', c: 'Oven one', d: 'Oven two', e: 'Counter', f: '' }
function bakery(inside = false): ArchDocument {
  const doc = storeys(inside)
  const named = Object.fromEntries(Object.entries(NAMES).map(([id, label], at) => [id, { ...(storeys().nodes[id] ?? createNode({ id, layerId: ['low', 'mid', 'top'][at % 3], kind: 'box' })), label }]))
  if (inside) return { ...doc, nodes: { in: { ...doc.nodes.in, label: 'Mill stone' } } }
  return { ...doc, nodes: named, views: [view('v_one', 'From above', 100), view('v_two', 'The shop', 200)] }
}
/** As many ovens as asked for, each by its number, on the ground layer. */
const ovens = (count: number): ArchDocument => ({ ...storeys(), nodes: Object.fromEntries(Array.from({ length: count }, (_, at) => [`o${at}`, { ...createNode({ id: `o${at}`, layerId: 'mid', kind: 'box' }), label: `Oven ${at + 1}` }])) })
const SAID = { words: () => '', order: asRead }
const everyShape = (): boolean => true

describe('the names that a typing finds for a reader', () => {
  it('are found by the finder of the app, the best first: a name that begins with the typing before one that holds it, each shape by its id', () => {
    const found = namesFound(indexItems(bakery(), SAID), 'o', everyShape)
    expect(found).toEqual({ rows: [{ id: 'c', name: 'Oven one' }, { id: 'd', name: 'Oven two' }, { id: 'e', name: 'Counter' }, { id: 'a', name: 'Flour store' }], more: 0 })
  })

  it('a shape without a name is found by what it is and said by it; several words are each found, and a typing that nothing holds finds nothing', () => {
    const index = indexItems(bakery(), SAID)
    expect([namesFound(index, 'box', everyShape).rows.find((row) => row.id === 'f'), namesFound(index, 'two oven', everyShape).rows, namesFound(index, 'zzz', everyShape)]).toEqual([{ id: 'f', name: 'Box' }, [{ id: 'd', name: 'Oven two' }], { rows: [], more: 0 }])
  })

  it(`are ${MOST_NAMES} at the most, with the count of those that were found beyond them`, () => {
    const index = indexItems(ovens(30), SAID)
    const found = namesFound(index, 'oven', everyShape)
    expect([found.rows.length, found.rows[0], found.more, namesFound(index, 'oven 30', everyShape)]).toEqual([MOST_NAMES, { id: 'o0', name: 'Oven 1' }, 30 - MOST_NAMES, { rows: [{ id: 'o29', name: 'Oven 30' }], more: 0 }])
  })

  it('a shape that is not on the stage is neither listed nor counted', () => {
    const found = namesFound(indexItems(ovens(30), SAID), 'oven', (id) => Number(id.slice(1)) >= 25)
    expect([found.rows.map((row) => row.id), found.more]).toEqual([['o25', 'o26', 'o27', 'o28', 'o29'], 0])
  })

  it('a name is said on one line within the bound of a name in a row, whatever it spells: a long one is cut, a break is a blank, and a mark that turns the line is gone', () => {
    const [long, turned] = ['Oven '.repeat(60), `Oven${marks(0x202e)}now${marks(0x0a)}here ${marks(0x3c)}img src=x${marks(0x3e)}`]
    const doc = { ...storeys(), nodes: { a: { ...storeys().nodes.a, label: long }, b: { ...storeys().nodes.b, label: turned } } }
    const said = namesFound(indexItems(doc, SAID), 'oven', everyShape).rows.map((row) => row.name)
    expect([said.length, said.every((name) => name.length <= 80 && !/[\n\u202a-\u202e\u2066-\u2069]/.test(name)), said.find((name) => name.includes('img'))]).toEqual([2, true, `Ovennow here ${marks(0x3c)}img src=x${marks(0x3e)}`])
  })

  it(`the finder is handed the first ${MOST_READ} letters of a name and of an explanation, whatever a drawing holds: a shape is found by the beginning of a long name, said by it as before, and not by what stands past the bound`, () => {
    const long = `Kiln ${'a'.repeat(10_000)} tail`
    const [first, second] = indexItems(ovens(2), SAID).items
    const index = handed({ items: [{ ...first, name: long, key: long.toLowerCase(), explained: { said: `Fired ${long}`, key: `fired ${long}`.toLowerCase() } }, second] })
    const [kiln] = index.items
    const found = (typed: string) => namesFound(index, typed, everyShape).rows.map((row) => row.id)
    expect([kiln.key.length, kiln.explained?.key.length, kiln.explained?.said.length, kiln.name === long, index.items[1], found('kiln'), found('fired'), found('tail')]).toEqual([MOST_READ, MOST_READ, MOST_READ, true, second, ['o0'], ['o0'], []])
    expect(namesFound(index, 'kiln', everyShape).rows[0].name).toBe(namesFound({ items: [{ ...first, name: long, key: long.toLowerCase() }] }, 'kiln', everyShape).rows[0].name)
  })

  it(`a typing is asked by its first ${MOST_WORDS} different words, each by its first ${MOST_OF_A_WORD} letters: a word typed again asks nothing new and finds what it found`, () => {
    const index = indexItems(ovens(30), SAID)
    expect([asAsked('a  a A a a'), asAsked('o1 o2 o3 o4 o5 o6 o7 o8 o9 o10'), asAsked('x'.repeat(60)).length, asAsked('  '), asAsked('The oven')]).toEqual(['a', 'o1 o2 o3 o4 o5 o6 o7 o8', MOST_OF_A_WORD, '', 'oven'])
    expect(namesFound(index, 'oven 30 oven oven', everyShape)).toEqual(namesFound(index, 'oven 30', everyShape))
  })

  it('a walk of the rows goes one on or one back and stops at the last and at the first; where nothing is listed it stays at the first', () => {
    expect([rowWalkedTo(0, 1, 3), rowWalkedTo(2, 1, 3), rowWalkedTo(1, -1, 3), rowWalkedTo(0, -1, 3), rowWalkedTo(0, 1, 0), rowWalkedTo(0, -1, 0)]).toEqual([1, 2, 0, 0, 0, 0])
  })
})

describe('Find in the bar of a reader', () => {
  let root: Root
  function drawn(doc: ArchDocument = bakery()): void {
    useDoc.getState().setDocument(doc)
    root = createRoot(document.body.appendChild(document.createElement('div')))
    act(() => root.render(<ReaderBar />))
  }
  const bar = () => document.querySelector<HTMLElement>('[role="toolbar"]')!
  const names = () => [...bar().querySelectorAll<HTMLElement>('[data-control]')].map((control) => control.dataset.control)
  const word = () => bar().querySelector<HTMLButtonElement>('[data-control="find"]')
  const list = () => bar().querySelector<HTMLElement>('[data-open-list="find"]')
  const field = () => list()?.querySelector('input') ?? null
  /** The names of the list: the first button of each row. */
  const rows = () => [...(list()?.querySelectorAll<HTMLButtonElement>('[role="listitem"] > button:first-child') ?? [])]
  /** The words that open the diagram inside a found shape: the button after the name, in the rows that have one. */
  const opens = () => [...(list()?.querySelectorAll<HTMLButtonElement>('[role="listitem"] > button + button') ?? [])]
  /** The list as a reader meets it: each name, with whether it is the one that Enter goes to. */
  const read = () => rows().map((row) => [row.querySelector('bdi')?.textContent, row.getAttribute('aria-current')])
  const press = (control: HTMLElement | null | undefined) => act(() => control?.click())
  /** What a reader types into the field, as a browser tells a page of it. */
  function typeIn(text: string): void {
    const into = field()!
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(into, text)
      into.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  /** A key that comes down in `into`. Answers whether it was taken from the browser. */
  function keyDown(typed: string, into: EventTarget = field()!, held: KeyboardEventInit = {}): boolean {
    const pressed = new KeyboardEvent('keydown', { key: typed, bubbles: true, cancelable: true, ...held })
    act(() => void into.dispatchEvent(pressed))
    return pressed.defaultPrevented
  }
  const lit = () => useUI.getState().hoveredNodeId
  const asked = () => vi.mocked(surroundingsOf).mock.calls
  /** Where the camera was sent by a pose, in the order of the sending: the place over the ground, and whether it flew there. */
  const posed = () => camera.setPose.mock.calls.map(([pose, how]: unknown[]) => [(pose as CameraPose).target[0], (how as { animate?: boolean }).animate])

  beforeEach(() => {
    screen.reset()
    useUI.getState().setViewMode('2d')
    useUI.getState().setLayersAside([])
    useUI.getState().setHovered({ nodeId: null })
    bridge.camera = camera as unknown as CameraApi
    Object.assign(stageView, { width: window.innerWidth, height: window.innerHeight })
  })
  afterEach(() => {
    act(() => root.unmount())
    bridge.camera = null
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  it('is not offered in the small frame; on the whole screen the bar has the word after Views and before the control of the screen, after a rule, with its key in its tip and in its key hint', () => {
    drawn()
    const small = names()
    onTheScreen(true)
    expect([small, names(), word()?.textContent, word()?.getAttribute('aria-label'), word()?.title, word()?.getAttribute('aria-expanded'), word()?.parentElement?.previousElementSibling?.tagName, word()?.getAttribute('aria-keyshortcuts'), list()]).toEqual([
      ['flat', 'space', 'fit', 'zoomOut', 'zoomIn', 'screen'],
      ['flat', 'space', 'fit', 'zoomOut', 'zoomIn', 'layers', 'views', 'find', 'screen'],
      FIND_WORDS.shows,
      FIND_WORDS.does,
      `${FIND_WORDS.does} (${screenKeyShown('find')})`,
      'false',
      'SPAN',
      SCREEN_KEYS.find,
      null,
    ])
  })

  it('is there on the whole screen whatever the drawing holds: with one layer and no saved view the bar has it alone before the control of the screen', () => {
    drawn({ ...ovens(2), layers: [storeys().layers[1]] })
    onTheScreen(true)
    expect(names()).toEqual(['flat', 'space', 'fit', 'zoomOut', 'zoomIn', 'find', 'screen'])
  })

  it('a press on the word opens a field that has the keyboard, named by what it does, with nothing listed; a press more closes it, and what was typed is gone when it opens again', () => {
    drawn()
    onTheScreen(true)
    press(word())
    const opened = [word()?.getAttribute('aria-expanded'), document.activeElement === field(), field()?.getAttribute('aria-label'), field()?.placeholder, read()]
    typeIn('oven')
    const typed = [field()?.value, read().length]
    press(word())
    const closed = [list(), word()?.getAttribute('aria-expanded')]
    press(word())
    expect([opened, typed, closed, field()?.value, read()]).toEqual([['true', true, FIND_WORDS.does, FIND_WORDS.field, []], ['oven', 2], [null, 'false'], '', []])
  })

  it('typing lists the names found in the open diagram, the best first and the first marked; a line under them says how many more there are, or that nothing has the name', () => {
    drawn(ovens(30))
    onTheScreen(true)
    press(word())
    typeIn('oven')
    const many = [read().length, read()[0], read()[1], list()?.textContent?.includes(andMore(30 - MOST_NAMES))]
    typeIn('oven 30')
    const one = [read(), list()?.textContent?.includes('more')]
    typeIn('kiln')
    expect([many, one, read(), list()?.textContent]).toEqual([[MOST_NAMES, ['Oven 1', 'true'], ['Oven 2', null], true], [[['Oven 30', 'true']], false], [], nothingCalled('kiln') + FIND_WORDS.found(0)])
  })

  it('a reader who hears the page is told how many shapes were found when the list changes, and the marked name only once they walk to it or go there', () => {
    const spoken = () => list()?.querySelector('[aria-live="polite"]')?.textContent
    drawn(ovens(30))
    onTheScreen(true)
    press(word())
    const atRest = spoken()
    typeIn('oven')
    const typed = spoken()
    keyDown('ArrowDown')
    const walked = spoken()
    typeIn('oven 3')
    const typedOn = spoken()
    keyDown('Enter')
    const went = spoken()
    typeIn('kiln')
    keyDown('ArrowDown')
    expect([atRest, typed, walked, typedOn, went, spoken()]).toEqual(['', FIND_WORDS.found(30), 'Oven 2', FIND_WORDS.found(4), 'Oven 3', FIND_WORDS.found(0)])
    expect([FIND_WORDS.found(0), FIND_WORDS.found(1), FIND_WORDS.found(30)]).toEqual(['No shape found', '1 shape found', '30 shapes found'])
  })

  it('Down and Up walk the names and stop at the last and at the first, each key taken from the page; Enter goes to the marked one: the camera frames it as the app does, the shape is lit, and the field stays open', () => {
    drawn()
    onTheScreen(true)
    press(word())
    typeIn('o')
    const taken = [keyDown('ArrowDown'), keyDown('ArrowDown'), keyDown('ArrowDown'), keyDown('ArrowDown'), keyDown('ArrowUp')]
    const marked = read().findIndex(([, current]) => current === 'true')
    const before = useDoc.getState().doc
    const enter = keyDown('Enter')
    expect([taken, marked, enter, asked(), send.mock.calls.length, lit(), document.activeElement === field(), read()[2], useDoc.getState().doc === before]).toEqual([[true, true, true, true, true], 2, true, [['e', null]], 1, 'e', true, ['Counter', 'true'], true])
  })

  it('tells the frame which shape it went to, so that the card of the shape comes, and takes its light off at the next key in the field', () => {
    const told: string[] = []
    const stop = hearTheFrame(window, { found: (shape) => void told.push(shape) })
    drawn()
    onTheScreen(true)
    press(word())
    typeIn('mill')
    keyDown('Enter')
    const went = [told.slice(), lit()]
    keyDown('Shift')
    stop()
    expect([went, lit(), document.activeElement === field()]).toEqual([[['b'], 'b'], null, true])
  })

  it('a press on a name goes to it and marks it; Enter where nothing is listed goes nowhere, and the light of the shape before is gone at that key', () => {
    drawn()
    onTheScreen(true)
    press(word())
    typeIn('o')
    press(rows()[3])
    const pressed = [asked(), lit(), read()[3]]
    typeIn('kiln')
    keyDown('Enter')
    expect([pressed, asked().length, lit()]).toEqual([[[['a', null]], 'a', ['Flour store', 'true']], 1, null])
  })

  it('while the field has the keyboard no key is the bar’s or the screen’s: a digit turns no view and an arrow, a Page key and Home walk no saved view; once the field is closed they do again', async () => {
    drawn()
    onTheScreen(true)
    useUI.getState().setViewMode('3d')
    press(word())
    const typed = ['2', '1', '-', '=', 'ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp', 'Home', 'Backspace', 'a'].map((key) => keyDown(key))
    const inTheField = [typed.some(Boolean), useUI.getState().viewMode, posed(), camera.fit.mock.calls.length]
    press(word())
    const after = [keyDown('ArrowRight', window), keyDown('2', window)]
    await vi.waitFor(() => expect(posed()).toEqual([[100, true]]))
    expect([inTheField, after, useUI.getState().viewMode]).toEqual([[false, '3d', [], 0], [true, true], '2d'])
  })

  it('Escape closes the field, gives the keyboard to the word and takes the light off the shape; a key held with Ctrl, Cmd, Alt or Shift is left to the browser', () => {
    drawn()
    onTheScreen(true)
    press(word())
    typeIn('mill')
    const left = ['ctrlKey', 'metaKey', 'altKey', 'shiftKey'].map((with_) => keyDown('Enter', field()!, { [with_]: true }))
    keyDown('Enter')
    const went = lit()
    const escape = keyDown('Escape')
    expect([left, went, escape, list(), document.activeElement === word(), lit()]).toEqual([[false, false, false, false], 'b', true, null, true, null])
  })

  it('a shape that the pointer lit after Find stays lit when the field closes: Find takes away its own light alone', () => {
    drawn()
    onTheScreen(true)
    press(word())
    typeIn('mill')
    keyDown('Enter')
    act(() => useUI.getState().setHovered({ nodeId: 'c' }))
    keyDown('Escape')
    expect(lit()).toBe('c')
  })

  it('one list is open at the most: a press on Layers or on Views closes the field and opens its own list, and a press on Find closes theirs', () => {
    drawn()
    onTheScreen(true)
    const open = () => [...bar().querySelectorAll<HTMLElement>('[data-open-list]')].map((one) => one.dataset.openList)
    press(word())
    const first = open()
    press(bar().querySelector<HTMLElement>('[data-control="layers"]'))
    const second = open()
    press(word())
    const third = open()
    press(bar().querySelector<HTMLElement>('[data-control="views"]'))
    expect([first, second, third, open()]).toEqual([['find'], ['layers'], ['find'], ['views']])
  })

  it('leaving the whole screen closes the field, takes the light off, and lays back what the small frame showed, without a flight; the word goes with the screen', async () => {
    drawn()
    onTheScreen(true)
    press(word())
    typeIn('counter')
    keyDown('Enter')
    const went = [lit(), posed()]
    onTheScreen(false)
    await act(() => Promise.resolve())
    expect([went, list(), word(), lit(), posed()]).toEqual([['e', []], null, null, null, [[-40, false]]])
  })

  it('a reader who found nothing to go to is moved nowhere when the screen is left, and before the stage has a camera Enter goes nowhere and lights nothing', async () => {
    drawn()
    onTheScreen(true)
    press(word())
    typeIn('counter')
    bridge.camera = null
    keyDown('Enter')
    bridge.camera = camera as unknown as CameraApi
    onTheScreen(false)
    await act(() => Promise.resolve())
    expect([asked(), lit(), posed()]).toEqual([[], null, []])
  })

  it('finds in the diagram that is open: inside a shape the names are those inside, the light of a shape outside goes on the way in, and a shape of a layer that the reader took off is not listed', () => {
    drawn()
    onTheScreen(true)
    press(word())
    typeIn('mill')
    keyDown('Enter')
    const outside = [read(), lit()]
    act(() => useDoc.getState().setDocument(bakery(true)))
    const inside = [read(), lit()]
    act(() => useDoc.getState().setDocument(bakery()))
    typeIn('o')
    const all = read().length
    act(() => useUI.getState().setLayersAside(['top']))
    expect([outside, inside, all, read().map(([name]) => name)]).toEqual([[[['Mill', 'true']], 'b'], [[['Mill stone', 'true']], null], 4, ['Oven two', 'Counter', 'Flour store']])
  })

  it('the items of the drawing are gathered once while the field is open, and at no key; none are gathered before a press on the word', () => {
    drawn()
    onTheScreen(true)
    const before = vi.mocked(indexItems).mock.calls.length
    press(word())
    for (const typed of ['o', 'ov', 'ove', 'oven', 'oven t']) typeIn(typed)
    keyDown('ArrowDown')
    keyDown('Enter')
    expect([before, vi.mocked(indexItems).mock.calls.length]).toEqual([0, 1])
  })

  it('a name is text in an element of its own, whatever it spells: no element is made of it, its hint is the same text, and no row takes the keyboard by Tab', () => {
    const hostile = `${marks(0x3c)}img src=x onerror=alert(1)${marks(0x3e)}${marks(0x3c)}b${marks(0x3e)}Oven`
    drawn({ ...storeys(), nodes: { a: { ...storeys().nodes.a, label: hostile } } })
    onTheScreen(true)
    press(word())
    typeIn('oven')
    const [row] = rows()
    expect([read(), row.title, row.tabIndex, list()?.querySelectorAll('img, b, a, script').length, row.querySelector('bdi')?.childNodes.length, [...row.attributes].map((one) => one.name).sort()]).toEqual([[[hostile, 'true']], hostile, -1, 0, 1, ['aria-current', 'style', 'tabindex', 'title', 'type']])
  })

  it('what is typed stays in the field: the browser is told to keep none of it, nothing is put into the storage of the browser or the address, and no word goes to the page around the frame', () => {
    const told = vi.spyOn(window.parent, 'postMessage')
    const address = location.href
    drawn()
    onTheScreen(true)
    press(word())
    typeIn('oven')
    keyDown('Enter')
    const asks = [field()?.getAttribute('autocomplete'), field()?.getAttribute('name'), field()?.type, field()?.maxLength, field()?.closest('form')]
    keyDown('Escape')
    expect([asks, localStorage.length, sessionStorage.length, location.href === address, told.mock.calls.length, document.cookie]).toEqual([['off', null, 'text', 80, null], 0, 0, true, 0, ''])
    told.mockRestore()
  })

  it('a word that had the keyboard goes with the screen, and the bar goes with it; a control that stays and has the keyboard holds the bar', () => {
    drawn()
    // The browser says which focus it shows with a ring; this row says it in its place.
    const ringed = vi.spyOn(Element.prototype, 'matches').mockImplementation((asked) => asked === ':focus-visible')
    onTheScreen(true)
    act(() => word()!.focus())
    const held = bar().style.opacity
    onTheScreen(false)
    const left = bar().style.opacity
    onTheScreen(true)
    act(() => bar().querySelector<HTMLButtonElement>('[data-control="fit"]')!.focus())
    onTheScreen(false)
    const stays = bar().style.opacity
    ringed.mockRestore()
    expect([held, left, stays]).toEqual(['1', '0', '1'])
  })

  it('the bar stands for as long as the field is open, wherever the pointer is, and goes once the field has closed with the keyboard in it', () => {
    drawn()
    onTheScreen(true)
    press(word())
    act(() => void document.documentElement.dispatchEvent(new Event('pointerleave')))
    const open = bar().style.opacity
    press(word())
    expect([open, list(), bar().style.opacity]).toEqual(['1', null, '0'])
  })

  /** The slash as a US keyboard sends it, come down in `into`. Answers whether it was taken from the browser. */
  const slash = (into: EventTarget = document.body): boolean => keyDown('/', into, { code: 'Slash' })
  /** The lists that are open under the words of the bar, each by its word. */
  const openLists = () => [...bar().querySelectorAll<HTMLElement>('[data-open-list]')].map((one) => one.dataset.openList)
  /** The drawing as it is held: its revision, its document and the mark of unsaved changes. */
  const held = () => [useDoc.getState().revision, useDoc.getState().doc, useDoc.getState().dirty]

  it('on the whole screen the slash opens the field: the field has the keyboard and holds nothing, the key is taken from the browser, and the drawing is as it was', () => {
    drawn()
    onTheScreen(true)
    const before = held()
    expect([slash(), document.activeElement === field(), field()?.value, openLists(), word()?.getAttribute('aria-expanded')]).toEqual([true, true, '', ['find'], 'true'])
    expect(held()).toEqual(before)
  })

  it('with the list of Layers open the slash leaves one list open, and it is the field of Find', () => {
    drawn()
    onTheScreen(true)
    press(bar().querySelector<HTMLButtonElement>('[data-control="layers"]'))
    expect([openLists(), slash(), openLists(), document.activeElement === field()]).toEqual([['layers'], true, ['find'], true])
  })

  it('with the field open, a name gone to and the keyboard on a control, the slash brings the keyboard back into the same field: what was typed, the names and the light of the shape stay', () => {
    drawn()
    onTheScreen(true)
    press(word())
    typeIn('mill')
    keyDown('Enter')
    const before = { into: field(), names: read(), lit: lit(), held: held() }
    const control = bar().querySelector<HTMLButtonElement>('[data-control="fit"]')!
    act(() => control.focus())
    expect([document.activeElement === control, slash(control), document.activeElement === before.into, field() === before.into, field()?.value, read(), lit(), openLists()]).toEqual([true, true, true, true, 'mill', before.names, 'b', ['find']])
    expect(held()).toEqual(before.held)
  })

  it('with the keyboard in the field the slash is the field’s: it is not taken, and no list moves', () => {
    drawn()
    onTheScreen(true)
    press(word())
    expect([slash(field()!), openLists(), document.activeElement === field()]).toEqual([false, ['find'], true])
  })

  it('in the small frame the slash does nothing and is not taken', () => {
    drawn()
    expect([slash(), openLists(), field()]).toEqual([false, [], null])
  })

  describe('the word that opens the diagram inside a found shape', () => {
    /** The bakery with a diagram inside each of the shapes `holding`: the one inside the mill. */
    const withADiagramIn = (...holding: ID[]): ArchDocument => ({ ...bakery(), nodes: Object.fromEntries(Object.entries(bakery().nodes).map(([id, node]) => [id, holding.includes(id) ? { ...node, explodesTo: 'g_in' } : node])) })

    it('stands at the end of the row of a shape that holds a diagram, after the name, named by what it does with the name of the shape; the row of a shape that holds none has its one button as before', () => {
      drawn()
      onTheScreen(true)
      press(word())
      const perRow = () => [...list()!.querySelectorAll('[role="listitem"]')].map((row) => [...row.querySelectorAll('button')].map((button) => button.textContent))
      typeIn('mill')
      const [open] = opens()
      const holds = [perRow(), open.getAttribute('aria-label'), open.title, open.type]
      typeIn('counter')
      const [plain] = rows()
      expect([holds, perRow(), [...plain.attributes].map((one) => one.name).sort(), plain.tabIndex]).toEqual([[[['Mill', FIND_WORDS.open]], FIND_WORDS.opens('Mill'), FIND_WORDS.opens('Mill'), 'button'], [['Counter']], ['aria-current', 'style', 'tabindex', 'title', 'type'], -1])
    })

    it('of three found names that hold a diagram the word of the marked name alone takes the keyboard by Tab, and after Down it is the next one', () => {
      drawn(withADiagramIn('c', 'd', 'e'))
      onTheScreen(true)
      press(word())
      typeIn('o')
      const stops = () => opens().map((open) => open.tabIndex)
      const first = [read().map(([name]) => name), stops()]
      keyDown('ArrowDown')
      expect([first, stops()]).toEqual([[['Oven one', 'Oven two', 'Counter', 'Flour store'], [0, -1, -1]], [-1, 0, -1]])
    })

    it('a press on the word of a name that is not marked marks that name, so that the word with the keyboard on it is the one that Tab reaches', () => {
      drawn(withADiagramIn('c', 'd', 'e'))
      onTheScreen(true)
      press(word())
      typeIn('o')
      press(opens()[2])
      expect([read().map(([, current]) => current), opens().map((open) => open.tabIndex)]).toEqual([[null, null, 'true', null], [-1, -1, 0]])
    })

    it('a shape with no name is said by what it is in its row, and its word is named as the app names the mark of such a shape', () => {
      drawn(withADiagramIn('f'))
      onTheScreen(true)
      press(word())
      typeIn('box')
      const at = read().findIndex(([name]) => name === 'Box')
      expect([at >= 0, rows()[at].nextElementSibling?.getAttribute('aria-label')]).toEqual([true, badgeHint('', undefined)])
    })

    it('is named by the sentence of the app for the mark in the corner of a shape, with no key: for a name, for a name with blanks at its ends and for no name', () => {
      const names = ['Mill', `  Mill${marks(0x0a)} stone `, '']
      expect(names.map(FIND_WORDS.opens)).toEqual(names.map((name) => badgeHint(name, undefined)))
      expect(FIND_WORDS.open).toBe('Open')
    })
  })

  describe('a press on the word that opens the diagram inside a found shape', () => {
    const asksOfTheWindow = window.matchMedia
    /** The bar over a drawing that is held read only, as the viewer holds it. */
    function drawnHeld(doc?: ArchDocument): void {
      drawn(doc)
      holdReadOnly(true)
    }
    /** Presses a word Open and waits for the answer of the way in and for the end of the move. */
    async function pressOpen(open: HTMLElement): Promise<void> {
      await act(async () => {
        open.click()
        await vi.mocked(goInside).mock.results.at(-1)?.value
        await whenDiagramSteady()
      })
    }
    const openDiagram = () => useDoc.getState().doc.openDiagramId ?? null

    beforeEach(() => {
      // The moves are made without their flight, as for a reader who asks for less motion.
      window.matchMedia = (() => ({ matches: true })) as unknown as typeof window.matchMedia
      aReaderLooks()
      takeBack()
    })
    afterEach(() => {
      holdReadOnly(false)
      window.matchMedia = asksOfTheWindow
    })

    it('asks the way in once with the id of its shape and sends no camera; once the way in says yes the list is gone, what was typed is gone, the light is off and the word Find has the keyboard', async () => {
      drawnHeld()
      onTheScreen(true)
      press(word())
      typeIn('mill')
      keyDown('Enter')
      const went = [lit(), asked().length, send.mock.calls.length]
      await pressOpen(opens()[0])
      const after = [vi.mocked(goInside).mock.calls, asked().length, send.mock.calls.length, openDiagram(), list(), document.activeElement === word(), lit()]
      press(word())
      expect([went, after, field()?.value, read()]).toEqual([['b', 1, 1], [[['b']], 1, 1, 'g_in', null, true, null], '', []])
    })

    it('between the press and the answer the keyboard is on a control of the bar at every drawing: the drawing turns, the pressed word goes with its row, and the field has the keyboard until the word Find takes it', async () => {
      let answer: (went: boolean) => void = () => undefined
      vi.mocked(goInside).mockImplementationOnce(() => new Promise((say) => void (answer = say)))
      drawn()
      onTheScreen(true)
      press(word())
      typeIn('mill')
      act(() => opens()[0].focus())
      const onOpen = document.activeElement === opens()[0]
      press(opens()[0])
      const pressed = document.activeElement === field()
      act(() => useDoc.getState().setDocument(bakery(true)))
      const turned = [read(), opens().length, document.activeElement === field(), bar().contains(document.activeElement)]
      await act(async () => answer(true))
      expect([onOpen, pressed, turned, list(), document.activeElement === word()]).toEqual([true, true, [[['Mill stone', 'true']], 0, true, true], null, true])
    })

    it('where the way in says no, of a diagram inside that is past the bound of the still stage, nothing closes: the field holds its letters with the keyboard in it, the list stands, and the reader is told once, in the line of the plate', async () => {
      const doc = bakery()
      const crowd = Object.fromEntries(Array.from({ length: SHAPES_BOUND + 1 }, (_, at) => [`s${at}`, createNode({ id: `s${at}`, layerId: 'mid', kind: 'box' })]))
      const told: string[] = []
      const stop = useWayInside.subscribe((way) => void (way.unopened && told.push(way.unopened.line)))
      drawnHeld({ ...doc, diagrams: { g_in: { ...doc.diagrams!.g_in, nodes: crowd } } })
      onTheScreen(true)
      press(word())
      typeIn('mill')
      await pressOpen(opens()[0])
      stop()
      expect([told, field()?.value, read(), opens().length, document.activeElement === field(), openDiagram()]).toEqual([[SENTENCES['too long']], 'mill', [['Mill', 'true']], 1, true, null])
    })

    it(`with ${MOST_NAMES} found names that each hold a diagram no search step is taken at a typing, at a walk or at Enter in the field, and the question is asked of the listed rows alone`, () => {
      const doc = laidInside(ovens(30), 'o0', 'g_rows', rowsOfFifty(60, 40))
      for (const oven of Object.values(doc.nodes)) oven.explodesTo = 'g_rows'
      const listed = namesFound(indexItems(doc, SAID), 'oven', everyShape).rows.map((row) => row.id)
      drawn(doc)
      onTheScreen(true)
      press(word())
      const steps = searchSteps()
      typeIn('oven')
      keyDown('ArrowDown')
      keyDown('Enter')
      const askedOf = new Set(vi.mocked(couldGoInside).mock.calls.map(([, shape]) => shape))
      expect([opens().length, opens().map((open) => open.tabIndex).filter((stop) => stop === 0), searchSteps() - steps, [...askedOf].sort(), vi.mocked(goInside).mock.calls]).toEqual([MOST_NAMES, [0], 0, [...listed].sort(), []])
    })

    it('inside a diagram the row of a shape that names the diagram that the reader is in, or one that they came through, has no word', async () => {
      const doc = bakery()
      const mill = doc.diagrams!.g_in
      const box = (id: ID, label: string, explodesTo: ID) => ({ ...createNode({ id, layerId: 'mid', kind: 'box' }), label, explodesTo })
      const stone = { ...newSubDiagram('Inside Mill stone', 'g_stone'), layers: mill.layers, groundLayerId: 'mid', nodes: { race: box('race', 'Mill race', 'g_in'), pond: box('pond', 'Mill pond', 'g_stone') } }
      drawnHeld({ ...doc, diagrams: { g_in: { ...mill, nodes: { in: box('in', 'Mill stone', 'g_stone') } }, g_stone: stone } })
      onTheScreen(true)
      const places: (string | null)[] = []
      for (let level = 0; level < 2; level++) {
        press(word())
        typeIn('mill')
        await pressOpen(opens()[0])
        places.push(openDiagram())
      }
      press(word())
      typeIn('mill')
      expect([places, read().map(([name]) => name).sort(), opens().length]).toEqual([['g_in', 'g_stone'], ['Mill pond', 'Mill race'], 0])
    })

    it('after Open and Out the drawing as a file is the same to the letter, and its history and its mark of unsaved changes are as they were', async () => {
      drawnHeld()
      const kept = () => [serializeDocument(useDoc.getState().doc), useDoc.getState().past, useDoc.getState().future, useDoc.getState().dirty] as const
      const before = kept()
      onTheScreen(true)
      press(word())
      typeIn('mill')
      await pressOpen(opens()[0])
      const inside = openDiagram()
      await act(async () => void (await goOut()))
      const after = kept()
      expect([inside, openDiagram(), after[0] === before[0], after[1] === before[1], after[2] === before[2], after[3] === before[3]]).toEqual(['g_in', null, true, true, true, true])
    })
  })
})
