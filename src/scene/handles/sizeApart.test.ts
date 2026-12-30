// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bakeryStack } from '../../model/testing/bakeryStack'
import type { ID, NodeItem, Vec2 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { IDLE, useHandleState } from './handleStore'
import { startAxisMove, startGroupResize, startPlaneMove, startResize } from './nodeDrags'
import { RESIZE_HANDLES, resizeHandlePoint } from './resizeMath'

/*
 * The handles of a shape of the bakery in the flat view that draws its layers apart: the kitchen lies 440 further
 * down the page than the file has it. A stand-in camera looks straight down with one pixel per world unit.
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  screenToVertical: (_x: number, y: number) => -y,
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../interaction', () => ({ interaction: { claimPointer: vi.fn() } }))

const SOUTH_EAST = RESIZE_HANDLES.find((handle) => handle.id === 'se')!
const NORTH = RESIZE_HANDLES.find((handle) => handle.id === 'n')!
const doc = () => useDoc.getState().doc
const seen = (id: ID): NodeItem => withShapesOnStage(doc()).nodes[id]

function press(at: Vec2): ThreeEvent<PointerEvent> {
  const native = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: at.x, clientY: at.z })
  return { clientX: at.x, clientY: at.z, button: 0, pointerId: 1, pointerType: 'mouse', ctrlKey: false, nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}

/** A pull from `from` by `by` in two moves with the key that turns snapping off, let go there. */
function pull(from: Vec2, by: Vec2): void {
  for (const [type, part] of [['pointermove', 0.5], ['pointermove', 1], ['pointerup', 1]] as const) {
    window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: from.x + by.x * part, clientY: from.z + by.z * part, ctrlKey: true }))
  }
}

beforeEach(() => {
  useDoc.getState().setDocument(bakeryStack())
  useUI.setState({ toasts: [], gesture: null, viewMode: '2d' })
  useHandleState.setState({ ...IDLE })
})

describe('a handle in the flat view that draws the layers apart', () => {
  it('a corner sizes the shape where it is seen, in one step of Undo; the file has the place on its own layer', () => {
    const before = doc()
    const at = resizeHandlePoint(seen('Kitchen1'), SOUTH_EAST)
    startResize(press(at), 'Kitchen1', SOUTH_EAST, 'nwse-resize')
    pull(at, { x: 40, z: 30 })
    expect(doc().nodes.Kitchen1).toMatchObject({ position: { x: 20, z: 15 }, size: { width: 200, depth: 150 } })
    expect(seen('Kitchen1').position).toEqual({ x: 20, z: 455 })
    expect(useUI.getState().toasts).toEqual([])
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('while the upper side is pulled past the head of its layer the lower side stays', () => {
    const at = resizeHandlePoint(seen('Kitchen1'), NORTH)
    startResize(press(at), 'Kitchen1', NORTH, 'ns-resize')
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: at.x, clientY: at.z - 90, ctrlKey: true }))
    const { position, size } = seen('Kitchen1')
    expect([position.z - size.depth / 2, position.z + size.depth / 2]).toEqual([290, 500])
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: at.x, clientY: at.z - 90, ctrlKey: true }))
    expect(doc().nodes.Kitchen1).toMatchObject({ position: { x: 0, z: -45 }, size: { depth: 210 } })
  })

  it('a corner of the frame round two shapes sizes both from the corner across', () => {
    const at = { x: 380, z: 500 }
    startGroupResize(press(at), ['Kitchen1', 'Kitchen2'], SOUTH_EAST, 'nwse-resize')
    pull(at, { x: 460, z: 120 })
    expect(['Kitchen1', 'Kitchen2'].map((id) => doc().nodes[id])).toMatchObject([
      { position: { x: 80, z: 60 }, size: { width: 320, depth: 240 } },
      { position: { x: 680, z: 60 }, size: { width: 320, depth: 240 } },
    ])
  })

  it('the arrow and the square of a shape move it by the step of the pointer', () => {
    const origin = { x: 0, y: 0, z: 440 }
    startAxisMove(press({ x: 0, z: 440 }), ['Kitchen1'], origin, 'z', 'ns-resize')
    pull({ x: 0, z: 440 }, { x: 0, z: 55 })
    expect(doc().nodes.Kitchen1.position).toEqual({ x: 0, z: 55 })
    startPlaneMove(press({ x: 0, z: 495 }), ['Kitchen1'], { ...origin, z: 495 })
    pull({ x: 0, z: 495 }, { x: 33, z: 12 })
    expect(doc().nodes.Kitchen1.position).toEqual({ x: 33, z: 67 })
  })
})
