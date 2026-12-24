// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLayer, createNode } from '../../../model/defaults'
import { drawing, storeys, wire } from '../../../model/testing/drawing'
import type { ArchDocument, ExplanationBlock, ID } from '../../../model/types'
import { onPeeked, peekedNow } from '../../../peek/peeked'
import { AWAY_MS, REST_MS, WAKE_PX } from '../../../peek/rule'
import { sayOfModel } from '../../../scene/miniature/state'
import { aReaderLooks } from '../../../scene/readersStage'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { HOVER_DELAY } from '../../../ui/kit/Tooltip'
import { pageFlow } from '../../../ui/neighbours/flowPlace'
import { USUAL_STAY_MS } from '../../../ui/whatIs/staysFor'
import { tellFound } from '../frameHearing'
import type { ScreenRect } from '../../../ui/inspector/anchor'
import { FROM_EDGE, UNDER_THE_BAR } from './cardPlace'
import { cardSays, WORDS_AT_MOST } from './cardSays'
import { CUT_SHORT, HOLDS, ShapeCard } from './shapeCard'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

/** Where the shapes stand in the frame, for want of a stage, what runs after each picture of it, and of how many rows each measuring of a card was. */
const stage = vi.hoisted(() => ({ box: null as ScreenRect | null, afterPicture: new Set<() => void>(), measured: [] as number[], reckoned: 0 }))
// How often the connectors between two shapes were reckoned.
vi.mock('../../../model/neighbours', async (original) => {
  const model = await original<typeof import('../../../model/neighbours')>()
  return {
    ...model,
    connectorsBetween: (...given: Parameters<typeof model.connectorsBetween>) => {
      stage.reckoned += 1
      return model.connectorsBetween(...given)
    },
  }
})
vi.mock('./shapeInFrame', () => ({ shapeInFrame: () => stage.box }))
// The stage fills the frame: a point of it is that point of the frame.
vi.mock('../../../scene/bridge', async (original) => ({ ...(await original<object>()), stageOnPage: () => ({ width: window.innerWidth, height: window.innerHeight, toPage: (x: number, y: number) => ({ x, y }) }) }))
vi.mock('@react-three/fiber', () => ({
  addAfterEffect: (run: () => void) => {
    stage.afterPicture.add(run)
    return () => stage.afterPicture.delete(run)
  },
}))

vi.mock('./wholeRows', async (original) => {
  const { rowsThatFit } = await original<typeof import('./wholeRows')>()
  return {
    rowsThatFit: (...given: Parameters<typeof rowsThatFit>) => {
      stage.measured.push(given[0].length)
      return rowsThatFit(...given)
    },
  }
})

let root: Root

/** Something that stands over the stage in this box of the frame, as the bar of the reader and the plate do, by its role. */
function standsAt(role: string, box: ScreenRect): void {
  // A card has a size only where a page is laid out: here it is said to be 240 by 120.
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(240)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(120)
  const stood = document.body.appendChild(document.createElement('div'))
  stood.setAttribute('role', role)
  stood.getBoundingClientRect = () => box as DOMRect
}

/** A kiln that is planned, so that it has a card, and these shapes beside it; no connector. */
function kilnAnd(...others: ID[]): ArchDocument {
  const doc = drawing(['kiln', ...others], [])
  doc.nodes.kiln = { ...doc.nodes.kiln, state: 'planned' }
  return doc
}
/** What the card of that kiln says. */
const KILN = ['kiln', 'State: planned']

/** A kiln that two shapes lead to and that leads to three; of the five connectors three say what they carry. */
const kilnOfFive = (): ArchDocument =>
  drawing(['clay', 'wood', 'kiln', 'glaze', 'shop', 'yard'], [wire('w1', 'clay', 'kiln', 'wet clay'), wire('w2', 'wood', 'kiln'), wire('w3', 'kiln', 'glaze', 'pots'), wire('w4', 'kiln', 'shop'), wire('w5', 'kiln', 'yard', 'ash')])

/** A kiln that is planned, with twelve carts that lead to it and twelve racks that it leads to: a card of twelve rows. */
function kilnOfMany(): ArchDocument {
  const names = (word: string): ID[] => Array.from({ length: 12 }, (_, at) => `${word} ${String(at + 1).padStart(2, '0')}`)
  const [carts, racks] = [names('cart'), names('rack')]
  const doc = drawing(['kiln', ...carts, ...racks], [...carts.map((cart, at) => wire(`in${at}`, cart, 'kiln')), ...racks.map((rack, at) => wire(`out${at}`, 'kiln', rack))])
  doc.nodes.kiln = { ...doc.nodes.kiln, state: 'planned' }
  return doc
}

