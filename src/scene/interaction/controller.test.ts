// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../commands/meta'
import { built } from '../../geometry/testing/builtRoutes'
import { dragOfShapes, getRoutes, ROUTES_IN_PARTS } from '../../geometry/routing'
import { shapeToJoin } from '../../commands/place'
import { IS_MAC, registerCommands, unregisterCommands } from '../../commands/registry'
import { RENAME } from '../../commands/renameId'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { NewNodeInput } from '../../model/defaults'
import { group } from '../../model/group'
import { homeLoopsOf } from '../../model/homeLoop'
import type { ArchDocument, ID, Vec3 } from '../../model/types'
import { DEFAULT_GESTURES } from '../../pointer/gestures'
import type { Gestures } from '../../pointer/gestures'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { layEscDoor } from '../../ui/chrome/leanPlace'
import type { LetGo } from '../../ui/chrome/leanPlace'
import { NOTE_DOC, NOTE_EDIT, noteDocCommands } from '../../ui/noteDoc/noteDocCommands'
import { EDIT_OPTIONS, shapeOptionsCommands } from '../../ui/shapeOptions/commands'
import { OPTIONS } from '../../ui/shapeOptions/store'
import { bridge } from '../bridge'
import type { CameraApi } from '../bridge'
import { openDiagramOf } from '../diagramTransition'
import { pullAt, startEndDrag, startLinePull } from '../handles/edgeDrags'
import { useHandleState } from '../handles/handleStore'
import { sayOfModel } from '../miniature/state'
import { noteNamesUnder } from '../names'
import { registerName } from '../stage/sheets/tabHit'
import {
  attachInteraction,
  cameraMoved,
  claimPointer,
  dotHover,
  dotPointerDown,
  edgeDoubleClick,
  edgePointerDown,
  edgePointerEnter,
  edgePointerLeave,
  forgetClick,
  homeLoopTextDoubleClick,
  homeLoopTextPointerDown,
  loopUnderPointer,
  namePointerEnter,
  namePointerLeave,
  nodeDoubleClick,
  nodePointerDown,
  nodePointerEnter,
  nodePointerLeave,
  onStageClick,
  setBandProbe,
  setHomeLoopProbe,
  setOnRimArrow,
  setWorkProbe,
  takePress,
} from './controller'
import type { StageClick } from './controller'
import { layLoopPoint, loopLinePullAt, startLoopLinePull } from '../handles/loopPoints'
import type { LoopLinePull } from '../handles/loopPoints'
import { REST_MS } from './roomGlide'
import { useVisuals } from './visuals'

/**
 * The controller against real DOM events and a stand-in camera that looks straight down with one pixel per
 * world unit (a pointer at client (x, y) is over the layer-plane point (x, z = y)). The stores, the gestures
 * and the rules are the real thing; only the scene and the diagram transition are stood in for.
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../diagramTransition', () => ({ openDiagramOf: vi.fn(() => Promise.resolve(true)) }))
vi.mock('../../geometry/path', async (importOriginal) => (await import('../../geometry/testing/builtRoutes')).pathThatCounts(importOriginal))
/** The file of a file shape comes down here only as a note that it was asked for. */
const fileAsked = vi.hoisted(() => vi.fn())
vi.mock('../../ui/fileShape/download', () => ({ downloadFileOf: fileAsked }))
/** The person's table of gestures: the defaults, unless a test keeps another (`kept.gestures`). */
const kept = vi.hoisted(() => ({ gestures: null as Gestures | null }))
vi.mock('../../ui/settings/choices', () => ({ gesturesInUse: () => kept.gestures ?? DEFAULT_GESTURES }))
/**
 * The handles module's drags of a connector: here its end's drag only records that it was handed the press, and
 * the pull on its line takes no press unless a test says so (then the press is this module's to hold, as it was
 * before a line could be pulled). What a pull would do where the pointer is, is whatever a test says.
 */
/** The points of a picked loop are the handles module's own: what its line offers under the pointer is whatever a test says, and nothing where none says. */
vi.mock('../handles/loopPoints', () => ({ loopLinePullAt: vi.fn(() => null), startLoopLinePull: vi.fn(() => false), layLoopPoint: vi.fn() }))

vi.mock('../handles/edgeDrags', () => ({
  startEndDrag: vi.fn(() => true),
  startLinePull: vi.fn(() => false),
  pullAt: vi.fn(() => null),
  pullCursor: (pull: { kind: string; axis?: string } | null, flat: boolean) =>
    !pull || pull.kind === 'none' ? null : pull.kind === 'bend' || !flat ? 'move' : pull.axis === 'x' ? 'ns-resize' : 'ew-resize',
}))

/** Cmd on macOS, Ctrl elsewhere. */
const MOD: MouseEventInit = IS_MAC ? { metaKey: true } : { ctrlKey: true }

type NodeSpec = Omit<NewNodeInput, 'layerId'> & { layerId?: string }

function load(nodes: NodeSpec[], edges: Array<[string, string, string]> = []): void {
  const doc: ArchDocument = createDocument('Test')
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  for (const input of nodes) {
    const node = createNode({ ...input, layerId: input.layerId ?? 'base' })
    doc.nodes[node.id] = node
  }
  for (const [id, source, target] of edges) doc.edges[id] = createEdge({ id, source, target })
  useDoc.getState().setDocument(doc)
  useUI.setState({
    tool: 'select',
    placing: null,
    selection: { nodeIds: [], edgeIds: [] },
    hoveredNodeId: null,
    hoveredEdgeId: null,
    activeLayerId: 'base',
    focusLayerIds: [],
    ghostLayerIds: [],
    shownNodeIds: null,
    viewMode: '2d',
    diagramTransition: null,
    editing: null,
    gesture: null,
    exporting: false,
    toasts: [],
  })
}

const ui = () => useUI.getState()
const doc = () => useDoc.getState().doc
const selected = () => ui().selection.nodeIds
const select = (nodeIds: ID[], edgeIds: ID[] = []) => ui().select({ nodeIds, edgeIds })
const pos = (id: ID) => doc().nodes[id].position
const shapeCount = () => Object.keys(doc().nodes).length

let stage: HTMLElement
let canvas: HTMLElement
let detach = () => {}
/**
 * What the scene does with a press or a double-click. It hears of it on the canvas, before the stage does,
 * the way react-three-fiber calls the handlers of the objects under the pointer.
 */
let scene: ((e: Event) => void) | null = null
/** The scene events handed to the controller, so a test can tell whether a press was kept or let through. */
let handed: Array<{ stopPropagation: ReturnType<typeof vi.fn> }> = []

function three<E extends Event>(native: E): ThreeEvent<E> {
  const event = { nativeEvent: native, stopPropagation: vi.fn() }
  handed.push(event)
  return event as unknown as ThreeEvent<E>
}

/** The pointer is over this shape: it gets the presses and the double-clicks. */
function onShape(id: ID): (e: Event) => void {
  return (e) => {
    if (e.type === 'pointerdown') nodePointerDown(three(e as PointerEvent), id)
    else nodeDoubleClick(three(e as MouseEvent), id)
  }
}

/** The pointer is over this connector. */
function onConnector(id: ID): (e: Event) => void {
  return (e) => {
    if (e.type === 'pointerdown') edgePointerDown(three(e as PointerEvent), id)
  }
}

/** A camera that only records whether its input was switched off and on again. */
function watchCamera(): ReturnType<typeof vi.fn> {
  const setInputEnabled = vi.fn()
  bridge.camera = { setInputEnabled } as unknown as CameraApi
  return setInputEnabled
}

/** The pointer is over something else that takes presses for itself: a handle, the view cube, a layer's name tab. */
const onClaimant = (e: Event): void => {
  if (e.type === 'pointerdown') claimPointer(e as PointerEvent)
}

function fire(type: 'pointerdown' | 'pointermove' | 'pointerup', x: number, y: number, init: PointerEventInit = {}): void {
  canvas.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      isPrimary: true,
      pointerId: 1,
      pointerType: 'mouse',
      clientX: x,
      clientY: y,
      ...init,
    }),
  )
}

function click(x: number, y: number, init: PointerEventInit = {}): void {
  fire('pointerdown', x, y, init)
  fire('pointerup', x, y, init)
}

function doubleClick(x: number, y: number, init: MouseEventInit = {}): void {
  click(x, y, init)
  click(x, y, init)
  canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y, ...init }))
}

/** Presses and drags far enough to be a drag, leaving the button down. */
function pressAndDrag(x: number, y: number, toX: number, toY: number, init: PointerEventInit = {}): void {
  fire('pointerdown', x, y, init)
  fire('pointermove', (x + toX) / 2, (y + toY) / 2, init)
  fire('pointermove', toX, toY, init)
}

const SHAPES: NodeSpec[] = [
  { id: 'a', x: 0, z: 0 },
  { id: 'b', x: 300, z: 0 },
  { id: 'up', x: 0, z: 300, layerId: 'upper' },
]
/** Client position over nothing at all. */
const EMPTY = [700, 700] as const

beforeEach(() => {
  stage = document.createElement('div')
  canvas = document.createElement('canvas')
  stage.append(canvas)
  document.body.append(stage)
  canvas.addEventListener('pointerdown', (e) => scene?.(e))
  canvas.addEventListener('dblclick', (e) => scene?.(e))
  load(SHAPES, [
    ['ab', 'a', 'b'],
    ['riser', 'a', 'up'],
  ])
  detach = attachInteraction(stage)
  vi.mocked(openDiagramOf).mockClear()
  vi.mocked(startEndDrag).mockClear()
  vi.mocked(startEndDrag).mockReturnValue(true)
  vi.mocked(startLinePull).mockReset()
  vi.mocked(startLinePull).mockReturnValue(false)
  vi.mocked(pullAt).mockReset()
  vi.mocked(pullAt).mockReturnValue(null)
  handed = []
  scene = null
})

/** "Options…" as the app registers it: a double click on a shape runs the command. */
beforeAll(() => registerCommands(splitDefs([...shapeOptionsCommands(), ...noteDocCommands()])))
afterAll(() => unregisterCommands([EDIT_OPTIONS, NOTE_EDIT]))

afterEach(() => {
  kept.gestures = null
  ui().openDialog(null)
  detach()
  stage.remove()
  bridge.camera = null
})

describe('a press while a label is being typed', () => {
  // The editor writes the text when it hears of the press and keeps `editing` set until the press has been
  // delivered (overlay/editorSession.ts): the stage sees the press with `editing` still set.
  beforeEach(() => ui().setEditing({ type: 'node', id: 'a' }))

  it('on another shape selects it', () => {
    select(['a'])
    scene = onShape('b')
    click(300, 0)
    expect(selected()).toEqual(['b'])
  })

  it('on another shape and dragged moves it', () => {
    scene = onShape('b')
    pressAndDrag(300, 0, 380, 80)
    expect(ui().gesture).toBe('move')
    fire('pointerup', 380, 80)
    expect(pos('b')).toEqual({ x: 380, z: 80 })
  })

  it('on a connector selects it', () => {
    scene = onConnector('ab')
    click(150, 0)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['ab'] })
  })

  it('on empty space clears the selection, and doubled it drops the next box', () => {
    select(['a'])
    click(...EMPTY)
    expect(selected()).toEqual([])
    // The editor has let go by the time the second click and the double-click arrive.
    ui().setEditing(null)
    click(...EMPTY)
    canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0, clientX: 700, clientY: 700 }))
    expect(shapeCount()).toBe(4)
    const [id] = selected()
    expect(doc().nodes[id]).toMatchObject({ kind: 'roundedBox', position: { x: 700, z: 700 } })
    expect(ui().editing).toEqual({ type: 'node', id })
  })
})

describe('text selected on the page, outside the stage', () => {
  // An answer of the agent chat, beside the stage: text a person can select and copy.
  let answer: HTMLElement
  const selectAnswer = (): void => {
    const range = document.createRange()
    range.selectNodeContents(answer)
    const selection = window.getSelection() as Selection
    selection.removeAllRanges()
    selection.addRange(range)
  }
  const selectedText = () => String(window.getSelection())

  beforeEach(() => {
    answer = document.createElement('p')
    answer.textContent = 'CI pipeline waits 12 min for a runner.'
    document.body.append(answer)
    useUI.setState({ presenting: false, dialog: null })
  })

  afterEach(() => {
    window.getSelection()?.removeAllRanges()
    answer.remove()
    useUI.setState({ presenting: false, dialog: null })
  })

  it('ends at a press on a shape, which is selected as ever (case b)', () => {
    selectAnswer()
    scene = onShape('b')
    fire('pointerdown', 300, 0)
    // At the press, not at its release: the text is let go the moment the person is back at the stage.
    expect(selectedText()).toBe('')
    fire('pointerup', 300, 0)
    expect(selected()).toEqual(['b'])
  })

  it('ends at a press on a connector, on the empty stage and at the start of a marquee or a pan (case d)', () => {
    selectAnswer()
    scene = onConnector('ab')
    click(150, 0)
    expect(selectedText()).toBe('')
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['ab'] })

    // The empty stage, with nothing selected: the text is let go and nothing else changes.
    scene = null
    ui().clearSelection()
    const before = { doc: doc(), selection: ui().selection }
    selectAnswer()
    click(...EMPTY)
    expect(selectedText()).toBe('')
    expect(doc()).toBe(before.doc)
    expect(ui().selection).toBe(before.selection)

    // A marquee.
    selectAnswer()
    pressAndDrag(600, 600, 800, 800, MOD)
    expect(ui().gesture).toBe('marquee')
    expect(selectedText()).toBe('')
    fire('pointerup', 800, 800)

    // The middle button, with which the camera pans; and the Hand tool.
    selectAnswer()
    fire('pointerdown', ...EMPTY, { button: 1, buttons: 4 })
    expect(selectedText()).toBe('')
    fire('pointerup', ...EMPTY, { button: 1 })
    useUI.setState({ tool: 'hand' })
    selectAnswer()
    fire('pointerdown', ...EMPTY)
    expect(selectedText()).toBe('')
    fire('pointerup', ...EMPTY)
  })

  it('stays at a press anywhere else on the page', () => {
    selectAnswer()
    const button = document.createElement('button')
    document.body.append(button)
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, buttons: 1, isPrimary: true, pointerId: 1 }))
    button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, button: 0, isPrimary: true, pointerId: 1 }))
    button.remove()
    expect(selectedText()).toBe(answer.textContent)
  })

  it('leaves a field alone: its value and what is selected in it are its own (case f)', () => {
    // The chat's message box, with its text selected.
    const box = document.createElement('textarea')
    document.body.append(box)
    box.value = 'hello world'
    box.focus()
    box.setSelectionRange(0, 11)
    click(...EMPTY)
    expect([box.value, box.selectionStart, box.selectionEnd]).toEqual(['hello world', 0, 11])
    box.remove()

    // A label being edited on the stage itself: a press inside it leaves what is selected in it.
    const label = document.createElement('div')
    label.setAttribute('contenteditable', 'true')
    label.textContent = 'Coding agent'
    stage.append(label)
    const range = document.createRange()
    range.selectNodeContents(label)
    const selection = window.getSelection() as Selection
    selection.removeAllRanges()
    selection.addRange(range)
    label.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, buttons: 1, isPrimary: true, pointerId: 1 }))
    expect(selectedText()).toBe('Coding agent')
    label.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, button: 0, isPrimary: true, pointerId: 1 }))
    label.remove()
  })

  it('stays while the AI factory is presenting and while a dialog is open (case h)', () => {
    selectAnswer()
    useUI.setState({ presenting: true })
    click(...EMPTY)
    expect(selectedText()).toBe(answer.textContent)
    useUI.setState({ presenting: false, dialog: 'export' })
    click(...EMPTY)
    expect(selectedText()).toBe(answer.textContent)
  })
})

describe('Option-drag in the 3D view', () => {
  beforeEach(() => useUI.setState({ viewMode: '3d' }))

  it('on a shape belongs to the camera: nothing moves, nothing is copied, the camera is left on', () => {
    const setInputEnabled = watchCamera()
    scene = onShape('a')
    fire('pointerdown', 0, 0, { altKey: true })
    fire('pointermove', 40, 40, { altKey: true })
    fire('pointermove', 80, 80, { altKey: true })
    expect(ui().gesture).toBeNull()
    fire('pointerup', 80, 80, { altKey: true })
    expect(pos('a')).toEqual({ x: 0, z: 0 })
    expect(shapeCount()).toBe(3)
    expect(selected()).toEqual([])
    expect(setInputEnabled).not.toHaveBeenCalled()
    // The press is the shape's all the same: nothing behind it (a name tab, empty space) gets it.
    expect(handed[0].stopPropagation).toHaveBeenCalled()
  })

  it('a click with Option held still selects the shape', () => {
    scene = onShape('up')
    click(0, 300, { altKey: true })
    expect(selected()).toEqual(['up'])
    expect(ui().activeLayerId).toBe('upper')
  })

  it('on a connector belongs to the camera too, and a click selects it', () => {
    const setInputEnabled = watchCamera()
    scene = onConnector('ab')
    fire('pointerdown', 150, 0, { altKey: true })
    fire('pointermove', 190, 60, { altKey: true })
    fire('pointerup', 190, 60, { altKey: true })
    expect(ui().selection.edgeIds).toEqual([])
    expect(setInputEnabled).not.toHaveBeenCalled()
    click(150, 0, { altKey: true })
    expect(ui().selection.edgeIds).toEqual(['ab'])
  })

  it('Option pressed after the drag has begun duplicates the shape', () => {
    scene = onShape('a')
    pressAndDrag(0, 0, 0, 200)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', altKey: true, bubbles: true }))
    expect(shapeCount()).toBe(4)
    fire('pointerup', 0, 200, { altKey: true })
    expect(pos('a')).toEqual({ x: 0, z: 0 })
    expect(pos(selected()[0])).toEqual({ x: 0, z: 200 })
  })

  it('in the flat view Option-drag on a shape duplicates it, as ever', () => {
    useUI.setState({ viewMode: '2d' })
    scene = onShape('a')
    fire('pointerdown', 0, 0, { altKey: true })
    fire('pointermove', 0, 100, { altKey: true })
    fire('pointermove', 0, 200, { altKey: true })
    fire('pointerup', 0, 200, { altKey: true })
    expect(shapeCount()).toBe(4)
    expect(pos('a')).toEqual({ x: 0, z: 0 })
  })
})

describe('a pull on the line of a connector', () => {
  // 'ab' runs from the east side of 'a' (x = 80) to the west side of 'b' (x = 220), along z = 0.
  it('a press on the line beyond its ends is handed to the pull, whether the connector was selected or not', () => {
    scene = onConnector('ab')
    fire('pointerdown', 150, 1)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['ab'] })
    expect(startLinePull).toHaveBeenCalledTimes(1)
    expect(vi.mocked(startLinePull).mock.calls[0][1]).toBe('ab')
    expect(startEndDrag).not.toHaveBeenCalled()
    fire('pointerup', 150, 1)
    fire('pointerdown', 150, 1)
    expect(startLinePull).toHaveBeenCalledTimes(2)
    fire('pointerup', 150, 1)
  })

  it('the pull owns that press: this module starts no gesture of its own on it, and a press that does not travel is a click', () => {
    vi.mocked(startLinePull).mockReturnValue(true)
    const setInputEnabled = watchCamera()
    const clicks: StageClick[] = []
    const off = onStageClick((click) => clicks.push(click))
    scene = onConnector('ab')
    fire('pointerdown', 150, 1)
    fire('pointermove', 150, 60)
    fire('pointerup', 150, 60)
    expect(setInputEnabled).not.toHaveBeenCalled()
    expect(ui().gesture).toBeNull()
    expect(clicks).toEqual([])
    off()
  })

  it('where the pull does not take the press, the press selects and holds as it always did', () => {
    const setInputEnabled = watchCamera()
    const before = doc()
    scene = onConnector('ab')
    fire('pointerdown', 150, 1)
    expect(setInputEnabled).toHaveBeenLastCalledWith(false)
    fire('pointermove', 150, 60)
    fire('pointerup', 150, 60)
    expect(setInputEnabled).toHaveBeenLastCalledWith(true)
    expect(ui().selection.edgeIds).toEqual(['ab'])
    expect(doc()).toBe(before)
  })

  it('with Shift, with Option, and on the last pixels of a connector it is not a pull', () => {
    scene = onConnector('ab')
    fire('pointerdown', 150, 1, { shiftKey: true })
    fire('pointerup', 150, 1, { shiftKey: true })
    fire('pointerdown', 150, 1, { altKey: true })
    fire('pointerup', 150, 1, { altKey: true })
    // Selected by now: its last pixels are its end's, whose handle takes the press itself.
    ui().select({ edgeIds: ['ab'] })
    fire('pointerdown', 86, 1)
    fire('pointerup', 86, 1)
    expect(startLinePull).not.toHaveBeenCalled()
  })

  it('with a finger only a connector that is selected already is pulled: on one that is not, the drag is the camera’s', () => {
    const setInputEnabled = watchCamera()
    scene = onConnector('ab')
    fire('pointerdown', 150, 1, { pointerType: 'touch' })
    expect(startLinePull).not.toHaveBeenCalled()
    // The camera goes on listening: a finger that drags pans, as before.
    expect(setInputEnabled).not.toHaveBeenCalled()
    fire('pointerup', 150, 1, { pointerType: 'touch' })
    expect(ui().selection.edgeIds).toEqual(['ab'])
    fire('pointerdown', 150, 1, { pointerType: 'touch' })
    expect(startLinePull).toHaveBeenCalledTimes(1)
    fire('pointerup', 150, 1, { pointerType: 'touch' })
  })

  it("a press on the label's plate is never a pull: it selects and holds", () => {
    useDoc.getState().updateEdge('ab', { label: 'checks' })
    const before = doc()
    scene = onConnector('ab')
    // On the plate, 6 px off the line.
    fire('pointerdown', 158, 6)
    fire('pointermove', 158, 46)
    fire('pointerup', 158, 46)
    expect(startLinePull).not.toHaveBeenCalled()
    expect(ui().selection.edgeIds).toEqual(['ab'])
    expect(doc()).toBe(before)
    // Off the plate, on the line, it is a pull again.
    fire('pointerdown', 120, 1)
    expect(startLinePull).toHaveBeenCalledTimes(1)
    fire('pointerup', 120, 1)
  })

  it('the pointer says beforehand what a pull would do, and nothing on an end or on the label', () => {
    vi.mocked(pullAt).mockReturnValue({ kind: 'slide', axis: 'x', at: { x: 150, y: 0, z: 0 }, leg: 0, station: 70 })
    edgePointerEnter('ab')
    fire('pointermove', 150, 1)
    expect(useVisuals.getState().pullCursor).toBe('ns-resize')
    // On its last pixels the end is what a press takes.
    fire('pointermove', 86, 1)
    expect(useVisuals.getState().hotEnd).toEqual({ edgeId: 'ab', end: 'source' })
    expect(useVisuals.getState().pullCursor).toBeNull()
    // In the 3D view a leg that would slide says `move`.
    useUI.setState({ viewMode: '3d' })
    fire('pointermove', 150, 2)
    expect(useVisuals.getState().pullCursor).toBe('move')
    useUI.setState({ viewMode: '2d' })
    // Where nothing can be pulled the connector keeps the cursor it has.
    vi.mocked(pullAt).mockReturnValue({ kind: 'none', why: 'short', at: { x: 150, y: 0, z: 0 }, leg: 0, station: 70 })
    fire('pointermove', 150, 1)
    expect(useVisuals.getState().pullCursor).toBeNull()
    edgePointerLeave('ab')
    expect(useVisuals.getState().pullCursor).toBeNull()
  })

  it('while presenting no end lights up and the pointer says nothing of a pull; both come back when presenting ends, the pointer at rest', () => {
    vi.mocked(pullAt).mockReturnValue({ kind: 'slide', axis: 'x', at: { x: 150, y: 0, z: 0 }, leg: 0, station: 70 })
    edgePointerEnter('ab')
    fire('pointermove', 150, 1)
    expect(useVisuals.getState().pullCursor).toBe('ns-resize')
    // Presenting begins by a key, the pointer where it was: the cursor goes at once.
    useUI.setState({ presenting: true })
    expect(useVisuals.getState().pullCursor).toBeNull()
    fire('pointermove', 150, 2)
    expect(useVisuals.getState().pullCursor).toBeNull()
    // On the connector's last pixels no end lights up.
    fire('pointermove', 86, 1)
    expect(useVisuals.getState().hotEnd).toBeNull()
    // Presenting ends: the end under the pointer is lit again without a move.
    useUI.setState({ presenting: false })
    expect(useVisuals.getState().hotEnd).toEqual({ edgeId: 'ab', end: 'source' })
    fire('pointermove', 150, 1)
    expect(useVisuals.getState().pullCursor).toBe('ns-resize')
    edgePointerLeave('ab')
  })
})

