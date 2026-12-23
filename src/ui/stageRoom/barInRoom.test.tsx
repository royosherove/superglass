// @vitest-environment jsdom
import type { RootStore } from '@react-three/fiber'
import { act, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dragOfShapes, getRoutes } from '../../geometry/routing'
import { built } from '../../geometry/testing/builtRoutes'
import { HOP_PX } from '../../hereMarker/place'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import type { ArchDocument, ID } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { setTextBoxes } from '../../scene/factory/stageText'
import { hold, moved } from '../../scene/stage/testing/laterPlace'
import { readPage } from '../../scene/stageRoom/fixedOnPage'
import { room } from '../../scene/stageRoom/room'
import type { RoomScene } from '../../scene/stageRoom/room'
import { useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { placeRoom } from '../../stageRoom'
import type { RoomInput } from '../../stageRoom'
import { emptyRoom, picturesUnder, plate, SIGN } from '../../stageRoom/testkit'
import { forgetClassicBars, setClassicBars } from '../chrome/leanPlace'
import { BAR_STEPS } from '../inspector/barSteps'
import { TOOLBAR_GAP } from '../inspector/placement'
import { useFollowSelection } from '../inspector/useFollowSelection'
import { barSide, barThing, selectionSays, sightSays } from './barInRoom'

/** How far each shape has risen on its way to another layer: 0 at rest, as in the app. */
const rises = vi.hoisted(() => ({ of: (() => 0) as (id: string) => number }))
vi.mock('../../scene/layerMotion/motion', async (original) => ({ ...(await original<typeof import('../../scene/layerMotion/motion')>()), nodeRise: (id: string) => rises.of(id) }))

vi.mock('../../geometry/path', async (importOriginal) => (await import('../../geometry/testing/builtRoutes')).pathThatCounts(importOriginal))

/** The drawing of each read of the points of a selection, in the order of the reads. */
const pointsRead = vi.hoisted(() => ({ of: [] as unknown[] }))
vi.mock('../inspector/anchor', async (original) => {
  const anchor = await original<typeof import('../inspector/anchor')>()
  const selectionWorldPoints: typeof anchor.selectionWorldPoints = (doc, ...rest) => {
    pointsRead.of.push(doc)
    return anchor.selectionWorldPoints(doc, ...rest)
  }
  return { ...anchor, selectionWorldPoints }
})

/**
 * What the drawing says of the selection to the stage's room, and the bar's own words. A stage of 932 by 614
 * under a camera that looks straight down: a point of the world at x, z is drawn at 466 + x, 307 + z.
 */

const STAGE = { width: 932, height: 614 }

const { today: FIRST, pilot: LATER, scale: LAST } = FIXTURE_PHASES
/** A shape of every phase of the drawing of three phases, and an empty place north of its row. */
const CARRIED = 'n_review'
const ELSEWHERE = { x: 40, z: -170 }

beforeEach(() => {
  const camera = new THREE.OrthographicCamera(-STAGE.width / 2, STAGE.width / 2, STAGE.height / 2, -STAGE.height / 2, 0.1, 5000)
  camera.position.set(0, 1000, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  camera.updateProjectionMatrix()
  bridge.store = { getState: () => ({ camera, size: STAGE, gl: { domElement: document.createElement('canvas') }, invalidate: () => {} }) } as unknown as RootStore

  const doc = createDocument('The bar in the room')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, kind: 'box', x: 0, z: 0, label: 'Alpha' })
  doc.nodes.b = createNode({ id: 'b', layerId, kind: 'box', x: 200, z: 100, label: 'Beta' })
  doc.nodes.far = createNode({ id: 'far', layerId, kind: 'box', x: 5000, z: 0, label: 'Out of sight' })
  doc.nodes.ground = createNode({ id: 'ground', layerId, kind: 'zone', x: 0, z: 0, label: 'A zone' })
  useDoc.getState().setDocument(doc)
  useUI.setState({ appMode: 'factory', viewMode: '2d', gizmo: false, selection: { nodeIds: ['a'], edgeIds: [] } })
})