/** The address of a made-up page, in parts. */
const WARP_SHEET = ['https:', '', 'weavers.example', 'warp'].join('/')
/** What a weaver wrote about a loom: two paragraphs, the second with a link, and a list. */
const CARE: ExplanationBlock[] = [
  { block: 'text', runs: [{ text: 'Oiled each Monday.' }] },
  { block: 'text', runs: [{ text: 'Thread it as ' }, { text: 'the warp sheet', link: WARP_SHEET }, { text: ' says.' }] },
  { block: 'list', ordered: false, items: [[{ text: 'red first' }], [{ text: 'then blue' }]] },
]
/** A loom that is planned, which yarn leads to and which leads to cloth; with these words of a person about it, or with none. */
function loomWith(blocks: ExplanationBlock[] | null): ArchDocument {
  const doc = drawing(['yarn', 'loom', 'cloth'], [wire('y', 'yarn', 'loom'), wire('c', 'loom', 'cloth')])
  doc.nodes.loom = { ...doc.nodes.loom, state: 'planned', ...(blocks ? { explainedBy: 'care' } : {}) }
  if (blocks) doc.explanations = { care: { id: 'care', blocks } }
  return doc
}
/** What the card of that loom says without the words of a person. */
const LOOM = ['loom', 'State: planned', 'Comes in · 1', 'yarn', 'Goes out · 1', 'cloth']
/** The row of the words of a person in the card of that loom: the one after the state. */
const wordsRow = () => card()?.children[2] as HTMLElement | undefined

/** The card over a frame of this size, with this drawing on its stage. */
function mounted(doc: ArchDocument, frame = { width: 760, height: 480 }): void {
  Object.assign(window, { innerWidth: frame.width, innerHeight: frame.height })
  useDoc.getState().setDocument(doc)
  root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => root.render(<ShapeCard />))
}

const happens = (kind: string, more: object = {}, at: EventTarget = document.documentElement): void => act(() => void at.dispatchEvent(Object.assign(new Event(kind, { bubbles: true }), more)))
const mouseMoves = (): void => happens('pointermove', { pointerType: 'mouse', buttons: 0 })
const stageLights = (shape: ID | null): void => act(() => useUI.setState({ hoveredNodeId: shape }))
const waits = (ms: number): void => act(() => void vi.advanceTimersByTime(ms))
/** A mouse comes to rest on a shape, for as long as the card waits. */
function restsOn(shape: ID): void {
  mouseMoves()
  stageLights(shape)
  waits(HOVER_DELAY)
}

/** A mouse comes onto an element from outside the page, or leaves it for there. */
const pointerComesOn = (at: Element | null): void => happens('pointerover', { pointerType: 'mouse', relatedTarget: document.body }, at ?? undefined)
const pointerLeaves = (at: Element | null): void => happens('pointerout', { pointerType: 'mouse', relatedTarget: document.body }, at ?? undefined)

/** The line that a screen reader is told. */
const spoken = () => document.querySelector<HTMLElement>('[aria-live]')
const card = () => document.querySelector<HTMLElement>('[data-card="shape"]')
/** The texts of the card, each as its element holds it. */
const lines = () => [...(card()?.children ?? [])].map((line) => line.textContent)

beforeEach(() => {
  vi.useFakeTimers()
  stage.box = { left: 300, top: 200, right: 380, bottom: 260 }
  stage.afterPicture.clear()
  stage.measured.length = 0
  stage.reckoned = 0
  useUI.setState({ hoveredNodeId: null })
})
afterEach(() => {
  act(() => root.unmount())
  sayOfModel({ keeps: [] })
  vi.restoreAllMocks()
  vi.useRealTimers()
  document.body.replaceChildren()
})

