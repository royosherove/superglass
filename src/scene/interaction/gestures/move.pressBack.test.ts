import { describe, expect, it, vi } from 'vitest'
import { createNode } from '../../../model/defaults'
import type { ID, Vec2 } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { HELD_DRAWINGS, IN_THE_SLOP, ON_THE_PRESS, OUT, PAST_THE_SLOP, openHeld, storeSays } from '../heldBackTestkit'
import type { HeldDrawing, SnapStands } from '../heldBackTestkit'
import type { Mods, PointerSample } from '../pointer'
import { createMoveGesture } from './move'

/**
 * A shape that is pressed by its body, dragged out and brought back to where it was pressed, within the slop
 * under which a press is no drag yet, stands where it stood: no snap is asked there, the drawing is the one of
 * before and Undo has no step more. One pixel past the slop the snap decides, as for any move.
 *
 * The stage is a stand-in camera that looks straight down with one pixel per world unit: a pointer at client
 * (x, y) is over the layer-plane point (x, z = y).
 */
vi.mock('../../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../stage', () => ({ stageOrigin: () => ({ left: 0, top: 0 }), isOverStage: () => true }))

/** The ways the snap can stand, with the key that turns it off for the whole hold. */
const SNAPS: ReadonlyArray<[name: string, stands: SnapStands, key: boolean]> = [
  ['the grid on', { grid: true, near: false }, false],
  ['the grid off', { grid: false, near: false }, false],
  ['the key that turns snapping off held', { grid: true, near: false }, true],
  ['a shape that lines up within reach', { grid: true, near: true }, false],
]

const place = (id: ID): Vec2 => ({ ...useDoc.getState().doc.nodes[id].position })

/**
 * Presses the shape of the open drawing at `at`, its own pixel, carries it out and brings the pointer back to
 * `beside` the press, where it is let go. Answers the place of the pressed shape while it was out, and the
 * drawing while it was held back.
 */
function hold(drawing: HeldDrawing, at: Vec2, key: boolean, beside: Vec2): { out: Vec2; heldBack: string } {
  const mods: Mods = { shift: false, alt: false, mod: key }
  const pointer = (by: Vec2): PointerSample => ({ clientX: at.x + by.x, clientY: at.z + by.z, mods })
  const gesture = createMoveGesture({ ...pointer(ON_THE_PRESS), pointerId: 1, pointerType: 'mouse' }, drawing.pressed, null)
  gesture.move(pointer({ x: OUT.x / 2, z: OUT.z / 2 }))
  gesture.move(pointer(OUT))
  const out = place(drawing.pressed)
  gesture.move(pointer(beside))
  const heldBack = storeSays().drawing
  gesture.release(pointer(beside))
  return { out, heldBack }
}

/** Where a hold that has moved nothing ends. */
const BACK: ReadonlyArray<[name: string, beside: Vec2]> = [
  ['to the pixel where it was pressed', ON_THE_PRESS],
  ['to two pixels beside the press, inside the slop', IN_THE_SLOP],
]

describe.each(HELD_DRAWINGS)('$name, pressed by its body and dragged out', (drawing) => {
  describe.each(BACK)('then brought back %s', (_where, beside) => {
    it.each(SNAPS)('with %s moves nothing: the drawing of before while it is held there and once let go, and no step of Undo', (_name, stands, key) => {
      const at = openHeld(drawing, stands)
      const before = storeSays()
      const { out, heldBack } = hold(drawing, at, key, beside)
      expect(out).not.toEqual(at)
      expect(heldBack).toBe(before.drawing)
      expect(storeSays()).toEqual(before)
    })
  })
})

describe('a hold that ends one pixel past the slop of its press', () => {
  const [offGrid, , laidBar] = HELD_DRAWINGS

  it.each([
    ['the grid on: on the grid', SNAPS[0], { x: 20, z: 20 }],
    ['the grid off: on whole units', SNAPS[1], { x: 17, z: 27 }],
    ['the key held: on whole units', SNAPS[2], { x: 17, z: 27 }],
  ] as const)('is a move that the snap decides, as before: a plain shape off the grid lands with %s, in one step of Undo', (_name, [, stands, key], lands) => {
    hold(offGrid, openHeld(offGrid, stands), key, PAST_THE_SLOP)
    expect([place('a'), storeSays().steps]).toEqual([lands, 1])
  })

  it('is a move that the snap decides, as before: a bar that the grid takes less than half a step from where its Sankey laid it is laid again', () => {
    const at = openHeld(laidBar, SNAPS[0][1])
    const before = storeSays()
    const { heldBack } = hold(laidBar, at, false, PAST_THE_SLOP)
    expect(heldBack).not.toBe(before.drawing)
    expect(storeSays()).toEqual(before)
  })
})

describe('a hold that the drag does not take', () => {
  it('never leaves the slop of a press: a click, which moves nothing and leaves no step', () => {
    const [offGrid] = HELD_DRAWINGS
    const at = openHeld(offGrid, SNAPS[0][1])
    const before = storeSays()
    const mods: Mods = { shift: false, alt: false, mod: false }
    const gesture = createMoveGesture({ clientX: at.x, clientY: at.z, mods, pointerId: 1, pointerType: 'mouse' }, 'a', null)
    gesture.move({ clientX: at.x + 2, clientY: at.z, mods })
    gesture.move({ clientX: at.x, clientY: at.z, mods })
    gesture.release({ clientX: at.x, clientY: at.z, mods })
    expect(storeSays()).toEqual(before)
    expect(useUI.getState().selection.nodeIds).toEqual(['a'])
  })

  it('presses a locked shape: it stays where it stands, as before, out and back', () => {
    const [offGrid] = HELD_DRAWINGS
    const locked: HeldDrawing = {
      ...offGrid,
      make: () => {
        const doc = offGrid.make()
        doc.nodes.a = { ...createNode({ id: 'a', layerId: doc.layers[0].id, x: 13.37, z: 27.21 }), locked: true }
        return doc
      },
    }
    const at = openHeld(locked, SNAPS[0][1])
    const before = storeSays()
    const { out } = hold(locked, at, false, ON_THE_PRESS)
    expect(out).toEqual({ x: 13.37, z: 27.21 })
    expect(storeSays()).toEqual(before)
  })
})

describe('a hold that makes copies and is brought back to where it was pressed', () => {
  it('makes nothing: the drawing of before, no step of Undo, and what was selected is selected again', () => {
    const [offGrid] = HELD_DRAWINGS
    const at = openHeld(offGrid, SNAPS[0][1])
    const before = storeSays()
    const pointer = (by: Vec2, alt: boolean): PointerSample => ({ clientX: at.x + by.x, clientY: at.z + by.z, mods: { shift: false, alt, mod: false } })
    const gesture = createMoveGesture({ ...pointer(ON_THE_PRESS, false), pointerId: 1, pointerType: 'mouse' }, 'a', null)
    gesture.move(pointer(OUT, false))
    gesture.move(pointer(OUT, true))
    expect(Object.keys(useDoc.getState().doc.nodes)).toHaveLength(2)
    gesture.move(pointer(IN_THE_SLOP, true))
    gesture.release(pointer(IN_THE_SLOP, true))
    expect(storeSays()).toEqual(before)
    expect(useUI.getState().selection.nodeIds).toEqual(['a'])
  })
})
