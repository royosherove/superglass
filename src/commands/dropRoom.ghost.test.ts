// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { Vec2 } from '../model/types'
import { attachInteraction } from '../scene/interaction/controller'
import { useVisuals } from '../scene/interaction/visuals'
import { shapeRoom } from '../scene/overlay/freeSpot'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { PlacingSpec } from '../store/uiStore'
import { dropArmedShape } from './place'

/**
 * The ghost of the shape in hand and the drop are ONE place, whichever way the shape is dropped: by a click
 * (`landingAt` of ./dropRoom.ts, asked by the stage's controller for the ghost and by its place tool for the
 * drop) and by the Enter key (`dropArmedShape` of ./place.ts, which asks `roomNear` of the spot under the
 * pointer). Held with real pointer events on a stage, against the stand-in camera of the controller's own tests
 * (controller.test.ts), which looks straight down with one pixel per world unit, so a pointer at client (x, y)
 * is over the layer-plane point (x, z = y).
 */
const scene = vi.hoisted(() => ({ camera: null as object | null, root: null as object | null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } }))
vi.mock('../scene/bridge', () => ({
  bridge: scene,
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  // The real one's answer while the pointer rests over the stage.
  stagePoint: (planeY: number) => ({ x: scene.pointer.clientX, y: planeY, z: scene.pointer.clientY }),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))

const TRIAGE = { x: 400, z: 300 }
let triage = ''
let canvas: HTMLElement
let detach = () => {}

function fire(type: 'pointerdown' | 'pointermove' | 'pointerup', x: number, y: number): void {
  const buttons = type === 'pointerdown' ? 1 : 0
  canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y }))
}

/** The pointer comes to rest on a place of the stage: the controller hears the move, and the canvas notes the place for the commands. */
function restAt(x: number, y: number): void {
  fire('pointermove', x, y)
  Object.assign(scene.pointer, { clientX: x, clientY: y, overStage: true })
}

/** The two ways to drop the shape in hand where the pointer rests. */
const WAYS: ReadonlyArray<[string, (x: number, y: number) => void]> = [
  [
    'a click',
    (x, y) => {
      fire('pointerdown', x, y)
      fire('pointerup', x, y)
    },
  ],
  [
    // The function the key's command runs (defs/edit.ts). To the commands a scene is there while it has a root.
    'the Enter key',
    () => {
      scene.root = {}
      dropArmedShape()
      scene.root = null
    },
  ],
]

const doc = () => useDoc.getState().doc
/** The shape that landed last: the one selected after its drop. */
const landedShape = () => doc().nodes[useUI.getState().selection.nodeIds[0]]

beforeEach(() => {
  const stage = document.createElement('div')
  canvas = document.createElement('canvas')
  stage.append(canvas)
  document.body.append(stage)
  // What the document says is under the pointer (this DOM cannot say): the stage.
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => canvas })
  const fresh = createDocument('Test')
  const agent = createNode({ concept: 'agent', label: 'Triage agent', layerId: fresh.layers[0].id, ...TRIAGE })
  fresh.nodes[agent.id] = agent
  triage = agent.id
  useDoc.getState().setDocument(fresh)
  useUI.setState({ appMode: 'factory', viewMode: '2d', tool: 'select', placing: null, activeLayerId: fresh.layers[0].id, shownNodeIds: null, editing: null, toasts: [] })
  useUI.getState().clearSelection()
  detach = attachInteraction(stage)
})

afterEach(() => {
  detach()
  Reflect.deleteProperty(document, 'elementFromPoint')
  document.body.replaceChildren()
  Object.assign(scene.pointer, { clientX: 0, clientY: 0, overStage: false })
  useUI.setState({ appMode: 'factory', tool: 'select', placing: null })
})