describe('a shape dragged alone beside a bent connector', () => {
  it('gives back the bend points that would make the line loop, says so once, and is one undo step', () => {
    // 'ab' leaves 'a' at x = 80 and reaches 'b' at x = 220: a leg slid 40 units down is stored as two corners.
    useDoc.getState().apply((d) => {
      d.edges.ab.waypoints = [{ x: 108, z: 40 }, { x: 192, z: 40 }]
    })
    const before = doc()
    const steps = useDoc.getState().past.length
    scene = onShape('a')
    pressAndDrag(0, 0, 60, 0)
    fire('pointerup', 60, 0)
    expect(pos('a')).toEqual({ x: 60, z: 0 })
    const left = doc().edges.ab.waypoints ?? []
    expect(left.length).toBeLessThan(2)
    expect(ui().toasts.map((t) => t.message)).toEqual([`${2 - left.length} bend point${left.length === 0 ? 's' : ''} by the moved shape ${left.length === 0 ? 'were' : 'was'} given back: the line would have looped.`])
    expect(useDoc.getState().past.length).toBe(steps + 1)
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
  })

  it('leaves the bend points where the line does not loop', () => {
    useDoc.getState().apply((d) => {
      d.edges.ab.waypoints = [{ x: 108, z: 40 }, { x: 192, z: 40 }]
    })
    scene = onShape('a')
    pressAndDrag(0, 0, 0, 20)
    fire('pointerup', 0, 20)
    expect(doc().edges.ab.waypoints).toEqual([{ x: 108, z: 40 }, { x: 192, z: 40 }])
    expect(ui().toasts).toEqual([])
  })
})

describe('the ends of a connector', () => {
  // 'ab' runs from the east side of 'a' (x = 80) to the west side of 'b' (x = 220), along z = 0.
  it('a press on the last few pixels of an unselected connector selects it and takes hold of that end', () => {
    scene = onConnector('ab')
    fire('pointerdown', 86, 1)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['ab'] })
    expect(startEndDrag).toHaveBeenCalledTimes(1)
    expect(vi.mocked(startEndDrag).mock.calls[0].slice(1)).toEqual(['ab', 'source'])
    fire('pointerup', 86, 1)

    ui().clearSelection()
    fire('pointerdown', 214, -2)
    expect(vi.mocked(startEndDrag).mock.calls[1].slice(1)).toEqual(['ab', 'target'])
    fire('pointerup', 214, -2)
  })

  it('within reach of a connector the pointer is on the shape while it is over the shape, pixel by pixel', () => {
    // The scene reports the pointer on both all along: nothing is entered or left between these moves.
    nodePointerEnter('a')
    edgePointerEnter('ab')
    fire('pointermove', 74, 2)
    expect(ui().hoveredNodeId).toBe('a')
    expect(ui().hoveredEdgeId).toBeNull()
    expect(useVisuals.getState().hotEnd).toBeNull()
    // Off the shape, on the last pixels of the connector: now it is the connector, and its end is lit.
    fire('pointermove', 86, 1)
    expect(ui().hoveredEdgeId).toBe('ab')
    expect(ui().hoveredNodeId).toBeNull()
    expect(useVisuals.getState().hotEnd).toEqual({ edgeId: 'ab', end: 'source' })
    fire('pointermove', 74, 2)
    expect(ui().hoveredNodeId).toBe('a')
    expect(useVisuals.getState().hotEnd).toBeNull()
    nodePointerLeave('a')
    edgePointerLeave('ab')
  })

  it('the end drag owns that press: this module starts no gesture of its own on it', () => {
    const setInputEnabled = watchCamera()
    scene = onConnector('ab')
    fire('pointerdown', 86, 1)
    fire('pointermove', 120, 60)
    fire('pointerup', 120, 60)
    expect(setInputEnabled).not.toHaveBeenCalled()
    expect(ui().gesture).toBeNull()
  })

  it('a press along the rest of it only selects it', () => {
    scene = onConnector('ab')
    click(150, 0)
    expect(ui().selection.edgeIds).toEqual(['ab'])
    expect(startEndDrag).not.toHaveBeenCalled()
  })

  it('the ends of a selected connector are left to its handles, and Shift builds a selection instead', () => {
    scene = onConnector('ab')
    select([], ['ab'])
    click(86, 1)
    expect(startEndDrag).not.toHaveBeenCalled()
    ui().clearSelection()
    select(['b'])
    click(86, 1, { shiftKey: true })
    expect(startEndDrag).not.toHaveBeenCalled()
    expect(ui().selection).toEqual({ nodeIds: ['b'], edgeIds: ['ab'] })
  })

  it('a press on the face of the shape it ends on is the shape\'s, however far the connector\'s pick area reaches', () => {
    // The scene reports the connector first (its pick area sticks out over the shape at a low zoom), then the shape.
    scene = (e) => {
      onConnector('ab')(e)
      onShape('a')(e)
    }
    pressAndDrag(74, 2, 154, 82)
    expect(startEndDrag).not.toHaveBeenCalled()
    expect(ui().gesture).toBe('move')
    fire('pointerup', 154, 82)
    expect(selected()).toEqual(['a'])
    expect(ui().selection.edgeIds).toEqual([])
    expect(pos('a')).toEqual({ x: 80, z: 80 })
    // The connector let the press through instead of keeping it.
    expect(handed[0].stopPropagation).not.toHaveBeenCalled()
  })

  it('falls back to a plain press when the end drag does not take it', () => {
    vi.mocked(startEndDrag).mockReturnValue(false)
    const setInputEnabled = watchCamera()
    scene = onConnector('ab')
    fire('pointerdown', 86, 1)
    expect(ui().selection.edgeIds).toEqual(['ab'])
    // The press is held, so the camera does not take it for the start of a pan.
    expect(setInputEnabled).toHaveBeenLastCalledWith(false)
    fire('pointerup', 86, 1)
    expect(setInputEnabled).toHaveBeenLastCalledWith(true)
  })

  it('lights the end the pointer is on while the connector is hovered, and only then', () => {
    edgePointerEnter('ab')
    fire('pointermove', 150, 0)
    expect(ui().hoveredEdgeId).toBe('ab')
    expect(useVisuals.getState().hotEnd).toBeNull()
    fire('pointermove', 217, 1)
    expect(useVisuals.getState().hotEnd).toEqual({ edgeId: 'ab', end: 'target' })
    // Selected, its ends carry handles of their own.
    select([], ['ab'])
    expect(useVisuals.getState().hotEnd).toBeNull()
    ui().clearSelection()
    fire('pointermove', 216, 1)
    expect(useVisuals.getState().hotEnd).toEqual({ edgeId: 'ab', end: 'target' })
    edgePointerLeave('ab')
    expect(useVisuals.getState().hotEnd).toBeNull()
  })
})

describe('a locked shape', () => {
  it('opens its options on a double-click, as Enter does: locked means it stays where it is', () => {
    useDoc.getState().updateNode('a', { locked: true })
    scene = onShape('a')
    doubleClick(0, 0)
    expect(ui().dialog).toBe(OPTIONS)
    expect(ui().editing).toBeNull()
    ui().openDialog(null)
    pressAndDrag(0, 0, 80, 80)
    fire('pointerup', 80, 80)
    expect(pos('a')).toEqual({ x: 0, z: 0 })
  })
})

describe('a zone that is the selection', () => {
  const ZONE: NodeSpec = { id: 'zone', kind: 'zone', x: 100, z: 900, size: { width: 400, depth: 300 } }
  const INSIDE: NodeSpec = { id: 'in', x: 180, z: 960, size: { width: 80, depth: 40 } }

  beforeEach(() => load([...SHAPES, ZONE, INSIDE]))

  it('is moved, with what is in it, by a drag anywhere on its inside', () => {
    select(['zone'])
    // The inside of a zone is not a pick target: the scene reports nothing there.
    pressAndDrag(60, 860, 160, 920)
    expect(ui().gesture).toBe('move')
    fire('pointerup', 160, 920)
    expect(pos('zone')).toEqual({ x: 200, z: 960 })
    expect(pos('in')).toEqual({ x: 280, z: 1020 })
    expect(selected()).toEqual(['zone'])
  })

  it('a click on its inside is a click on the space there: it clears the selection', () => {
    select(['zone'])
    click(60, 860)
    expect(selected()).toEqual([])
    expect(pos('zone')).toEqual({ x: 100, z: 900 })
  })

  it('a Shift-click on its inside leaves the selection as it is, like a Shift-click on empty space', () => {
    select(['zone'])
    click(60, 860, { shiftKey: true })
    expect(selected()).toEqual(['zone'])
    // A Shift-drag there still moves it.
    fire('pointerdown', 60, 860, { shiftKey: true })
    fire('pointermove', 110, 890, { shiftKey: true })
    fire('pointermove', 160, 920, { shiftKey: true })
    expect(ui().gesture).toBe('move')
    fire('pointerup', 160, 920, { shiftKey: true })
    expect(pos('zone')).not.toEqual({ x: 100, z: 900 })
    expect(selected()).toEqual(['zone'])
  })

  it('unselected, a drag on its inside with the box’s key held draws a marquee', () => {
    pressAndDrag(60, 860, 160, 920, MOD)
    expect(ui().gesture).toBe('marquee')
    fire('pointerup', 160, 920)
    expect(pos('zone')).toEqual({ x: 100, z: 900 })
  })

  it('selected along with something else, a drag on its inside with the box’s key held draws a marquee too', () => {
    select(['zone', 'a'])
    pressAndDrag(60, 860, 160, 920, MOD)
    expect(ui().gesture).toBe('marquee')
    fire('pointerup', 160, 920)
  })
})

describe('fingers', () => {
  const finger = (id: number): PointerEventInit => ({ pointerType: 'touch', pointerId: id })

  it('a finger on a shape leaves the camera listening until it starts to drag', () => {
    const setInputEnabled = watchCamera()
    scene = onShape('a')
    fire('pointerdown', 0, 0, finger(1))
    expect(selected()).toEqual(['a'])
    fire('pointermove', 3, 2, finger(1))
    expect(setInputEnabled).not.toHaveBeenCalled()
    fire('pointermove', 40, 40, finger(1))
    expect(ui().gesture).toBe('move')
    expect(setInputEnabled).toHaveBeenLastCalledWith(false)
    fire('pointerup', 40, 40, finger(1))
    expect(setInputEnabled).toHaveBeenLastCalledWith(true)
    expect(pos('a')).toEqual({ x: 40, z: 40 })
  })

  it('a second finger before that makes it a pinch: the camera was never switched off and nothing moves', () => {
    const setInputEnabled = watchCamera()
    scene = onShape('a')
    fire('pointerdown', 0, 0, finger(1))
    scene = onShape('b')
    fire('pointerdown', 300, 0, { ...finger(2), isPrimary: false })
    fire('pointermove', -40, 0, finger(1))
    fire('pointermove', 340, 0, { ...finger(2), isPrimary: false })
    fire('pointerup', -40, 0, finger(1))
    fire('pointerup', 340, 0, { ...finger(2), isPrimary: false })
    expect(setInputEnabled).not.toHaveBeenCalled()
    expect(ui().gesture).toBeNull()
    expect(pos('a')).toEqual({ x: 0, z: 0 })
    expect(pos('b')).toEqual({ x: 300, z: 0 })
  })

  it('with the Connect tool a second finger makes it a pinch too: the camera was never switched off, nothing is connected', () => {
    useUI.setState({ tool: 'connect' })
    const setInputEnabled = watchCamera()
    scene = onShape('a')
    fire('pointerdown', 0, 0, finger(1))
    expect(ui().gesture).toBe('connect')
    scene = onShape('b')
    fire('pointerdown', 300, 0, { ...finger(2), isPrimary: false })
    expect(ui().gesture).toBeNull()
    expect(useVisuals.getState().connection).toBeNull()
    fire('pointermove', -40, 0, finger(1))
    fire('pointermove', 340, 0, { ...finger(2), isPrimary: false })
    fire('pointerup', -40, 0, finger(1))
    fire('pointerup', 340, 0, { ...finger(2), isPrimary: false })
    expect(setInputEnabled).not.toHaveBeenCalled()
    expect(Object.keys(doc().edges)).toHaveLength(2)
    expect(ui().tool).toBe('connect')
  })

  it('with the Connect tool one finger dragged to another shape connects them, the camera kept out while it drags', () => {
    useUI.setState({ tool: 'connect' })
    const setInputEnabled = watchCamera()
    scene = onShape('a')
    fire('pointerdown', 0, 0, finger(1))
    expect(setInputEnabled).not.toHaveBeenCalled()
    fire('pointermove', 150, 5, finger(1))
    expect(setInputEnabled).toHaveBeenLastCalledWith(false)
    fire('pointermove', 300, 5, finger(1))
    fire('pointerup', 300, 5, finger(1))
    expect(setInputEnabled).toHaveBeenLastCalledWith(true)
    expect(Object.values(doc().edges).some((e) => e.source.nodeId === 'a' && e.target.nodeId === 'b' && e.id !== 'ab')).toBe(true)
  })

  it('a finger on a connector selects it and leaves the camera alone', () => {
    const setInputEnabled = watchCamera()
    scene = onConnector('ab')
    fire('pointerdown', 150, 0, finger(1))
    fire('pointerup', 150, 0, finger(1))
    expect(ui().selection.edgeIds).toEqual(['ab'])
    expect(setInputEnabled).not.toHaveBeenCalled()
  })

  it('a second finger after one on a connector makes it a pinch: the connector is not left selected', () => {
    const setInputEnabled = watchCamera()
    select(['up'])
    scene = onConnector('ab')
    fire('pointerdown', 150, 0, finger(1))
    expect(ui().selection.edgeIds).toEqual(['ab'])
    scene = onShape('b')
    fire('pointerdown', 300, 0, { ...finger(2), isPrimary: false })
    // What was selected before the first finger landed is selected again.
    expect(ui().selection).toEqual({ nodeIds: ['up'], edgeIds: [] })
    fire('pointerup', 150, 0, finger(1))
    fire('pointerup', 300, 0, { ...finger(2), isPrimary: false })
    expect(ui().selection).toEqual({ nodeIds: ['up'], edgeIds: [] })
    expect(setInputEnabled).not.toHaveBeenCalled()
  })

  it('a mouse on a shape has the camera switched off from the press on', () => {
    const setInputEnabled = watchCamera()
    scene = onShape('a')
    fire('pointerdown', 0, 0)
    expect(setInputEnabled).toHaveBeenLastCalledWith(false)
    fire('pointerup', 0, 0)
    expect(setInputEnabled).toHaveBeenLastCalledWith(true)
  })
})

describe('with the Connect tool, the key held at the press of a shape', () => {
  const escape = (): void => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  }
  const steps = () => useDoc.getState().past.length

  beforeEach(() => ui().setTool('connect'))

  it('starts a loop and draws no connection, and stays a loop when the key is let go; pressed later it starts none', () => {
    scene = onShape('a')
    fire('pointerdown', 0, 0, MOD)
    expect(ui().gesture).toBe('homeLoop')
    expect(useVisuals.getState().connection).toBeNull()
    fire('pointermove', 150, -200)
    expect(ui().gesture).toBe('homeLoop')
    escape()
    fire('pointerup', 150, -200)
    expect(ui().gesture).toBeNull()

    // A plain press is a connector's, and stays one when the key comes down in mid drag.
    fire('pointerdown', 0, 0)
    fire('pointermove', 150, -200, MOD)
    expect(ui().gesture).toBe('connect')
    expect(useVisuals.getState().homeLoopDraft).toBeNull()
    escape()
    fire('pointerup', 150, -200, MOD)
    expect(homeLoopsOf(doc())).toEqual([])
    expect(Object.keys(doc().edges)).toHaveLength(2)
  })

  it('a drag to another shape makes one loop in one step, picks it and hands back the Select tool', () => {
    const before = steps()
    scene = onShape('a')
    fire('pointerdown', 0, 0, MOD)
    fire('pointermove', 150, 0, MOD)
    fire('pointermove', 300, 0, MOD)
    expect(useVisuals.getState().homeLoopDraft?.over).toEqual({ endId: 'b', why: null })
    fire('pointerup', 300, 0, MOD)
    const made = homeLoopsOf(doc())
    expect(made).toHaveLength(1)
    expect(made[0]).toMatchObject({ home: 'a', end: 'b' })
    expect(ui().pickedHomeLoopId).toBe(made[0].id)
    expect(ui().tool).toBe('select')
    expect(steps()).toBe(before + 1)
    expect(Object.keys(doc().edges)).toHaveLength(2)
    expect(shapeCount()).toBe(3)
  })

  it.each([
    ['let go on empty space', [150, -200]],
    ['let go back on its own shape', [10, 5]],
  ] as const)('%s it makes nothing and lays no step, and the tool stays in hand', (_where, [x, y]) => {
    const before = { doc: doc(), steps: steps() }
    scene = onShape('a')
    fire('pointerdown', 0, 0, MOD)
    fire('pointermove', 150, -200, MOD)
    fire('pointermove', x, y, MOD)
    fire('pointerup', x, y, MOD)
    expect({ doc: doc(), steps: steps() }).toEqual(before)
    expect(doc()).toBe(before.doc)
    expect(ui().toasts).toEqual([])
    expect(ui().tool).toBe('connect')
    expect(ui().gesture).toBeNull()
  })

  it('a press that does not travel makes nothing and waits for no second click', () => {
    const before = doc()
    scene = onShape('a')
    click(0, 0, MOD)
    expect(ui().gesture).toBeNull()
    expect(useVisuals.getState().connection).toBeNull()
    scene = onShape('b')
    fire('pointermove', 300, 0)
    expect(useVisuals.getState().connection).toBeNull()
    expect(doc()).toBe(before)
    expect(ui().tool).toBe('connect')
  })

  it('a click and then a click connect, with the key held at the second click too', () => {
    scene = onShape('a')
    click(0, 0)
    expect(useVisuals.getState().connection?.sourceId).toBe('a')
    scene = onShape('b')
    click(300, 0, MOD)
    expect(Object.values(doc().edges).filter((edge) => edge.source.nodeId === 'a' && edge.target.nodeId === 'b')).toHaveLength(2)
    expect(homeLoopsOf(doc())).toEqual([])
  })

  it('in the 3D view Option orbits first: the press starts no loop and no connector', () => {
    useUI.setState({ viewMode: '3d' })
    const setInputEnabled = watchCamera()
    scene = onShape('a')
    fire('pointerdown', 0, 0, { ...MOD, altKey: true })
    fire('pointermove', 300, 0, { ...MOD, altKey: true })
    expect(ui().gesture).toBeNull()
    expect(useVisuals.getState().homeLoopDraft).toBeNull()
    fire('pointerup', 300, 0, { ...MOD, altKey: true })
    expect(homeLoopsOf(doc())).toEqual([])
    expect(Object.keys(doc().edges)).toHaveLength(2)
    expect(setInputEnabled).not.toHaveBeenCalled()
  })

  it('a second finger makes it a pinch: the camera was never switched off and nothing is made', () => {
    const finger = (id: number): PointerEventInit => ({ ...MOD, pointerType: 'touch', pointerId: id })
    const setInputEnabled = watchCamera()
    scene = onShape('a')
    fire('pointerdown', 0, 0, finger(1))
    expect(ui().gesture).toBe('homeLoop')
    scene = onShape('b')
    fire('pointerdown', 300, 0, { ...finger(2), isPrimary: false })
    expect(ui().gesture).toBeNull()
    expect(useVisuals.getState().homeLoopDraft).toBeNull()
    fire('pointermove', -40, 0, finger(1))
    fire('pointerup', -40, 0, finger(1))
    fire('pointerup', 340, 0, { ...finger(2), isPrimary: false })
    expect(setInputEnabled).not.toHaveBeenCalled()
    expect(homeLoopsOf(doc())).toEqual([])
    expect(ui().tool).toBe('connect')
  })
})

describe('what "show only" has taken off the stage', () => {
  beforeEach(() => ui().showOnly(['b']))

  it('takes no press and no double-click: they go on to what is behind', () => {
    scene = onShape('a')
    click(0, 0)
    expect(selected()).toEqual([])
    expect(handed[0].stopPropagation).not.toHaveBeenCalled()
    // A double-click there is one on empty space: it drops a box, and the shape out of sight is not opened.
    doubleClick(0, 0)
    expect(ui().editing?.id).not.toBe('a')
    expect(shapeCount()).toBe(4)
  })

  it('is not hovered and shows no connection dots, whatever the scene still reports', () => {
    nodePointerEnter('a')
    edgePointerEnter('ab')
    expect(ui().hoveredNodeId).toBeNull()
    expect(ui().hoveredEdgeId).toBeNull()
    expect(useVisuals.getState().dotHostId).toBeNull()
    // Shown again, the shape under the pointer is hovered without the pointer having to move.
    ui().showOnly(null)
    expect(ui().hoveredNodeId ?? ui().hoveredEdgeId).not.toBeNull()
    nodePointerLeave('a')
    edgePointerLeave('ab')
  })

  it('a connector with an end that is not shown cannot be pressed', () => {
    scene = onConnector('ab')
    click(150, 0)
    expect(ui().selection.edgeIds).toEqual([])
  })
})

describe('double-clicking a connector', () => {
  /** The pointer is over the connector for the presses and for the double click itself. */
  const onLine = (e: Event) => (e.type === 'pointerdown' ? edgePointerDown(three(e as PointerEvent), 'ab') : edgeDoubleClick(three(e as MouseEvent), 'ab'))

  it('opens its options, about that connector, and no label for typing: a connector follows a shape’s rule', () => {
    scene = onLine
    doubleClick(150, 0)
    expect(ui().dialog).toBe(OPTIONS)
    expect(ui().selection).toMatchObject({ nodeIds: [], edgeIds: ['ab'] })
    expect(ui().editing).toBeNull()
  })

  it('opens nothing where "Options…" cannot run: what greys the command greys the double click', () => {
    unregisterCommands([EDIT_OPTIONS])
    try {
      scene = onLine
      doubleClick(150, 0)
      expect(ui().dialog).toBeNull()
      expect(ui().editing).toBeNull()
    } finally {
      registerCommands(splitDefs(shapeOptionsCommands()))
    }
  })
})

