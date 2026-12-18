// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { describe, expect, it, vi } from 'vitest'
import type { ID, Vec2 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { HELD_DRAWINGS, IN_THE_SLOP, ON_THE_PRESS, OUT, PAST_THE_SLOP, openHeld, storeSays } from '../interaction/heldBackTestkit'
import { startAxisMove, startPlaneMove } from './nodeDrags'

/**
 * Shapes that are moved by the arrow or by the square of the 3D handle and brought back to where the handle was
 * pressed, within the slop under which a press on a handle is no drag yet, stand where they stood: no snap is
 * asked there, the drawing is the one of before and Undo has no step more. One pixel past the slop the snap
 * decides, as for any move.
 *
 * The scene is a stand-in camera that looks straight down with one pixel per world unit: a pointer at client
 * (x, y) is over the plan's point (x, z = y).
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  screenToVertical: () => null,
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../interaction', () => ({ interaction: { claimPointer: vi.fn() } }))

/** The pointer at a pixel, with the key that turns snapping off held or not. */
const pointer = (at: Vec2, key: boolean) => ({ bubbles: true, button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: at.x, clientY: at.z, ctrlKey: key })

function press(at: Vec2, key: boolean): ThreeEvent<PointerEvent> {
  const native = new PointerEvent('pointerdown', pointer(at, key))
  return { clientX: at.x, clientY: at.z, button: 0, pointerId: 1, pointerType: 'mouse', ctrlKey: key, nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}

const fire = (type: 'pointermove' | 'pointerup', at: Vec2, key: boolean): boolean => window.dispatchEvent(new PointerEvent(type, pointer(at, key)))

const HANDLES: ReadonlyArray<[name: string, start: (picked: readonly ID[], at: Vec2, key: boolean) => void]> = [
  ['the arrow along x', (picked, at, key) => startAxisMove(press(at, key), picked, { x: at.x, y: 0, z: at.z }, 'x', 'ew-resize')],
  ['the square between the arrows', (picked, at, key) => startPlaneMove(press(at, key), picked, { x: at.x, y: 0, z: at.z })],
]

const SNAPS: ReadonlyArray<[name: string, grid: boolean, key: boolean]> = [
  ['the grid on', true, false],
  ['the grid off', false, false],
  ['the key that turns snapping off held', true, true],
]

const place = (id: ID): Vec2 => ({ ...useDoc.getState().doc.nodes[id].position })
const aside = (at: Vec2, by: Vec2): Vec2 => ({ x: at.x + by.x, z: at.z + by.z })

/** Where a hold that has moved nothing ends. */
const BACK: ReadonlyArray<[name: string, beside: Vec2]> = [
  ['to the pixel where it was pressed', ON_THE_PRESS],
  ['to two pixels beside the press, inside the slop', IN_THE_SLOP],
]

describe.each(HANDLES)('%s, pressed and dragged out', (_handle, start) => {
  describe.each(BACK)('then brought back %s', (_where, beside) => {
    describe.each(HELD_DRAWINGS)('with $name in hand', (drawing) => {
      it.each(SNAPS)('and %s moves nothing: the drawing of before while it is held there and once let go, and no step of Undo', (_name, grid, key) => {
        const at = openHeld(drawing, { grid, near: false })
        const before = storeSays()
        start(drawing.picked, at, key)
        fire('pointermove', aside(at, OUT), key)
        expect(place(drawing.pressed)).not.toEqual(at)
        fire('pointermove', aside(at, beside), key)
        expect(storeSays().drawing).toBe(before.drawing)
        fire('pointerup', aside(at, beside), key)
        expect(storeSays()).toEqual(before)
      })
    })
  })

  it('let go one pixel past the slop is a move that the snap decides, as before: a plain shape off the grid lands on the grid, in one step of Undo', () => {
    const [offGrid] = HELD_DRAWINGS
    const at = openHeld(offGrid, { grid: true, near: false })
    start(offGrid.picked, at, false)
    fire('pointermove', aside(at, OUT), false)
    fire('pointermove', aside(at, PAST_THE_SLOP), false)
    fire('pointerup', aside(at, PAST_THE_SLOP), false)
    expect(place('a').x).toBe(20)
    expect(storeSays().steps).toBe(1)
  })
})