afterEach(() => {
  hold(null)
  pointsRead.of.length = 0
  for (const book of ['here', 'breaks', 'hand', 'handAsDrawn'] as const) setTextBoxes(book, [])
  rises.of = () => 0
  bridge.store = null
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('what the drawing says of the selection (selectionSays)', () => {
  it('says the one selected shape itself, and the same box as what the bar stands at while the shape carries nothing', () => {
    const { selection } = selectionSays()()
    const { size } = useDoc.getState().doc.nodes.a
    expect(selection?.ids).toEqual(['a'])
    expect(selection?.shape).toEqual(selection?.box)
    expect(selection?.shape?.x).toBeCloseTo(466 - size.width / 2, 6)
    expect(selection?.shape?.width).toBeCloseTo(size.width, 6)
    expect(selection).toMatchObject({ pin: null, marker: null, name: null, own: [], ends: [] })
  })

  it('says no shape of its own for several shapes', () => {
    useUI.setState({ selection: { nodeIds: ['a', 'b'], edgeIds: [] } })
    const { selection } = selectionSays()()
    expect(selection?.ids).toEqual(['a', 'b'])
    expect(selection?.shape).toBeNull()
  })

  it('says each shape of several as it is drawn, for the tools to keep off every one of them; nothing of the kind for one shape', () => {
    expect(selectionSays()().selection).not.toHaveProperty('several')
    useUI.setState({ selection: { nodeIds: ['a', 'b'], edgeIds: [] } })
    const { selection } = selectionSays()()
    const { a, b } = useDoc.getState().doc.nodes
    expect(selection?.several).toHaveLength(2)
    expect(selection?.several?.[0].x).toBeCloseTo(466 - a.size.width / 2, 6)
    expect(selection?.several?.[0].width).toBeCloseTo(a.size.width, 6)
    expect(selection?.several?.[1].x).toBeCloseTo(666 - b.size.width / 2, 6)
  })

  it('says no zone and no shape out of sight among the shapes of several: a zone is ground, as the canvas is', () => {
    useUI.setState({ selection: { nodeIds: ['a', 'far', 'ground'], edgeIds: [] } })
    const { selection } = selectionSays()()
    expect(selection?.several).toHaveLength(1)
    expect(selection?.several?.[0].x).toBeCloseTo(466 - useDoc.getState().doc.nodes.a.size.width / 2, 6)
  })

  it('says the other shapes in sight with their middles: not the selected, not a zone, not what is off the stage, and no name', () => {
    const { drawing } = selectionSays()()
    const { size } = useDoc.getState().doc.nodes.b
    expect(drawing.names).toEqual([])
    expect(drawing.shapes).toHaveLength(1)
    expect(drawing.shapes[0].x).toBeCloseTo(666 - size.width / 2, 6)
    expect(drawing.shapes[0].width).toBeCloseTo(size.width, 6)
    expect(drawing.middles).toHaveLength(1)
    expect(drawing.middles[0].x).toBeCloseTo(666, 6)
    expect(drawing.middles[0].y).toBeCloseTo(407, 6)
  })

  it('says the marker over the selection as its pin and raises the box a hop and the reach of the bar’s shadow over it; a marker elsewhere is no pin', () => {
    const says = selectionSays()
    const bare = says().selection!
    const pin = { x: 450, y: bare.box.y - 50, width: 32, height: 42 }
    setTextBoxes('here', [pin])
    const marked = says().selection!
    expect(marked.pin).toEqual(pin)
    expect(marked.box.y).toBe(pin.y - HOP_PX - 16 + TOOLBAR_GAP)
    expect(marked.shape).toEqual(bare.shape)
    setTextBoxes('here', [{ ...pin, x: 650 }])
    expect(says().selection).toEqual(bare)
  })

  it('says the mark of a breakpoint whose foot stands on the selection as its own, and raises the box over it', () => {
    const says = selectionSays()
    const bare = says().selection!
    const mark = { x: 466 - 9, y: bare.box.y - 10, width: 18, height: 18 }
    setTextBoxes('breaks', [mark, { ...mark, x: 660 }])
    const marked = says().selection!
    expect(marked.own).toEqual([mark])
    expect(marked.box.y).toBe(mark.y - 28 + TOOLBAR_GAP)
  })

  it('says the name in hand where it is DRAWN, never where the names’ first layout put it', () => {
    // The first layout stands the name under its shape (the book 'hand': the lines under shapes give way to it); a line as drawn lies
    // there all the same, so the second layout draws the name over its shape (the book 'handAsDrawn'). The bar keeps off that box.
    const first = { x: 440, y: 340, width: 52, height: 16 }
    const drawn = { x: 440, y: 290, width: 52, height: 16 }
    setTextBoxes('hand', [first])
    setTextBoxes('handAsDrawn', [drawn])
    expect(selectionSays()().selection?.name).toEqual(drawn)
  })

  it('says no name where none is drawn, whatever the first layout said', () => {
    setTextBoxes('hand', [{ x: 440, y: 340, width: 52, height: 16 }])
    expect(selectionSays()().selection?.name).toBeNull()
  })

  it('says nothing in hand where nothing is selected, and still nothing of the page is asked', () => {
    useUI.setState({ selection: { nodeIds: [], edgeIds: [] } })
    expect(selectionSays()().selection).toBeNull()
  })

  it('says every shape in sight with its middle where nothing is selected: the shape let go of is one of them', () => {
    useUI.setState({ selection: { nodeIds: [], edgeIds: [] } })
    const { drawing } = selectionSays()()
    expect(drawing.names).toEqual([])
    expect(drawing.shapes).toHaveLength(2)
    expect(drawing.middles.map((middle) => [Math.round(middle.x), Math.round(middle.y)])).toEqual([[466, 307], [666, 407]])
  })

  it('says every shape in sight while the selected shape is on its way to another layer: nothing is in hand then', () => {
    rises.of = (id) => (id === 'a' ? 12 : 0)
    const { selection, drawing } = selectionSays()()
    expect(selection).toBeNull()
    expect(drawing.shapes).toHaveLength(2)
  })
})

describe('what the drawing says of the selection when a drag of many shapes ends', () => {
  const ids = Array.from({ length: 300 }, (_, i) => `g${i}`)
  /** Three hundred shapes in a grid, each joined to the next and routed, dragged as one and let go. */
  const dragAll = (): void => {
    const start = createDocument('Many')
    const layerId = start.layers[0].id
    ids.forEach((id, i) => (start.nodes[id] = createNode({ id, layerId, kind: 'box', x: (i % 20) * 260, z: Math.floor(i / 20) * 200 })))
    ids.slice(1).forEach((id, i) => (start.edges[`c${i}`] = createEdge({ id: `c${i}`, source: ids[i], target: id })))
    getRoutes(start)
    const nodes = Object.fromEntries(Object.values(start.nodes).map((node) => [node.id, { ...node, position: { x: node.position.x + 40, z: node.position.z + 20 } }]))
    const moved: ArchDocument = { ...start, nodes }
    dragOfShapes.step(moved, start)
    getRoutes(moved)
    useDoc.setState({ doc: moved })
    dragOfShapes.end()
    built.routes = 0
  }

  it('builds no route for a selection of shapes alone, and says every one of them', () => {
    dragAll()
    useUI.setState({ selection: { nodeIds: ids, edgeIds: [] } })
    expect(selectionSays()().selection?.ids).toEqual(ids)
    expect(built.routes).toBe(0)
  })

  it('reads the route of a selected connector as the router works it out', () => {
    dragAll()
    useUI.setState({ selection: { nodeIds: [], edgeIds: ['c0'] } })
    expect(selectionSays()().selection?.ids).toEqual(['c0'])
    expect(built.routes).toBe(ids.length - 1)
  })
})

describe('the room with nothing selected is told the shapes in sight', () => {
  /** Two shapes under the stage's upper left corner, where a sign of that corner first stands, and nothing selected: the room as the drawing says it. */
  function twoUnderTheCorner(): RoomInput {
    const { doc } = useDoc.getState()
    const layerId = doc.layers[0].id
    const upper = createNode({ id: 'upper', layerId, kind: 'box', x: -366, z: -247, label: 'Upper' })
    const lower = createNode({ id: 'lower', layerId, kind: 'box', x: -366, z: -137, label: 'Lower' })
    useDoc.getState().setDocument({ ...doc, nodes: { upper, lower } })
    useUI.setState({ selection: { nodeIds: [], edgeIds: [] } })
    return { ...emptyRoom(STAGE), ...sightSays() }
  }

  it('a sign that keeps off pictures takes the clear place along its edge, whole, off the two shapes under its corner', () => {
    const input = { ...twoUnderTheCorner(), things: [SIGN] }
    const corner = { x: SIGN.gap, y: SIGN.gap, ...SIGN.sizes[0] }
    expect(picturesUnder(corner, input)).toHaveLength(2)
    const sign = placeRoom(input).places.get('voice-sign')!
    expect(sign).toMatchObject({ size: 0, gave: 'sent', hidden: false })
    expect(picturesUnder(sign.box, input)).toEqual([])
  })

  it('a thing that asks for no picture stands where it stood: a plate at its home, on the shape', () => {
    const home = { x: 70, y: 40, width: 60, height: 24 }
    const input = { ...twoUnderTheCorner(), things: [plate('one', home)] }
    expect(picturesUnder(home, input)).toHaveLength(1)
    expect(placeRoom(input).places.get('rim-plate:one')).toMatchObject({ box: home, gave: '', hidden: false })
  })
})

describe('what the drawing says while no bar over a selection is on the page (sightSays)', () => {
  it('says nothing in hand and every shape in sight with its middle, a selected one too: not a zone, not what is off the stage, and no name', () => {
    const { selection, drawing } = sightSays()
    expect(selection).toBeNull()
    expect(drawing.names).toEqual([])
    expect(drawing.shapes).toHaveLength(2)
    expect(drawing.middles.map((middle) => [Math.round(middle.x), Math.round(middle.y)])).toEqual([[466, 307], [666, 407]])
  })

  it('says nothing before the stage has a camera', () => {
    bridge.store = null
    expect(sightSays()).toEqual({ selection: null, drawing: { names: [], shapes: [], middles: [] } })
  })
})

describe('the side of its selection the bar is on (barSide)', () => {
  const SELECTION = { x: 521, y: 442, width: 58, height: 89 }
  const at = (y: number, side: 'above' | 'below' | null) => ({ box: { x: 248, y, width: 494, height: 38 }, side, size: 0, gave: 'shrink' as const, hidden: false, said: null, stood: null })

  it('says below for a bar sent under its selection, though it wished to stand above', () => {
    expect(barSide(at(568, 'above'), SELECTION)).toBe('below')
  })

  it('says above for a bar that stands over its selection, though it took the other side before', () => {
    expect(barSide(at(376, 'below'), SELECTION)).toBe('above')
  })

  it('keeps the room’s word for a bar that stands on its selection, and above where the room says none', () => {
    expect(barSide(at(450, 'below'), SELECTION)).toBe('below')
    expect(barSide(at(450, 'above'), SELECTION)).toBe('above')
    expect(barSide(at(450, null), null)).toBe('above')
  })
})

describe('what the bar says of itself (barThing)', () => {
  it('has one form for the whole bar and one for each of its steps, the fullest first, and is another object at every call', () => {
    const thing = barThing()
    const bar = document.createElement('div')
    expect(thing.forms).toHaveLength(BAR_STEPS.length + 1)
    thing.forms.forEach((show, taken) => {
      show(bar)
      expect(BAR_STEPS.map((step) => bar.dataset[step] === 'true')).toEqual(BAR_STEPS.map((_, at) => at < taken))
    })
    expect(barThing()).not.toBe(thing)
    expect(thing).toMatchObject({ id: 'selection-bar', kind: 'selection', gap: TOOLBAR_GAP, pressable: true, fit: 'over' })
  })
})

describe('the bar in the room’s pass', () => {
  let overlay: HTMLDivElement
  let root: Root

  function Bar() {
    const bar = useRef<HTMLDivElement>(null)
    useFollowSelection(bar)
    return <div ref={bar} data-testid="bar" />
  }
  const bar = (): HTMLElement => overlay.querySelector<HTMLElement>('[data-testid="bar"]')!

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(400)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(38)
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: STAGE.width, bottom: STAGE.height, x: 0, y: 0, ...STAGE } as DOMRect)
    vi.stubGlobal('requestAnimationFrame', () => 1)
    vi.stubGlobal('cancelAnimationFrame', () => {})
    overlay = document.createElement('div')
    document.body.append(overlay)
    root = createRoot(overlay)
    act(() => root.render(<Bar />))
  })
  const frame = (): void =>
    act(() => {
      readPage()
      room.pass()
    })
  afterEach(() => {
    act(() => root.unmount())
    overlay.remove()
  })

  it('is not on the page until the pass of the second frame after it is mounted: in the first its selection is made, and the selection’s marker has taken its place for good before the next', () => {
    expect(bar().dataset.placed).toBeUndefined()
    expect(bar().dataset.room).toBe('selection-bar')
    frame()
    expect(bar().dataset.placed).toBeUndefined()
    frame()
    expect(bar().dataset.placed).toBe('true')
  })

  it('stands where the room puts it, on whole pixels, and says what it was given', () => {
    frame()
    frame()
    const { box } = room.last()!.places.get('selection-bar')!
    expect(bar().dataset.placed).toBe('true')
    expect(bar().dataset.side).toBe('above')
    expect(bar().style.transform).toBe(`translate(${box.x}px, ${box.y}px)`)
    expect(bar().dataset.room).toBe('selection-bar')
    expect(bar().dataset.roomAt).toBe([box.x, box.y, box.width, box.height].map((px) => px.toFixed(1)).join(','))
  })

  it('reads nothing of the page inside the pass: the selection is said from the camera and the scene’s books alone', () => {
    frame()
    const before = bar().style.transform
    act(() => useDoc.getState().updateNode('a', { position: { x: 120, z: 40 } }))
    const never = (what: string) => () => {
      throw new Error(`${what} was read inside the pass`)
    }
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(never('getBoundingClientRect'))
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(never('offsetWidth'))
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(never('offsetHeight'))
    vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(never('offsetParent'))
    vi.spyOn(window, 'getComputedStyle').mockImplementation(never('getComputedStyle'))
    vi.spyOn(document, 'querySelectorAll').mockImplementation(never('querySelectorAll'))
    vi.spyOn(document, 'querySelector').mockImplementation(never('querySelector'))
    act(() => room.pass())
    expect(bar().style.transform).not.toBe(before)
    expect(bar().dataset.placed).toBe('true')
  })

  it('is not on the page for a press while nothing of the selection is on the stage, and back when it is', () => {
    frame()
    act(() => useDoc.getState().updateNode('a', { position: { x: 5000, z: 0 } }))
    act(() => room.pass())
    expect(bar().dataset.placed).toBe('false')
    expect(bar().dataset.roomAt).toBeUndefined()
    act(() => useDoc.getState().updateNode('a', { position: { x: 0, z: 0 } }))
    frame()
    expect(bar().dataset.placed).toBe('true')
  })

  it('goes with its shape at a press on a phase in the next pass, and does not wait anew: it stands for the same selection', () => {
    act(() => {
      useDoc.getState().setDocument(moved(CARRIED, ELSEWHERE, LATER))
      useUI.setState({ selection: { nodeIds: [CARRIED], edgeIds: [] } })
    })
    frame()
    frame()
    const whereTheFileHasIt = bar().style.transform
    expect(bar().dataset.waits).toBe('false')
    act(() => hold(LATER))
    expect(bar().dataset.waits).toBe('false')
    frame()
    expect(bar().dataset.waits).toBe('false')
    expect(bar().dataset.placed).toBe('true')
    expect(bar().style.transform).not.toBe(whereTheFileHasIt)
  })
})