/*
 * The simple UI (UI-v2): where a drawing is made, in Build and on a plain diagram, a double press on the one
 * pressed thing opens what Enter opens there, its name in place, by the command "Rename"; where a run is read,
 * and in the classic UI, its options as before. "Rename" is a stand-in here that tells it ran: the app's own is
 * held where it is registered (src/commands/defs/editing.test.ts). Each case ends with the classic UI in use.
 */
describe('a double press in the simple UI', () => {
  const renamed = vi.fn()
  const onLine = (e: Event) => (e.type === 'pointerdown' ? edgePointerDown(three(e as PointerEvent), 'ab') : edgeDoubleClick(three(e as MouseEvent), 'ab'))
  let place = { appMode: ui().appMode, factoryView: ui().factoryView }
  /** What a double press there opened: whether "Rename" ran, the dialog, the name that a text opens itself, and what is selected. */
  function doubled(on: (e: Event) => void, x: number, y: number, init: MouseEventInit = {}) {
    renamed.mockClear()
    ui().openDialog(null)
    ui().setEditing(null)
    select([])
    scene = on
    doubleClick(x, y, init)
    return { renamed: renamed.mock.calls.length, dialog: ui().dialog, words: ui().editing, selection: ui().selection }
  }
  const name = (selection: { nodeIds?: ID[]; edgeIds?: ID[] }) => ({ renamed: 1, dialog: null, words: null, selection: { nodeIds: [], edgeIds: [], ...selection } })
  const options = (selection: { nodeIds?: ID[]; edgeIds?: ID[] }) => ({ ...name(selection), renamed: 0, dialog: OPTIONS })

  beforeAll(() => registerCommands(splitDefs([{ id: RENAME, title: 'Rename', group: 'Edit', run: renamed }])))
  afterAll(() => unregisterCommands([RENAME]))
  beforeEach(() => {
    place = { appMode: ui().appMode, factoryView: ui().factoryView }
    fileAsked.mockClear()
    startShell('lean')
  })
  afterEach(() => {
    startShell(null)
    useUI.setState(place)
  })

  it('a double press on a shape opens its options in the simple UI too; on a connector it opens what Enter opens: its label in the simple UI in Build and on a plain diagram, its options elsewhere; a text its words, a file shape its file, a zone off its title a box, with Cmd the diagram inside (guards)', async () => {
    for (const drawnIn of [{ appMode: 'factory', factoryView: 'build' }, { appMode: 'basic' }] as const) {
      useUI.setState(drawnIn)
      expect(doubled(onShape('a'), 0, 0), `a shape, ${JSON.stringify(drawnIn)}`).toEqual(options({ nodeIds: ['a'] }))
      expect(doubled(onLine, 150, 0), `a connector, ${JSON.stringify(drawnIn)}`).toEqual(name({ edgeIds: ['ab'] }))
    }
    useUI.setState({ appMode: 'factory', factoryView: 'observe' })
    expect(doubled(onShape('a'), 0, 0), 'a shape where a run is read').toEqual(options({ nodeIds: ['a'] }))
    expect(doubled(onLine, 150, 0), 'a connector where a run is read').toEqual(options({ edgeIds: ['ab'] }))
    startShell(null)
    useUI.setState({ appMode: 'factory', factoryView: 'build' })
    expect(doubled(onShape('a'), 0, 0), 'a shape in the classic UI').toEqual(options({ nodeIds: ['a'] }))
    expect(doubled(onLine, 150, 0), 'a connector in the classic UI').toEqual(options({ edgeIds: ['ab'] }))

    // The guards, where the name leads: what a double press did before it for these, it does.
    startShell('lean')
    expect(doubled(onShape('a'), 0, 0, MOD), 'with Cmd').toMatchObject({ renamed: 0, dialog: null, words: null })
    expect(openDiagramOf).toHaveBeenCalledWith('a', { fromStart: true })
    load([...SHAPES, { id: 'zone', kind: 'zone', x: 0, z: 800, size: { width: 400, depth: 300 } }])
    const shapes = shapeCount()
    expect(doubled(onShape('zone'), 60, 860), 'a zone off its title').toMatchObject({ renamed: 0, dialog: null })
    expect(shapeCount()).toBe(shapes + 1)
    useDoc.getState().updateNode('a', { kind: 'text' })
    expect(doubled(onShape('a'), 0, 0), 'a text').toMatchObject({ renamed: 0, dialog: null, words: { type: 'node', id: 'a' } })
    useDoc.getState().apply((draft) => {
      draft.files = { spec: { name: 'spec.pdf', type: 'application/pdf', bytes: 3, hash: 'a'.repeat(64) } }
      draft.nodes.b.kind = 'image'
      draft.nodes.b.file = 'spec'
    })
    expect(doubled(onShape('b'), 300, 0), 'a file shape').toMatchObject({ renamed: 0, dialog: null, words: null })
    await vi.waitFor(() => expect(fileAsked).toHaveBeenCalledWith('b'))
  })
})

describe('double-clicking a shape', () => {
  it('opens its options, about that shape, and no text for typing', () => {
    scene = onShape('a')
    doubleClick(0, 0)
    expect(ui().dialog).toBe(OPTIONS)
    expect(selected()).toEqual(['a'])
    expect(ui().editing).toBeNull()
    expect(openDiagramOf).not.toHaveBeenCalled()
  })

  it.each([
    ['a text', { kind: 'text' }],
    ['a note of a pack', { kind: 'note', concept: 'pack-note' }],
  ] as const)('on %s opens its words in place, as it always did: its words are all it is', (_, patch) => {
    useDoc.getState().updateNode('a', patch)
    scene = onShape('a')
    doubleClick(0, 0)
    expect(ui().editing).toEqual({ type: 'node', id: 'a' })
    expect(ui().dialog).toBeNull()
  })

  it('on a sticky note opens the note as Markdown, about that note, and no text for typing', () => {
    useDoc.getState().updateNode('a', { kind: 'note' })
    scene = onShape('a')
    doubleClick(0, 0)
    expect(ui().dialog).toBe(NOTE_DOC)
    expect(selected()).toEqual(['a'])
    expect(ui().editing).toBeNull()
  })

  it('opens nothing where "Options…" cannot run: what greys the command greys the double click', () => {
    unregisterCommands([EDIT_OPTIONS])
    try {
      scene = onShape('a')
      doubleClick(0, 0)
      expect(ui().dialog).toBeNull()
      expect(ui().editing).toBeNull()
    } finally {
      registerCommands(splitDefs(shapeOptionsCommands()))
    }
  })

  it('with Cmd / Ctrl held explodes it into its own diagram instead', () => {
    scene = onShape('a')
    doubleClick(0, 0, MOD)
    expect(openDiagramOf).toHaveBeenCalledTimes(1)
    expect(openDiagramOf).toHaveBeenCalledWith('a', { fromStart: true })
    expect(ui().editing).toBeNull()
    expect(selected()).toEqual(['a'])
    // The two presses were clicks: nothing moved and nothing was added.
    expect(pos('a')).toEqual({ x: 0, z: 0 })
    expect(useDoc.getState().past).toHaveLength(0)
  })

  it('explodes a zone wherever it is double-clicked, where a plain double-click inside it adds a box', () => {
    load([...SHAPES, { id: 'zone', kind: 'zone', x: 0, z: 800, size: { width: 400, depth: 300 } }])
    scene = onShape('zone')
    doubleClick(60, 860)
    expect(shapeCount()).toBe(5)
    expect(openDiagramOf).not.toHaveBeenCalled()
    ui().setEditing(null)
    doubleClick(60, 860, MOD)
    expect(openDiagramOf).toHaveBeenCalledWith('zone', { fromStart: true })
    expect(shapeCount()).toBe(5)
    expect(ui().editing).toBeNull()
  })

  it('on the plate of its name opens the options of a zone too, wherever the plate stands, where the inside of the zone takes a box', () => {
    load([...SHAPES, { id: 'zone', kind: 'zone', x: 0, z: 800, size: { width: 400, depth: 300 } }])
    scene = (e) => {
      const event = { nativeEvent: e, stopPropagation: vi.fn() }
      if (e.type === 'pointerdown') nodePointerDown(event as unknown as ThreeEvent<PointerEvent>, 'zone')
      if (e.type === 'dblclick') nodeDoubleClick(event as unknown as ThreeEvent<MouseEvent>, 'zone', true)
    }
    doubleClick(60, 860)
    expect(ui().dialog).toBe(OPTIONS)
    expect(selected()).toEqual(['zone'])
    expect(shapeCount()).toBe(4)
  })

  it('does not explode while its text is being typed, or with another tool', () => {
    scene = onShape('a')
    ui().setEditing({ type: 'node', id: 'b' })
    doubleClick(0, 0, MOD)
    ui().setEditing(null)
    ui().setTool('connect')
    doubleClick(0, 0, MOD)
    expect(openDiagramOf).not.toHaveBeenCalled()
  })
})

describe('content on an inert layer', () => {
  it('a shape on a layer that is out of focus is not there for a press: it goes on to what is behind', () => {
    ui().setFocusLayers(['base'])
    select(['a'])
    scene = onShape('up')
    click(0, 300)
    expect(handed).toHaveLength(1)
    expect(handed[0].stopPropagation).not.toHaveBeenCalled()
    // Nothing is behind it here, so it was a click on empty space: 'up' is not selected and the selection is cleared.
    expect(selected()).toEqual([])
    expect(ui().activeLayerId).toBe('base')
  })

  it('…while a shape on a layer in focus takes the press', () => {
    ui().setFocusLayers(['base', 'upper'])
    scene = onShape('up')
    click(0, 300)
    expect(handed[0].stopPropagation).toHaveBeenCalled()
    expect(selected()).toEqual(['up'])
    expect(ui().activeLayerId).toBe('upper')
  })

  it('a shape on a layer the camera has dived through cannot be pressed, dragged or double-clicked', () => {
    ui().setGhostLayers(['upper'])
    scene = onShape('up')
    pressAndDrag(0, 300, 120, 380)
    fire('pointerup', 120, 380)
    expect(pos('up')).toEqual({ x: 0, z: 300 })
    expect(selected()).toEqual([])
    doubleClick(0, 300, MOD)
    expect(openDiagramOf).not.toHaveBeenCalled()
    expect(ui().editing?.id).not.toBe('up')
    expect(handed.every((e) => !e.stopPropagation.mock.calls.length)).toBe(true)
  })

  it('a connector with an end on an inert layer cannot be pressed', () => {
    scene = onConnector('riser')
    click(0, 150)
    expect(ui().selection.edgeIds).toEqual(['riser'])
    ui().clearSelection()
    ui().setFocusLayers(['base'])
    click(0, 150)
    expect(ui().selection.edgeIds).toEqual([])
    scene = onConnector('ab')
    click(150, 0)
    expect(ui().selection.edgeIds).toEqual(['ab'])
  })

  it('stops being hovered the moment its layer goes out of focus or turns to a ghost, and comes back', () => {
    nodePointerEnter('up')
    expect(ui().hoveredNodeId).toBe('up')
    ui().setFocusLayers(['base'])
    expect(ui().hoveredNodeId).toBeNull()
    ui().setFocusLayers([])
    expect(ui().hoveredNodeId).toBe('up')
    ui().setGhostLayers(['upper'])
    expect(ui().hoveredNodeId).toBeNull()
    expect(useVisuals.getState().dotHostId).toBeNull()
    ui().setGhostLayers([])
    expect(ui().hoveredNodeId).toBe('up')
    nodePointerLeave('up')
  })
})

describe('a press that something else claims', () => {
  it('unclaimed, a click on empty space clears the selection and a drag with the box’s key held draws a marquee', () => {
    select(['a'])
    click(...EMPTY)
    expect(selected()).toEqual([])
    pressAndDrag(-100, -60, 20, 60, MOD)
    expect(ui().gesture).toBe('marquee')
    expect(selected()).toEqual(['a'])
    fire('pointerup', 20, 60)
  })

  it('claimed in the scene: no marquee, and the selection is left alone', () => {
    select(['b'])
    scene = onClaimant
    pressAndDrag(-100, -60, 20, 60)
    expect(ui().gesture).toBeNull()
    expect(useVisuals.getState().marquee).toBeNull()
    fire('pointerup', 20, 60)
    expect(selected()).toEqual(['b'])
    click(...EMPTY)
    expect(selected()).toEqual(['b'])
  })

  it('claimed only after the stage has heard of it: what began on that press is called off', () => {
    select(['b'])
    // A listener further out than the stage element runs after the stage's own.
    document.addEventListener('pointerdown', onClaimant)
    try {
      pressAndDrag(-100, -60, 20, 60)
      expect(ui().gesture).toBeNull()
      expect(useVisuals.getState().marquee).toBeNull()
      fire('pointerup', 20, 60)
      expect(selected()).toEqual(['b'])
      click(...EMPTY)
      expect(selected()).toEqual(['b'])
    } finally {
      document.removeEventListener('pointerdown', onClaimant)
    }
  })

  it('a double-click on the claimant adds no box, whenever the claim arrives', () => {
    scene = onClaimant
    doubleClick(...EMPTY)
    expect(shapeCount()).toBe(3)
    scene = null
    document.addEventListener('pointerdown', onClaimant)
    try {
      doubleClick(...EMPTY)
      expect(shapeCount()).toBe(3)
    } finally {
      document.removeEventListener('pointerdown', onClaimant)
    }
    // Left alone, the same double-click is one on empty space.
    doubleClick(...EMPTY)
    expect(shapeCount()).toBe(4)
  })

  it('a claimant in front of a shape keeps the press from the shape', () => {
    scene = (e) => {
      onClaimant(e)
      onShape('a')(e)
    }
    pressAndDrag(0, 0, 80, 80)
    fire('pointerup', 80, 80)
    expect(selected()).toEqual([])
    expect(pos('a')).toEqual({ x: 0, z: 0 })
  })

  it('ends a click-then-click connection that was waiting for its second click', () => {
    ui().setTool('connect')
    scene = onShape('a')
    click(0, 0)
    expect(useVisuals.getState().connection?.sourceId).toBe('a')
    scene = onClaimant
    click(300, 0)
    expect(useVisuals.getState().connection).toBeNull()
    expect(Object.keys(doc().edges)).toHaveLength(2)
  })

  it('…also when the claim arrives after the second click has reached the shape it would connect to', () => {
    ui().setTool('connect')
    scene = onShape('a')
    click(0, 0)
    scene = onShape('b')
    document.addEventListener('pointerdown', onClaimant)
    try {
      click(300, 0)
    } finally {
      document.removeEventListener('pointerdown', onClaimant)
    }
    expect(useVisuals.getState().connection).toBeNull()
    expect(Object.keys(doc().edges)).toHaveLength(2)
    // Unclaimed, the same two clicks connect the shapes.
    scene = onShape('a')
    click(0, 0)
    scene = onShape('b')
    click(300, 0)
    expect(Object.keys(doc().edges)).toHaveLength(3)
  })
})