describe('the card of a shape of an embedded diagram', () => {
  it('is not there on a stage that is not a reader’s', () => {
    mounted(kilnAnd())
    restsOn('kiln')
    expect([spoken(), card()]).toEqual([null, null])
    aReaderLooks()
  })

  it('comes once a mouse has rested on a shape for the wait of the app, and not a moment before', () => {
    mounted(kilnAnd())
    mouseMoves()
    stageLights('kiln')
    waits(HOVER_DELAY - 1)
    const before = card()
    waits(1)
    expect([before, lines()]).toEqual([null, KILN])
  })

  it('says what the function of the card answers, to the letter: the name, the kind and its sentence, the state, and the diagram inside with its count', () => {
    const doc = storeys()
    doc.nodes.door = { ...createNode({ id: 'door', layerId: doc.layers[0].id, concept: 'gateway', label: 'Loading door' }), state: 'planned' }
    mounted(doc)
    restsOn('door')
    const door = cardSays(doc, 'door')
    expect(lines()).toEqual([door?.name, door?.kind, door?.sentence, door?.state])
    expect(lines()).toEqual(['Loading door', expect.stringMatching(/./), expect.stringMatching(/./), 'State: planned'])
    stageLights('b')
    waits(HOVER_DELAY)
    expect(lines()).toEqual([cardSays(doc, 'b')?.name, `${HOLDS}: Inside b · 1 shape`])
  })

  it('writes the name of a stranger as text and as the function cuts it: no markup is made of it, no mark turns it, 10,000 letters are few', () => {
    const [less, more, turn] = [0x3c, 0x3e, 0x202e].map((mark) => String.fromCodePoint(mark))
    const hostile = `${less}img src=x onerror=alert(1)${more}${less}b${more}bold${turn}`
    const doc = kilnAnd('long')
    doc.nodes.kiln = { ...doc.nodes.kiln, label: hostile }
    doc.nodes.long = { ...doc.nodes.long, label: 'k'.repeat(10_000), state: 'planned' }
    mounted(doc)
    restsOn('kiln')
    expect(lines()).toEqual([cardSays(doc, 'kiln')?.name, KILN[1]])
    expect([card()?.querySelector('img, b'), card()?.textContent?.includes(turn), card()?.textContent?.includes(`${less}b${more}`)]).toEqual([null, false, true])
    stageLights('long')
    waits(HOVER_DELAY)
    expect(lines()).toEqual([cardSays(doc, 'long')?.name, KILN[1]])
    expect(card()?.textContent?.length).toBeLessThan(200)
  })

  it('stays for the usual second after the pointer has left the shape and is gone after it; the next shape takes its place after a rest of its own', () => {
    const doc = kilnAnd('glaze')
    doc.nodes.glaze = { ...doc.nodes.glaze, state: 'built' }
    mounted(doc)
    restsOn('kiln')
    stageLights(null)
    waits(USUAL_STAY_MS - 1)
    const stays = lines()
    waits(1)
    const gone = card()
    restsOn('kiln')
    stageLights('glaze')
    waits(HOVER_DELAY - 1)
    const crossing = lines()
    waits(1)
    expect([stays, gone, crossing, lines()]).toEqual([KILN, null, KILN, ['glaze', 'State: built']])
  })

  it('stands for as long as the pointer is on it, ten seconds as one, and for the usual second after the pointer has left it', () => {
    mounted(kilnAnd())
    restsOn('kiln')
    pointerComesOn(card())
    stageLights(null)
    waits(10_000)
    const held = lines()
    pointerLeaves(card())
    waits(USUAL_STAY_MS - 1)
    const stays = lines()
    waits(1)
    expect([held, stays, card()]).toEqual([KILN, KILN, null])
  })

  it('stays when the pointer comes back to its shape within the second', () => {
    mounted(kilnAnd())
    restsOn('kiln')
    stageLights(null)
    waits(USUAL_STAY_MS - 1)
    stageLights('kiln')
    waits(USUAL_STAY_MS * 3)
    expect(lines()).toEqual(KILN)
  })

  it.each([
    ['the pointer leaves the frame', () => happens('pointerleave')],
    ['a button is pressed', () => happens('pointerdown', { pointerType: 'mouse' }, document.body)],
    ['a key is pressed', () => happens('keydown', {}, window)],
  ])('goes when %s, and stays away until the mouse moves again with no button held', (_, goes) => {
    mounted(kilnAnd())
    restsOn('kiln')
    goes()
    const gone = card()
    waits(HOVER_DELAY * 4)
    const stillGone = card()
    happens('pointermove', { pointerType: 'mouse', buttons: 1 })
    waits(HOVER_DELAY)
    const whileHeld = card()
    mouseMoves()
    waits(HOVER_DELAY)
    expect([gone, stillGone, whileHeld, lines()]).toEqual([null, null, null, KILN])
  })

  it('goes at a turn of the wheel and at a move of the view, and comes again after a new rest where the shape is still pointed at', () => {
    mounted(kilnAnd())
    restsOn('kiln')
    happens('wheel', {}, document.body)
    const afterWheel = card()
    waits(HOVER_DELAY)
    const again = lines()
    stage.box = { left: 310, top: 200, right: 390, bottom: 260 }
    act(() => stage.afterPicture.forEach((run) => run()))
    const afterMove = card()
    waits(HOVER_DELAY)
    expect([afterWheel, again, afterMove, lines()]).toEqual([null, KILN, null, KILN])
  })

  it('stays where a picture is drawn and the shape has not moved', () => {
    mounted(kilnAnd())
    restsOn('kiln')
    act(() => stage.afterPicture.forEach((run) => run()))
    expect(lines()).toEqual(KILN)
  })

  it('never comes for a finger: a touch lights a shape and no card follows, however long it rests', () => {
    mounted(kilnAnd())
    happens('pointermove', { pointerType: 'touch', buttons: 0 })
    happens('pointerdown', { pointerType: 'touch' }, document.body)
    stageLights('kiln')
    waits(HOVER_DELAY * 4)
    const byTouch = card()
    restsOn('kiln')
    happens('pointerdown', { pointerType: 'touch' }, document.body)
    expect([byTouch, card()]).toEqual([null, null])
  })

  it('comes for a shape that the reader went to by Find though no mouse points, after the wait of the app; a key that is typed into a field leaves it, and it goes at a key outside a field and at a press', () => {
    mounted(kilnAnd())
    const found = (): void => {
      stageLights('kiln')
      act(() => tellFound(window, 'kiln'))
    }
    const field = document.body.appendChild(document.createElement('input'))
    found()
    waits(HOVER_DELAY - 1)
    const before = card()
    waits(1)
    const came = lines()
    happens('keydown', { key: 'Enter' }, field)
    const typed = lines()
    happens('keydown', { key: 'Enter' }, document.body)
    const afterAKey = card()
    found()
    waits(HOVER_DELAY)
    const again = lines()
    happens('pointerdown', { pointerType: 'mouse' }, document.body)
    waits(HOVER_DELAY * 4)
    expect([before, came, typed, afterAKey, again, card()]).toEqual([null, KILN, KILN, null, KILN, null])
  })

  it('a shape that Find lit and the stage lights no more is found no longer: a finger that lights it later brings no card', () => {
    mounted(kilnAnd('vat'))
    stageLights('kiln')
    act(() => tellFound(window, 'kiln'))
    stageLights('vat')
    stageLights('kiln')
    waits(HOVER_DELAY * 4)
    expect(card()).toBeNull()
  })

  it('is not there in a frame too small for it, nor for a shape that the camera does not see', () => {
    mounted(kilnAnd(), { width: 320, height: 240 })
    restsOn('kiln')
    expect(card()).toBeNull()
    act(() => root.unmount())
    stage.box = null
    mounted(kilnAnd())
    restsOn('kiln')
    expect(card()?.style.visibility).toBe('hidden')
  })

  it('stands in the corner nearest to its shape and is drawn only there: at the edge of the frame where nothing stands, under the bar and the plate where they do', () => {
    stage.box = { left: 400, top: 70, right: 480, bottom: 130 }
    mounted(kilnAnd())
    restsOn('kiln')
    const { top, right, left, bottom, visibility } = card()?.style ?? {}
    expect([top, right, left, bottom, visibility]).toEqual([`${FROM_EDGE}px`, `${FROM_EDGE}px`, '', '', ''])
    act(() => root.unmount())
    standsAt('toolbar', { left: 241, top: 8, right: 519, bottom: 48 })
    standsAt('group', { left: 8, top: 8, right: 158, bottom: 48 })
    mounted(kilnAnd())
    restsOn('kiln')
    expect([card()?.style.top, card()?.style.right]).toEqual([`${UNDER_THE_BAR}px`, `${FROM_EDGE}px`])
    stage.box = { left: 200, top: 70, right: 280, bottom: 130 }
    act(() => stage.afterPicture.forEach((run) => run()))
    restsOn('kiln')
    expect([card()?.style.bottom, card()?.style.left, card()?.style.top]).toEqual([`${FROM_EDGE}px`, `${FROM_EDGE}px`, ''])
  })

  it('stands clear of what the small model of the diagram inside keeps of the stage, from the picture that shows the model: under it in its corner, at the edge again once the model has gone, and not drawn where the model leaves no corner', () => {
    stage.box = { left: 400, top: 70, right: 480, bottom: 130 }
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(240)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(120)
    mounted(kilnAnd())
    restsOn('kiln')
    const place = () => [card()?.style.top, card()?.style.right, card()?.style.visibility]
    /** The model says what it keeps, and the stage draws its picture. */
    const modelKeeps = (...boxes: { x: number; y: number; width: number; height: number }[]): void =>
      act(() => {
        sayOfModel({ keeps: boxes })
        stage.afterPicture.forEach((run) => run())
      })
    expect(place()).toEqual([`${FROM_EDGE}px`, `${FROM_EDGE}px`, ''])
    modelKeeps({ x: 500, y: 0, width: 200, height: 150 })
    expect(place()).toEqual([`${150 + FROM_EDGE}px`, `${FROM_EDGE}px`, ''])
    modelKeeps()
    expect(place()).toEqual([`${FROM_EDGE}px`, `${FROM_EDGE}px`, ''])
    modelKeeps({ x: 0, y: 0, width: 760, height: 480 })
    expect(place()[2]).toBe('hidden')
  })

  it('is not drawn where what stands leaves no corner with room for it', () => {
    standsAt('group', { left: 0, top: 0, right: 760, bottom: 480 })
    mounted(kilnAnd())
    restsOn('kiln')
    expect(card()?.style.visibility).toBe('hidden')
  })

  it('takes the pointer once it stands in its corner, and the frame over the stage takes none; nothing in it can be pressed or takes the keyboard', () => {
    mounted(kilnOfFive())
    restsOn('kiln')
    const over = card()?.parentElement
    expect([over?.style.pointerEvents, card()?.style.pointerEvents]).toEqual(['none', 'auto'])
    expect(over?.querySelector('a, button, input, select, textarea, [tabindex], [href], [contenteditable], [role]')).toBeNull()
  })

  it('takes no pointer where no corner has room for it', () => {
    standsAt('group', { left: 0, top: 0, right: 760, bottom: 480 })
    mounted(kilnAnd())
    restsOn('kiln')
    expect([card()?.style.visibility, card()?.style.pointerEvents]).toEqual(['hidden', ''])
  })

  it('has no card for a plain lone shape, whose name the shape shows itself, and tells a screen reader nothing of it', () => {
    mounted(drawing(['kiln', 'glaze'], []))
    restsOn('kiln')
    expect([card(), spoken()?.textContent]).toEqual([null, ''])
  })

  it('shows the small map to the letter: what comes in and what goes out, a row for each neighbour with its name and what the line between them says', () => {
    mounted(kilnOfFive())
    restsOn('kiln')
    expect(lines()).toEqual(['kiln', 'Comes in · 2', 'clay wet clay', 'wood', 'Goes out · 3', 'glaze pots', 'shop', 'yard ash'])
    stageLights('clay')
    waits(HOVER_DELAY)
    expect(lines()).toEqual(['clay', 'Nothing comes in', 'Goes out · 1', 'kiln wet clay'])
  })

  it('lists a side as the function of the card answers it: three of twelve neighbours and a row for the nine behind them', () => {
    mounted(kilnOfMany())
    restsOn('kiln')
    const carts = ['Comes in · 12', 'cart 01', 'cart 02', 'cart 03', 'and 9 more']
    expect(lines()).toEqual([...KILN, ...carts, 'Goes out · 12', 'rack 01', 'rack 02', 'rack 03', 'and 9 more'])
  })

  it('draws a neighbour as a small box in its colour, and one that is not shown as an empty box with where it is', () => {
    const doc = drawing(['kiln', 'glaze'], [wire('w1', 'kiln', 'glaze'), wire('w2', 'kiln', 'store')])
    doc.nodes.glaze.style = { ...doc.nodes.glaze.style, fill: '#336699' }
    doc.layers.push({ ...createLayer('Cellar', 1, 'cellar'), visible: false })
    doc.nodes.store = createNode({ id: 'store', layerId: 'cellar', kind: 'box', label: 'store' })
    mounted(doc)
    restsOn('kiln')
    const boxes = [...(card()?.querySelectorAll<HTMLElement>('[data-tile] > span:first-child') ?? [])]
    expect(lines().slice(3)).toEqual(['store On a hidden layer', 'glaze'])
    expect(boxes.map((box) => [box.style.backgroundColor, box.style.borderStyle])).toEqual([
      ['', 'dashed'],
      ['rgb(51, 102, 153)', 'solid'],
    ])
    expect(card()?.querySelector('img, svg, canvas, [style*="url"]')).toBeNull()
  })

  it('keeps each text of a stranger and each count of the app in an element of its own that is isolated for direction', () => {
    const doc = storeys()
    doc.edges.w = wire('w', 'a', 'b', 'crates')
    mounted(doc)
    restsOn('b')
    const isolated = (row: string | null | undefined): (string | null)[] => [...(card()?.children ?? [])].filter((line) => line.textContent === row).flatMap((line) => [...line.querySelectorAll('bdi')].map((part) => part.textContent))
    expect(lines()).toEqual(['Box', 'Comes in · 1', 'Box crates', 'Nothing goes out', `${HOLDS}: Inside b · 1 shape`])
    expect([isolated('Box crates'), isolated(`${HOLDS}: Inside b · 1 shape`)]).toEqual([
      ['Box', 'crates'],
      ['Inside b', '1 shape'],
    ])
  })

  it('is cut at a whole row in a frame too low for all of it, with a last row that says more is there', () => {
    // Rows of 19 px that stand 4 px apart under a padding of 8, in a card whose two edges take 2 px.
    const rowsAbove = (row: HTMLElement): number => [...(row.parentElement?.children ?? [])].indexOf(row)
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return 8 + rowsAbove(this) * 23
    })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.dataset.card ? 300 : 19
    })
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(298)
    const all = [...KILN, 'Comes in · 12', 'cart 01', 'cart 02', 'cart 03', 'and 9 more', 'Goes out · 12', 'rack 01', 'rack 02', 'rack 03', 'and 9 more']
    // A frame of 300: 236 for the card, 226 under its upper edge for rows. Eight rows end at 188; a ninth would end at 211 and leave no room for the last row.
    mounted(kilnOfMany(), { width: 500, height: 300 })
    restsOn('kiln')
    expect(lines()).toEqual([...all.slice(0, 8), CUT_SHORT])
    act(() => root.unmount())
    // A frame of 480 has room for the twelve rows, which end at 280.
    mounted(kilnOfMany())
    restsOn('kiln')
    expect(lines()).toEqual(all)
  })

  it('tells a screen reader the head of the card alone, without haste and by no role: the name and the kind, and nothing once the card has gone', () => {
    const doc = kilnOfFive()
    doc.nodes.door = createNode({ id: 'door', layerId: doc.layers[0].id, concept: 'gateway', label: 'Loading door' })
    mounted(doc)
    const before = spoken()
    const quiet = before?.textContent
    restsOn('kiln')
    expect([quiet, spoken()?.textContent, spoken() === before, spoken()?.getAttribute('aria-live')]).toEqual(['', 'kiln', true, 'polite'])
    expect([spoken()?.contains(card()), card()?.closest('[aria-live]'), document.querySelector('[role]')]).toEqual([false, null, null])
    stageLights('door')
    waits(HOVER_DELAY)
    expect(spoken()?.textContent).toBe(`Loading door, ${cardSays(doc, 'door')?.kind}`)
    stageLights(null)
    waits(USUAL_STAY_MS)
    expect(spoken()?.textContent).toBe('')
  })

  it('goes when the page moves the frame in its window, and stays away until the mouse moves again', () => {
    const watched: (() => void)[] = []
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(told: () => void) {
          watched.push(told)
        }
        observe(): void {}
        disconnect(): void {}
      },
    )
    mounted(kilnAnd())
    restsOn('kiln')
    const up = lines()
    act(() => watched.forEach((told) => told()))
    const gone = card()
    waits(HOVER_DELAY * 4)
    const stillGone = card()
    mouseMoves()
    waits(HOVER_DELAY)
    expect([up, gone, stillGone, lines()]).toEqual([KILN, null, null, KILN])
    vi.unstubAllGlobals()
  })

  it('says the words that a person wrote about the shape in one row more, after the state and before the map, as the function of the card answers them', () => {
    const doc = loomWith(CARE)
    mounted(doc)
    restsOn('loom')
    const words = cardSays(doc, 'loom')?.words
    expect(words).toBe('Oiled each Monday. Thread it as the warp sheet says. red first then blue')
    expect(lines()).toEqual([...LOOM.slice(0, 2), words, ...LOOM.slice(2)])
    act(() => root.unmount())
    mounted(loomWith(null))
    restsOn('loom')
    expect(lines()).toEqual(LOOM)
  })

  it('lays the words as one text in an element of their own: nothing to press, nothing that is asked for, no attribute that says them, and the address of a link nowhere', () => {
    mounted(loomWith(CARE))
    restsOn('loom')
    const [row, text] = [wordsRow(), wordsRow()?.firstElementChild]
    expect([row?.tagName, row?.querySelectorAll('*').length, text?.tagName, text?.childNodes.length, text?.firstChild?.nodeType]).toEqual(['SPAN', 1, 'BDI', 1, Node.TEXT_NODE])
    expect([[...(row?.attributes ?? [])].map(({ name }) => name), text?.attributes.length]).toEqual([['style'], 0])
    expect(card()?.querySelectorAll('a, img, button, input, [href], [src], [title], [tabindex]').length).toBe(0)
    expect([...(card()?.querySelectorAll('*') ?? [])].map(({ tagName }) => tagName).filter((tag) => tag !== 'SPAN' && tag !== 'BDI')).toEqual([])
    expect([card()?.outerHTML.includes('weavers.example'), spoken()?.outerHTML.includes('weavers.example')]).toEqual([false, false])
  })

  it('writes hostile words as one text of 160 letters at the most: markup, a mark that turns, breaks of lines, 4,000 letters and a picture that is said by markup', () => {
    const [less, more, turn, breaks] = [0x3c, 0x3e, 0x202e, 0x2028].map((mark) => String.fromCodePoint(mark))
    const markup = `${less}img src=x onerror=alert(1)${more}`
    const doc = loomWith([
      { block: 'picture', alt: markup },
      { block: 'text', runs: [{ text: `${turn}${markup}${breaks}\n${'w'.repeat(4000)}` }] },
    ])
    mounted(doc)
    restsOn('loom')
    const text = wordsRow()?.firstElementChild
    const written = text?.textContent ?? ''
    expect([wordsRow()?.querySelectorAll('*').length, text?.childNodes.length, text?.firstChild?.nodeType]).toEqual([1, 1, Node.TEXT_NODE])
    expect([written, written.length]).toEqual([cardSays(doc, 'loom')?.words, WORDS_AT_MOST])
    expect([written.startsWith(`(picture: ${markup}) ${markup}`), [turn, breaks, '\n'].some((mark) => written.includes(mark))]).toEqual([true, false])
    expect(card()?.querySelectorAll('img, [onerror]').length).toBe(0)
  })

  it('tells a screen reader the same line with and without the words of a person: the head alone', () => {
    mounted(loomWith(CARE))
    restsOn('loom')
    const withWords = spoken()?.textContent
    act(() => root.unmount())
    mounted(loomWith(null))
    restsOn('loom')
    expect([withWords, spoken()?.textContent]).toEqual(['loom', 'loom'])
  })

  it('measures its rows once for one answer, with the row of the words among them', () => {
    mounted(loomWith(CARE))
    restsOn('loom')
    happens('resize', {}, window)
    stage.afterPicture.forEach((run) => act(run))
    expect([stage.measured, lines().length]).toEqual([[7], 7])
  })

  it('bounds the row of the words to six lines by its style alone, and a card that is too tall does not make the row lower', () => {
    mounted(loomWith(CARE))
    restsOn('loom')
    const { style } = wordsRow()!
    expect([style.getPropertyValue('-webkit-line-clamp'), style.display, style.overflow, style.flex || `${style.flexGrow} ${style.flexShrink} ${style.flexBasis}`]).toEqual(['6', '-webkit-box', 'hidden', '0 0 auto'])
    expect([style.borderTopStyle, style.paddingTop]).toEqual(['solid', '4px'])
  })
})