describe('what the drawing says while a phase is shown from which on a shape is drawn otherwise', () => {
  const LARGER = { width: 230, depth: 150 }
  /** A shape of every phase that stays where the file has it. */
  const STAYS = 'n_build'
  /** A shape that comes in with the later phase. */
  const COMES_LATER = 'n_reviewer_agent'
  /** Two connectors at the carried shape: one of the first two phases, and one with a bend point that comes in with the last. */
  const FROM_THE_CARRIED = 'e_review_manual_deploy'
  const BENT_FROM_THE_CARRIED = 'e_review_deploy_pipeline'
  /** Where the carried shape is drawn from the later phase on, in pixels of the stage. */
  const DRAWN_AT = [STAGE.width / 2 + ELSEWHERE.x, STAGE.height / 2 + ELSEWHERE.z]

  /** The drawing of three phases with the carried shape at that footprint: said of a phase on, or in the file itself. */
  function sized(from: ID | null): ArchDocument {
    const drawing = phasesFixture()
    if (from === null) Object.assign(drawing.nodes[CARRIED].size, LARGER)
    else drawing.nodes[CARRIED].later = [{ from, size: { ...LARGER } }]
    return drawing
  }

  /** Opens that drawing with that phase shown and those shapes and connectors selected. */
  function open(drawing: ArchDocument, phase: ID | null, nodeIds: ID[] = [CARRIED], edgeIds: ID[] = []): void {
    useDoc.getState().setDocument(drawing)
    hold(phase)
    useUI.setState({ selection: { nodeIds, edgeIds } })
    pointsRead.of.length = 0
  }

  /** What a bar that comes onto the page then says of it. */
  function said(...opened: Parameters<typeof open>): RoomScene {
    open(...opened)
    return selectionSays()()
  }

  const middles = (scene: RoomScene): number[][] => scene.drawing.middles.map((middle) => [Math.round(middle.x), Math.round(middle.y)])

  it.each([
    ['stands in another place', (from: ID | null) => moved(CARRIED, ELSEWHERE, from)],
    ['has another size', sized],
  ])('says the ids, the box, the shape and the other shapes of a drawing whose file has the shape so, where the one selected shape %s from the phase shown on', (_, differing) => {
    const drawn = said(differing(LATER), LATER)
    expect(drawn.selection?.ids).toEqual([CARRIED])
    expect(drawn.selection?.shape).not.toBeNull()
    expect(drawn).toEqual(said(differing(null), LATER))
    expect(drawn.selection?.box).not.toEqual(said(phasesFixture(), LATER).selection?.box)
  })

  it.each([
    ['no phase', null],
    ['the first phase', FIRST],
  ])('with %s shown it says, to the number, what it says of the drawing without the entry', (_, phase) => {
    const plain = said(phasesFixture(), phase)
    expect(plain.selection?.shape).not.toBeNull()
    expect(said(moved(CARRIED, ELSEWHERE, LATER), phase)).toEqual(plain)
    expect(said(sized(LATER), phase)).toEqual(plain)
  })

  it('says a neighbour of the selection where the phase shown draws it, not where the file has it', () => {
    const scene = said(moved(CARRIED, ELSEWHERE, LATER), LATER, [STAYS])
    expect(middles(scene)).toContainEqual(DRAWN_AT)
    expect(scene.drawing).toEqual(said(moved(CARRIED, ELSEWHERE, null), LATER, [STAYS]).drawing)
  })

  it('says every shape in sight where the phase shown draws it while no bar is on the page (sightSays)', () => {
    open(moved(CARRIED, ELSEWHERE, LATER), LATER, [])
    const scene = sightSays()
    expect(middles(scene)).toContainEqual(DRAWN_AT)
    open(moved(CARRIED, ELSEWHERE, null), LATER, [])
    expect(scene).toEqual(sightSays())
  })

  it('says each of several selected shapes as it is drawn, the one that stands elsewhere too', () => {
    const drawn = said(moved(CARRIED, ELSEWHERE, LATER), LATER, [STAYS, CARRIED])
    expect(drawn.selection?.several).toHaveLength(2)
    expect(drawn).toEqual(said(moved(CARRIED, ELSEWHERE, null), LATER, [STAYS, CARRIED]))
    expect(drawn.selection?.several).not.toEqual(said(phasesFixture(), LATER, [STAYS, CARRIED]).selection?.several)
  })

  it('says the box round the route of a selected connector as the stage draws it, where an end stands elsewhere from an earlier phase on', () => {
    const drawn = said(moved(CARRIED, ELSEWHERE, LATER), LAST, [], [BENT_FROM_THE_CARRIED])
    expect(drawn.selection?.ends).not.toHaveLength(0)
    expect(drawn).toEqual(said(moved(CARRIED, ELSEWHERE, null), LAST, [], [BENT_FROM_THE_CARRIED]))
    expect(drawn.selection?.box).not.toEqual(said(phasesFixture(), LAST, [], [BENT_FROM_THE_CARRIED]).selection?.box)
  })

  it.each([
    ['a later phase', LATER],
    ['no phase', null],
  ])('with %s shown and nothing changed, a hundred askings read the points of a selected connector once and ask the router once', (_, phase) => {
    open(moved(CARRIED, ELSEWHERE, LATER), phase, [], [FROM_THE_CARRIED])
    built.routes = 0
    const says = selectionSays()
    expect(says().selection?.ids).toEqual([FROM_THE_CARRIED])
    const routed = built.routes
    expect(routed).toBeGreaterThan(0)
    for (let asked = 1; asked < 100; asked++) says()
    expect(pointsRead.of).toHaveLength(1)
    expect(built.routes).toBe(routed)
  })

  it('reads the points of the selection anew once at a press on another phase', () => {
    open(moved(CARRIED, ELSEWHERE, LATER), LATER)
    const says = selectionSays()
    says()
    says()
    hold(FIRST)
    says()
    says()
    expect(pointsRead.of).toHaveLength(2)
  })

  it('reads the very drawing of the store with no phase shown and no look told, and the drawing as the stage draws it with a later phase shown', () => {
    open(moved(CARRIED, ELSEWHERE, LATER), null)
    const says = selectionSays()
    says()
    hold(LATER)
    says()
    const { doc } = useDoc.getState()
    expect(withShapesOnStage(doc)).not.toBe(doc)
    expect(pointsRead.of).toEqual([doc, withShapesOnStage(doc)])
    expect(pointsRead.of[0]).toBe(doc)
    expect(pointsRead.of[1]).toBe(withShapesOnStage(doc))
  })

  it('says a selected shape that is not there in the phase shown at the place where the file has it, as with no phase shown', () => {
    const whereTheFileHasIt = said(phasesFixture(), null, [COMES_LATER]).selection?.shape
    expect(whereTheFileHasIt).not.toBeNull()
    expect(said(phasesFixture(), FIRST, [COMES_LATER]).selection?.shape).toEqual(whereTheFileHasIt)
  })
})

