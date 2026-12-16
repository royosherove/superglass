// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument, NodeItem } from '../../model/types'
import { tiny } from '../../samples/testing'
import { useDoc } from '../../store/docStore'
import { setEndInside } from '../../ui/inside/setEndInside'
import { cancelRimDrag, startRimDrag } from './rimDrag'
import { useRim } from './rimState'

/**
 * The drag of a rim arrow against the real stores, from its press to its end. The scene is a stand-in camera
 * that looks straight down with one pixel per world unit: a pointer at client (x, y) is over the plan's point
 * (x, z = y). Every shape of the drawing takes the arrow, and its end lands on the shape under the pointer.
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: { camera: {}, size: { height: 800 }, gl: { domElement: document.createElement('canvas') } } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
}))
vi.mock('../interaction/controller', () => ({ claimPointer: vi.fn() }))
vi.mock('../interaction/carry', () => ({
  endCarry: vi.fn(),
  landCarried: (doc: ArchDocument, ray: { origin: { x: number; z: number } }) => {
    const node = Object.values(doc.nodes).find((one) => one.position.x === ray.origin.x && one.position.z === ray.origin.z)
    return node ? { node, attachment: { side: 'auto', offset: 0 } } : null
  },
}))
vi.mock('../../ui/inside/ends', () => ({
  readEnd: (doc: ArchDocument) => ({ rows: Object.keys(doc.nodes).map((id) => ({ id, greyed: false })) }),
}))
vi.mock('../../ui/inside/setEndInside', () => ({ setEndInside: vi.fn() }))

const doc = (): ArchDocument => useDoc.getState().doc
const shape = (): NodeItem => Object.values(doc().nodes).find((one) => one.kind !== 'zone') as NodeItem
const onTap = vi.fn()

function press(x: number, y: number): ThreeEvent<PointerEvent> {
  const nativeEvent = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y })
  return { nativeEvent, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}

function fire(type: 'pointermove' | 'pointerup', x: number, y: number): void {
  window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: x, clientY: y }))
}

/** Takes the arrow at a place of empty space and, where told, carries it over a shape. */
function take(carried: boolean): { x: number; z: number } {
  const { x, z } = shape().position
  expect(startRimDrag(press(x + 2000, z), { key: 'rim', edgeId: 'e_ab', end: 'source', y: 0, factory: false, onTap })).toBe(true)
  if (carried) fire('pointermove', x, z)
  return { x, z }
}

beforeEach(() => {
  useDoc.getState().setDocument(tiny())
  useRim.setState({ drag: null })
  vi.mocked(setEndInside).mockClear()
  onTap.mockClear()
})
// A row that failed with the arrow in hand leaves the next one a free pointer.
afterEach(() => void cancelRimDrag())

describe('a rim arrow carried onto a shape', () => {
  it('let go over a shape that takes it, the connector is told that shape, once', () => {
    const { x, z } = take(true)
    expect(useRim.getState().drag).toMatchObject({ key: 'rim', overId: shape().id })
    fire('pointerup', x, z)
    expect(vi.mocked(setEndInside).mock.calls).toEqual([['e_ab', 'source', shape().id, 'above', null]])
    expect(useRim.getState().drag).toBeNull()
  })

  it('the same drawing put anew ends nothing: the arrow stays in hand and lands at the release', () => {
    const { x, z } = take(true)
    useDoc.getState().setDocument(structuredClone(doc()))
    expect(useRim.getState().drag).not.toBeNull()
    fire('pointerup', x, z)
    expect(setEndInside).toHaveBeenCalledTimes(1)
  })
})

describe('another drawing opens while a rim arrow is held', () => {
  /** The drawing on the stage again, with the same shapes and connectors, under another id. */
  const openTwin = (): ArchDocument => {
    useDoc.getState().setDocument({ ...structuredClone(doc()), id: 'another' })
    return doc()
  }

  it('carried over a shape that takes it, the arrow is let go there: letting go sets no end in the drawing that opened', () => {
    const { x, z } = take(true)
    const arrived = openTwin()
    expect(useRim.getState().drag).toBeNull()
    fire('pointerup', x, z)
    expect(setEndInside).not.toHaveBeenCalled()
    expect(doc()).toBe(arrived)
  })

  it('pressed and not yet carried, it is let go there: letting go is no click and moving on carries nothing', () => {
    const { x, z } = take(false)
    openTwin()
    fire('pointermove', x, z)
    expect(useRim.getState().drag).toBeNull()
    fire('pointerup', x, z)
    expect(onTap).not.toHaveBeenCalled()
    expect(setEndInside).not.toHaveBeenCalled()
  })
})