describe('the card of a shape of an embedded diagram and the way of the connectors of its shape on the drawing', () => {
  /** The shape whose way the page shows on the drawing. */
  const shown = () => pageFlow.flowingNow()?.of.shape ?? null
  /** What the page told the frame to say when it is moved in its window. */
  const watched: (() => void)[] = []
  beforeEach(() => {
    watched.length = 0
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(told: () => void) {
          watched.push(told)
        }
        observe(): void {}
        disconnect(): void {}
      },
    )
  })
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    [
      'the pointer has left the shape for the usual second',
      () => {
        stageLights(null)
        waits(USUAL_STAY_MS)
      },
    ],
    ['a button is pressed', () => happens('pointerdown', { pointerType: 'mouse' }, document.body)],
    ['a key is pressed that is typed into no field', () => happens('keydown', {}, window)],
    ['the wheel turns', () => happens('wheel', {}, document.body)],
    ['a finger touches', () => happens('pointerdown', { pointerType: 'touch' }, document.body)],
    ['the page moves the frame in its window', () => act(() => watched.forEach((told) => told()))],
  ])('the page shows the way of the shape once its card stands drawn, and of no shape after %s', (_, goes) => {
    mounted(loomWith(null))
    const before = shown()
    restsOn('loom')
    const up = [lines(), shown()]
    goes()
    expect([before, up, card(), shown()]).toEqual([null, [LOOM, 'loom'], null, null])
  })

  it('the page shows no way for a card that lists no neighbour, nor for a card that no corner has room for', () => {
    mounted(kilnAnd())
    restsOn('kiln')
    const alone = [lines(), shown()]
    act(() => root.unmount())
    standsAt('group', { left: 0, top: 0, right: 760, bottom: 480 })
    mounted(loomWith(null))
    restsOn('loom')
    expect([alone, card()?.style.visibility, shown()]).toEqual([[KILN, null], 'hidden', null])
  })
})

