// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createEdge } from '../../model/defaults'
import { bakeryStack } from '../../model/testing/bakeryStack'
import type { ID, Vec2 } from '../../model/types'
import { apartOnStage } from '../../store/apartOnStage'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { IDLE, useHandleState } from './handleStore'
import { removeBend } from './bendRemoval'
import { startBendMove, startLinePull } from './edgeDrags'

/*
 * A connector of the bakery is bent by hand in the flat view that draws the layers apart: the kitchen lies 440
 * further down the page than the file has it. A stand-in camera looks straight down with one pixel per world unit.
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

const ALONG = 'along'
const bends = (id: ID = ALONG) => useDoc.getState().doc.edges[id].waypoints
const seen = (id: ID = ALONG) => apartOnStage(useDoc.getState().doc).edges[id].waypoints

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
  const doc = bakeryStack()
  doc.edges[ALONG] = createEdge({ id: ALONG, source: 'Kitchen1', target: 'Kitchen2', routing: 'straight' })
  useDoc.getState().setDocument(doc)
  useUI.setState({ toasts: [], gesture: null, viewMode: '2d' })
  useHandleState.setState({ ...IDLE })
})

describe('a connector in the flat view that draws the layers apart', () => {
  it('is bent where it is seen, moved by its bend point and straightened; the file has the place on the layer', () => {
    const before = useDoc.getState().doc
    const middle = { x: 150, z: 440 }
    expect(startLinePull(press(middle), ALONG)).toBe(true)
    pull(middle, { x: 0, z: 70 })
    expect([bends(), seen()]).toEqual([[{ x: 150, z: 70 }], [{ x: 150, z: 510 }]])

    startBendMove(press({ x: 150, z: 510 }), ALONG, 0, { x: 150, y: 0, z: 510 })
    pull({ x: 150, z: 510 }, { x: 20, z: 30 })
    expect(bends()).toEqual([{ x: 170, z: 100 }])
    expect(useDoc.getState().past).toHaveLength(2)

    removeBend(ALONG, 0)
    expect(bends()).toBeUndefined()
    for (let step = 0; step < 3; step++) useDoc.getState().undo()
    expect(useDoc.getState().doc).toBe(before)
    expect(useUI.getState().toasts).toEqual([])
  })

  it('that joins two layers is bent there by points of its own, which the 3D view does not have', () => {
    const across = 'Shop1-Kitchen1'
    const { doc } = useDoc.getState()
    useDoc.getState().setDocument({ ...doc, edges: { ...doc.edges, [across]: { ...doc.edges[across], routing: 'straight', waypoints: [{ x: 40, z: 30 }] } } })
    const before = useDoc.getState().doc
    const middle = { x: 0, z: 220 }
    expect(startLinePull(press(middle), across)).toBe(true)
    pull(middle, { x: 90, z: 0 })
    expect(seen(across)).toEqual([{ x: 90, z: 220 }])
    expect(bends(across), 'the bends of the 3D view').toEqual([{ x: 40, z: 30 }])
    expect(useDoc.getState().doc.edges[across].waypointsApart).toEqual([{ end: 'source', x: 90, z: 220 }])

    startBendMove(press({ x: 90, z: 220 }), across, 0, { x: 90, y: 0, z: 220 })
    pull({ x: 90, z: 220 }, { x: 0, z: 100 })
    expect(useDoc.getState().doc.edges[across].waypointsApart, 'nearer the kitchen').toEqual([{ end: 'target', x: 90, z: -120 }])
    expect(seen(across)).toEqual([{ x: 90, z: 320 }])

    removeBend(across, 0)
    expect([seen(across), bends(across)]).toEqual([undefined, [{ x: 40, z: 30 }]])
    expect(useDoc.getState().doc.edges[across]).not.toHaveProperty('waypointsApart')
    for (let step = 0; step < 3; step++) useDoc.getState().undo()
    expect(useDoc.getState().doc).toBe(before)
    expect(useUI.getState().toasts).toEqual([])
  })

  it('that runs straight down between two layers with right angles is pulled aside at its middle too: no part of it rises there', () => {
    const { doc } = useDoc.getState()
    useDoc.getState().setDocument({ ...doc, edges: { down: createEdge({ id: 'down', source: 'Shop3', target: 'Kitchen1' }) } })
    const middle = { x: 0, z: 320 }
    expect(startLinePull(press(middle), 'down')).toBe(true)
    pull(middle, { x: 130, z: 0 })
    expect(seen('down')!.every(({ x }) => x === 130)).toBe(true)
    expect(useUI.getState().toasts).toEqual([])
  })
})
