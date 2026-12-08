// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import type { CameraApi } from '../bridge'
import { startLinePull } from '../handles/edgeDrags'
import { startLabelDrag } from '../handles/labelDrag'
import { attachInteraction, edgePointerDown, onStageClick } from './controller'
import type { StageClick } from './controller'

/**
 * A press on the plate of a connector's label is handed to the drag that slides the label along its line
 * (handles/labelDrag.ts): the controller's one call, against real DOM events and a stand-in camera that looks
 * straight down with one pixel per world unit. The drag itself is stood in for: it records that it was handed
 * the press, and takes it or not as a test says. What the drag does is in handles/labelDrag.test.ts.
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../diagramTransition', () => ({ openDiagramOf: vi.fn(() => Promise.resolve(true)) }))
vi.mock('../handles/edgeDrags', () => ({
  startEndDrag: vi.fn(() => true),
  startLinePull: vi.fn(() => false),
  pullAt: vi.fn(() => null),
  pullCursor: () => null,
}))
vi.mock('../handles/labelDrag', () => ({ startLabelDrag: vi.fn(() => true) }))

let stage: HTMLElement
let canvas: HTMLElement
let detach = () => {}

function fire(type: 'pointerdown' | 'pointermove' | 'pointerup', x: number, y: number, init: PointerEventInit = {}): void {
  canvas.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, ...init }),
  )
}

/** A camera that only records whether its input was switched off and on again. */
function watchCamera(): ReturnType<typeof vi.fn> {
  const setInputEnabled = vi.fn()
  bridge.camera = { setInputEnabled } as unknown as CameraApi
  return setInputEnabled
}

const ui = () => useUI.getState()

// 'ab' runs from the east side of 'a' (x = 80) to the west side of 'b' (x = 220), along z = 0: its text stands
// in the middle, at (150, 0), on a plate about 54 units wide and 23 high.
beforeEach(() => {
  const doc: ArchDocument = createDocument('Test')
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  doc.nodes.a = createNode({ id: 'a', layerId: 'base', x: 0, z: 0 })
  doc.nodes.b = createNode({ id: 'b', layerId: 'base', x: 300, z: 0 })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', label: 'checks' })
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
    panHeld: false,
    exporting: false,
    toasts: [],
  })
  stage = document.createElement('div')
  canvas = document.createElement('canvas')
  stage.append(canvas)
  document.body.append(stage)
  canvas.addEventListener('pointerdown', (e) => edgePointerDown({ nativeEvent: e, stopPropagation: vi.fn() } as unknown as ThreeEvent<PointerEvent>, 'ab'))
  detach = attachInteraction(stage)
  vi.mocked(startLabelDrag).mockReset()
  vi.mocked(startLabelDrag).mockReturnValue(true)
  vi.mocked(startLinePull).mockReset()
  vi.mocked(startLinePull).mockReturnValue(false)
})

afterEach(() => {
  detach()
  stage.remove()
  bridge.camera = null
})

describe("a press on the plate of a connector's label", () => {
  it('selects the connector and is handed to the drag of the label, never to the pull on the line', () => {
    fire('pointerdown', 158, 6)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['ab'] })
    expect(startLabelDrag).toHaveBeenCalledTimes(1)
    expect(vi.mocked(startLabelDrag).mock.calls[0][1]).toBe('ab')
    expect(startLinePull).not.toHaveBeenCalled()
    fire('pointerup', 158, 6)
    // Off the plate, on the line, it is the pull's.
    fire('pointerdown', 100, 1)
    expect(startLabelDrag).toHaveBeenCalledTimes(1)
    expect(startLinePull).toHaveBeenCalledTimes(1)
    fire('pointerup', 100, 1)
  })

  it('is the drag\'s own: the controller starts no gesture on it, and let go where it went down it is still a click', async () => {
    const setInputEnabled = watchCamera()
    const clicks: StageClick[] = []
    const off = onStageClick((click) => clicks.push(click))
    fire('pointerdown', 150, 2)
    fire('pointerup', 150, 2)
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(setInputEnabled).not.toHaveBeenCalled()
    expect(ui().gesture).toBeNull()
    expect(clicks).toEqual([{ edge: 'ab', shift: false }])
    // A press that travels is the drag, and no click.
    fire('pointerdown', 150, 2)
    fire('pointermove', 190, 2)
    fire('pointerup', 190, 2)
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(clicks).toHaveLength(1)
    off()
  })

  it('selects and holds as it always did where the drag does not take it', () => {
    vi.mocked(startLabelDrag).mockReturnValue(false)
    const setInputEnabled = watchCamera()
    const before = useDoc.getState().doc
    fire('pointerdown', 158, 6)
    expect(setInputEnabled).toHaveBeenLastCalledWith(false)
    fire('pointermove', 158, 46)
    fire('pointerup', 158, 46)
    expect(setInputEnabled).toHaveBeenLastCalledWith(true)
    expect(ui().selection.edgeIds).toEqual(['ab'])
    expect(useDoc.getState().doc).toBe(before)
  })

  it('with Shift or with Option it is not a drag of the label', () => {
    fire('pointerdown', 158, 6, { shiftKey: true })
    fire('pointerup', 158, 6, { shiftKey: true })
    fire('pointerdown', 158, 6, { altKey: true })
    fire('pointerup', 158, 6, { altKey: true })
    expect(startLabelDrag).not.toHaveBeenCalled()
  })

  it('with a finger only the label of a connector that is selected already is dragged: on any other the drag is the camera\'s', () => {
    const setInputEnabled = watchCamera()
    fire('pointerdown', 158, 6, { pointerType: 'touch' })
    expect(startLabelDrag).not.toHaveBeenCalled()
    expect(setInputEnabled).not.toHaveBeenCalled()
    fire('pointerup', 158, 6, { pointerType: 'touch' })
    expect(ui().selection.edgeIds).toEqual(['ab'])
    fire('pointerdown', 158, 6, { pointerType: 'touch' })
    expect(startLabelDrag).toHaveBeenCalledTimes(1)
    fire('pointerup', 158, 6, { pointerType: 'touch' })
  })
})