describe('the card of a shape of an embedded diagram and the neighbour that its small map points at', () => {
  /** A mill: grain comes by one connector and water by two; flour goes to the bakery and crumbs come back from it. */
  const mill = (): ArchDocument =>
    drawing(['grain', 'water', 'mill', 'bakery'], [wire('sacks', 'grain', 'mill'), wire('race', 'water', 'mill'), wire('sluice', 'water', 'mill'), wire('flour', 'mill', 'bakery'), wire('crumbs', 'bakery', 'mill')])
  /** The rows of the card of that mill. */
  const MILL = ['mill', 'Comes in · 3', 'grain', 'water 2 connectors', 'bakery', 'Goes out · 1', 'bakery']

  /** The rows of a neighbour by its name: one for each side that it stands on. */
  const rowsOf = (name: string): HTMLElement[] => [...(card()?.querySelectorAll<HTMLElement>('[data-tile]') ?? [])].filter((row) => row.querySelector('bdi')?.textContent === name)
  const mouseAt = (at: Element | null | undefined, x: number, y = 0): void => happens('pointermove', { pointerType: 'mouse', buttons: 0, clientX: x, clientY: y }, at ?? undefined)
  /** The hand comes onto the card at a row and moves on it, further than a hand at rest drifts. */
  function wakesOn(row: Element | undefined, y = 0): void {
    pointerComesOn(row ?? null)
    mouseAt(row, 100, y)
    mouseAt(row, 101 + WAKE_PX, y)
  }
  /** What the page says is marked on the drawing. */
  const marked = () => peekedNow()
  /** Each child of a card 23 px under the one before it and 19 px tall, as a page lays the rows out. */
  function rowsHaveBoxes(): void {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const at = [...(this.parentElement?.children ?? [])].indexOf(this)
      return { left: 0, right: 240, top: at * 23, bottom: at * 23 + 19 } as DOMRect
    })
  }

  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }))

  it('a pointer on the row of a neighbour says that neighbour and the connectors that join the two: one, two, and one each way from either row', () => {
    mounted(mill())
    restsOn('mill')
    wakesOn(rowsOf('grain')[0])
    const one = marked()
    mouseAt(rowsOf('water')[0], 120)
    const two = marked()
    mouseAt(rowsOf('bakery')[0], 130)
    const eachWay = marked()
    mouseAt(rowsOf('bakery')[1], 140)
    expect([one, two, eachWay, marked() === eachWay]).toEqual([{ shape: 'grain', connectors: ['sacks'] }, { shape: 'water', connectors: ['race', 'sluice'] }, { shape: 'bakery', connectors: ['flour', 'crumbs'] }, true])
  })

  it('a card that came under a pointer at rest says nothing until the hand has moved past 6 px on a row', () => {
    mounted(mill())
    restsOn('mill')
    const row = rowsOf('grain')[0]
    pointerComesOn(row)
    mouseAt(row, 100)
    mouseAt(row, 100 + WAKE_PX)
    const drifted = marked()
    mouseAt(row, 102 + WAKE_PX)
    expect([WAKE_PX, drifted, marked()?.shape]).toEqual([6, null, 'grain'])
  })

  it('a hand that crosses three rows moves the mark from shape to shape, never empty in the gaps between them, and the mark goes at once on the rest of the card', () => {
    mounted(mill())
    restsOn('mill')
    rowsHaveBoxes()
    const said: (ID | null)[] = []
    const stop = onPeeked(() => said.push(marked()?.shape ?? null))
    // The rows of grain, water and the bakery are the third to the fifth child: 46 to 65, 69 to 88 and 92 to 111.
    wakesOn(rowsOf('grain')[0], 50)
    mouseAt(card(), 110, 67)
    mouseAt(rowsOf('water')[0], 112, 75)
    mouseAt(card(), 114, 90)
    mouseAt(rowsOf('bakery')[0], 116, 100)
    const crossed = [...said]
    mouseAt(card()?.children[0], 118, 10)
    stop()
    expect([crossed, said.slice(crossed.length)]).toEqual([['grain', 'water', 'bakery'], [null]])
  })

  it('on a head of the map the mark stays for the rest of the rule and then goes', () => {
    mounted(mill())
    restsOn('mill')
    rowsHaveBoxes()
    wakesOn(rowsOf('grain')[0], 50)
    mouseAt(card()?.children[1], 110, 30)
    waits(REST_MS - 1)
    const resting = marked()?.shape
    waits(1)
    expect([resting, marked()]).toEqual(['grain', null])
  })

  it('a hand that leaves the card from a row empties what is marked at once; one that rested on the row first, after the second of the rule and not before', () => {
    mounted(mill())
    restsOn('mill')
    const row = rowsOf('grain')[0]
    wakesOn(row)
    const before = marked()?.shape
    pointerLeaves(card())
    const atOnce = marked()
    pointerComesOn(row)
    mouseAt(row, 140)
    waits(REST_MS)
    pointerLeaves(card())
    waits(AWAY_MS - 1)
    const stays = marked()?.shape
    waits(1)
    expect([before, atOnce, stays, marked(), lines()]).toEqual(['grain', null, 'grain', null, MILL])
  })

  it('the row that is pointed at wears the colours of what is selected; the card has the children that it had, and no row is taller', () => {
    mounted(mill())
    restsOn('mill')
    const row = rowsOf('grain')[0]
    const plain = { rows: card()?.children.length, style: row.style.cssText }
    wakesOn(row)
    const { backgroundColor, color } = rowsOf('grain')[0].style
    expect([backgroundColor.toLowerCase(), color.toLowerCase(), lines(), card()?.children.length]).toEqual(['highlight', 'highlighttext', MILL, plain.rows])
    expect(rowsOf('grain')[0].style.cssText.replace(/\s*(background-color|color): [^;]+;/g, '').trim()).toBe(plain.style.replace(/\s*(background-color|color): [^;]+;/g, '').trim())
    expect(rowsOf('water')[0].style.backgroundColor).toBe('')
  })

  it('the row of the other neighbours, a head and a neighbour that the drawing does not show say nothing', () => {
    const doc = kilnOfMany()
    doc.layers.push({ ...createLayer('Loft', 1, 'loft'), visible: false })
    doc.nodes.sieve = createNode({ id: 'sieve', layerId: 'loft', kind: 'box', label: 'sieve' })
    doc.edges = { hidden: wire('hidden', 'sieve', 'kiln'), ...doc.edges }
    mounted(doc, { width: 760, height: 900 })
    restsOn('kiln')
    const rows = [...(card()?.children ?? [])]
    const head = rows.find((row) => row.textContent?.startsWith('Comes in'))
    const more = rows.find((row) => row.textContent?.startsWith('and '))
    const notShown = card()?.querySelector('[data-tile="not shown"]')
    pointerComesOn(head ?? null)
    const said = [head, more, notShown].map((row, at) => {
      mouseAt(row, 100 + at * 20)
      mouseAt(row, 110 + at * 20)
      return marked()
    })
    expect([head === undefined, more === undefined, notShown?.textContent, said]).toEqual([false, false, 'sieve On a hidden layer', [null, null, null]])
  })

  it.each([
    ['the pointer leaves the frame', () => happens('pointerleave')],
    ['a button is pressed on the card', () => happens('pointerdown', { pointerType: 'mouse' }, card() ?? undefined)],
    ['a key is pressed', () => happens('keydown', {}, window)],
    ['a finger touches', () => happens('pointerdown', { pointerType: 'touch' }, document.body)],
    ['the wheel turns', () => happens('wheel', {}, card() ?? undefined)],
    [
      'the view moves',
      () => {
        stage.box = { left: 310, top: 200, right: 390, bottom: 260 }
        act(() => stage.afterPicture.forEach((run) => run()))
      },
    ],
  ])('with the pointer on the card, the card goes at once when %s, and nothing stays marked', (_, goes) => {
    mounted(mill())
    restsOn('mill')
    stageLights(null)
    wakesOn(rowsOf('grain')[0])
    const up = [lines(), marked()?.shape]
    goes()
    expect([up, card(), marked()]).toEqual([[MILL, 'grain'], null, null])
  })

  it('a card that came by Find takes the pointer and marks a neighbour the same', () => {
    mounted(mill())
    stageLights('mill')
    act(() => tellFound(window, 'mill'))
    waits(HOVER_DELAY)
    wakesOn(rowsOf('water')[0])
    expect([card()?.style.pointerEvents, marked()?.shape]).toEqual(['auto', 'water'])
  })

  it('a card that lists no neighbour stays under the pointer by the same rule and marks nothing', () => {
    mounted(kilnAnd())
    restsOn('kiln')
    stageLights(null)
    wakesOn(card()?.children[0])
    waits(10_000)
    expect([lines(), marked()]).toEqual([KILN, null])
  })

  it.each([
    ['the name of the chain of every object', ['__proto__']],
    ['the name of what makes an object', ['constructor']],
    ['81 letters', [Array.from({ length: 81 }, () => 'q').join('')]],
    ['a break of the line', [`pier${String.fromCharCode(10)}head`]],
  ])('a neighbour whose id is %s: no attribute of the page holds the id, and what is marked holds it to the letter', (_, [id]) => {
    const doc = drawing(['mill'], [wire('odd', 'mill', id)])
    Object.defineProperty(doc.nodes, id, { value: createNode({ id, layerId: doc.layers[0].id, kind: 'box', label: 'vane' }), enumerable: true, configurable: true, writable: true })
    mounted(doc)
    restsOn('mill')
    wakesOn(rowsOf('vane')[0])
    const written = [...document.querySelectorAll('*')].flatMap((element) => [...element.attributes].map(({ value }) => value))
    expect([written.filter((value) => value.includes(id)), marked()]).toEqual([[], { shape: id, connectors: ['odd'] }])
  })

  it('a hundred moves on one row reckon the connectors between the two once, with 500 connectors at the shape of the card too', () => {
    const spokes = Array.from({ length: 500 }, (_, at) => `spoke ${at}`)
    mounted(drawing(['hub', ...spokes], spokes.map((spoke, at) => wire(`w${at}`, 'hub', spoke))))
    restsOn('hub')
    const row = rowsOf('spoke 0')[0]
    wakesOn(row)
    for (let move = 0; move < 100; move += 1) mouseAt(row, 120 + move * 2)
    expect([marked(), stage.reckoned]).toEqual([{ shape: 'spoke 0', connectors: ['w0'] }, 1])
  })
})
