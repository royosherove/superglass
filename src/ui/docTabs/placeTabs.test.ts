// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_TABS, oneTab } from '../../docTabs/tabs'
import { noShapeOpens, VIEW_STAYS, WHY_NO_PLACE, WHY_NOT } from '../../docTabs/words'
import { useRun } from '../../factory'
import { createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import { LINKED_DIAGRAM_CONCEPT } from '../../model/linkedDiagram'
import type { ID } from '../../model/types'
import { noteWorkspaceDiagram } from '../../persistence/opened'
import { diagram, recordToasts } from '../../persistence/testing/app'
import { openWorkspaceDiagram } from '../../remote/sync'
import { useDiagramTransition } from '../../scene/diagramTransition'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { UIState } from '../../store/uiStore'
import { openWay } from '../../visited/standing'
import { noNewTab } from './commands'
import { landNext } from './openTabs'
import { closePlace, goToPlace, goToTop, openPlaceHere, openPlaceOf, placesOnStrip, whyNoPlaceHere, whyNoPlaceOf } from './placeTabs'
import { useDocTabs } from './store'
import { fillTheStrip, freshPage, keyOf, open, openChanged, placeKey as tabOf, settled, shapeWithDiagram, tabNames } from './testkit'

// The workspace's own opener, as it is: one row has it answer with a drawing that changed behind its tab.
vi.mock('../../remote/sync', async (original) => {
  const sync = await original<typeof import('../../remote/sync')>()
  return { ...sync, openWorkspaceDiagram: vi.fn(sync.openWorkspaceDiagram) }
})

/**
 * The tab of a diagram inside a shape is a switch of the one stage: these rows hold the road to
 * it, what it never touches (the drawing, Undo, what is in hand), and who gives and takes such a tab.
 */

const store = () => useDoc.getState()
const ui = () => useUI.getState()
const places = () => useDocTabs.getState().places
const firstLayer = (): ID => store().doc.layers[0].id

/** Opens the drawing Twins: its shapes a and twin both open the diagram g_a. */
function openTwins(): void {
  const doc = diagram('Twins')
  const layerId = doc.layers[0].id
  doc.nodes.a = { ...createNode({ layerId, id: 'a' }), explodesTo: 'g_a' }
  doc.nodes.twin = { ...createNode({ layerId, id: 'twin' }), explodesTo: 'g_a' }
  doc.diagrams = { g_a: newSubDiagram('Inside a', 'g_a') }
  open(doc)
}

/** What the window says of a hand that is free. */
const NOTHING_IN_HAND = { gesture: null, editing: null, renamingLayerId: null, renamingDocument: false, renamingDiagram: false, dialog: null, presenting: false } satisfies Partial<UIState>

/** What a person can have in hand beside a shape and a label of the stage, each as the window says it. */
const IN_HAND: Array<[string, Partial<UIState>]> = [
  ['a connector is drawn', { gesture: 'connect' }],
  ['a box is drawn around shapes', { gesture: 'marquee' }],
  ['the name of a layer is typed', { renamingLayerId: 'l_any' }],
  ['the name of the drawing is typed', { renamingDocument: true }],
  ['the name of the open diagram is typed', { renamingDiagram: true }],
  ['a dialog is open', { dialog: 'export' }],
  ['the app presents', { presenting: true }],
]

let toasts: ReturnType<typeof recordToasts>
const asked = vi.fn(() => Promise.reject(new TypeError('no server in this row')))

beforeAll(() => {
  // Reduced motion: a diagram is opened and left without the animation, so the rows need no clock.
  window.matchMedia = ((query: string) => ({ matches: true, media: query })) as unknown as typeof window.matchMedia
})

beforeEach(() => {
  freshPage()
  toasts = recordToasts()
  asked.mockClear()
})

afterEach(() => {
  toasts.stop()
  useUI.setState(NOTHING_IN_HAND)
  useRun.setState({ playing: false })
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('asking for a tab of the diagram inside a shape', () => {
  it('finds no place tab on a page that begins', () => {
    expect(places()).toEqual([])
  })

  it('gives the diagram its tab by the way to it, and the stage stays where it is', () => {
    const shape = shapeWithDiagram('Billing')
    const key = tabOf(openPlaceOf(shape))
    expect(places()).toEqual([{ key, drawing: store().doc.id, diagram: store().doc.nodes[shape].explodesTo, way: [shape] }])
    expect(openWay(store().doc)).toEqual([])
  })

  it('gives one tab to a diagram that is asked for twice', () => {
    const shape = shapeWithDiagram('Billing')
    expect(openPlaceOf(shape)).toEqual(openPlaceOf(shape))
    expect(places()).toHaveLength(1)
  })

  it('gives the open diagram its tab from inside, by the way the stage took', () => {
    const shape = shapeWithDiagram('Billing')
    store().enterDiagram(shape)
    const key = tabOf(openPlaceHere())
    expect(places()).toEqual([{ key, drawing: store().doc.id, diagram: store().doc.openDiagramId, way: [shape] }])
  })

  it('says why not: a shape with no diagram inside, a shape that opens a linked diagram, the top of the drawing', () => {
    const plain = store().addNode({ layerId: firstLayer(), label: 'Plain' })
    const linked = store().addNode({ layerId: firstLayer(), label: 'Elsewhere', concept: LINKED_DIAGRAM_CONCEPT })
    expect(openPlaceOf(plain)).toEqual({ why: WHY_NO_PLACE.noDiagram })
    expect(openPlaceOf('no such shape')).toEqual({ why: WHY_NO_PLACE.noDiagram })
    expect(openPlaceOf(linked)).toEqual({ why: WHY_NO_PLACE.linked })
    expect(openPlaceHere()).toEqual({ why: WHY_NO_PLACE.atTop })
    expect(places()).toEqual([])
  })

  it('says the same reasons to who only asks, and lays no tab for the asking', () => {
    const plain = store().addNode({ layerId: firstLayer(), label: 'Plain' })
    const shape = shapeWithDiagram('Billing')
    expect([whyNoPlaceOf(plain), whyNoPlaceHere(), whyNoPlaceOf(shape)]).toEqual([WHY_NO_PLACE.noDiagram, WHY_NO_PLACE.atTop, undefined])
    store().enterDiagram(shape)
    expect(whyNoPlaceHere()).toBeUndefined()
    expect(places()).toEqual([])
  })

  it('says that a practice drawing has no tabs', async () => {
    const shape = shapeWithDiagram('Billing')
    const practice = await import('../../persistence/practice')
    vi.spyOn(practice, 'inPractice').mockReturnValue(true)
    expect(openPlaceOf(shape)).toEqual({ why: WHY_NOT.practice })
    expect(places()).toEqual([])
  })

  it('refuses one more than the strip can hold, until a shape that had a tab is deleted', () => {
    const shapes = [1, 2, 3, 4, 5].map((n) => shapeWithDiagram(`Shape ${n}`))
    fillTheStrip(4)
    const keys = shapes.slice(0, 4).map((shape) => tabOf(openPlaceOf(shape)))
    expect(openPlaceOf(shapes[4])).toEqual({ why: WHY_NO_PLACE.full })
    expect(places().map((place) => place.key)).toEqual(keys)
    store().removeNodes([shapes[1]])
    const fifth = tabOf(openPlaceOf(shapes[4]))
    expect(places().map((place) => place.key)).toEqual([keys[0], keys[2], keys[3], fifth])
  })

  it('leaves no room for a tab of a drawing once every tab is taken; a new tab takes the room of one whose shape is deleted', () => {
    const shapes = [1, 2].map((n) => shapeWithDiagram(`Shape ${n}`))
    fillTheStrip(2)
    const keys = shapes.map((shape) => tabOf(openPlaceOf(shape)))
    expect(noNewTab()).toBe(WHY_NOT.full)
    store().removeNodes([shapes[0]])
    expect(noNewTab()).toBeUndefined()
    landNext('tab')
    open(diagram('One more'))
    expect(places().map((place) => place.key)).toEqual([keys[1]])
    expect(useDocTabs.getState().strip.tabs.length + places().length).toBe(MAX_TABS)
    expect(noNewTab()).toBe(WHY_NOT.full)
  })
})

describe('a press on the tab of a diagram inside a shape', () => {
  it('takes the stage into the diagram, with no step of Undo, no change to save and nothing asked of a server', async () => {
    const shape = shapeWithDiagram('Billing')
    const key = tabOf(openPlaceOf(shape))
    ui().select({ nodeIds: [shape], edgeIds: [] })
    const before = { steps: store().past.length, redo: store().future.length, dirty: store().dirty }
    vi.stubGlobal('fetch', asked)
    expect(await goToPlace(key)).toBe(true)
    expect(store().doc.openDiagramId).toBe(places()[0].diagram)
    expect({ steps: store().past.length, redo: store().future.length, dirty: store().dirty }).toEqual(before)
    expect(asked).not.toHaveBeenCalled()
    expect(toasts.all).toEqual([])
  })

  it('waits for a diagram that is still coming onto the stage, and goes then', async () => {
    const shape = shapeWithDiagram('Billing')
    const key = tabOf(openPlaceOf(shape))
    useDiagramTransition.setState({ steady: false })
    const going = goToPlace(key)
    await settled()
    expect(openWay(store().doc)).toEqual([])
    useDiagramTransition.setState({ steady: true })
    expect(await going).toBe(true)
    expect(openWay(store().doc)).toEqual([shape])
  })

  it('does nothing where a label came to be typed while it waited for the stage, and the label stays', async () => {
    const shape = shapeWithDiagram('Billing')
    const key = tabOf(openPlaceOf(shape))
    useDiagramTransition.setState({ steady: false })
    const going = goToPlace(key)
    await settled()
    const typing = { type: 'node', id: shape } as const
    useUI.setState({ editing: typing })
    useDiagramTransition.setState({ steady: true })
    expect(await going).toBe(false)
    expect(openWay(store().doc)).toEqual([])
    expect(ui().editing).toBe(typing)
  })

  it('stops at the top where a shape came into the hand between the two moves of a walk, and the shape stays in hand', async () => {
    const billing = shapeWithDiagram('Billing')
    const orders = shapeWithDiagram('Orders')
    const plain = store().addNode({ layerId: firstLayer(), label: 'Plain' })
    const from = tabOf(openPlaceOf(billing))
    const to = tabOf(openPlaceOf(orders))
    await goToPlace(from)
    let taken = false
    const stop = useDoc.subscribe((now) => {
      if (taken || now.doc.openDiagramId) return
      taken = true
      // The stage is at the top between the two moves: a person takes a shape in hand and moves it.
      queueMicrotask(() => {
        store().begin()
        store().updateNode(plain, { position: { ...store().doc.nodes[plain].position, x: 777 } })
      })
    })
    const went = await goToPlace(to)
    stop()
    expect(went).toBe(false)
    expect(openWay(store().doc)).toEqual([])
    expect(store().inGesture()).toBe(true)
    expect(store().doc.nodes[plain].position.x).toBe(777)
    store().cancel()
  })

  it('does nothing while a label is typed, and the label stays', async () => {
    const shape = shapeWithDiagram('Billing')
    const key = tabOf(openPlaceOf(shape))
    const typing = { type: 'node', id: shape } as const
    useUI.setState({ editing: typing })
    expect(await goToPlace(key)).toBe(false)
    expect(openWay(store().doc)).toEqual([])
    expect(ui().editing).toBe(typing)
    expect(toasts.messages()).toEqual([VIEW_STAYS.typing])
  })

  it.each(IN_HAND)('does nothing while %s, and that stays', async (_what, hand) => {
    const key = tabOf(openPlaceOf(shapeWithDiagram('Billing')))
    useUI.setState(hand)
    expect(await goToPlace(key)).toBe(false)
    expect(openWay(store().doc)).toEqual([])
    expect(ui()).toMatchObject(hand)
  })

  it('does nothing while a run plays, and the run plays on', async () => {
    const key = tabOf(openPlaceOf(shapeWithDiagram('Billing')))
    useRun.setState({ playing: true })
    expect(await goToPlace(key)).toBe(false)
    expect(openWay(store().doc)).toEqual([])
    expect(useRun.getState().playing).toBe(true)
  })

  it('goes while the camera is moved by hand: nothing of the drawing is in hand then', async () => {
    const shape = shapeWithDiagram('Billing')
    const key = tabOf(openPlaceOf(shape))
    useUI.setState({ gesture: 'pan' })
    expect(await goToPlace(key)).toBe(true)
    expect(openWay(store().doc)).toEqual([shape])
  })

  it('says that no shape opens the diagram any more where its drawing came to the front without the shape, and answers false', async () => {
    const shape = shapeWithDiagram('Billing')
    const key = tabOf(openPlaceOf(shape))
    const shared = store().doc
    const inside = shared.diagrams?.[shared.nodes[shape].explodesTo ?? '']?.name ?? ''
    noteWorkspaceDiagram(shared.id, shared.name, 'shared-place', () => undefined)
    landNext('tab')
    open(diagram('Mine'))
    vi.mocked(openWorkspaceDiagram).mockImplementationOnce(async (_place, leaving) => {
      leaving?.()
      // The drawing as the workspace has it by now: somebody removed the shape.
      const now = structuredClone(shared)
      delete now.nodes[shape]
      useDoc.getState().setDocument(now)
      return true
    })
    expect(await goToPlace(key)).toBe(false)
    expect(tabNames()[0]).toBe(`${shared.name}*`)
    expect(openWay(store().doc)).toEqual([])
    expect(inside).not.toBe('')
    expect(toasts.messages()).toContain(noShapeOpens(inside))
  })

  it('brings the drawing of the place to the front first, where it is behind', async () => {
    openChanged('Ay')
    const shape = shapeWithDiagram('Ay shape')
    const key = tabOf(openPlaceOf(shape))
    openChanged('Bee')
    expect(store().doc.name).toBe('Bee')
    expect(await goToPlace(key)).toBe(true)
    expect(store().doc.name).toBe('Ay')
    expect(useDocTabs.getState().strip.front).toBe(keyOf('Ay'))
    expect(openWay(store().doc)).toEqual([shape])
  })

  it('answers false and says nothing where no shape leads to the diagram any more, and the stage stays', async () => {
    const shape = shapeWithDiagram('Billing')
    const key = tabOf(openPlaceOf(shape))
    const other = shapeWithDiagram('Other')
    store().removeNodes([shape])
    store().enterDiagram(other)
    expect(await goToPlace(key)).toBe(false)
    expect(openWay(store().doc)).toEqual([other])
    expect(toasts.all).toEqual([])
    expect(places().map((place) => place.key)).toEqual([key])
  })

  it('leaves a drawing behind where it is when no shape of it leads to the diagram any more', async () => {
    openChanged('Ay')
    const shape = shapeWithDiagram('Ay shape')
    const key = tabOf(openPlaceOf(shape))
    store().removeNodes([shape])
    openChanged('Bee')
    expect(await goToPlace(key)).toBe(false)
    expect(store().doc.name).toBe('Bee')
  })

  it('goes by another shape that opens the diagram once the shape it was asked by is deleted', async () => {
    openTwins()
    const key = tabOf(openPlaceOf('a'))
    store().removeNodes(['a'])
    expect(await goToPlace(key)).toBe(true)
    expect(openWay(store().doc)).toEqual(['twin'])
  })

  it('answers true and moves nothing where the stage shows the diagram already', async () => {
    const shape = shapeWithDiagram('Billing')
    const key = tabOf(openPlaceOf(shape))
    store().enterDiagram(shape)
    const inside = store().doc.nodes
    const held = Object.keys(inside)
    ui().select({ nodeIds: held, edgeIds: [] })
    expect(await goToPlace(key)).toBe(true)
    expect(ui().selection.nodeIds).toEqual(held)
  })

  it('answers false for a key that no place tab has', async () => {
    expect(await goToPlace('no such tab')).toBe(false)
  })
})

describe('a press on the tab of the drawing while a place of it is lit', () => {
  it('takes the stage to the top of the drawing', async () => {
    const shape = shapeWithDiagram('Billing')
    store().enterDiagram(shape)
    expect(await goToTop()).toBe(true)
    expect(openWay(store().doc)).toEqual([])
  })

  it('does nothing while a label is typed', async () => {
    const shape = shapeWithDiagram('Billing')
    store().enterDiagram(shape)
    useUI.setState({ editing: { type: 'node', id: Object.keys(store().doc.nodes)[0] } })
    expect(await goToTop()).toBe(false)
    expect(openWay(store().doc)).toEqual([shape])
  })
})

describe('closing the tab of a diagram inside a shape', () => {
  it('takes a tab that is not lit off the strip, and the stage and the drawing stay as they are', async () => {
    const shape = shapeWithDiagram('Billing')
    const key = tabOf(openPlaceOf(shape))
    const drawing = store().doc
    expect(await closePlace(key)).toBe(true)
    expect(places()).toEqual([])
    expect(store().doc).toBe(drawing)
  })

  it('takes the stage of a lit tab up to the diagram above, with the shape that opens it selected', async () => {
    const shape = shapeWithDiagram('Billing')
    const key = tabOf(openPlaceOf(shape))
    await goToPlace(key)
    expect(await closePlace(key)).toBe(true)
    expect(places()).toEqual([])
    expect(openWay(store().doc)).toEqual([])
    expect(ui().selection.nodeIds).toEqual([shape])
    expect(store().doc.diagrams?.[store().doc.nodes[shape].explodesTo ?? '']).toBeDefined()
  })

  it('goes up past the place from one level deeper, where the deeper diagram has no tab', async () => {
    const outer = shapeWithDiagram('Outer')
    const key = tabOf(openPlaceOf(outer))
    await goToPlace(key)
    const inner = shapeWithDiagram('Inner')
    store().enterDiagram(inner)
    expect(openWay(store().doc)).toEqual([outer, inner])
    expect(await closePlace(key)).toBe(true)
    expect(openWay(store().doc)).toEqual([])
    expect(ui().selection.nodeIds).toEqual([outer])
  })

  it('leaves the stage where a label came to be typed while the closing of a lit tab waited for it', async () => {
    const shape = shapeWithDiagram('Billing')
    const key = tabOf(openPlaceOf(shape))
    await goToPlace(key)
    useDiagramTransition.setState({ steady: false })
    const closing = closePlace(key)
    await settled()
    useUI.setState({ editing: { type: 'node', id: Object.keys(store().doc.nodes)[0] } })
    useDiagramTransition.setState({ steady: true })
    expect(await closing).toBe(true)
    expect(places()).toEqual([])
    expect(openWay(store().doc)).toEqual([shape])
  })

  it('does nothing to a lit tab while a label is typed, and the tab stays', async () => {
    const shape = shapeWithDiagram('Billing')
    const key = tabOf(openPlaceOf(shape))
    await goToPlace(key)
    useUI.setState({ editing: { type: 'node', id: Object.keys(store().doc.nodes)[0] } })
    expect(await closePlace(key)).toBe(false)
    expect(places().map((place) => place.key)).toEqual([key])
    expect(openWay(store().doc)).toEqual([shape])
  })

  it('answers false for a key that no place tab has', async () => {
    expect(await closePlace('no such tab')).toBe(false)
  })
})

describe('the places of a drawing whose tab is gone', () => {
  it('go with it', () => {
    const shape = shapeWithDiagram('Billing')
    openPlaceOf(shape)
    expect(places()).toHaveLength(1)
    useDocTabs.setState({ strip: oneTab('another drawing') })
    expect(places()).toEqual([])
  })

  it('stay while the strip changes and their drawing keeps its tab', () => {
    openChanged('Ay')
    const shape = shapeWithDiagram('Ay shape')
    const key = tabOf(openPlaceOf(shape))
    openChanged('Bee')
    expect(places().map((place) => place.key)).toEqual([key])
  })
})

describe('a press that moves nothing says why', () => {
  const CAUSES: Array<[string, () => void, string]> = [
    ['a run plays', () => useRun.setState({ playing: true }), VIEW_STAYS.playing],
    ['a label is typed', () => useUI.setState({ editing: { type: 'node', id: 'any' } }), VIEW_STAYS.typing],
    ['the name of a layer is typed', () => useUI.setState({ renamingLayerId: 'l_any' }), VIEW_STAYS.typing],
    ['the app presents', () => useUI.setState({ presenting: true }), VIEW_STAYS.presenting],
  ]

  it.each(CAUSES)('while %s, in one sentence that stands once: on the tab of the drawing, on the cross of the lit tab and on a tab', async (_what, hold, sentence) => {
    const shape = shapeWithDiagram('Billing')
    const key = tabOf(openPlaceOf(shape))
    const other = tabOf(openPlaceOf(shapeWithDiagram('Ledger')))
    store().enterDiagram(shape)
    hold()
    expect([await goToTop(), await closePlace(key), await goToPlace(other)]).toEqual([false, false, false])
    expect(toasts.messages()).toEqual([sentence])
  })

  it.each([
    ['a connector is drawn', { gesture: 'connect' }],
    ['a dialog is open', { dialog: 'export' }],
  ] satisfies Array<[string, Partial<UIState>]>)('and nothing while %s: the hand says that itself', async (_what, hand) => {
    const key = tabOf(openPlaceOf(shapeWithDiagram('Billing')))
    useUI.setState(hand)
    useRun.setState({ playing: true })
    expect(await goToPlace(key)).toBe(false)
    expect(toasts.all).toEqual([])
  })

  it('in a sentence that fits the line of status', () => {
    expect(Object.values(VIEW_STAYS).filter((sentence) => sentence.length > 120 || !sentence.endsWith('.'))).toEqual([])
  })
})

describe('of several presses on tabs, the stage ends where the last one asked', () => {
  /** What a row writes where the top of the drawing came onto the stage. */
  const TOP = 'the top'

  /** Four shapes that each open a diagram with a tab, the stage inside the first: the shapes and the keys of their tabs. */
  async function insideTheFirstOfFour(): Promise<{ shapes: ID[]; keys: string[] }> {
    const shapes = ['Intake', 'Sorting', 'Packing', 'Dispatch'].map(shapeWithDiagram)
    const keys = shapes.map((shape) => tabOf(openPlaceOf(shape)))
    await goToPlace(keys[0])
    return { shapes, keys }
  }

  /** What came onto the stage from now on, in its order: the shape that opens each diagram, or the top. */
  function watchTheStage(): { came: string[]; stop: () => void } {
    const came: string[] = []
    let open = store().doc.openDiagramId
    const stop = useDoc.subscribe((now) => {
      if (now.doc.openDiagramId === open) return
      open = now.doc.openDiagramId
      came.push(openWay(now.doc).at(-1) ?? TOP)
    })
    return { came, stop }
  }

  /** Makes a press once, at the rest at the top between the two moves of a walk. */
  function atTheRestAtTheTop(press: () => void): () => void {
    let pressed = false
    return useDoc.subscribe((now) => {
      if (pressed || now.doc.openDiagramId) return
      pressed = true
      queueMicrotask(press)
    })
  }

  /** Makes a press once, in the turn in which the diagram that a shape opens has come onto the stage. */
  function onceTheStageIsInside(shape: ID, press: () => void): () => void {
    let pressed = false
    return useDoc.subscribe((now) => {
      if (pressed || openWay(now.doc).at(-1) !== shape) return
      pressed = true
      press()
    })
  }

  /** Makes a press once, when a move of the stage has begun. */
  function onceAMoveHasBegun(press: () => void): () => void {
    let pressed = false
    return useDiagramTransition.subscribe((now) => {
      if (pressed || now.steady) return
      pressed = true
      press()
    })
  }

  const whereTheStageIs = (): string => openWay(store().doc).at(-1) ?? TOP

  const litTabs = (): string[] =>
    placesOnStrip(places(), store().doc, true)
      .filter((place) => place.lit)
      .map((place) => place.place.key)

  const tabsThatStand = (): string[] => places().map((place) => place.key)

  const drawingAsItIs = () => ({ steps: store().past.length, redo: store().future.length, dirty: store().dirty })

  /** Whole numbers from 0 up to `below` that are the same in every run. */
  function seeded(seed: number): (below: number) => number {
    let state = seed
    return (below) => {
      state = (state + 0x6d2b79f5) | 0
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
      return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296) * below)
    }
  }

  it('two tabs pressed in one turn of the page: the second is lit, and the diagram of the first never comes onto the stage', async () => {
    const { shapes, keys } = await insideTheFirstOfFour()
    const before = drawingAsItIs()
    const stage = watchTheStage()
    const answers = await Promise.all([goToPlace(keys[1]), goToPlace(keys[2])])
    stage.stop()
    expect(answers).toEqual([false, true])
    expect(stage.came).toEqual([TOP, shapes[2]])
    expect(litTabs()).toEqual([keys[2]])
    expect(toasts.all).toEqual([])
    expect(drawingAsItIs()).toEqual(before)
  })

  it('the second tab pressed at the rest between the two moves of the first walk: the same end', async () => {
    const { shapes, keys } = await insideTheFirstOfFour()
    const before = drawingAsItIs()
    const stage = watchTheStage()
    let second: Promise<boolean> | undefined
    const stop = atTheRestAtTheTop(() => (second = goToPlace(keys[2])))
    const first = await goToPlace(keys[1])
    stop()
    expect([first, await second]).toEqual([false, true])
    stage.stop()
    expect(stage.came).toEqual([TOP, shapes[2]])
    expect(litTabs()).toEqual([keys[2]])
    expect(toasts.all).toEqual([])
    expect(drawingAsItIs()).toEqual(before)
  })

  it('a hundred presses in one turn over four tabs and the tab of the drawing: two moves at the most', async () => {
    const { shapes, keys } = await insideTheFirstOfFour()
    const before = drawingAsItIs()
    const next = seeded(2651)
    const pressed = Array.from({ length: 100 }, () => next(keys.length + 1))
    const stage = watchTheStage()
    await Promise.all(pressed.map((at) => (at < keys.length ? goToPlace(keys[at]) : goToTop())))
    stage.stop()
    expect(whereTheStageIs()).toBe(shapes[pressed[pressed.length - 1]] ?? TOP)
    expect(stage.came.length).toBeLessThanOrEqual(2)
    expect(toasts.all).toEqual([])
    expect(drawingAsItIs()).toEqual(before)
  })

  it('a tab and then the tab of the drawing: the top', async () => {
    const { keys } = await insideTheFirstOfFour()
    const stage = watchTheStage()
    expect(await Promise.all([goToPlace(keys[1]), goToTop()])).toEqual([false, true])
    stage.stop()
    expect(stage.came).toEqual([TOP])
  })

  it('the tab of the drawing and then a tab: the diagram of that tab', async () => {
    const { shapes, keys } = await insideTheFirstOfFour()
    const stage = watchTheStage()
    // The move out began within the first press: it ends, and the walk of the second goes from the top.
    expect(await Promise.all([goToTop(), goToPlace(keys[1])])).toEqual([true, true])
    stage.stop()
    expect(stage.came).toEqual([TOP, shapes[1]])
  })

  it('another tab and then the tab where the stage stands: the stage stays', async () => {
    const { keys } = await insideTheFirstOfFour()
    const stage = watchTheStage()
    expect(await Promise.all([goToPlace(keys[1]), goToPlace(keys[0])])).toEqual([false, true])
    stage.stop()
    expect(stage.came).toEqual([])
    expect(litTabs()).toEqual([keys[0]])
  })

  it('the tab where the stage stood, pressed once the move out has begun: the stage comes back', async () => {
    const { shapes, keys } = await insideTheFirstOfFour()
    const stage = watchTheStage()
    let back: Promise<boolean> | undefined
    const stop = onceAMoveHasBegun(() => (back = goToPlace(keys[0])))
    const first = await goToPlace(keys[1])
    stop()
    expect([first, await back]).toEqual([false, true])
    stage.stop()
    expect(stage.came).toEqual([TOP, shapes[0]])
    expect(litTabs()).toEqual([keys[0]])
  })

  it('one tab pressed twice: the stage goes there once', async () => {
    const { shapes, keys } = await insideTheFirstOfFour()
    const stage = watchTheStage()
    expect(await Promise.all([goToPlace(keys[1]), goToPlace(keys[1])])).toEqual([false, true])
    stage.stop()
    expect(stage.came).toEqual([TOP, shapes[1]])
  })

  it('a press that is refused and a press that finds no way take nothing from the walk under way', async () => {
    const { shapes, keys } = await insideTheFirstOfFour()
    store().exitDiagram()
    store().removeNodes([shapes[3]])
    await goToPlace(keys[0])
    const stage = watchTheStage()
    const walk = goToPlace(keys[1])
    useRun.setState({ playing: true })
    const refused = [goToPlace(keys[2]), goToTop()]
    useRun.setState({ playing: false })
    const noWay = [goToPlace(keys[3]), goToPlace('no such tab')]
    expect(await Promise.all([walk, ...refused, ...noWay])).toEqual([true, false, false, false, false])
    stage.stop()
    expect(stage.came).toEqual([TOP, shapes[1]])
    expect(toasts.messages()).toEqual([VIEW_STAYS.playing])
  })

  it('the cross of the lit tab during the walk of a press to another tab: the tab is gone and the stage ends where the press asked', async () => {
    const { shapes, keys } = await insideTheFirstOfFour()
    const stage = watchTheStage()
    expect(await Promise.all([goToPlace(keys[1]), closePlace(keys[0])])).toEqual([true, true])
    stage.stop()
    expect(stage.came).toEqual([TOP, shapes[1]])
    expect([tabsThatStand(), litTabs()]).toEqual([[keys[1], keys[2], keys[3]], [keys[1]]])
  })

  it('the cross of a tab in the turn of the press on it: the tab is gone and the stage stays where it was', async () => {
    const { shapes, keys } = await insideTheFirstOfFour()
    const stage = watchTheStage()
    expect(await Promise.all([goToPlace(keys[1]), closePlace(keys[1])])).toEqual([false, true])
    stage.stop()
    expect([stage.came, whereTheStageIs()]).toEqual([[], shapes[0]])
    expect([tabsThatStand(), litTabs()]).toEqual([[keys[0], keys[2], keys[3]], [keys[0]]])
    expect(toasts.all).toEqual([])
  })

  it('the cross of a tab at the rest between the two moves of the walk to it: the tab is gone and the stage stays at the top', async () => {
    const { keys } = await insideTheFirstOfFour()
    const stage = watchTheStage()
    let closed: Promise<boolean> | undefined
    const stop = atTheRestAtTheTop(() => (closed = closePlace(keys[1])))
    expect(await goToPlace(keys[1])).toBe(false)
    stop()
    expect(await closed).toBe(true)
    stage.stop()
    expect([stage.came, whereTheStageIs()]).toEqual([[TOP], TOP])
    expect([tabsThatStand(), litTabs()]).toEqual([[keys[0], keys[2], keys[3]], []])
  })

  it('the cross of a tab once the walk to it has brought its diagram onto the stage: the tab is gone and the stage goes up out of the diagram', async () => {
    const { shapes, keys } = await insideTheFirstOfFour()
    const stage = watchTheStage()
    let closed: Promise<boolean> | undefined
    const stop = onceTheStageIsInside(shapes[1], () => (closed = closePlace(keys[1])))
    await goToPlace(keys[1])
    stop()
    expect(await closed).toBe(true)
    stage.stop()
    expect([stage.came, whereTheStageIs()]).toEqual([[TOP, shapes[1], TOP], TOP])
    expect([tabsThatStand(), litTabs()]).toEqual([[keys[0], keys[2], keys[3]], []])
  })

  it('the cross of the lit tab in the turn of a press on that tab: the tab is gone and the stage goes up out of the diagram', async () => {
    const { keys } = await insideTheFirstOfFour()
    const stage = watchTheStage()
    expect(await Promise.all([goToPlace(keys[0]), closePlace(keys[0])])).toEqual([false, true])
    stage.stop()
    expect([stage.came, whereTheStageIs()]).toEqual([[TOP], TOP])
    expect([tabsThatStand(), litTabs()]).toEqual([[keys[1], keys[2], keys[3]], []])
  })

  it('the cross of a tab during the walk to it while a run plays: the tab stays, why is said, and the walk goes on', async () => {
    const { shapes, keys } = await insideTheFirstOfFour()
    const walk = goToPlace(keys[1])
    useRun.setState({ playing: true })
    const closed = closePlace(keys[1])
    useRun.setState({ playing: false })
    expect(await Promise.all([walk, closed])).toEqual([true, false])
    expect([whereTheStageIs(), litTabs()]).toEqual([shapes[1], [keys[1]]])
    expect(tabsThatStand()).toEqual(keys)
    expect(toasts.messages()).toEqual([VIEW_STAYS.playing])
  })

  it('the cross of the lit tab and then a tab: the tab pressed wins over the walk up', async () => {
    const { shapes, keys } = await insideTheFirstOfFour()
    const stage = watchTheStage()
    expect(await Promise.all([closePlace(keys[0]), goToPlace(keys[1])])).toEqual([true, true])
    stage.stop()
    expect(stage.came).toEqual([TOP, shapes[1]])
    expect(litTabs()).toEqual([keys[1]])
  })
})