describe('what the bar says of itself in the simple UI (UI-v2)', () => {
  afterEach(() => startShell(null))

  it('has its four forms, the whole bar first, as in the classic UI: where a fault of the tool line or of the words brings the bar back, it stands in all its forms', () => {
    const says = () => {
      const { forms, folded } = barThing()
      const bar = document.createElement('div')
      forms[0](bar)
      return { forms: forms.length, taken: BAR_STEPS.map((step) => bar.dataset[step] === 'true'), folds: folded !== undefined }
    }
    const inClassic = says()
    expect(inClassic).toEqual({ forms: BAR_STEPS.length + 1, taken: BAR_STEPS.map(() => false), folds: true })
    startShell('lean')
    expect(says()).toEqual(inClassic)
  })
})

describe('what the bar says of itself in a place of the simple UI that has its classic bars', () => {
  beforeEach(() => {
    startShell('lean')
    useUI.setState({ appMode: 'factory', factoryView: 'build' })
  })

  afterEach(() => {
    forgetClassicBars()
    startShell(null)
  })

  it('has its four forms again, the whole bar first', () => {
    setClassicBars('build', true)
    const { forms } = barThing()
    const bar = document.createElement('div')
    expect(forms).toHaveLength(BAR_STEPS.length + 1)
    forms[0](bar)
    expect(BAR_STEPS.map((step) => bar.dataset[step] === 'true')).toEqual(BAR_STEPS.map(() => false))
  })
})