describe('a press on a piece of work of a run', () => {
  /** What the work does with a click: it is followed. */
  let followed = vi.fn()
  /** What `takePress` answered, press by press. */
  let took: boolean[] = []

  beforeEach(() => {
    followed = vi.fn()
    took = []
  })

  type Pressed = (e: ThreeEvent<PointerEvent>) => void

  /**
   * What lies under the pointer, nearest first, called the way react-three-fiber calls it: each hears of the
   * press unless one in front of it has stopped it. (A double-click is swallowed by the work's own object.)
   */
  function under(...objects: Pressed[]): (e: Event) => void {
    return (e) => {
      if (e.type !== 'pointerdown') return
      let stopped = false
      for (const object of objects) {
        if (stopped) return
        const stopPropagation = vi.fn(() => {
          stopped = true
        })
        handed.push({ stopPropagation })
        object({ nativeEvent: e, stopPropagation } as unknown as ThreeEvent<PointerEvent>)
      }
    }
  }

  const work: Pressed = (e) => {
    took.push(takePress(e, followed))
  }
  const shape =
    (id: ID): Pressed =>
    (e) =>
      nodePointerDown(e, id)
  const connector =
    (id: ID): Pressed =>
    (e) =>
      edgePointerDown(e, id)

  it('a click is the work\'s: it is told where, and nothing is selected or cleared', () => {
    select(['b'])
    scene = under(work)
    click(...EMPTY)
    expect(took).toEqual([true])
    expect(followed).toHaveBeenCalledTimes(1)
    expect(followed.mock.calls[0][0]).toMatchObject({ clientX: 700, clientY: 700, mods: { shift: false, alt: false } })
    expect(selected()).toEqual(['b'])
    expect(handed[0].stopPropagation).toHaveBeenCalled()
  })

  it('dragged, it does nothing at all: no marquee, no click, and the next press is an ordinary one', () => {
    select(['b'])
    scene = under(work)
    pressAndDrag(-100, -60, 20, 60)
    expect(ui().gesture).toBeNull()
    expect(useVisuals.getState().marquee).toBeNull()
    fire('pointerup', 20, 60)
    expect(followed).not.toHaveBeenCalled()
    expect(selected()).toEqual(['b'])
    scene = null
    pressAndDrag(-100, -60, 20, 60, MOD)
    expect(ui().gesture).toBe('marquee')
    fire('pointerup', 20, 60)
  })

  it('in front of a shape it keeps the press from the shape: nothing is selected, nothing moves', () => {
    scene = under(work, shape('b'))
    pressAndDrag(300, 0, 380, 80)
    expect(ui().gesture).toBeNull()
    fire('pointerup', 380, 80)
    expect(pos('b')).toEqual({ x: 300, z: 0 })
    expect(selected()).toEqual([])
    expect(followed).not.toHaveBeenCalled()
    click(300, 0)
    expect(followed).toHaveBeenCalledTimes(1)
    expect(selected()).toEqual([])
    expect(useDoc.getState().past).toHaveLength(0)
    // Without the work in the way the same drag moves the shape.
    scene = under(shape('b'))
    pressAndDrag(300, 0, 380, 80)
    fire('pointerup', 380, 80)
    expect(pos('b')).toEqual({ x: 380, z: 80 })
  })

  it('in front of a connector it keeps the press from the connector and from its ends', () => {
    scene = under(work, connector('ab'))
    click(150, 0)
    fire('pointerdown', 216, 0)
    fire('pointermove', 240, 60)
    fire('pointerup', 240, 60)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(startEndDrag).not.toHaveBeenCalled()
    expect(followed).toHaveBeenCalledTimes(1)
  })

  it('heard of only after a shape has begun to act on the press: what the shape began is called off', () => {
    select(['a'])
    scene = onShape('b')
    // A listener further out than the stage element runs after the scene and after the stage's own.
    const late = (e: Event): void => {
      took.push(takePress(e as PointerEvent, followed))
    }
    document.addEventListener('pointerdown', late)
    try {
      pressAndDrag(300, 0, 380, 80)
      expect(took).toEqual([true])
      expect(ui().gesture).toBeNull()
      fire('pointerup', 380, 80)
      expect(pos('b')).toEqual({ x: 300, z: 0 })
      expect(selected()).toEqual(['a'])
      expect(followed).not.toHaveBeenCalled()
      click(300, 0)
      expect(followed).toHaveBeenCalledTimes(1)
      expect(selected()).toEqual(['a'])
    } finally {
      document.removeEventListener('pointerdown', late)
    }
  })

  it('heard of before the scene, from a listener of the page: the shape under it leaves the press alone', () => {
    scene = onShape('b')
    const early = (e: Event): void => {
      took.push(takePress(e as PointerEvent, followed))
    }
    stage.addEventListener('pointerdown', early, true)
    try {
      pressAndDrag(300, 0, 380, 80)
      fire('pointerup', 380, 80)
      expect(took).toEqual([true])
      expect(pos('b')).toEqual({ x: 300, z: 0 })
      expect(selected()).toEqual([])
      // The page's own event is never stopped: the camera, the label editor and the rest still hear of it.
      expect(handed[0].stopPropagation).not.toHaveBeenCalled()
      click(300, 0)
      expect(followed).toHaveBeenCalledTimes(1)
    } finally {
      stage.removeEventListener('pointerdown', early, true)
    }
  })

  it('a mouse press is kept from the camera until it is let go, with Option held in the flat view too', () => {
    const setInputEnabled = watchCamera()
    scene = under(work)
    fire('pointerdown', ...EMPTY)
    expect(setInputEnabled.mock.calls).toEqual([[false]])
    fire('pointermove', 740, 760)
    fire('pointerup', 740, 760)
    expect(setInputEnabled.mock.calls).toEqual([[false], [true]])
    fire('pointerdown', ...EMPTY, { altKey: true })
    fire('pointermove', 740, 760, { altKey: true })
    expect(setInputEnabled).toHaveBeenLastCalledWith(false)
    fire('pointerup', 740, 760, { altKey: true })
    expect(setInputEnabled).toHaveBeenLastCalledWith(true)
    expect(followed).not.toHaveBeenCalled()
  })

  it('Option-drag in the 3D view orbits wherever it starts, and a click with Option held still counts', () => {
    useUI.setState({ viewMode: '3d' })
    const setInputEnabled = watchCamera()
    select(['a'])
    scene = under(work, shape('b'))
    fire('pointerdown', 300, 0, { altKey: true })
    fire('pointermove', 360, 40, { altKey: true })
    fire('pointerup', 360, 40, { altKey: true })
    expect(setInputEnabled).not.toHaveBeenCalled()
    expect(followed).not.toHaveBeenCalled()
    click(300, 0, { altKey: true })
    expect(followed).toHaveBeenCalledTimes(1)
    expect(selected()).toEqual(['a'])
    expect(pos('b')).toEqual({ x: 300, z: 0 })
  })

  it('a finger leaves the camera listening, as on a connector; a tap counts, and a second finger makes it a pinch', () => {
    const finger = (id: number): PointerEventInit => ({ pointerType: 'touch', pointerId: id })
    const setInputEnabled = watchCamera()
    scene = under(work)
    click(...EMPTY, finger(1))
    expect(followed).toHaveBeenCalledTimes(1)
    fire('pointerdown', ...EMPTY, finger(1))
    fire('pointerdown', 300, 300, { ...finger(2), isPrimary: false })
    fire('pointerup', ...EMPTY, finger(1))
    fire('pointerup', 300, 300, { ...finger(2), isPrimary: false })
    expect(followed).toHaveBeenCalledTimes(1)
    expect(took).toEqual([true, true, false])
    expect(setInputEnabled).not.toHaveBeenCalled()
  })

  it('doubled over empty space, it drops no box', () => {
    scene = under(work)
    doubleClick(...EMPTY)
    expect(followed).toHaveBeenCalledTimes(2)
    expect(shapeCount()).toBe(3)
    expect(ui().editing).toBeNull()
    // Without the work the same double-click drops one.
    scene = null
    doubleClick(...EMPTY)
    expect(shapeCount()).toBe(4)
  })

  it('doubled over a shape or a connector, it opens neither options nor a text on them, whoever hears of the double-click', () => {
    /** The work swallows no double-click of its own here: the scene hands it to what is behind. */
    const behind =
      (object: (e: Event) => void): ((e: Event) => void) =>
      (e) => {
        if (e.type === 'pointerdown') under(work)(e)
        else object(e)
      }
    scene = behind(onShape('b'))
    doubleClick(300, 0)
    expect(ui().editing).toBeNull()
    expect(ui().dialog).toBeNull()
    expect(selected()).toEqual([])
    scene = behind((e) => edgeDoubleClick(three(e as MouseEvent), 'ab'))
    doubleClick(150, 0)
    expect(ui().editing).toBeNull()
    expect(ui().selection.edgeIds).toEqual([])
    // With Cmd / Ctrl held it explodes nothing.
    scene = behind(onShape('b'))
    doubleClick(300, 0, MOD)
    expect(openDiagramOf).not.toHaveBeenCalled()
    expect(followed).toHaveBeenCalledTimes(6)
    // The work gone, the next double-click on the shape opens its options as ever.
    scene = onShape('b')
    doubleClick(300, 0)
    expect(ui().dialog).toBe(OPTIONS)
  })

  it('a double-click is nobody\'s when only one of its two presses was on the work', () => {
    // The work moved on between the two clicks: the second lands on the shape it stood on.
    scene = under(work, shape('b'))
    click(300, 0)
    scene = onShape('b')
    click(300, 0)
    canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0, clientX: 300, clientY: 0 }))
    expect(selected()).toEqual(['b'])
    expect(ui().editing).toBeNull()
    // And the other way round over empty space: the work arrives under the second click.
    scene = null
    click(...EMPTY)
    scene = under(work)
    click(...EMPTY)
    canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0, clientX: 700, clientY: 700 }))
    expect(shapeCount()).toBe(3)
  })

  it('Escape calls it off: letting go afterwards is no click', () => {
    scene = under(work)
    fire('pointerdown', ...EMPTY)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    fire('pointerup', ...EMPTY)
    expect(followed).not.toHaveBeenCalled()
    click(...EMPTY)
    expect(followed).toHaveBeenCalledTimes(1)
  })

  describe('that the scene finds only after a connector (in the 3D view its pick area is in front of the tile)', () => {
    // The connector from 'a' to 'b' runs along z = 0 from x = 80 to x = 220, where it ends with an arrowhead.
    // A tile stands right beside it, half way along, and another at the door of 'b', over the arrowhead.
    const tiles = (x: number, y: number): boolean => (Math.abs(x - 150) <= 9 || Math.abs(x - 210) <= 9) && Math.abs(y - 8) <= 9

    beforeEach(() => setWorkProbe(tiles))
    afterEach(() => {
      edgePointerLeave('ab')
      setWorkProbe(null)
    })

    it('beside its line the connector steps aside: the press and the click are the work\'s', () => {
      select(['b'])
      scene = under(connector('ab'), work)
      click(150, 5)
      expect(took).toEqual([true])
      expect(handed[0].stopPropagation).not.toHaveBeenCalled()
      expect(followed).toHaveBeenCalledTimes(1)
      expect(ui().selection).toEqual({ nodeIds: ['b'], edgeIds: [] })
      pressAndDrag(150, 5, 200, 90)
      expect(ui().gesture).toBeNull()
      fire('pointerup', 200, 90)
      expect(followed).toHaveBeenCalledTimes(1)
      expect(ui().selection).toEqual({ nodeIds: ['b'], edgeIds: [] })
      expect(useDoc.getState().past).toHaveLength(0)
    })

    it('over its arrowhead too, and no end of it is lit or taken hold of', () => {
      edgePointerEnter('ab')
      fire('pointermove', 214, 4)
      expect(useVisuals.getState()).toMatchObject({ onWork: true, hotEnd: null })
      expect(ui().hoveredEdgeId).toBeNull()
      scene = under(connector('ab'), work)
      pressAndDrag(214, 4, 240, 60)
      fire('pointerup', 240, 60)
      expect(took).toEqual([true])
      expect(startEndDrag).not.toHaveBeenCalled()
      expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
      // Without the work there, the same spot is the connector's end: it is lit, and a press takes hold of it.
      setWorkProbe(null)
      fire('pointermove', 214, 4)
      expect(ui().hoveredEdgeId).toBe('ab')
      expect(useVisuals.getState().hotEnd).toEqual({ edgeId: 'ab', end: 'target' })
      fire('pointerdown', 214, 4)
      expect(startEndDrag).toHaveBeenCalledTimes(1)
      fire('pointerup', 214, 4)
    })

    it('on its drawn line the connector keeps the press: that much of it can be drawn across a tile', () => {
      scene = under(connector('ab'), work)
      click(150, 0)
      expect(took).toEqual([])
      expect(followed).not.toHaveBeenCalled()
      expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['ab'] })
    })

    it('the connector is not hovered beside its line while the pointer is on the work, and is again off it', () => {
      edgePointerEnter('ab')
      fire('pointermove', 150, 5)
      expect(useVisuals.getState().onWork).toBe(true)
      expect(ui().hoveredEdgeId).toBeNull()
      fire('pointermove', 150, 0)
      expect(ui().hoveredEdgeId).toBe('ab')
      fire('pointermove', 150, 6)
      expect(ui().hoveredEdgeId).toBeNull()
      // Off the tile, still within the connector's reach.
      fire('pointermove', 120, 5)
      expect(useVisuals.getState().onWork).toBe(false)
      expect(ui().hoveredEdgeId).toBe('ab')
    })

    it('with no work there the connector has all of its reach, as ever', () => {
      scene = under(connector('ab'), work)
      click(120, 5)
      expect(took).toEqual([])
      expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['ab'] })
    })

    it('work that is gone by the time a drag from it ends leaves the connector under the pointer hovered at once', () => {
      let there = true
      setWorkProbe((x, y) => there && tiles(x, y))
      edgePointerEnter('ab')
      scene = under(connector('ab'), work)
      fire('pointerdown', 150, 5)
      fire('pointermove', 150, 6)
      there = false
      fire('pointerup', 150, 6)
      expect(useVisuals.getState().onWork).toBe(false)
      expect(ui().hoveredEdgeId).toBe('ab')
    })
  })

  describe('where a connection dot is', () => {
    // 'a' is 160 x 80 around (0, 0): its north dot stands 14 px outside the middle of that side, at (0, -54).
    const dot: Pressed = (e) => dotPointerDown(e, 'a', 'n')
    const escape = (): void => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    }

    afterEach(() => setWorkProbe(null))
    afterEach(() => setOnRimArrow(false))

    it('told that the pointer is on an arrow from outside, no shape shows its dots; off the arrow the shape under the pointer shows them again', () => {
      nodePointerEnter('a')
      fire('pointermove', 0, -30)
      expect(useVisuals.getState()).toMatchObject({ dotHostId: 'a', onRimArrow: false })
      useVisuals.setState({ hotDot: { nodeId: 'a', side: 'n' } })
      setOnRimArrow(true)
      expect(useVisuals.getState()).toMatchObject({ dotHostId: null, hotDot: null, onRimArrow: true })
      setOnRimArrow(false)
      expect(useVisuals.getState()).toMatchObject({ dotHostId: 'a', onRimArrow: false })
    })

    it('with nobody saying where the work is, a press within reach of a shown dot is the dot\'s', () => {
      nodePointerEnter('a')
      fire('pointermove', 0, -30)
      expect(useVisuals.getState()).toMatchObject({ dotHostId: 'a', onWork: false })
      scene = under(dot, work)
      fire('pointerdown', 0, -52)
      expect(ui().gesture).toBe('connect')
      expect(took).toEqual([])
      escape()
      fire('pointerup', 0, -52)
      expect(shapeCount()).toBe(3)
    })

    it('in the 3D view with Shift held a press on a dot is the shape\'s own: it pulls no connector out, and a click adds the shape to the selection', () => {
      useUI.setState({ viewMode: '3d' })
      nodePointerEnter('a')
      fire('pointermove', 0, -30)
      expect(useVisuals.getState().dotHostId).toBe('a')
      scene = under(dot, shape('a'))
      fire('pointerdown', 0, -52, { shiftKey: true })
      expect(ui().gesture).not.toBe('connect')
      expect(useVisuals.getState().connection).toBeNull()
      fire('pointerup', 0, -52, { shiftKey: true })
      expect(ui().selection.nodeIds).toEqual(['a'])
      expect(shapeCount()).toBe(3)
    })

    it('the key held at the press of a dot starts a loop; pressed later it does not', () => {
      scene = under(dot)
      fire('pointerdown', 0, -52, MOD)
      expect(ui().gesture).toBe('homeLoop')
      expect(useVisuals.getState().connection).toBeNull()
      // Let go of in mid drag, the key changes nothing: the press decided.
      fire('pointermove', 150, -200)
      expect(ui().gesture).toBe('homeLoop')
      escape()
      fire('pointerup', 150, -200)
      expect(ui().gesture).toBeNull()

      // A plain press is a connector's, and stays one when the key comes down in mid drag.
      fire('pointerdown', 0, -52)
      fire('pointermove', 150, -200, MOD)
      expect(ui().gesture).toBe('connect')
      expect(useVisuals.getState().homeLoopDraft).toBeNull()
      escape()
      fire('pointerup', 150, -200, MOD)
      expect(shapeCount()).toBe(3)
      expect(homeLoopsOf(doc())).toEqual([])
    })

    it('without the key a dot connects as before', () => {
      scene = under(dot)
      fire('pointerdown', 0, -52)
      fire('pointermove', 150, -30)
      fire('pointermove', 300, 0)
      fire('pointerup', 300, 0)
      expect(Object.values(doc().edges).filter((edge) => edge.source.nodeId === 'a' && edge.target.nodeId === 'b')).toHaveLength(2)
      expect(homeLoopsOf(doc())).toEqual([])
    })

    it('a click on a dot with the key held adds the shape beside, as before', () => {
      scene = under(dot)
      fire('pointerdown', 0, -52, MOD)
      fire('pointerup', 0, -52, MOD)
      expect(shapeCount()).toBe(4)
      expect(Object.keys(doc().edges)).toHaveLength(3)
      expect(homeLoopsOf(doc())).toEqual([])
      expect(ui().gesture).toBeNull()
    })

    it('in the 3D view the key draws a loop out of the shape too', () => {
      useUI.setState({ viewMode: '3d' })
      scene = under(dot)
      fire('pointerdown', 0, -52, MOD)
      expect(ui().gesture).toBe('homeLoop')
      expect(useVisuals.getState().homeLoopDraft).not.toBeNull()
      escape()
      fire('pointerup', 0, -52, MOD)
      expect(homeLoopsOf(doc())).toEqual([])
      expect(ui().gesture).toBeNull()
    })

    it('with the key held a dot of a zone draws a loop out of the zone, as a dot of a shape does', () => {
      useDoc.getState().addNode({ id: 'zone', layerId: 'base', kind: 'zone', x: 0, z: -400, label: 'Edge' })
      scene = under((e) => dotPointerDown(e, 'zone', 'n'))
      fire('pointerdown', 0, -400, MOD)
      expect(ui().gesture).toBe('homeLoop')
      expect(useVisuals.getState().homeLoopDraft).toMatchObject({ homeId: 'zone' })
      escape()
      fire('pointerup', 0, -400, MOD)
      expect(homeLoopsOf(doc())).toEqual([])
      expect(ui().gesture).toBeNull()
    })

    it('a drag from a dot with the key held to another shape makes one loop and picks it; Escape in a drag makes none', () => {
      scene = under(dot)
      fire('pointerdown', 0, -52, MOD)
      fire('pointermove', 150, -30, MOD)
      fire('pointermove', 300, 0, MOD)
      expect(useVisuals.getState().homeLoopDraft?.over).toEqual({ endId: 'b', why: null })
      fire('pointerup', 300, 0, MOD)
      const [made] = homeLoopsOf(doc())
      expect(made).toMatchObject({ home: 'a', end: 'b' })
      expect(ui().pickedHomeLoopId).toBe(made.id)
      expect(useVisuals.getState().homeLoopDraft).toBeNull()
      expect(ui().gesture).toBeNull()

      fire('pointerdown', 0, -52, MOD)
      fire('pointermove', 150, 300, MOD)
      escape()
      expect(useVisuals.getState().homeLoopDraft).toBeNull()
      fire('pointerup', 150, 300, MOD)
      expect(homeLoopsOf(doc())).toHaveLength(1)
    })

    it('while a connector\'s end is carried the dots are a sign: a press on one starts nothing', () => {
      // A handle's drag has the pointer (the end of a connector is carried), and the dots of 'a' are up for it.
      useUI.setState({ gesture: 'move' })
      useVisuals.setState({ carriedTo: { nodeId: 'a', dot: 'n' } })
      dotPointerDown(three(new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 2, clientX: 0, clientY: -52 })), 'a', 'n')
      expect(ui().gesture).toBe('move')
      expect(useVisuals.getState().connection).toBeNull()
      expect(shapeCount()).toBe(3)
      useUI.setState({ gesture: null })
      useVisuals.setState({ carriedTo: null })
    })

    it('told where the work is, the dots step aside there: the press is the work\'s and pulls no connector out', () => {
      // A piece of work waits at the north door of 'a', just where that side's dot is.
      const probe = vi.fn((x: number, y: number) => Math.abs(x) <= 9 && Math.abs(y + 52) <= 9)
      setWorkProbe(probe)
      nodePointerEnter('a')
      fire('pointermove', 0, -30)
      expect(useVisuals.getState()).toMatchObject({ dotHostId: 'a', onWork: false })
      fire('pointermove', 0, -50)
      expect(probe).toHaveBeenLastCalledWith(0, -50)
      expect(useVisuals.getState()).toMatchObject({ dotHostId: null, hotDot: null, onWork: true })
      scene = under(dot, work)
      pressAndDrag(0, -50, 120, -160)
      expect(ui().gesture).toBeNull()
      expect(useVisuals.getState().connection).toBeNull()
      fire('pointerup', 120, -160)
      expect(took).toEqual([true])
      expect(handed[0].stopPropagation).not.toHaveBeenCalled()
      expect(shapeCount()).toBe(3)
      expect(Object.keys(doc().edges)).toHaveLength(2)
      click(0, -50)
      expect(followed).toHaveBeenCalledTimes(1)
      // Off the work and on the shape again, its dots are offered as ever, and a press on one draws a connection.
      fire('pointermove', 0, -20)
      expect(useVisuals.getState()).toMatchObject({ dotHostId: 'a', onWork: false })
      scene = under(dot)
      fire('pointerdown', 0, -66)
      expect(ui().gesture).toBe('connect')
      escape()
      fire('pointerup', 0, -66)
    })

    it('work that arrives under a pointer at rest is found as the press lands', () => {
      let arrived = false
      setWorkProbe(() => arrived)
      nodePointerEnter('a')
      fire('pointermove', 0, -52)
      expect(useVisuals.getState()).toMatchObject({ dotHostId: 'a', onWork: false })
      arrived = true
      scene = under(dot, work)
      click(0, -52)
      expect(took).toEqual([true])
      expect(followed).toHaveBeenCalledTimes(1)
      expect(ui().gesture).toBeNull()
      expect(shapeCount()).toBe(3)
    })

    it('a probe that throws is let go of: the error is reported once, and the pointer goes on working', () => {
      let broken = false
      const probe = vi.fn((): boolean => {
        if (broken) throw new Error('no items')
        return false
      })
      fire('pointermove', 5, 5)
      setWorkProbe(probe)
      broken = true
      probe.mockClear()
      // Reported the way the browser reports an error thrown in a listener; the event still reaches the others.
      const reported: unknown[] = []
      const onError = (e: ErrorEvent): void => {
        reported.push(e.error)
        e.preventDefault()
      }
      window.addEventListener('error', onError)
      try {
        fire('pointermove', 10, 10)
        fire('pointermove', 12, 12)
        fire('pointermove', 14, 14)
      } finally {
        window.removeEventListener('error', onError)
      }
      expect(probe).toHaveBeenCalledTimes(1)
      expect(reported).toHaveLength(1)
      expect(useVisuals.getState().onWork).toBe(false)
      scene = onShape('b')
      pressAndDrag(300, 0, 380, 80)
      fire('pointerup', 380, 80)
      expect(pos('b')).toEqual({ x: 380, z: 80 })
      // One that throws as it is handed over is the caller's to hear of, and is not kept either.
      const bad = vi.fn((): boolean => {
        throw new Error('no items')
      })
      expect(() => setWorkProbe(bad)).toThrow('no items')
      fire('pointermove', 16, 16)
      expect(bad).toHaveBeenCalledTimes(1)
    })

    it('nobody is asked where the work is while another tool has the stage, or a drag is under way', () => {
      const probe = vi.fn(() => true)
      setWorkProbe(probe)
      ui().setTool('hand')
      probe.mockClear()
      fire('pointermove', 10, 10)
      expect(probe).not.toHaveBeenCalled()
      expect(useVisuals.getState().onWork).toBe(false)
      ui().setTool('select')
      scene = onShape('b')
      fire('pointerdown', 300, 0)
      probe.mockClear()
      fire('pointermove', 340, 40)
      fire('pointermove', 380, 80)
      expect(probe).not.toHaveBeenCalled()
      fire('pointerup', 380, 80)
      expect(pos('b')).toEqual({ x: 380, z: 80 })
    })
  })

  describe('is not there for the taking, and the press carries on to what is behind', () => {
    const leftAlone = (): void => {
      expect(took.length).toBeGreaterThan(0)
      expect(took.every((taken) => !taken)).toBe(true)
      expect(handed[0].stopPropagation).not.toHaveBeenCalled()
      expect(followed).not.toHaveBeenCalled()
    }

    it('with the Hand tool: the view pans wherever the press lands', () => {
      const setInputEnabled = watchCamera()
      ui().setTool('hand')
      scene = under(work, shape('b'))
      pressAndDrag(300, 0, 380, 80)
      fire('pointerup', 380, 80)
      leftAlone()
      expect(took).toHaveLength(1)
      expect(setInputEnabled).not.toHaveBeenCalled()
      expect(pos('b')).toEqual({ x: 300, z: 0 })
    })

    it('with a shape armed for placing: it is dropped where the press lands', () => {
      // What the document says is under the pointer (jsdom cannot say): the stage.
      const elementFromPoint = Object.getOwnPropertyDescriptor(document, 'elementFromPoint')
      Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => canvas })
      try {
        ui().startPlacing({ kind: 'box' })
        scene = under(work)
        click(500, 500)
        leftAlone()
        expect(shapeCount()).toBe(4)
        expect(doc().nodes[selected()[0]].position).toEqual({ x: 500, z: 500 })
      } finally {
        if (elementFromPoint) Object.defineProperty(document, 'elementFromPoint', elementFromPoint)
        else Reflect.deleteProperty(document, 'elementFromPoint')
      }
    })

    it('with the Connect tool: it joins the shapes the work stands on', () => {
      ui().setTool('connect')
      scene = under(work, shape('b'))
      fire('pointerdown', 300, 0)
      fire('pointermove', 150, 150)
      fire('pointermove', 0, 300)
      expect(ui().gesture).toBe('connect')
      fire('pointerup', 0, 300)
      leftAlone()
      expect(Object.values(doc().edges).some((e) => e.source.nodeId === 'b' && e.target.nodeId === 'up')).toBe(true)
    })

    it('any button but the main one', () => {
      select(['b'])
      scene = under(work)
      fire('pointerdown', ...EMPTY, { button: 2, buttons: 2 })
      fire('pointerup', ...EMPTY, { button: 2, buttons: 0 })
      leftAlone()
      expect(selected()).toEqual(['b'])
    })

    it('while the stage takes no input: a capture is rendering', () => {
      useUI.setState({ exporting: true })
      scene = under(work)
      click(...EMPTY)
      leftAlone()
    })

    it('a press that a handle in front has claimed', () => {
      scene = (e) => {
        onClaimant(e)
        under(work)(e)
      }
      click(...EMPTY)
      leftAlone()
    })
  })
})

describe('while one diagram is being swapped for another', () => {
  it('the stage takes no presses and no double-clicks', () => {
    select(['b'])
    ui().setDiagramTransition('entering')
    scene = onShape('a')
    pressAndDrag(0, 0, 80, 80)
    fire('pointerup', 80, 80)
    expect(pos('a')).toEqual({ x: 0, z: 0 })
    doubleClick(0, 0)
    doubleClick(0, 0, MOD)
    expect(ui().editing).toBeNull()
    expect(openDiagramOf).not.toHaveBeenCalled()
    scene = null
    pressAndDrag(-100, -60, 20, 60)
    expect(ui().gesture).toBeNull()
    fire('pointerup', 20, 60)
    doubleClick(...EMPTY)
    expect(shapeCount()).toBe(3)
    expect(selected()).toEqual(['b'])
    expect(handed.every((e) => !e.stopPropagation.mock.calls.length)).toBe(true)

    ui().setDiagramTransition(null)
    scene = onShape('a')
    click(0, 0)
    expect(selected()).toEqual(['a'])
  })

  it('a drag in progress is called off when the swap begins', () => {
    scene = onShape('a')
    pressAndDrag(0, 0, 80, 80)
    expect(ui().gesture).toBe('move')
    expect(pos('a')).toEqual({ x: 80, z: 80 })
    ui().setDiagramTransition('entering')
    expect(pos('a')).toEqual({ x: 0, z: 0 })
    expect(ui().gesture).toBeNull()
    fire('pointermove', 200, 200)
    fire('pointerup', 200, 200)
    expect(pos('a')).toEqual({ x: 0, z: 0 })
    expect(useDoc.getState().past).toHaveLength(0)
  })

  it('nothing is hovered, and the hover comes back when the swap is over', () => {
    nodePointerEnter('a')
    expect(ui().hoveredNodeId).toBe('a')
    expect(useVisuals.getState().dotHostId).toBe('a')
    ui().setDiagramTransition('leaving')
    expect(ui().hoveredNodeId).toBeNull()
    expect(useVisuals.getState().dotHostId).toBeNull()
    ui().setDiagramTransition(null)
    expect(ui().hoveredNodeId).toBe('a')
    nodePointerLeave('a')
  })
})

