// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import type { ArchDocument, Vec3 } from '../../model/types'
import { tiny } from '../../samples/testing'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { drawnRoutes } from './carried'
import { startEndDrag } from './edgeDrags'
import { IDLE, useHandleState } from './handleStore'

/**
 * An end carried where the sheet it was picked up from is seen edge-on (the 3D view from the front), against the
 * real drag, the real stores and the document's own router. The scene is a stand-in camera that looks level
 * along the sheets with one pixel per world unit: a pointer at client (x, y) is on the ray through the height
 * -y at x, which meets no sheet anywhere.
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: -y, z: 5000 }, direction: { x: 0, y: 0, z: -1 } }),
  screenToPlane: () => null,
  worldToScreen: (p: Vec3) => ({ x: p.x, y: -p.y, behind: false }),
  invalidate: () => {},
}))
vi.mock('../interaction', () => ({ interaction: { claimPointer: vi.fn() } }))

function press(x: number, y: number): ThreeEvent<PointerEvent> {
  const native = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y })
  return { clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: 'mouse', ctrlKey: false, nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}

function fire(type: 'pointermove' | 'pointerup', x: number, y: number): void {
  window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: x, clientY: y }))
}

const doc = (): ArchDocument => useDoc.getState().doc

beforeEach(() => {
  useDoc.getState().setDocument(tiny())
  useUI.setState({ selection: { nodeIds: [], edgeIds: ['e_ab'] }, viewMode: '3d', gesture: null, toasts: [] })
  useHandleState.setState({ ...IDLE })
})

describe('an end carried where its sheet is seen edge-on', () => {
  it('has its handle under the pointer, above the sheet, and the connector is one plain line to it: never the line as it was', () => {
    const before = doc()
    const was = getRoutes(before).get('e_ab')!.points
    const end = was[was.length - 1]
    expect(startEndDrag(press(end.x, -end.y), 'e_ab', 'target')).toBe(true)
    // 300 px up the screen and 60 to the right: above every shape, where no sheet is under the pointer.
    fire('pointermove', end.x + 30, -end.y - 150)
    fire('pointermove', end.x + 60, -end.y - 300)
    const at = { x: end.x + 60, y: end.y + 300, z: end.z }
    expect(useHandleState.getState().endPreview).toMatchObject({ point: at, onSheet: false, nodeId: null })
    expect(doc()).toEqual(before)
    expect(drawnRoutes(doc()).get('e_ab')!.points).toEqual([was[0], at])
    // Let go there: back as it was, with nothing to undo, and the line as it was is drawn again.
    fire('pointerup', end.x + 60, -end.y - 300)
    expect(doc()).toBe(before)
    expect(useDoc.getState().past).toHaveLength(0)
    expect(drawnRoutes(doc())).toBe(getRoutes(doc()))
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['An end needs a shape: it went back to where it was.'])
  })
})