describe.each(WAYS)('the ghost of a shape in hand that is dropped by %s', (_way, drop) => {
  /** A queue in hand with nothing selected, the pointer at rest on a place of the stage, and the drop: where its ghost stood, and where it landed. */
  function ghostAndDrop(x: number, y: number, spec: PlacingSpec = { concept: 'queue' }): { ghost: Vec2 | null; landed: Vec2 } {
    useUI.getState().clearSelection()
    useUI.getState().startPlacing(spec)
    restAt(x, y)
    const { ghost } = useVisuals.getState()
    drop(x, y)
    useUI.getState().setEditing(null)
    return { ghost, landed: landedShape().position }
  }

  it('stands beside the shape the pointer is on, where the shape then lands: on nothing, joined to nothing', () => {
    const { ghost, landed } = ghostAndDrop(TRIAGE.x, TRIAGE.z)
    expect(ghost).not.toBeNull()
    expect(ghost).not.toEqual(TRIAGE)
    expect(landed).toEqual(ghost)
    const there = shapeRoom(doc().nodes[triage])
    const here = shapeRoom(landedShape())
    expect(here.maxX <= there.minX || here.minX >= there.maxX || here.maxZ <= there.minZ || here.minZ >= there.maxZ).toBe(true)
    expect(Object.keys(doc().edges)).toEqual([])
  })

  it('stands beside the shape the pointer is on for a shape that stays in hand too, where its first drop lands', () => {
    const { ghost, landed } = ghostAndDrop(TRIAGE.x, TRIAGE.z, { concept: 'queue', keep: true })
    expect(ghost).not.toEqual(TRIAGE)
    expect(landed).toEqual(ghost)
    expect(useUI.getState().tool).toBe('place')
  })

  it('stands under the pointer on empty space and right beside a shape, where the shape lands', () => {
    for (const [x, y] of [[800, 100], [TRIAGE.x + 140, TRIAGE.z]] as const) {
      const { ghost, landed } = ghostAndDrop(x, y)
      expect(ghost).toEqual({ x, z: y })
      expect(landed).toEqual(ghost)
    }
  })

  it('stands on the shape under the pointer in Basic, where the shape lands, as it always did', () => {
    useUI.setState({ appMode: 'basic' })
    expect(ghostAndDrop(TRIAGE.x, TRIAGE.z)).toEqual({ ghost: TRIAGE, landed: TRIAGE })
  })
})

/**
 * The room beside a shape that stands at the stage's edge is out of sight once the view was moved
 * by hand: a drop ends seen, with the field its name is typed in, by the click as by the key.
 */
describe('the end of a drop of the shape in hand', () => {
  /** The camera's one way of keeping shapes in view (the rig's `fit` with `least`: nothing moves where they are in sight). */
  const fit = vi.fn()

  /** A queue in hand, the pointer at rest on Triage agent, and the drop, on a stage that has a camera. */
  function dropOnTriage(drop: (x: number, y: number) => void): void {
    useUI.getState().startPlacing({ concept: 'queue' })
    restAt(TRIAGE.x, TRIAGE.z)
    scene.camera = { fit, setInputEnabled: () => {} }
    scene.root = {}
    drop(TRIAGE.x, TRIAGE.z)
    scene.root = null
    scene.camera = null
  }

  beforeEach(() => {
    fit.mockClear()
  })

  it.each(WAYS)('brings the shape that stepped aside into view in AI factory, with its name open, when it is dropped by %s', (_way, drop) => {
    dropOnTriage(drop)
    const landed = landedShape()
    expect(landed.position).not.toEqual(TRIAGE)
    expect(fit.mock.calls).toEqual([[[landed.id], { least: true }]])
    expect(useUI.getState().editing).toEqual({ type: 'node', id: landed.id })
  })

  it('leaves the view where it is after a click in Basic, where the shape lands under the pointer as it always did', () => {
    useUI.setState({ appMode: 'basic' })
    dropOnTriage(WAYS[0][1])
    expect(landedShape().position).toEqual(TRIAGE)
    expect(fit).not.toHaveBeenCalled()
  })
})