describe('a shape armed from the rail', () => {
  /** A tile of the rail: it arms its shape as the press lands on it, the way the rail's tiles do. */
  let tile: HTMLElement
  /** What the document says is under the pointer: the tile during a press on it, the stage otherwise. */
  let under: Element | null
  const elementFromPoint = Object.getOwnPropertyDescriptor(document, 'elementFromPoint')

  beforeEach(() => {
    tile = document.createElement('div')
    tile.setAttribute('role', 'option')
    tile.addEventListener('pointerdown', () => ui().startPlacing({ concept: 'database' }))
    document.body.append(tile)
    under = canvas
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => under })
  })

  afterEach(() => {
    tile.remove()
    if (elementFromPoint) Object.defineProperty(document, 'elementFromPoint', elementFromPoint)
    else Reflect.deleteProperty(document, 'elementFromPoint')
  })

  function pressTile(init: PointerEventInit = {}): void {
    under = tile
    for (const type of ['pointerdown', 'pointerup'] as const) {
      tile.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          button: 0,
          buttons: type === 'pointerup' ? 0 : 1,
          isPrimary: true,
          pointerId: 1,
          pointerType: 'mouse',
          clientX: 20,
          clientY: 20,
          ...init,
        }),
      )
    }
    under = canvas
  }

  /** A key pressed with nothing in focus: the window hears of it first, then the document. */
  const key = (init: KeyboardEventInit): void => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  }

  it('a click on its tile arms it; a click on the stage drops one and goes back to Select', () => {
    pressTile()
    expect(ui().tool).toBe('place')
    expect(shapeCount()).toBe(3)
    click(...EMPTY)
    expect(shapeCount()).toBe(4)
    expect(ui().tool).toBe('select')
    click(500, 500)
    expect(shapeCount()).toBe(4)
  })

  it('a Shift-click on its tile keeps it armed: every plain click on the stage drops one', () => {
    pressTile({ shiftKey: true })
    expect(shapeCount()).toBe(3)
    click(...EMPTY)
    click(500, 500)
    click(500, 300)
    expect(shapeCount()).toBe(6)
    expect(ui().tool).toBe('place')
    expect(ui().placing).toEqual({ concept: 'database' })
    expect(ui().editing).toBeNull()
  })

  it('Esc ends it, and the same tile clicked without Shift is dropped once', () => {
    pressTile({ shiftKey: true })
    click(...EMPTY)
    key({ key: 'Escape' })
    expect(ui().tool).toBe('select')
    click(500, 500)
    expect(shapeCount()).toBe(4)
    pressTile()
    click(500, 300)
    expect(shapeCount()).toBe(5)
    expect(ui().tool).toBe('select')
  })

  it('another shape armed from the keyboard meanwhile is not kept', () => {
    pressTile({ shiftKey: true })
    click(...EMPTY)
    key({ key: 'd' })
    ui().startPlacing({ kind: 'diamond' })
    click(500, 500)
    expect(shapeCount()).toBe(5)
    expect(ui().tool).toBe('select')
  })

  it('a shape armed by a hotkey is not kept, although its chord has Shift in it', () => {
    key({ key: 'Shift', shiftKey: true })
    key({ key: 'U', shiftKey: true })
    ui().startPlacing({ kind: 'actor' })
    click(...EMPTY)
    expect(shapeCount()).toBe(4)
    expect(ui().tool).toBe('select')
  })

  it('a hotkey after a Shift-click on a button that armed nothing is not kept either', () => {
    const button = document.createElement('button')
    document.body.append(button)
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, isPrimary: true, shiftKey: true }))
    button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, isPrimary: true, shiftKey: true }))
    button.remove()
    key({ key: 'r' })
    ui().startPlacing({ kind: 'roundedBox' })
    click(...EMPTY)
    expect(shapeCount()).toBe(4)
    expect(ui().tool).toBe('select')
  })

  /** A whole Shift-click on a button: the press, its release and, unless it was let go elsewhere, its click. */
  function shiftClickButton(button: HTMLElement, withClick = true): void {
    const init = { bubbles: true, cancelable: true, button: 0, isPrimary: true, shiftKey: true }
    button.dispatchEvent(new PointerEvent('pointerdown', init))
    button.dispatchEvent(new PointerEvent('pointerup', init))
    if (withClick) button.dispatchEvent(new MouseEvent('click', init))
  }

  it('a shape armed after that press is over, by a script or an agent, is not kept', () => {
    const button = document.createElement('button')
    document.body.append(button)
    shiftClickButton(button)
    button.remove()
    // No press and no key in between: nobody Shift-clicked this shape.
    ui().startPlacing({ kind: 'diamond' })
    click(...EMPTY)
    expect(shapeCount()).toBe(4)
    expect(ui().tool).toBe('select')
  })

  it('nor is one armed after a Shift-press that was let go somewhere else, without a click', async () => {
    const button = document.createElement('button')
    document.body.append(button)
    shiftClickButton(button, false)
    button.remove()
    // The press is over once the events of its release have been delivered.
    await new Promise((resolve) => setTimeout(resolve, 0))
    ui().startPlacing({ kind: 'diamond' })
    click(...EMPTY)
    expect(shapeCount()).toBe(4)
    expect(ui().tool).toBe('select')
  })

  it('a button that arms its shape on the click of a Shift-press keeps it armed', () => {
    const button = document.createElement('button')
    button.addEventListener('click', () => ui().startPlacing({ concept: 'database' }))
    document.body.append(button)
    shiftClickButton(button)
    button.remove()
    click(...EMPTY)
    click(500, 500)
    expect(shapeCount()).toBe(5)
    expect(ui().tool).toBe('place')
    expect(ui().editing).toBeNull()
  })

  it('and so does one whose click is kept from the window by whoever handled it', () => {
    const button = document.createElement('button')
    button.addEventListener('click', (e) => {
      e.stopPropagation()
      ui().startPlacing({ concept: 'database' })
    })
    document.body.append(button)
    shiftClickButton(button)
    button.remove()
    click(...EMPTY)
    click(500, 500)
    expect(shapeCount()).toBe(5)
    expect(ui().tool).toBe('place')
  })

  it('a Shift-press on the stage itself keeps nothing armed beyond that drop', () => {
    ui().startPlacing({ kind: 'box' })
    click(...EMPTY, { shiftKey: true })
    expect(ui().tool).toBe('place')
    click(500, 500)
    expect(shapeCount()).toBe(5)
    expect(ui().tool).toBe('select')
  })
})

describe('the connection dots while presenting', () => {
  it('do not show on the shape under the pointer, and are back when presenting ends', () => {
    nodePointerEnter('a')
    fire('pointermove', 0, -30)
    expect(useVisuals.getState().dotHostId).toBe('a')
    useUI.setState({ presenting: true })
    fire('pointermove', 0, -31)
    nodePointerLeave('a')
    nodePointerEnter('a')
    expect(useVisuals.getState().dotHostId).toBeNull()
    useUI.setState({ presenting: false })
    nodePointerLeave('a')
    nodePointerEnter('a')
    expect(useVisuals.getState().dotHostId).toBe('a')
    nodePointerLeave('a')
  })
})

// A shape's name opens the moment the shape is dropped: a person who goes straight on to pull a line, from that
// shape or from another, finds the dots there, with no key and no press first to end the typing.
describe('the connection dots while a name is being typed', () => {
  /** The pointer is on the north dot of 'b' (160 x 80 around (300, 0)): 14 px outside the middle of that side. */
  const onNorthDotOfB = (e: Event): void => {
    if (e.type === 'pointerdown') dotPointerDown(three(e as PointerEvent), 'b', 'n')
  }

  beforeEach(() => ui().setEditing({ type: 'node', id: 'a' }))

  it('show on another shape under the pointer', () => {
    nodePointerEnter('b')
    fire('pointermove', 300, -30)
    expect(useVisuals.getState().dotHostId).toBe('b')
    nodePointerLeave('b')
  })

  it('show on the shape whose own name is open', () => {
    nodePointerEnter('a')
    fire('pointermove', 0, -30)
    expect(useVisuals.getState().dotHostId).toBe('a')
    nodePointerLeave('a')
  })

  it('stay on a shape when its own name is opened, and when the typing ends', () => {
    ui().setEditing(null)
    nodePointerEnter('a')
    fire('pointermove', 0, -30)
    expect(useVisuals.getState().dotHostId).toBe('a')
    ui().setEditing({ type: 'node', id: 'a' })
    expect(useVisuals.getState().dotHostId).toBe('a')
    ui().setEditing(null)
    expect(useVisuals.getState().dotHostId).toBe('a')
    nodePointerLeave('a')
  })

  it('show on every shape under the pointer while the text of a connector is typed', () => {
    ui().setEditing({ type: 'edge', id: 'ab' })
    nodePointerEnter('a')
    fire('pointermove', 0, -30)
    expect(useVisuals.getState().dotHostId).toBe('a')
    nodePointerLeave('a')
  })

  it('a press on a dot of another shape ends the typing and pulls a connector out of that shape', () => {
    nodePointerEnter('b')
    fire('pointermove', 300, -30)
    scene = onNorthDotOfB
    pressAndDrag(300, -52, 0, 0)
    expect(ui().editing).toBeNull()
    expect(ui().gesture).toBe('connect')
    fire('pointerup', 0, 0)
    expect(Object.values(doc().edges).some((e) => e.source.nodeId === 'b' && e.target.nodeId === 'a')).toBe(true)
    expect(shapeCount()).toBe(3)
  })

  it('a press on a dot of the shape being named ends the typing and pulls a connector out of that shape', () => {
    ui().setEditing({ type: 'node', id: 'b' })
    nodePointerEnter('b')
    fire('pointermove', 300, -30)
    scene = onNorthDotOfB
    pressAndDrag(300, -52, 0, 0)
    expect(ui().editing).toBeNull()
    expect(ui().gesture).toBe('connect')
    fire('pointerup', 0, 0)
    expect(Object.values(doc().edges).some((e) => e.source.nodeId === 'b' && e.target.nodeId === 'a')).toBe(true)
    expect(shapeCount()).toBe(3)
  })
})

describe('Esc while the AI factory is presenting', () => {
  /** What reaches the window, where the commands listen, after the stage's own listener on the document. */
  let reached: Event[] = []
  const listen = (e: Event): void => void reached.push(e)
  const elementFromPoint = Object.getOwnPropertyDescriptor(document, 'elementFromPoint')

  beforeEach(() => {
    reached = []
    window.addEventListener('keydown', listen)
    // A shape that is armed asks what is under the pointer: the stage.
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => canvas })
  })

  afterEach(() => {
    window.removeEventListener('keydown', listen)
    useUI.setState({ presenting: false })
    if (elementFromPoint) Object.defineProperty(document, 'elementFromPoint', elementFromPoint)
    else Reflect.deleteProperty(document, 'elementFromPoint')
  })

  /** Esc pressed with nothing in focus and no pointer down. */
  function esc(): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(event)
    return event
  }

  it('is left to the command that ends presenting: an armed tool stays armed, and the next Esc puts it down as ever (the specification’s 2.8)', () => {
    for (const arm of [() => ui().setTool('connect'), () => ui().startPlacing({ kind: 'box' })]) {
      arm()
      const armed = ui().tool
      expect(armed).not.toBe('select')
      useUI.setState({ presenting: true })
      const first = esc()
      // Neither prevented nor stopped: the commands hear it, and "Stop presenting" stands first on Esc.
      expect(first.defaultPrevented).toBe(false)
      expect(reached).toEqual([first])
      expect(ui().tool).toBe(armed)
      // Nobody is presenting any more: the same key puts the tool down and is kept from the commands, as before.
      useUI.setState({ presenting: false })
      const second = esc()
      expect(second.defaultPrevented).toBe(true)
      expect(reached).toEqual([first])
      expect(ui().tool).toBe('select')
      reached = []
    }
  })

  it('leaves a connection that waits for its second click waiting; the next Esc lets it go', () => {
    ui().setTool('connect')
    scene = onShape('a')
    click(0, 0)
    expect(useVisuals.getState().connection?.sourceId).toBe('a')
    useUI.setState({ presenting: true })
    expect(esc().defaultPrevented).toBe(false)
    expect(useVisuals.getState().connection?.sourceId).toBe('a')
    useUI.setState({ presenting: false })
    expect(esc().defaultPrevented).toBe(true)
    expect(useVisuals.getState().connection).toBeNull()
  })

  it('a drag under way is still called off by Esc, which no command hears', () => {
    useUI.setState({ presenting: true })
    scene = onShape('a')
    pressAndDrag(0, 0, 80, 80)
    expect(pos('a')).not.toEqual({ x: 0, z: 0 })
    const event = esc()
    expect(event.defaultPrevented).toBe(true)
    expect(reached).toEqual([])
    expect(pos('a')).toEqual({ x: 0, z: 0 })
    expect(ui().presenting).toBe(true)
    fire('pointerup', 80, 80)
  })
})

describe('Esc on the stage, and what Escape’s door is told of it (in the simple UI the line says what was let go)', () => {
  /** What the door was told since the case began, press by press. */
  let told: Array<{ what: LetGo; before: ArchDocument }> = []
  /** How many presses reached the window, where the commands listen, after the stage's own listener on the document. */
  let reached = 0
  const listen = (): void => void reached++
  const elementFromPoint = Object.getOwnPropertyDescriptor(document, 'elementFromPoint')
  let appMode = ui().appMode

  beforeEach(() => {
    told = []
    reached = 0
    appMode = ui().appMode
    layEscDoor({ closeNext: () => null, letGo: (what, before) => void told.push({ what, before }) })
    window.addEventListener('keydown', listen)
    // A shape that is armed asks what is under the pointer: the stage.
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => canvas })
  })

  afterEach(() => {
    layEscDoor(null)
    window.removeEventListener('keydown', listen)
    useUI.setState({ appMode })
    if (elementFromPoint) Object.defineProperty(document, 'elementFromPoint', elementFromPoint)
    else Reflect.deleteProperty(document, 'elementFromPoint')
  })

  /** Esc pressed with nothing in focus: true where the stage kept the key, so that no command heard it. */
  function escIsKept(): boolean {
    const heard = reached
    const event = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(event)
    return event.defaultPrevented && reached === heard
  }

  const toldWords = (): LetGo[] => told.map(({ what }) => what)

  it('the Connect tool and a shape armed to be placed, put down by Esc: the door is told the tool once, with the document as it stood, and the key is kept', () => {
    for (const arm of [() => ui().setTool('connect'), () => ui().startPlacing({ kind: 'box' })]) {
      arm()
      const stood = doc()
      expect(escIsKept()).toBe(true)
      expect(ui().tool).toBe('select')
      expect(toldWords()).toEqual(['tool'])
      expect(told[0].before).toBe(stood)
      told = []
    }
  })

  it('a press that only lets go of the shape the armed one would join keeps the tool armed: the door is told nothing, and the tool at the next press', () => {
    useUI.setState({ appMode: 'factory' })
    select(['a'])
    ui().startPlacing({ concept: 'queue' })
    expect(shapeToJoin()?.id, 'Enter would join the armed shape to the selected one').toBe('a')
    expect(escIsKept()).toBe(true)
    expect(selected()).toEqual([])
    expect(ui().tool).toBe('place')
    expect(toldWords()).toEqual([])
    expect(escIsKept()).toBe(true)
    expect(ui().tool).toBe('select')
    expect(toldWords()).toEqual(['tool'])
  })

  it('a drag with the Select tool called off by Esc: the door is told nothing', () => {
    scene = onShape('a')
    pressAndDrag(0, 0, 80, 80)
    expect(pos('a')).not.toEqual({ x: 0, z: 0 })
    expect(escIsKept()).toBe(true)
    expect(pos('a')).toEqual({ x: 0, z: 0 })
    expect(toldWords()).toEqual([])
    fire('pointerup', 80, 80)
  })

  it('a connection that waits for its second click, let go by Esc, keeps the Connect tool armed: the door is told nothing, and the tool at the next press', () => {
    ui().setTool('connect')
    scene = onShape('a')
    click(0, 0)
    expect(useVisuals.getState().connection?.sourceId).toBe('a')
    expect(escIsKept()).toBe(true)
    expect(useVisuals.getState().connection).toBeNull()
    expect(ui().tool).toBe('connect')
    expect(toldWords()).toEqual([])
    expect(escIsKept()).toBe(true)
    expect(ui().tool).toBe('select')
    expect(toldWords()).toEqual(['tool'])
  })

  it('a press with an armed shape called off by Esc drops both, the press and the tool: the door is told the tool', () => {
    ui().startPlacing({ kind: 'box' })
    fire('pointerdown', ...EMPTY)
    const stood = doc()
    expect(escIsKept()).toBe(true)
    fire('pointerup', ...EMPTY)
    expect(shapeCount()).toBe(3)
    expect(ui().tool).toBe('select')
    expect(toldWords()).toEqual(['tool'])
    expect(told[0].before).toBe(stood)
  })

  it('a guard, the classic UI: with no door laid nothing is told, and the stage puts the tool down and keeps the key as it did', () => {
    layEscDoor(null)
    for (const arm of [() => ui().setTool('connect'), () => ui().startPlacing({ kind: 'box' })]) {
      arm()
      expect(escIsKept()).toBe(true)
      expect(ui().tool).toBe('select')
    }
    expect(toldWords()).toEqual([])
  })
})

describe('whoever listens for clicks on the diagram', () => {
  let heard: StageClick[] = []
  let stop = () => {}

  /** The click the browser makes of a press let go where it went down: its count says which click of a double-click it is. */
  function clicked(x: number, y: number, count = 1, init: MouseEventInit = {}): void {
    canvas.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y, detail: count, ...init }))
  }

  /** A press, its release and its click, as a real click arrives. */
  function realClick(x: number, y: number, init: PointerEventInit = {}, count = 1): void {
    click(x, y, init)
    clicked(x, y, count, init)
  }

  const escape = (): void => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  }

  beforeEach(() => {
    heard = []
    stop = onStageClick((told) => heard.push(told))
  })
  afterEach(() => stop())

  it('is told of a click on a shape, once the stage has selected it', () => {
    const selections: ID[][] = []
    const off = onStageClick(() => selections.push([...selected()]))
    scene = onShape('b')
    realClick(300, 0)
    off()
    expect(heard).toEqual([{ node: 'b', shift: false }])
    expect(selections).toEqual([['b']])
  })

  it('is told that Shift was held, after the shape has joined the selection', () => {
    select(['a'])
    scene = onShape('b')
    realClick(300, 0, { shiftKey: true })
    expect(heard).toEqual([{ node: 'b', shift: true }])
    expect(selected()).toEqual(['a', 'b'])
  })

  it('is told of a click on a connector', () => {
    scene = onConnector('ab')
    realClick(150, 0)
    expect(heard).toEqual([{ edge: 'ab', shift: false }])
    expect(ui().selection.edgeIds).toEqual(['ab'])
  })

  it('a click on the end of a connector, which the handles hold and claim, is a click on the connector all the same', () => {
    vi.mocked(startEndDrag).mockImplementation((e) => {
      claimPointer(e)
      return true
    })
    scene = onConnector('ab')
    realClick(216, 0)
    expect(startEndDrag).toHaveBeenCalledTimes(1)
    expect(heard).toEqual([{ edge: 'ab', shift: false }])
    // Dragged, that end is being moved: no click.
    ui().clearSelection()
    fire('pointerdown', 216, 0)
    fire('pointermove', 240, 40)
    fire('pointerup', 240, 40)
    clicked(240, 40)
    expect(startEndDrag).toHaveBeenCalledTimes(2)
    expect(heard).toHaveLength(1)
  })

  it('is not told of a drag, also one that ends where it began, of a marquee or of a click on empty space', () => {
    scene = onShape('b')
    pressAndDrag(300, 0, 380, 80)
    fire('pointerup', 380, 80)
    clicked(380, 80)
    fire('pointerdown', 380, 80)
    fire('pointermove', 420, 120)
    fire('pointermove', 380, 80)
    fire('pointerup', 380, 80)
    clicked(380, 80)
    scene = null
    realClick(...EMPTY)
    pressAndDrag(-100, -60, 20, 60)
    fire('pointerup', 20, 60)
    clicked(20, 60)
    expect(heard).toEqual([])
  })

  it('is not told of a press that a handle claimed, or of one on a piece of work', () => {
    scene = (e) => {
      onClaimant(e)
      onShape('b')(e)
    }
    realClick(300, 0)
    // The work hears of the press after the shape has begun to act on it.
    scene = (e) => {
      onShape('b')(e)
      if (e.type === 'pointerdown') takePress(e as PointerEvent)
    }
    realClick(300, 0)
    expect(heard).toEqual([])
    expect(selected()).toEqual([])
  })

  it('is not told with another tool armed', () => {
    scene = onShape('b')
    ui().setTool('hand')
    realClick(300, 0)
    ui().setTool('connect')
    realClick(300, 0)
    escape()
    expect(heard).toEqual([])
  })

  it('is told of the first click of a double-click and not of the second', () => {
    scene = onShape('b')
    realClick(300, 0, {}, 1)
    realClick(300, 0, {}, 2)
    canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0, clientX: 300, clientY: 0, detail: 2 }))
    expect(heard).toEqual([{ node: 'b', shift: false }])
    expect(ui().dialog).toBe(OPTIONS)
  })

  it('is not told of a press that was called off', () => {
    scene = onShape('b')
    fire('pointerdown', 300, 0)
    escape()
    fire('pointerup', 300, 0)
    clicked(300, 0)
    expect(heard).toEqual([])
    expect(selected()).toEqual([])
  })

  it('a click whose click event never comes (a finger\'s can be withheld) is told all the same, and only once', async () => {
    scene = onShape('b')
    click(300, 0)
    expect(heard).toEqual([])
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(heard).toEqual([{ node: 'b', shift: false }])
    clicked(300, 0)
    expect(heard).toHaveLength(1)
  })

  it('a click that some other press on the page makes is not taken for one on the diagram', () => {
    scene = onShape('b')
    click(300, 0)
    // Before the click of that release has come, another press lands elsewhere: the first is over, untold.
    scene = null
    fire('pointerdown', ...EMPTY)
    fire('pointerup', ...EMPTY)
    clicked(...EMPTY)
    expect(heard).toEqual([])
  })

  it('a listener that throws keeps the others from nothing and breaks nothing; one that was stopped hears no more', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const off = onStageClick(() => {
        throw new Error('mine')
      })
      const after: StageClick[] = []
      const offAfter = onStageClick((told) => after.push(told))
      scene = onShape('b')
      realClick(300, 0)
      expect(heard).toHaveLength(1)
      expect(after).toHaveLength(1)
      expect(errors).toHaveBeenCalledTimes(1)
      expect(selected()).toEqual(['b'])
      off()
      offAfter()
      stop()
      realClick(300, 0)
      expect(heard).toHaveLength(1)
      expect(after).toHaveLength(1)
      expect(errors).toHaveBeenCalledTimes(1)
      // The stage goes on working: the same shape can be dragged.
      pressAndDrag(300, 0, 380, 80)
      fire('pointerup', 380, 80)
      expect(pos('b')).toEqual({ x: 380, z: 80 })
    } finally {
      errors.mockRestore()
    }
  })

  describe('and a click on the chip of a shape with a diagram inside', () => {
    /** What the chip's own click handler dropped, press by press. */
    let dropped: Array<StageClick | null> = []
    let offChip = () => {}

    /**
     * The chip as nodes/NodeBadge.tsx has it. Its press goes on to the shape: the scene hands it to the shape,
     * which selects it. Its click handler hears the click on the canvas, before the window does, and there it
     * says that the click was the chip's and opens the diagram.
     */
    function chipOn(id: ID): void {
      scene = onShape(id)
      const chipClicked = (): void => {
        dropped.push(forgetClick())
        void openDiagramOf(id)
      }
      canvas.addEventListener('click', chipClicked)
      offChip = () => canvas.removeEventListener('click', chipClicked)
    }

    beforeEach(() => {
      dropped = []
    })
    afterEach(() => offChip())

    it('is not told as a click on the shape, then or later, though the press selected the shape', async () => {
      chipOn('b')
      realClick(300, 0)
      expect(openDiagramOf).toHaveBeenCalledWith('b')
      // The click was waiting to be told as one on the shape when the chip took it …
      expect(dropped).toEqual([{ node: 'b', shift: false }])
      // … and nobody hears of it, when the click arrives at the window or after.
      expect(heard).toEqual([])
      await new Promise((resolve) => setTimeout(resolve, 5))
      expect(heard).toEqual([])
      expect(selected()).toEqual(['b'])
    })

    it('is not told with Shift held either', () => {
      select(['a'])
      chipOn('b')
      realClick(300, 0, { shiftKey: true })
      expect(dropped).toEqual([{ node: 'b', shift: true }])
      expect(heard).toEqual([])
      expect(selected()).toEqual(['a', 'b'])
    })

    it('only the click in hand is forgotten: the next click on the shape itself is told as ever', () => {
      chipOn('b')
      realClick(300, 0)
      offChip()
      realClick(300, 0)
      expect(heard).toEqual([{ node: 'b', shift: false }])
    })

    it('a chip pressed with nothing waiting (no press on the stage went before) forgets nothing and breaks nothing', () => {
      expect(forgetClick()).toBeNull()
      scene = onShape('b')
      realClick(300, 0)
      expect(heard).toEqual([{ node: 'b', shift: false }])
    })

    it('without the chip saying so, the same click is told: it is the chip that knows', () => {
      scene = onShape('b')
      const opens = (): void => void openDiagramOf('b')
      canvas.addEventListener('click', opens)
      try {
        realClick(300, 0)
      } finally {
        canvas.removeEventListener('click', opens)
      }
      expect(openDiagramOf).toHaveBeenCalledWith('b')
      expect(heard).toEqual([{ node: 'b', shift: false }])
    })
  })
})

describe('the way to the south dot of a shape whose readable name stands under it', () => {
  // 'a' is 160 x 80 around (0, 0): it ends at y = 40, and its dots stay up within 34 px of it.
  const leave = (x: number, y: number): void => {
    nodePointerEnter('a')
    fire('pointermove', 0, 30)
    nodePointerLeave('a')
    fire('pointermove', x, y)
  }

  afterEach(() => noteNamesUnder(new Map()))

  it('is as long as ever while no readable name shows', () => {
    leave(0, 70)
    expect(useVisuals.getState().dotHostId).toBe('a')
    leave(0, 85)
    expect(useVisuals.getState().dotHostId).toBeNull()
  })

  it('leads over that name: the dots stay up within their reach of its box, and go beyond it', () => {
    // Two lines of name from y = 44 to y = 76: the south dot stands at y = 90, further than the dots' reach
    // from the shape.
    noteNamesUnder(new Map([['a', { x: -48, y: 44, width: 96, height: 32 }]]))
    leave(0, 85)
    expect(useVisuals.getState().dotHostId).toBe('a')
    fire('pointermove', 0, 104)
    expect(useVisuals.getState().dotHostId).toBe('a')
    fire('pointermove', 0, 112)
    expect(useVisuals.getState().dotHostId).toBeNull()
    // Beside the name as under it: 50 px under the shape, 30 px from the corner of the name's box.
    leave(75, 90)
    expect(useVisuals.getState().dotHostId).toBe('a')
    leave(130, 100)
    expect(useVisuals.getState().dotHostId).toBeNull()
  })
})

describe('a press on an empty place, by the person’s table of gestures', () => {
  /** A camera that records the left drags it is handed and when its input is switched off. */
  function watchHandOver(): { leftDragMoves: ReturnType<typeof vi.fn>; setInputEnabled: ReturnType<typeof vi.fn> } {
    const leftDragMoves = vi.fn()
    const setInputEnabled = vi.fn()
    bridge.camera = { setInputEnabled, leftDragMoves } as unknown as CameraApi
    return { leftDragMoves, setInputEnabled }
  }

  const PAN_ON_MOD: Gestures = { pan: 'modDrag', orbit: 'rightDrag', box: 'drag' }
  const ORBIT_ON_DRAG: Gestures = { pan: 'rightDrag', orbit: 'drag', box: 'modDrag' }
  const ORBIT_ON_MOD: Gestures = { pan: 'rightDrag', orbit: 'modDrag', box: 'drag' }

  it('a plain drag is handed to the camera as a pan: no box is drawn, the selection stays and the camera keeps its input', () => {
    const camera = watchHandOver()
    select(['a'])
    pressAndDrag(-100, -60, 20, 60)
    expect(camera.leftDragMoves.mock.calls).toEqual([['pan']])
    expect(camera.setInputEnabled).not.toHaveBeenCalledWith(false)
    expect(ui().gesture).toBeNull()
    expect(useVisuals.getState().marquee).toBeNull()
    fire('pointerup', 20, 60)
    expect(selected()).toEqual(['a'])
  })

  it('a plain click still clears the selection, at up to 4 px of travel; past that it is a drag and keeps it', () => {
    select(['a'])
    fire('pointerdown', ...EMPTY)
    fire('pointermove', EMPTY[0] + 4, EMPTY[1])
    fire('pointerup', EMPTY[0] + 4, EMPTY[1])
    expect(selected()).toEqual([])
    select(['a'])
    fire('pointerdown', ...EMPTY)
    fire('pointermove', EMPTY[0] + 5, EMPTY[1])
    fire('pointerup', EMPTY[0] + 5, EMPTY[1])
    expect(selected()).toEqual(['a'])
  })

  it('with the box’s key held the drag draws the box and the camera is handed nothing', () => {
    const camera = watchHandOver()
    pressAndDrag(-100, -60, 20, 60, MOD)
    expect(ui().gesture).toBe('marquee')
    expect(selected()).toEqual(['a'])
    expect(camera.leftDragMoves).not.toHaveBeenCalled()
    expect(camera.setInputEnabled).toHaveBeenCalledWith(false)
    fire('pointerup', 20, 60, MOD)
  })

  it('the box begins past 4 px of travel, the pointer’s one figure for a click', () => {
    fire('pointerdown', ...EMPTY, MOD)
    fire('pointermove', EMPTY[0] + 4, EMPTY[1], MOD)
    expect(ui().gesture).toBeNull()
    fire('pointermove', EMPTY[0] + 5, EMPTY[1], MOD)
    expect(ui().gesture).toBe('marquee')
    fire('pointerup', EMPTY[0] + 5, EMPTY[1], MOD)
  })

  it('the press decides: the key pressed in the middle of a pan draws no box, and let go in the middle of a box the box goes on', () => {
    const camera = watchHandOver()
    fire('pointerdown', -100, -60)
    fire('pointermove', -40, 0, MOD)
    fire('pointermove', 20, 60, MOD)
    expect(ui().gesture).toBeNull()
    expect(selected()).toEqual([])
    fire('pointerup', 20, 60, MOD)
    expect(camera.leftDragMoves.mock.calls).toEqual([['pan']])

    fire('pointerdown', -100, -60, MOD)
    fire('pointermove', -40, 0)
    fire('pointermove', 20, 60)
    expect(ui().gesture).toBe('marquee')
    expect(selected()).toEqual(['a'])
    fire('pointerup', 20, 60)
  })

  it('the key with Shift adds to the selection; Shift alone pans and leaves the selection as it is', () => {
    const camera = watchHandOver()
    select(['b'])
    pressAndDrag(-100, -60, 20, 60, { ...MOD, shiftKey: true })
    fire('pointerup', 20, 60, { ...MOD, shiftKey: true })
    expect(selected()).toEqual(['b', 'a'])
    expect(camera.leftDragMoves).not.toHaveBeenCalled()
    pressAndDrag(-100, -60, 20, 60, { shiftKey: true })
    fire('pointerup', 20, 60, { shiftKey: true })
    expect(selected()).toEqual(['b', 'a'])
    expect(camera.leftDragMoves.mock.calls).toEqual([['pan']])
  })

  it.each([
    [PAN_ON_MOD, 'box', 'pan'],
    [ORBIT_ON_DRAG, 'orbit', 'box'],
    [ORBIT_ON_MOD, 'box', 'orbit'],
  ] as const)('a kept arrangement is honoured: %j gives the plain drag the %s and the drag with the key the %s', (gestures, plain, withKey) => {
    kept.gestures = gestures
    for (const [init, does] of [
      [{}, plain],
      [MOD, withKey],
    ] as const) {
      const camera = watchHandOver()
      pressAndDrag(-100, -60, 20, 60, init)
      expect(ui().gesture).toBe(does === 'box' ? 'marquee' : null)
      expect(camera.leftDragMoves.mock.calls).toEqual(does === 'box' ? [] : [[does]])
      fire('pointerup', 20, 60, init)
    }
  })

  it('a finger is never handed over: it taps, and the camera’s own touch map moves the view', () => {
    const camera = watchHandOver()
    select(['a'])
    pressAndDrag(-100, -60, 20, 60, { pointerType: 'touch' })
    fire('pointerup', 20, 60, { pointerType: 'touch' })
    expect(camera.leftDragMoves).not.toHaveBeenCalled()
    expect(camera.setInputEnabled).not.toHaveBeenCalledWith(false)
    expect(selected()).toEqual(['a'])
  })

  it('a camera that knows no hand-over (a stand-in made by a cast) is pressed without a throw', () => {
    watchCamera()
    expect(() => click(...EMPTY)).not.toThrow()
  })

  describe('a shape that is itself locked is ground to a drag and a shape to a tap', () => {
    beforeEach(() => {
      useDoc.getState().updateNode('a', { locked: true })
      scene = onShape('a')
    })

    it('a plain drag from it is handed to the camera as a pan: no box, nothing moves, the selection stays', () => {
      const camera = watchHandOver()
      select(['b'])
      pressAndDrag(0, 0, 80, 80)
      expect(camera.leftDragMoves.mock.calls).toEqual([['pan']])
      expect(camera.setInputEnabled).not.toHaveBeenCalledWith(false)
      expect(ui().gesture).toBeNull()
      expect(useVisuals.getState().marquee).toBeNull()
      fire('pointerup', 80, 80)
      expect(selected()).toEqual(['b'])
      expect(pos('a')).toEqual({ x: 0, z: 0 })
    })

    it('a tap selects it, so that it can be unlocked, and with Shift adds it', () => {
      select(['b'])
      click(0, 0)
      expect(selected()).toEqual(['a'])
      select(['b'])
      click(0, 0, { shiftKey: true })
      expect(selected()).toEqual(['b', 'a'])
    })

    it('a tap on one shape of a group selects the whole group, a tap again that one shape; Shift adds the group and takes one shape off', () => {
      useDoc.getState().apply((d) => void group(d, ['a', 'b'], 'u1'))
      click(0, 0)
      expect(selected()).toEqual(['b', 'a'])
      click(0, 0)
      expect(selected()).toEqual(['a'])
      select(['c'])
      click(0, 0, { shiftKey: true })
      expect(selected()).toEqual(['c', 'b', 'a'])
      click(0, 0, { shiftKey: true })
      expect(selected()).toEqual(['c', 'b'])
    })

    it('in a drawing with no group a tap, and a tap with Shift, select what they selected before there were groups', () => {
      select(['b', 'c'])
      click(0, 0)
      expect(selected()).toEqual(['a'])
      select(['b', 'c'], ['ab'])
      click(0, 0, { shiftKey: true })
      expect(ui().selection).toEqual({ nodeIds: ['b', 'c', 'a'], edgeIds: ['ab'] })
      click(0, 0, { shiftKey: true })
      expect(ui().selection).toEqual({ nodeIds: ['b', 'c'], edgeIds: ['ab'] })
    })

    it('where the table gives the plain drag the box, the box is drawn from it as before, and the drag with the key pans', () => {
      kept.gestures = PAN_ON_MOD
      const camera = watchHandOver()
      pressAndDrag(0, 0, 80, 80)
      expect(ui().gesture).toBe('marquee')
      expect(camera.leftDragMoves).not.toHaveBeenCalled()
      fire('pointerup', 80, 80)
      pressAndDrag(0, 0, 80, 80, MOD)
      expect(camera.leftDragMoves.mock.calls).toEqual([['pan']])
      expect(ui().gesture).toBeNull()
      fire('pointerup', 80, 80, MOD)
      expect(pos('a')).toEqual({ x: 0, z: 0 })
    })

    it('a finger is never handed over', () => {
      const camera = watchHandOver()
      pressAndDrag(0, 0, 80, 80, { pointerType: 'touch' })
      fire('pointerup', 80, 80, { pointerType: 'touch' })
      expect(camera.leftDragMoves).not.toHaveBeenCalled()
    })

    it('a shape that is not locked is moved by the same drag, and the camera is handed nothing', () => {
      useDoc.getState().updateNode('a', { locked: false })
      const camera = watchHandOver()
      pressAndDrag(0, 0, 80, 80)
      expect(ui().gesture).toBe('move')
      expect(camera.leftDragMoves).not.toHaveBeenCalled()
      fire('pointerup', 80, 80)
    })
  })

  describe('where the press is not the empty place’s, the view is handed nothing', () => {
    const still = (press: () => void): void => {
      const camera = watchHandOver()
      press()
      expect(camera.leftDragMoves).not.toHaveBeenCalled()
    }

    it('a stage that takes no input', () => {
      useUI.setState({ exporting: true })
      still(() => pressAndDrag(-100, -60, 20, 60))
      useUI.setState({ exporting: false })
    })

    it('the Hand tool: the camera pans by its own map', () => {
      ui().setTool('hand')
      still(() => pressAndDrag(-100, -60, 20, 60))
    })

    it('the Connect tool', () => {
      ui().setTool('connect')
      still(() => pressAndDrag(-100, -60, 20, 60))
    })

    it('a shape armed for placing: the press is the shape’s', () => {
      // What the document says is under the pointer (jsdom cannot say): the stage.
      Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => canvas })
      ui().startPlacing({ kind: 'box' })
      still(() => click(...EMPTY))
      ui().setTool('select')
      Reflect.deleteProperty(document, 'elementFromPoint')
    })

    it('Alt held, in the 3D view and in the flat one: the camera’s own', () => {
      useUI.setState({ viewMode: '3d' })
      still(() => pressAndDrag(-100, -60, 20, 60, { altKey: true }))
      fire('pointerup', 20, 60)
      useUI.setState({ viewMode: '2d' })
      still(() => pressAndDrag(-100, -60, 20, 60, { altKey: true }))
    })

    it('a press that a handle, the view cube or a name tag claimed', () => {
      scene = onClaimant
      still(() => pressAndDrag(-100, -60, 20, 60))
    })

    it('a press on a shape: it moves the shape', () => {
      scene = onShape('a')
      still(() => pressAndDrag(0, 0, 60, 40))
      expect(ui().gesture).toBe('move')
      fire('pointerup', 60, 40)
    })

    it('the inside of a zone that is the whole selection: it moves the zone', () => {
      load([...SHAPES, { id: 'zone', kind: 'zone', x: 100, z: 900, size: { width: 400, depth: 300 } }])
      select(['zone'])
      still(() => pressAndDrag(60, 860, 160, 920))
      expect(ui().gesture).toBe('move')
      fire('pointerup', 160, 920)
    })
  })

  describe('and the double-click that drops a box', () => {
    /** Two presses at one place in quick succession, each dragged, as a browser reports them: with its double-click. */
    function twoDragsAtOnePlace(init: PointerEventInit = {}): void {
      for (let n = 0; n < 2; n++) {
        pressAndDrag(...EMPTY, EMPTY[0] + 140, EMPTY[1] + 60, init)
        fire('pointerup', EMPTY[0] + 140, EMPTY[1] + 60, init)
      }
      canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0, clientX: EMPTY[0], clientY: EMPTY[1] }))
    }

    it('is not made of two pans begun at one place: no shape is added', () => {
      const before = shapeCount()
      twoDragsAtOnePlace()
      expect(shapeCount()).toBe(before)
    })

    it('nor of two boxes begun at one place', () => {
      const before = shapeCount()
      twoDragsAtOnePlace(MOD)
      expect(shapeCount()).toBe(before)
    })

    it('still is two clicks that did not travel', () => {
      const before = shapeCount()
      doubleClick(...EMPTY)
      expect(shapeCount()).toBe(before + 1)
    })
  })

  describe('while presenting', () => {
    beforeEach(() => useUI.setState({ presenting: true }))
    afterEach(() => useUI.setState({ presenting: false }))

    /** The press as ../../commands/presentPointer.ts takes it: on the window, after the scene and the stage. */
    function pressTaken(x: number, y: number, init: PointerEventInit = {}): boolean {
      let taken = false
      const take = (e: Event): void => {
        taken = takePress(e as PointerEvent)
      }
      window.addEventListener('pointerdown', take, { once: true })
      fire('pointerdown', x, y, init)
      window.removeEventListener('pointerdown', take)
      return taken
    }

    it('a left drag from a shape is handed to the camera as a pan, and the press is taken: nothing moves, nothing is selected', () => {
      const camera = watchHandOver()
      scene = onShape('a')
      expect(pressTaken(0, 0)).toBe(true)
      fire('pointermove', 60, 40)
      fire('pointerup', 60, 40)
      expect(camera.leftDragMoves).toHaveBeenLastCalledWith('pan')
      // Never switched off, not for a moment: the camera lets go for good of a press it was switched off under,
      // and the view stood still under a drag begun on a shape (seen by a real pointer on the first cut).
      expect(camera.setInputEnabled).not.toHaveBeenCalled()
      expect(pos('a')).toEqual({ x: 0, z: 0 })
      expect(ui().gesture).toBeNull()
    })

    it('with the box’s key held the press is taken and the camera is kept out: no box before a room', () => {
      const camera = watchHandOver()
      expect(pressTaken(-100, -60, MOD)).toBe(true)
      fire('pointermove', 20, 60, MOD)
      expect(camera.leftDragMoves).not.toHaveBeenCalled()
      expect(camera.setInputEnabled).toHaveBeenLastCalledWith(false)
      expect(useVisuals.getState().marquee).toBeNull()
      fire('pointerup', 20, 60, MOD)
    })
  })
})

describe('connection dots are offered to a hand that points, not to what the view carries under a pointer at rest', () => {
  const scene = bridge as { root: unknown }
  let camera: THREE.PerspectiveCamera
  /** The view moves by itself: the glide after a drag is let go, a zoom, a move by a key. */
  const viewMoves = (): void => void camera.position.setX(camera.position.x + 40)

  beforeEach(() => {
    camera = new THREE.PerspectiveCamera(40, 16 / 9, 1, 10000)
    // The scene still holds what it says the pointer is on (`dropStaleHover` asks it).
    scene.root = { camera, internal: { hovered: new Map([['held', {}]]) } }
  })

  afterEach(() => {
    scene.root = null
  })

  it('a shape the view carried under the pointer is hovered and shows no dots; they come when the hand moves', () => {
    fire('pointermove', 500, 500, { buttons: 0 })
    viewMoves()
    nodePointerEnter('a')
    expect(ui().hoveredNodeId).toBe('a')
    expect(useVisuals.getState().dotHostId).toBeNull()
    fire('pointermove', 501, 500, { buttons: 0 })
    expect(useVisuals.getState().dotHostId).toBe('a')
  })

  it('the dots the hand was given stay while the view moves and their shape is still under the pointer', () => {
    fire('pointermove', 0, 0, { buttons: 0 })
    nodePointerEnter('a')
    dotHover('a', 'e')
    viewMoves()
    dotHover('a', null)
    expect(useVisuals.getState().dotHostId).toBe('a')
  })

  it('a dot the view left lit far from the pointer is let go at the hand’s next move, wherever that move lands', () => {
    fire('pointermove', 0, 0, { buttons: 0 })
    nodePointerEnter('a')
    dotHover('a', 'w')
    nodePointerLeave('a')
    expect(useVisuals.getState().dotHostId).toBe('a')
    viewMoves()
    fire('pointermove', 0, -52, { buttons: 0 })
    expect(useVisuals.getState().dotHostId).toBeNull()
  })
})

describe('the line of a loop under a press', () => {
  /** The drawn line of a loop, a little over the base layer and clear of every shape: from (100, 500) east to (600, 500). */
  const LINE: Vec3[] = [
    { x: 100, y: 4, z: 500 },
    { x: 600, y: 4, z: 500 },
  ]
  const picked = () => ui().pickedHomeLoopId

  beforeEach(() => {
    useUI.setState({ pickedHomeLoopId: null, presenting: false })
    // West of 350 the line is the way out of the loop, east of it the way back.
    setHomeLoopProbe((x, y) => (x >= 100 && x <= 600 && Math.abs(y - 500) <= 7 ? { id: 'h1', piece: LINE, trip: x < 350 ? 'out' : 'back' } : null))
  })
  afterEach(() => {
    setHomeLoopProbe(null)
    useUI.setState({ pickedHomeLoopId: null, presenting: false })
  })

  it('a click on a loop picks it and empties the selection; selecting a shape lets it go', () => {
    select(['a'], ['ab'])
    click(300, 503)
    expect(picked()).toBe('h1')
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    scene = onShape('b')
    click(300, 0)
    expect(selected()).toEqual(['b'])
    expect(picked()).toBeNull()
  })

  it('a click on empty space lets a picked loop go, and with Shift held keeps it', () => {
    click(300, 503)
    click(...EMPTY, { shiftKey: true })
    expect(picked()).toBe('h1')
    click(...EMPTY)
    expect(picked()).toBeNull()
  })

  it('a finger that taps a loop picks it', () => {
    click(300, 503, { pointerType: 'touch' })
    expect(picked()).toBe('h1')
  })

  it('says whether a click where the pointer is would pick a loop: a connection dot beside the line asks', () => {
    fire('pointermove', 300, 503, { buttons: 0 })
    expect(loopUnderPointer()).toBe(true)
    fire('pointermove', 300, 520, { buttons: 0 })
    expect(loopUnderPointer()).toBe(false)
    // Shift keeps what is selected and picks no loop: there the dot has the press as far as it reaches.
    fire('pointermove', 300, 503, { buttons: 0, shiftKey: true })
    expect(loopUnderPointer()).toBe(false)
    // In front of a room nothing is picked.
    fire('pointermove', 300, 503, { buttons: 0 })
    useUI.setState({ presenting: true })
    expect(loopUnderPointer()).toBe(false)
  })

  it('a loop under a shape or a connector is not picked through it', () => {
    // A shape on a locked layer lies over the line: it takes no press, and the press reaches the stage.
    load([...SHAPES, { id: 'lid', x: 300, z: 500, layerId: 'upper' }], [['ab', 'a', 'b']])
    useDoc.getState().updateLayer('upper', { locked: true })
    scene = onShape('lid')
    click(300, 503)
    expect(picked()).toBeNull()
    // Beside the shape the line is seen, and picked.
    scene = null
    click(520, 503)
    expect(picked()).toBe('h1')
    // A connector that lies over the line takes the press: the stage is not asked.
    setHomeLoopProbe(() => ({ id: 'h1', piece: [{ x: 100, y: 4, z: 0 }, { x: 200, y: 4, z: 0 }], trip: 'out' }))
    scene = onConnector('ab')
    click(150, 0)
    expect(ui().selection.edgeIds).toEqual(['ab'])
    expect(picked()).toBeNull()
  })

  it('a press on a loop that travels does what it does on empty space', () => {
    // By the table of gestures a plain drag moves the view: what is picked stays, and the drag picks nothing.
    pressAndDrag(300, 503, 360, 560)
    expect(ui().gesture).toBeNull()
    fire('pointerup', 360, 560)
    expect(picked()).toBeNull()
    click(300, 503)
    pressAndDrag(...EMPTY, 760, 760)
    fire('pointerup', 760, 760)
    expect(picked()).toBe('h1')
    // With Cmd or Ctrl the box is drawn, from the line as from empty space: it lets the pick go and picks nothing.
    pressAndDrag(300, 503, 360, 560, MOD)
    expect(ui().gesture).toBe('marquee')
    expect(picked()).toBeNull()
    fire('pointerup', 360, 560, MOD)
    expect(picked()).toBeNull()
  })

  it('with Shift or Option held a click on a loop picks nothing and the selection stays', () => {
    select(['a'])
    click(300, 503, { shiftKey: true })
    click(300, 503, { altKey: true })
    expect(picked()).toBeNull()
    expect(selected()).toEqual(['a'])
  })

  it('two clicks on a loop drop no box there: they pick it and open the text of the trip under the pointer', () => {
    const before = shapeCount()
    doubleClick(300, 503)
    expect(shapeCount()).toBe(before)
    expect(picked()).toBe('h1')
    expect(ui().editing).toEqual({ type: 'loop', id: 'h1', trip: 'out' })
    ui().setEditing(null)
    doubleClick(520, 503)
    expect(ui().editing).toEqual({ type: 'loop', id: 'h1', trip: 'back' })
    ui().setEditing(null)
    doubleClick(...EMPTY)
    expect(shapeCount()).toBe(before + 1)
    expect(ui().editing?.type).not.toBe('loop')
  })

  it('two clicks on a loop open no text with Shift held, in front of a room, or after a click on the loop and one beside it', () => {
    // With Shift held no loop is found: the two clicks are on empty space, as before.
    doubleClick(300, 503, { shiftKey: true })
    expect(ui().editing?.type).not.toBe('loop')
    ui().setEditing(null)
    useUI.setState({ presenting: true })
    doubleClick(300, 503)
    expect(ui().editing?.type).not.toBe('loop')
    useUI.setState({ presenting: false })
    ui().setEditing(null)
    // Clear of the boxes that those clicks dropped on the line.
    const before = shapeCount()
    click(520, 503)
    click(520, 540)
    canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0, clientX: 520, clientY: 540 }))
    expect([ui().editing, shapeCount()]).toEqual([null, before])
  })

  it('inside a selected zone a click on a loop picks it, and a drag from there moves the zone', () => {
    load([...SHAPES, { id: 'zone', kind: 'zone', x: 300, z: 500, size: { width: 400, depth: 300 } }])
    select(['zone'])
    click(300, 503)
    expect(picked()).toBe('h1')
    expect(selected()).toEqual([])
    select(['zone'])
    const was = { ...pos('zone') }
    pressAndDrag(300, 503, 340, 543)
    fire('pointerup', 340, 543)
    expect(pos('zone')).not.toEqual(was)
    expect(picked()).toBeNull()
  })

  it('another tool and a stage in front of a room pick no loop', () => {
    ui().setTool('hand')
    click(300, 503)
    ui().setTool('connect')
    click(300, 503)
    ui().setTool('select')
    useUI.setState({ presenting: true })
    click(300, 503)
    expect(picked()).toBeNull()
  })
})

describe('the name of a layer where a connector runs across it', () => {
  // The connector from 'a' to 'b' runs along z = 0 from x = 80 to x = 220. The name of a layer lies across it on
  // the screen: its plate from x = 130 to x = 170 and from y = -8 to y = 8, on the plane the shapes stand on.
  // The scene finds the connector a hair before the name, and the name within eight pixels of its plate too.
  const onPlate = (x: number, y: number): boolean => x >= 130 && x <= 170 && Math.abs(y) <= 8
  let forgetName = () => {}
  /** The presses that the name took. */
  let named: PointerEvent[] = []

  type Pressed = (e: ThreeEvent<PointerEvent>) => void
  /** The name's own press (NameTab.tsx): the main button's is the name's, and nothing behind it hears of it. */
  const name: Pressed = (e) => {
    named.push(e.nativeEvent)
    if (e.nativeEvent.button !== 0) return
    e.stopPropagation()
    claimPointer(e)
  }
  const connector =
    (id: ID): Pressed =>
    (e) =>
      edgePointerDown(e, id)
  const shape =
    (id: ID): Pressed =>
    (e) =>
      nodePointerDown(e, id)
  /** What lies under the pointer, nearest first, called the way react-three-fiber calls it: each hears of the press unless one in front of it has stopped it. */
  function under(...objects: Pressed[]): (e: Event) => void {
    return (e) => {
      if (e.type !== 'pointerdown') return
      let stopped = false
      for (const object of objects) {
        if (stopped) return
        const stopPropagation = vi.fn(() => {
          stopped = true
        })
        handed.push({ stopPropagation })
        object({ nativeEvent: e, stopPropagation } as unknown as ThreeEvent<PointerEvent>)
      }
    }
  }

  beforeEach(() => {
    named = []
    // The plate lies 5000 along the pointer's ray, which comes straight down from that high.
    forgetName = registerName('upper', (raycaster) => (onPlate(raycaster.ray.origin.x, raycaster.ray.origin.z) ? 5000 : null))
  })
  afterEach(() => {
    edgePointerLeave('ab')
    forgetName()
  })

  it('a press on the name is the name\'s: the connector is not selected, no end of it is taken hold of and its line is not pulled', () => {
    select(['b'])
    scene = under(connector('ab'), name)
    click(150, 3)
    expect(named).toHaveLength(1)
    expect(handed[0].stopPropagation).not.toHaveBeenCalled()
    expect(ui().selection).toEqual({ nodeIds: ['b'], edgeIds: [] })
    expect(startEndDrag).not.toHaveBeenCalled()
    expect(startLinePull).not.toHaveBeenCalled()
    // Dead on the line, and on the last pixels of the plate, too.
    click(150, 0)
    click(130, -8)
    expect(named).toHaveLength(3)
    expect(ui().selection).toEqual({ nodeIds: ['b'], edgeIds: [] })
    expect(useDoc.getState().past).toHaveLength(0)
  })

  it('a drag that begins on the name is the name\'s: it pulls no line, moves nothing and draws no box', () => {
    vi.mocked(startLinePull).mockReturnValue(true)
    scene = under(connector('ab'), name)
    pressAndDrag(150, 3, 200, 90)
    expect(named).toHaveLength(1)
    expect(ui().gesture).toBeNull()
    expect(useVisuals.getState().marquee).toBeNull()
    fire('pointerup', 200, 90)
    expect(startLinePull).not.toHaveBeenCalled()
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(useDoc.getState().past).toHaveLength(0)
  })

  it('beside the name the connector takes the press as it did, within the reach of the name\'s edge and beyond it', () => {
    scene = under(connector('ab'), name)
    // Six pixels past the end of the plate: the scene still finds the name there, behind the connector.
    click(176, 3)
    expect(named).toEqual([])
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['ab'] })
    ui().clearSelection()
    scene = onConnector('ab')
    click(100, 0)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['ab'] })
    // A drag there pulls the line as ever.
    ui().clearSelection()
    vi.mocked(startLinePull).mockClear()
    vi.mocked(startLinePull).mockReturnValue(true)
    scene = under(connector('ab'), name)
    pressAndDrag(176, 3, 200, 90)
    fire('pointerup', 200, 90)
    expect(startLinePull).toHaveBeenCalledTimes(1)
    expect(named).toEqual([])
  })

  it('the connector is not lit, and says nothing of a pull, while the pointer is on the name; beside the name it is and does', () => {
    vi.mocked(pullAt).mockReturnValue({ kind: 'slide', axis: 'x', at: { x: 150, y: 0, z: 0 }, leg: 0, station: 70 })
    edgePointerEnter('ab')
    fire('pointermove', 150, 3)
    expect(ui().hoveredEdgeId).toBeNull()
    expect(useVisuals.getState().pullCursor).toBeNull()
    fire('pointermove', 176, 3)
    expect(ui().hoveredEdgeId).toBe('ab')
    expect(useVisuals.getState().pullCursor).toBe('ns-resize')
    fire('pointermove', 160, -2)
    expect(ui().hoveredEdgeId).toBeNull()
    expect(useVisuals.getState().pullCursor).toBeNull()
  })

  it('a double click on the name opens nothing of the connector and selects nothing', () => {
    scene = (e) => (e.type === 'pointerdown' ? under(connector('ab'), name)(e) : edgeDoubleClick(three(e as MouseEvent), 'ab'))
    doubleClick(150, 3)
    expect(named).toHaveLength(2)
    expect(ui().dialog).toBeNull()
    expect(ui().editing).toBeNull()
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(shapeCount()).toBe(3)
    // Beside the name the double click opens the connector's options as ever.
    doubleClick(176, 3)
    expect(ui().dialog).toBe(OPTIONS)
    expect(ui().selection).toMatchObject({ nodeIds: [], edgeIds: ['ab'] })
  })

  it('over a shape and over an empty place the name takes the press, as it did: it is the nearer of the two', () => {
    select(['b'])
    scene = under(name, shape('a'))
    click(0, 0)
    expect(named).toHaveLength(1)
    expect(selected()).toEqual(['b'])
    scene = under(name)
    pressAndDrag(...EMPTY, 760, 760)
    expect(ui().gesture).toBeNull()
    expect(useVisuals.getState().marquee).toBeNull()
    fire('pointerup', 760, 760)
    expect(named).toHaveLength(2)
    expect(selected()).toEqual(['b'])
  })

  it('where a shape stands between the connector and the name, the shape is what is seen there and not the name: the connector keeps its press', () => {
    load(
      [...SHAPES, { id: 'c', x: 300, z: 300 }, { id: 'far', x: 600, z: 300, layerId: 'upper' }],
      [['over', 'up', 'far']],
    )
    // The connector of the upper layer runs along z = 300 over the shape 'c', and under 'c' lies a name.
    const forget = registerName('base', (raycaster) => (Math.abs(raycaster.ray.origin.x - 300) <= 30 && Math.abs(raycaster.ray.origin.z - 300) <= 8 ? 5001 : null))
    try {
      scene = under(connector('over'), shape('c'), name)
      click(300, 300)
      expect(named).toEqual([])
      expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['over'] })
    } finally {
      forget()
    }
  })

  it('the other button, the Hand tool and the Connect tool are as they were on a name over a connector: the connector lets the press through', () => {
    scene = under(connector('ab'), name)
    click(150, 3, { button: 2, buttons: 2 })
    expect(handed[0].stopPropagation).not.toHaveBeenCalled()
    expect(named).toHaveLength(1)
    ui().setTool('hand')
    click(150, 3)
    expect(handed[2].stopPropagation).not.toHaveBeenCalled()
    ui().setTool('connect')
    click(150, 3)
    expect(handed[4].stopPropagation).not.toHaveBeenCalled()
    expect(named).toHaveLength(3)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(ui().gesture).toBeNull()
    expect(useDoc.getState().past).toHaveLength(0)
  })

  it('a name that has gone covers nothing: the connector takes the press where the name lay', () => {
    forgetName()
    scene = onConnector('ab')
    click(150, 3)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['ab'] })
  })
})

describe('the text of a loop under a press', () => {
  /** Where the sight meets the plate of the text: over the shape `b`, which the text is seen in front of. */
  const ON_PLATE: Vec3 = { x: 300, y: 200, z: 0 }
  const picked = () => ui().pickedHomeLoopId
  /** The pointer is over the text of a loop that is drawn in front of this shape: the scene tells the text first, and the shape only where the text let the press through. */
  function onTextBefore(id: ID): (e: Event) => void {
    return (e) => {
      const told = three(e as PointerEvent & MouseEvent)
      if (e.type === 'pointerdown') homeLoopTextPointerDown(told)
      else homeLoopTextDoubleClick(told)
      if ((told as unknown as (typeof handed)[number]).stopPropagation.mock.calls.length === 0) onShape(id)(e)
    }
  }

  beforeEach(() => {
    useUI.setState({ pickedHomeLoopId: null, presenting: false })
    // Whoever draws the loops answers the text there as it answers a line: the loop, the trip of the text, and the place on the plate.
    setHomeLoopProbe((x, y) => (Math.abs(x - 300) <= 30 && Math.abs(y) <= 10 ? { id: 'h1', piece: [ON_PLATE, ON_PLATE], trip: 'back' } : null))
    scene = onTextBefore('b')
  })
  afterEach(() => {
    setHomeLoopProbe(null)
    useUI.setState({ pickedHomeLoopId: null, presenting: false })
  })

  it('a click on a text that is seen in front of a shape picks the loop: the shape behind it hears nothing and is not selected', () => {
    select(['a'])
    click(300, 0)
    expect(picked()).toBe('h1')
    expect(selected()).toEqual([])
    expect(pos('b')).toEqual({ x: 300, z: 0 })
  })

  it('two clicks on a text that is seen in front of a shape open the text of its trip: no options of the shape, no new shape', () => {
    const before = shapeCount()
    doubleClick(300, 0)
    expect(ui().editing).toEqual({ type: 'loop', id: 'h1', trip: 'back' })
    expect(picked()).toBe('h1')
    expect(ui().dialog).toBeNull()
    expect(selected()).toEqual([])
    expect(shapeCount()).toBe(before)
  })

  it('a press on the text that travels moves no shape behind the text', () => {
    pressAndDrag(300, 0, 380, 80)
    expect(ui().gesture).not.toBe('move')
    fire('pointerup', 380, 80)
    expect(pos('b')).toEqual({ x: 300, z: 0 })
  })

  it('where a press picks no loop the text lets it through to the shape behind it: with Shift held and with another tool', () => {
    click(300, 0, { shiftKey: true })
    expect(selected()).toEqual(['b'])
    expect(picked()).toBeNull()
    // The Connect tool draws a connector out of the shape, through the text.
    ui().setTool('connect')
    pressAndDrag(300, 0, 380, 80)
    expect(ui().gesture).toBe('connect')
    fire('pointerup', 380, 80)
    ui().setTool('select')
    expect(picked()).toBeNull()
  })

  it('a text that a shape hides takes no press from the shape, and two clicks there open the options of the shape', () => {
    // The plate stands on the floor under the shape: the shape is in front of it.
    setHomeLoopProbe(() => ({ id: 'h1', piece: [{ x: 300, y: 4, z: 0 }, { x: 300, y: 4, z: 0 }], trip: 'back' }))
    doubleClick(300, 0)
    expect(selected()).toEqual(['b'])
    expect(picked()).toBeNull()
    expect(ui().editing).toBeNull()
    expect(ui().dialog).toBe(OPTIONS)
  })

  it('a click on the text and then one beside it, on the shape, are no two clicks on the text: no text opens', () => {
    click(300, 0)
    expect(picked()).toBe('h1')
    click(300, 30)
    canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0, clientX: 300, clientY: 30 }))
    expect(ui().editing).toBeNull()
    expect(selected()).toEqual(['b'])
  })
})

describe('the pointer on the plate that the name of a shape is read on', () => {
  // The plate of 'b' lies over the body of 'a' and over the connector between them.
  beforeEach(() => {
    nodePointerEnter('a')
    edgePointerEnter('ab')
    namePointerEnter('b')
  })
  afterEach(() => {
    namePointerLeave('b')
    nodePointerLeave('a')
    nodePointerLeave('b')
    edgePointerLeave('ab')
  })

  it('points at that shape, and at what is behind the plate once the plate is left', () => {
    fire('pointermove', 0, 0, { buttons: 0 })
    expect([ui().hoveredNodeId, ui().hoveredEdgeId]).toEqual(['b', null])
    namePointerLeave('b')
    expect(ui().hoveredNodeId).toBe('a')
  })

  it('still points at the shape where the pointer leaves the plate for its body, and the other way round', () => {
    nodePointerLeave('a')
    edgePointerLeave('ab')
    nodePointerEnter('b')
    namePointerLeave('b')
    expect(ui().hoveredNodeId).toBe('b')
    namePointerEnter('b')
    nodePointerLeave('b')
    expect(ui().hoveredNodeId).toBe('b')
  })

  it('points at what is behind the plate of a shape that does not react', () => {
    useDoc.getState().updateNode('b', { layerId: 'upper' })
    useDoc.getState().updateLayer('upper', { locked: true })
    namePointerLeave('b')
    namePointerEnter('b')
    expect(ui().hoveredNodeId).toBe('a')
  })
})

describe('the hover when a drag of many shapes ends', () => {
  const ids = Array.from({ length: 300 }, (_, i) => `g${i}`)
  /** Three hundred selected shapes in a grid, each joined to the next, the pointer on the first, dragged and routed as the stage draws each step. */
  const dragAll = (): void => {
    load(
      ids.map((id, i) => ({ id, x: (i % 20) * 260, z: Math.floor(i / 20) * 200 })),
      ids.slice(1).map((id, i) => [`c${i}`, ids[i], id]),
    )
    getRoutes(doc())
    select(ids)
    nodePointerEnter('g0')
    scene = onShape('g0')
    pressAndDrag(0, 0, 40, 40)
    getRoutes(doc())
    built.routes = 0
  }

  it('builds no route while the pointer rests on a shape with no connector under it, and the shape is hovered', () => {
    dragAll()
    fire('pointerup', 40, 40)
    expect(pos('g0')).not.toEqual({ x: 0, z: 0 })
    expect(ui().hoveredNodeId).toBe('g0')
    expect(built.routes).toBe(0)
  })

  it('with a connector within reach of the pointer that rests on the shape, builds no route: the connector is read where it is drawn, and what is hovered is the same before and after the last part', () => {
    dragAll()
    edgePointerEnter('c0')
    fire('pointerup', 40, 40)
    expect(built.routes).toBe(0)
    const hovered = () => [ui().hoveredNodeId, ui().hoveredEdgeId]
    expect(hovered()).toEqual(['g0', null])
    // The parts as the stage has them worked out, and the pointer judged again after each.
    let parts = 0
    for (let left = 1; left > 0; parts++) {
      left = dragOfShapes.part()
      fire('pointermove', 40, 40, { buttons: 0 })
      expect(hovered()).toEqual(['g0', null])
    }
    expect(parts).toBe(Math.ceil((ids.length - 1) / ROUTES_IN_PARTS.each))
    expect(built.routes).toBe(ids.length - 1)
  })

  /** The release of `dragAll`, then the pointer leaves the shape for the line of the first connector: `along` of the way from its first point to its last. */
  const ontoFirstLine = (along: number): { x: number; y: number } => {
    fire('pointerup', 40, 40)
    const { points } = dragOfShapes.drawn(doc()).get('c0')!
    const [from, to] = [points[0], points[points.length - 1]]
    const at = { x: from.x + (to.x - from.x) * along, y: from.z + (to.z - from.z) * along }
    nodePointerLeave('g0')
    edgePointerEnter('c0')
    scene = onConnector('c0')
    fire('pointermove', at.x, at.y, { buttons: 0 })
    return at
  }
  /** What the pointer shows of the connector under it. */
  const shown = () => ({ hovered: ui().hoveredEdgeId, end: useVisuals.getState().hotEnd, cursor: useVisuals.getState().pullCursor })
  /** The parts as the stage has them worked out, the pointer judged again after each: what it showed after each. */
  const throughTheParts = (at: { x: number; y: number }): Array<ReturnType<typeof shown>> => {
    const seen = []
    for (let left = 1; left > 0; ) {
      left = dragOfShapes.part()
      fire('pointermove', at.x, at.y, { buttons: 0 })
      seen.push(shown())
    }
    return seen
  }
  const parts = Math.ceil((ids.length - 1) / ROUTES_IN_PARTS.each)

  it('a pointer that comes onto the line of a connector before the last part builds no route: the connector is hovered and the pointer says what a pull would do, the same after every part', () => {
    vi.mocked(pullAt).mockReturnValue({ kind: 'slide', axis: 'x', at: { x: 0, y: 0, z: 0 }, leg: 0, station: 0 })
    dragAll()
    const at = ontoFirstLine(0.5)
    const first = shown()
    expect(first).toEqual({ hovered: 'c0', end: null, cursor: 'ns-resize' })
    expect(built.routes).toBe(0)
    expect(throughTheParts(at)).toEqual(Array(parts).fill(first))
    expect(built.routes).toBe(ids.length - 1)
  })

  it('on the last pixels of that line its end is lit where the line is drawn, with no route built, and stays lit after every part', () => {
    dragAll()
    const at = ontoFirstLine(0.03)
    const first = shown()
    expect(first).toEqual({ hovered: 'c0', end: { edgeId: 'c0', end: 'source' }, cursor: null })
    expect(built.routes).toBe(0)
    expect(throughTheParts(at)).toEqual(Array(parts).fill(first))
  })

  it('a press on that line between two parts has every route worked out at once, and the parts are over', () => {
    dragAll()
    const at = ontoFirstLine(0.5)
    dragOfShapes.part()
    expect(built.routes).toBe(ROUTES_IN_PARTS.each)
    fire('pointerdown', at.x, at.y)
    expect(built.routes).toBe(ids.length - 1)
    expect(dragOfShapes.part()).toBe(0)
    fire('pointerup', at.x, at.y)
  })

  it('what a pull would do is asked of the line as it is drawn', () => {
    dragAll()
    ontoFirstLine(0.5)
    expect(vi.mocked(pullAt).mock.lastCall?.[3]).toBe(dragOfShapes.drawn(doc()).get('c0'))
  })
})

describe('the loop that a click would pick lights where the pointer rests', () => {
  /** The drawn line of a loop, a little over the base layer and clear of every shape: from (100, 500) east to (600, 500). */
  const LINE: Vec3[] = [
    { x: 100, y: 4, z: 500 },
    { x: 600, y: 4, z: 500 },
  ]
  const probe = vi.fn((x: number, y: number) => (x >= 100 && x <= 600 && Math.abs(y - 500) <= 7 ? { id: 'h1', piece: LINE, trip: 'out' as const } : null))
  const lit = () => useVisuals.getState().litHomeLoopId
  const move = (x: number, y: number, init: PointerEventInit = {}): void => fire('pointermove', x, y, { buttons: 0, ...init })
  /** The pointer has rested: the wait for it has run out. */
  const rest = (): void => {
    vi.advanceTimersByTime(REST_MS)
  }
  /** The pointer comes to rest on the line, and the loop is lit. */
  const lightIt = (): void => {
    move(300, 503)
    rest()
    expect(lit()).toBe('h1')
    probe.mockClear()
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    useUI.setState({ pickedHomeLoopId: null, presenting: false })
    probe.mockClear()
    setHomeLoopProbe(probe)
  })
  afterEach(() => {
    setHomeLoopProbe(null)
    setWorkProbe(null)
    setOnRimArrow(false)
    sayOfModel({ pointerOn: false })
    useVisuals.setState({ hotDot: null })
    useHandleState.setState({ hovered: null })
    useUI.setState({ pickedHomeLoopId: null, presenting: false, exporting: false })
    vi.useRealTimers()
  })

  it('the probe is asked once where the pointer rests, however many moves brought it there, and not again while it stays', () => {
    for (const x of [200, 240, 280, 300]) move(x, 503)
    expect(probe).not.toHaveBeenCalled()
    expect(lit()).toBeNull()
    rest()
    expect(probe).toHaveBeenCalledTimes(1)
    expect(lit()).toBe('h1')
    rest()
    expect(probe).toHaveBeenCalledTimes(1)
  })

  it('the light stands while the pointer stays within the allowance of a click and goes as it moves on; off the line nothing lights', () => {
    lightIt()
    move(301, 504)
    expect(lit()).toBe('h1')
    move(330, 503)
    expect(lit()).toBeNull()
    expect(probe).not.toHaveBeenCalled()
    rest()
    expect(lit()).toBe('h1')
    move(330, 560)
    rest()
    expect(lit()).toBeNull()
  })

  it.each<[string, () => void, PointerEventInit?]>([
    ['with another tool', () => ui().setTool('connect')],
    ['with the Hand tool', () => ui().setTool('hand')],
    ['in front of a room', () => useUI.setState({ presenting: true })],
    ['while a picture is taken', () => useUI.setState({ exporting: true })],
    ['with Shift held', () => {}, { shiftKey: true }],
    ['with Option held', () => {}, { altKey: true }],
    ['for a finger', () => {}, { pointerType: 'touch' }],
    ['with a button held down', () => {}, { buttons: 1 }],
    ['with a shape under the pointer', () => nodePointerEnter('a')],
    ['with a connector under the pointer', () => useUI.setState({ hoveredEdgeId: 'ab' })],
    ['on a connection dot', () => useVisuals.setState({ hotDot: { nodeId: 'a', side: 'n' } })],
    ['on a piece of work of a run', () => setWorkProbe(() => true)],
    ['on a handle of what is selected', () => useHandleState.setState({ hovered: 'resize:ne' })],
    ['on an arrow from outside', () => setOnRimArrow(true)],
    ['on the small 3D model of a shape', () => sayOfModel({ pointerOn: true })],
  ])('%s the probe is not asked at all and nothing lights', (_state, enter, init) => {
    enter()
    move(300, 503, init)
    rest()
    move(302, 503, init)
    rest()
    expect(probe).not.toHaveBeenCalled()
    expect(lit()).toBeNull()
  })

  it.each<[string, () => void]>([
    ['the pointer leaving the stage', () => stage.dispatchEvent(new PointerEvent('pointerleave'))],
    ['another tool', () => ui().setTool('hand')],
    ['the other view', () => useUI.setState({ viewMode: '3d' })],
    ['a room in front', () => useUI.setState({ presenting: true })],
    ['a change of the drawing', () => useDoc.getState().addNode({ id: 'new', layerId: 'base', kind: 'box', x: 0, z: -400, label: 'New' })],
    ['another drawing', () => useDoc.getState().setDocument(structuredClone(doc()))],
    ['a move of the view under the pointer', () => cameraMoved()],
    ['a shape that the scene finds under the pointer', () => nodePointerEnter('a')],
    ['Shift', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true }))],
    ['the window losing focus', () => window.dispatchEvent(new Event('blur'))],
  ])('%s takes the light away, and asks nothing', (_what, happens) => {
    lightIt()
    happens()
    expect(lit()).toBeNull()
    expect(probe).not.toHaveBeenCalled()
    // Nothing waits either: the next move of the hand judges anew.
    rest()
    expect(probe).not.toHaveBeenCalled()
  })

  it('on the name of a layer the probe is not asked at all and nothing lights: a press there is the name\'s; beside the name the loop lights', () => {
    useUI.setState({ viewMode: '3d' })
    const forget = registerName('base', (raycaster) => (Math.abs(raycaster.ray.origin.x - 300) <= 30 && Math.abs(raycaster.ray.origin.z - 503) <= 8 ? 5001 : null))
    try {
      move(300, 503)
      rest()
      expect(probe).not.toHaveBeenCalled()
      expect(lit()).toBeNull()
      move(400, 503)
      rest()
      expect(lit()).toBe('h1')
    } finally {
      forget()
    }
  })

  it('a press takes the light away and asks once for itself what its click picks', () => {
    lightIt()
    fire('pointerdown', 300, 503)
    expect(lit()).toBeNull()
    expect(probe).toHaveBeenCalledTimes(1)
    fire('pointerup', 300, 503)
    rest()
    expect(ui().pickedHomeLoopId).toBe('h1')
    expect(lit()).toBeNull()
    expect(probe).toHaveBeenCalledTimes(1)
  })

  it('the window loses focus: the light goes with the wait for a rest, so that nothing is asked and nothing lights after', () => {
    lightIt()
    window.dispatchEvent(new Event('blur'))
    expect(lit()).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
    // In the wait: the pointer has come onto the line and has not rested yet.
    move(340, 503)
    expect(vi.getTimerCount()).toBe(1)
    window.dispatchEvent(new Event('blur'))
    expect(vi.getTimerCount()).toBe(0)
    rest()
    expect(probe).not.toHaveBeenCalled()
    expect(lit()).toBeNull()
  })

  it('the least move of the pointer over something that is not the stage takes the light away; the same move on the stage keeps it', () => {
    const cover = document.createElement('div')
    document.body.append(cover)
    const moveOnCover = (x: number, y: number): boolean =>
      cover.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, buttons: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y }))
    try {
      lightIt()
      move(301, 503)
      expect(lit()).toBe('h1')
      moveOnCover(302, 503)
      expect(lit()).toBeNull()
      // Nothing waits either: a pointer at rest on the cover lights nothing.
      expect(vi.getTimerCount()).toBe(0)
      rest()
      expect(probe).not.toHaveBeenCalled()
    } finally {
      cover.remove()
    }
  })

  describe('a probe that fails', () => {
    const SAID = 'Could not find what is under the pointer'
    const failure = new Error('the probe broke')
    let said: ReturnType<typeof vi.spyOn>

    beforeEach(() => {
      said = vi.spyOn(console, 'error').mockImplementation(() => {})
    })
    afterEach(() => {
      said.mockRestore()
    })

    it('once, finds no loop that once: the next rest lights the loop, a click on its line picks it, and the failure is said once', () => {
      const failsOnce = vi.fn((x: number, y: number) => probe(x, y)).mockImplementationOnce(() => {
        throw failure
      })
      setHomeLoopProbe(failsOnce)
      move(300, 503)
      rest()
      expect(lit()).toBeNull()
      move(340, 503)
      rest()
      expect(failsOnce).toHaveBeenCalledTimes(2)
      expect(lit()).toBe('h1')
      click(340, 503)
      rest()
      expect(ui().pickedHomeLoopId).toBe('h1')
      expect(said.mock.calls).toEqual([[SAID, failure]])
    })

    it('at every ask costs one ask a rest and one a press, throws nothing, and is said once for each probe that is set; a press on empty space lets the selection go and a press on a shape selects it', () => {
      const failsAlways = vi.fn((): null => {
        throw failure
      })
      setHomeLoopProbe(failsAlways)
      for (let rests = 0; rests < 50; rests++) {
        move(200 + 4 * rests, 503)
        rest()
      }
      expect(failsAlways).toHaveBeenCalledTimes(50)
      expect(lit()).toBeNull()
      select(['a'])
      click(...EMPTY)
      expect(failsAlways).toHaveBeenCalledTimes(51)
      expect(selected()).toEqual([])
      scene = onShape('a')
      click(0, 0)
      expect(selected()).toEqual(['a'])
      expect(said.mock.calls).toEqual([[SAID, failure]])
      // The same probe set anew is said anew, once.
      scene = null
      setHomeLoopProbe(failsAlways)
      move(300, 503)
      rest()
      move(340, 503)
      rest()
      expect(said.mock.calls).toEqual([
        [SAID, failure],
        [SAID, failure],
      ])
    })
  })
})

describe('another drawing opens while something is in hand', () => {
  const inHand = (): boolean => {
    const { connection, homeLoopDraft, marquee } = useVisuals.getState()
    return ui().gesture !== null || connection !== null || homeLoopDraft !== null || marquee !== null
  }
  const onEastDotOfA = (e: Event): void => {
    if (e.type === 'pointerdown') dotPointerDown(three(e as PointerEvent), 'a', 'e')
  }
  /** Each thing a hand can hold: its tool, the presses and moves up to mid way, and the release. */
  const HELD: Array<[string, 'select' | 'connect', () => void, () => void]> = [
    ['a loop drawn with the Connector tool', 'connect', () => ((scene = onShape('a')), pressAndDrag(0, 0, 300, 0, MOD)), () => fire('pointerup', 300, 0, MOD)],
    ['a connector drawn with the Connector tool', 'connect', () => ((scene = onShape('a')), pressAndDrag(0, 0, 300, 0)), () => fire('pointerup', 300, 0)],
    ['the first of the two clicks of the Connector tool', 'connect', () => ((scene = onShape('a')), click(0, 0)), () => ((scene = onShape('b')), click(300, 0))],
    ['a connector drawn out of a dot', 'select', () => ((scene = onEastDotOfA), pressAndDrag(94, 0, 300, 0)), () => fire('pointerup', 300, 0)],
    ['a move of a shape', 'select', () => ((scene = onShape('a')), pressAndDrag(0, 0, 40, 200)), () => fire('pointerup', 40, 200)],
    ['a box drawn on empty space', 'select', () => pressAndDrag(600, 600, 800, 800, MOD), () => fire('pointerup', 800, 800, MOD)],
  ]

  it.each(HELD)('%s ends there: its marks go, letting go changes nothing in the drawing that opened, and the next press is a plain press', (_what, tool, begin, letGo) => {
    ui().setTool(tool)
    // The other drawing has shapes of the same ids at the same places, so a release would find its target there.
    const twin = { ...structuredClone(doc()), id: 'another' }
    begin()
    expect(inHand()).toBe(true)
    useDoc.getState().setDocument(twin)
    const opened = doc()
    expect(inHand()).toBe(false)
    letGo()
    expect(doc()).toBe(opened)
    expect(useDoc.getState().past).toHaveLength(0)
    expect(useDoc.getState().dirty).toBe(false)
    expect(useDoc.getState().inGesture()).toBe(false)
    // The Connector tool may hold a first click of its own by now: with the Select tool nothing is in hand.
    ui().setTool('select')
    expect(inHand()).toBe(false)
    scene = onShape('b')
    click(300, 0)
    expect(selected()).toEqual(['b'])
    expect(doc()).toBe(opened)
  })

  it('a change of the same drawing in the middle of a drag ends nothing: letting go lays the connector', () => {
    ui().setTool('connect')
    scene = onShape('a')
    pressAndDrag(0, 0, 300, 0)
    useDoc.getState().addNode({ id: 'new', layerId: 'base', kind: 'box', x: 0, z: -400, label: 'New' })
    expect(ui().gesture).toBe('connect')
    fire('pointerup', 300, 0)
    expect(Object.keys(doc().edges)).toHaveLength(3)
  })

  it('a moved shape that is let go after a drawing without it opened reports no error and moves nothing', () => {
    scene = onShape('a')
    pressAndDrag(0, 0, 40, 200)
    useDoc.getState().setDocument(createDocument('Another'))
    const opened = doc()
    // Counted the way the browser reports an error thrown in a listener.
    let reported = 0
    const onError = (e: ErrorEvent): void => {
      reported += 1
      e.preventDefault()
    }
    window.addEventListener('error', onError)
    try {
      fire('pointerup', 40, 200)
    } finally {
      window.removeEventListener('error', onError)
    }
    expect(reported).toBe(0)
    expect(doc()).toBe(opened)
    expect(useDoc.getState().past).toHaveLength(0)
  })

  describe('a shape of the left bar', () => {
    /** A button of the bar: it arms its shape as the press lands on it. */
    let button: HTMLElement
    const elementFromPoint = Object.getOwnPropertyDescriptor(document, 'elementFromPoint')
    beforeEach(() => {
      button = document.createElement('button')
      button.addEventListener('pointerdown', () => ui().startPlacing({ concept: 'database' }))
      document.body.append(button)
      // A shape that is armed asks what is under the pointer: the stage.
      Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => canvas })
    })
    afterEach(() => {
      button.remove()
      if (elementFromPoint) Object.defineProperty(document, 'elementFromPoint', elementFromPoint)
      else Reflect.deleteProperty(document, 'elementFromPoint')
    })

    it('carried out of the bar by a press that is still down, it is put down: the tool is Select and letting go over the stage drops nothing', () => {
      const twin = { ...structuredClone(doc()), id: 'another' }
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, buttons: 1, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: 20, clientY: 20 }))
      expect(ui().tool).toBe('place')
      useDoc.getState().setDocument(twin)
      const opened = doc()
      expect([ui().tool, ui().placing]).toEqual(['select', null])
      fire('pointerup', ...EMPTY)
      expect(doc()).toBe(opened)
      expect(shapeCount()).toBe(Object.keys(twin.nodes).length)
      expect(useDoc.getState().past).toHaveLength(0)
    })

    it('armed with no press down, it stays armed: the next click on the stage drops it into the drawing that opened', () => {
      const twin = { ...structuredClone(doc()), id: 'another' }
      click(20, 20)
      ui().startPlacing({ concept: 'database' })
      useDoc.getState().setDocument(twin)
      expect(ui().tool).toBe('place')
      click(...EMPTY)
      expect(shapeCount()).toBe(Object.keys(twin.nodes).length + 1)
    })
  })

  describe('with the selection kept to what the drawing holds, as the app keeps it', () => {
    let stopSync = (): void => {}
    beforeEach(() => {
      // As the app starts: the store hears of a drawing before the stage does.
      detach()
      stopSync = startStoreSync()
      detach = attachInteraction(stage)
    })
    afterEach(() => stopSync())

    it.each<[string, () => void, () => void]>([
      ['a move of a shape', () => ((scene = onShape('a')), pressAndDrag(0, 0, 40, 200)), () => fire('pointerup', 40, 200)],
      ['a box drawn on empty space', () => pressAndDrag(600, 600, 800, 800, MOD), () => fire('pointerup', 800, 800, MOD)],
      ['a held press on a connector', () => ((scene = onConnector('ab')), fire('pointerdown', 150, 0)), () => fire('pointerup', 150, 0)],
    ])('%s: nothing stays selected that the drawing that opened does not hold', (_what, begin, letGo) => {
      select(['b', 'up'])
      begin()
      useDoc.getState().setDocument(createDocument('Another'))
      expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
      letGo()
      expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    })
  })
})

describe('the line of the picked loop in the flat view under a hand that bends it', () => {
  const LINE: Vec3[] = [
    { x: 100, y: 4, z: 500 },
    { x: 600, y: 4, z: 500 },
  ]
  const probe = vi.fn((x: number, y: number) => (x >= 100 && x <= 600 && Math.abs(y - 500) <= 7 ? { id: 'h1', piece: LINE, trip: 'out' as const } : null))
  /** What the line offers at the place of the pointer, as a test says it. */
  const offer = (why: null | 'full' | 'none') => vi.mocked(loopLinePullAt).mockReturnValue({ why } as LoopLinePull)
  const pullCursor = () => useVisuals.getState().pullCursor

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    useUI.setState({ pickedHomeLoopId: null, presenting: false, viewMode: '2d' })
    setHomeLoopProbe(probe)
    for (const mock of [probe, vi.mocked(loopLinePullAt), vi.mocked(startLoopLinePull), vi.mocked(layLoopPoint)]) mock.mockClear()
    offer(null)
    vi.mocked(startLoopLinePull).mockReturnValue(true)
  })
  afterEach(() => {
    setHomeLoopProbe(null)
    useUI.setState({ pickedHomeLoopId: null, presenting: false, viewMode: '3d', editing: null })
    vi.mocked(loopLinePullAt).mockReturnValue(null)
    vi.mocked(startLoopLinePull).mockReturnValue(false)
    vi.useRealTimers()
  })

  it('a press on a loop that is not picked, in the 3D view, or off every loop asks nothing of its points: it does what it did', () => {
    click(300, 503)
    expect(ui().pickedHomeLoopId).toBe('h1')
    useUI.setState({ viewMode: '3d' })
    pressAndDrag(300, 503, 360, 560)
    fire('pointerup', 360, 560)
    useUI.setState({ viewMode: '2d' })
    pressAndDrag(300, 700, 360, 760)
    fire('pointerup', 360, 760)
    expect([vi.mocked(loopLinePullAt).mock.calls.length, vi.mocked(startLoopLinePull).mock.calls.length, vi.mocked(layLoopPoint).mock.calls.length]).toEqual([0, 0, 0])
  })

  it('a press on the line of the picked loop is handed to the pull, which takes it where a point can be laid; where it takes none the press is the stage’s', () => {
    click(300, 503)
    fire('pointerdown', 300, 503)
    expect(vi.mocked(loopLinePullAt)).toHaveBeenLastCalledWith('h1', 'out', 300, 503)
    expect([vi.mocked(startLoopLinePull).mock.calls.length, ui().gesture]).toEqual([1, null])
    fire('pointerup', 300, 503)
    vi.mocked(startLoopLinePull).mockReturnValue(false)
    pressAndDrag(300, 503, 360, 560, MOD)
    expect(ui().gesture).toBe('marquee')
    fire('pointerup', 360, 560, MOD)
    // With Shift or Option held, and for a finger, the line is not asked.
    vi.mocked(loopLinePullAt).mockClear()
    click(300, 503)
    vi.mocked(loopLinePullAt).mockClear()
    for (const init of [{ shiftKey: true }, { altKey: true }, { pointerType: 'touch' }]) click(300, 503, init)
    expect(vi.mocked(loopLinePullAt)).not.toHaveBeenCalled()
  })

  it('the pointer says at a rest on the line of the picked loop that a pull lays a point there, never at a move, and not where the side is full', () => {
    click(300, 503)
    vi.mocked(loopLinePullAt).mockClear()
    fire('pointermove', 320, 503, { buttons: 0 })
    fire('pointermove', 340, 503, { buttons: 0 })
    expect([vi.mocked(loopLinePullAt).mock.calls.length, pullCursor()]).toEqual([0, null])
    vi.advanceTimersByTime(REST_MS)
    expect([vi.mocked(loopLinePullAt).mock.calls.length, pullCursor(), useVisuals.getState().litHomeLoopId]).toEqual([1, 'move', 'h1'])
    fire('pointermove', 400, 700, { buttons: 0 })
    expect(pullCursor()).toBeNull()
    offer('full')
    fire('pointermove', 340, 503, { buttons: 0 })
    vi.advanceTimersByTime(REST_MS)
    expect([pullCursor(), useVisuals.getState().litHomeLoopId]).toEqual([null, 'h1'])
  })

  it('two clicks on the line of a loop that was picked before them lay a point and open no text; on a loop that was not picked they open its text', () => {
    vi.mocked(startLoopLinePull).mockReturnValue(false)
    doubleClick(300, 503)
    expect([vi.mocked(layLoopPoint).mock.calls.length, ui().editing]).toEqual([0, { type: 'loop', id: 'h1', trip: 'out' }])
    useUI.setState({ editing: null })
    doubleClick(300, 503)
    expect([vi.mocked(layLoopPoint).mock.calls.map(([id]) => id), ui().editing]).toEqual([['h1'], null])
    // On a text of the loop the line offers nothing, and the two clicks open the text as before.
    vi.mocked(loopLinePullAt).mockReturnValue(null)
    doubleClick(300, 503)
    expect([vi.mocked(layLoopPoint).mock.calls.length, ui().editing]).toEqual([1, { type: 'loop', id: 'h1', trip: 'out' }])
  })

  describe('two clicks of which the first went down elsewhere than on the line of the picked loop lay no point: they open the text of the loop', () => {
    /** What the two clicks did: the points laid and the text that is open. */
    const done = () => ({ laid: vi.mocked(layLoopPoint).mock.calls.length, editing: ui().editing })
    const TEXT_OPEN = { laid: 0, editing: { type: 'loop', id: 'h1', trip: 'out' } }
    const twoClicks = (x: number, y: number) => canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }))

    beforeEach(() => {
      vi.mocked(startLoopLinePull).mockReturnValue(false)
      click(400, 503)
      expect(ui().pickedHomeLoopId).toBe('h1')
    })

    it('on another loop, which the first click picks', () => {
      // The loop h2 lies west of x = 300 and the loop h1 east of it, on one line: two presses four pixels apart find one each.
      setHomeLoopProbe((x, y) => (x < 300 && Math.abs(y - 500) <= 7 ? { id: 'h2', piece: LINE, trip: 'out' } : probe(x, y)))
      click(298, 503)
      expect(ui().pickedHomeLoopId).toBe('h2')
      click(302, 503)
      twoClicks(302, 503)
      expect(done()).toEqual(TEXT_OPEN)
    })

    it('on empty ground beside the line, which lets the loop go', () => {
      click(400, 509)
      expect(ui().pickedHomeLoopId).toBeNull()
      click(400, 506)
      twoClicks(400, 506)
      expect(done()).toEqual(TEXT_OPEN)
    })

    it('on a shape, which is selected', () => {
      scene = onShape('a')
      click(400, 503)
      scene = null
      expect(ui().pickedHomeLoopId).toBeNull()
      click(402, 503)
      twoClicks(402, 503)
      expect(done()).toEqual(TEXT_OPEN)
    })
  })
})

describe('a band of a Sankey under a press on the stage', () => {
  /** The connector `ab` as a band 80 wide that lies from x = 100 to x = 600 round the line z = 500, four over the ground. */
  const probe = vi.fn((x: number, y: number) => (x >= 100 && x <= 600 && Math.abs(y - 500) <= 40 ? { id: 'ab', at: { x, y: 4, z: y } } : null))
  const edges = () => ui().selection.edgeIds

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    useUI.setState({ pickedHomeLoopId: null, presenting: false })
    probe.mockClear()
    setBandProbe(probe)
  })
  afterEach(() => {
    setBandProbe(null)
    setHomeLoopProbe(null)
    useUI.setState({ pickedHomeLoopId: null, presenting: false })
    vi.useRealTimers()
  })

  it('a click anywhere on a band selects its connector alone, and a click beside it empties the selection', () => {
    select(['a'], ['riser'])
    click(300, 530)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['ab'] })
    click(300, 560)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
  })

  it('with Shift a click on a band adds its connector to what is selected, and a second one takes it out', () => {
    select(['a'], ['riser'])
    click(300, 500, { shiftKey: true })
    expect(ui().selection).toEqual({ nodeIds: ['a'], edgeIds: ['riser', 'ab'] })
    click(300, 500, { shiftKey: true })
    expect(ui().selection).toEqual({ nodeIds: ['a'], edgeIds: ['riser'] })
  })

  it('a finger that taps a band selects its connector', () => {
    click(300, 500, { pointerType: 'touch' })
    expect(edges()).toEqual(['ab'])
  })

  it('two clicks on a band drop no box there', () => {
    const before = shapeCount()
    doubleClick(300, 500)
    expect(shapeCount()).toBe(before)
    expect(edges()).toEqual(['ab'])
  })

  it('two clicks on a band open its amount in place, with the band alone selected', () => {
    select(['a'], ['riser'])
    doubleClick(300, 500)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['ab'] })
    expect(ui().editing).toEqual({ type: 'amount', id: 'ab' })
    ui().setEditing(null)
  })

  it('two clicks beside a band open no amount', () => {
    doubleClick(300, 560)
    expect(ui().editing?.type).not.toBe('amount')
    ui().setEditing(null)
  })

  it('a press on a band that travels does what it does on empty space and selects nothing', () => {
    pressAndDrag(300, 500, 360, 560)
    fire('pointerup', 360, 560)
    expect(edges()).toEqual([])
  })

  it('picks nothing with Option held, which is the camera\'s, and nothing in front of a room', () => {
    click(300, 500, { altKey: true })
    expect(edges()).toEqual([])
    useUI.setState({ presenting: true })
    click(300, 500)
    expect(edges()).toEqual([])
  })

  it('a band under a shape that takes no press is not picked through it, and beside the shape it is', () => {
    load([...SHAPES, { id: 'lid', x: 300, z: 500, layerId: 'upper' }], [['ab', 'a', 'b']])
    useDoc.getState().updateLayer('upper', { locked: true })
    scene = onShape('lid')
    click(300, 500)
    expect(edges()).toEqual([])
    scene = null
    click(520, 500)
    expect(edges()).toEqual(['ab'])
  })

  it('a band of a locked layer is passed by: its connector is not there for the pointer', () => {
    useDoc.getState().updateLayer('base', { locked: true })
    click(300, 500)
    expect(edges()).toEqual([])
  })

  it('a loop on a band is picked before the band, and the bands are not asked', () => {
    setHomeLoopProbe((x, y) => (Math.abs(x - 300) <= 7 && Math.abs(y - 500) <= 7 ? { id: 'h1', piece: [{ x: 300, y: 4, z: 400 }, { x: 300, y: 4, z: 600 }], trip: 'out' } : null))
    click(300, 500)
    expect(ui().pickedHomeLoopId).toBe('h1')
    expect(edges()).toEqual([])
    expect(probe).not.toHaveBeenCalled()
  })

  it('a probe that fails finds no band: the press is a press on empty space, and the failure is said', () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    setBandProbe(() => {
      throw new Error('no bands')
    })
    select(['a'])
    click(300, 500)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(said).toHaveBeenCalledTimes(1)
    said.mockRestore()
  })

  it('THE COST: the bands are asked once at a press on the stage, and never while the pointer moves or rests', () => {
    for (let x = 200; x <= 400; x += 10) fire('pointermove', x, 500, { buttons: 0 })
    vi.advanceTimersByTime(REST_MS * 4)
    fire('pointermove', 300, 501, { buttons: 0 })
    vi.advanceTimersByTime(REST_MS * 4)
    expect(probe).not.toHaveBeenCalled()
    click(300, 500)
    expect(probe).toHaveBeenCalledTimes(1)
    // A press that a shape takes is not the stage's: the bands are not asked.
    scene = onShape('a')
    click(300, 500)
    expect(probe).toHaveBeenCalledTimes(1)
  })
})
