// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, EdgeEnd, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { attachmentPoint } from './attach'
import { HANDLING_SAYS, startEndDrag } from './edgeDrags'
import { IDLE, useHandleState } from './handleStore'

/**
 * The end of a connector carried onto a zone, against the real drag, the real stores and the document's own
 * router. The scene is a stand-in camera that looks straight down with one pixel per world unit: a pointer at
 * client (x, y) is over the plan point (x, z = y).
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: Vec3) => ({ x: p.x, y: p.z, behind: false }),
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

/** Two boxes in a row with a connector between them, and below them a zone with a small box that stands in it. */
function drawing(): ArchDocument {
  const doc = createDocument('t')
  const layerId = doc.layers[0].id
  for (const node of [
    createNode({ id: 'a', layerId, kind: 'box', x: -300, z: 0 }),
    createNode({ id: 'b', layerId, kind: 'box', x: 0, z: 0 }),
    createNode({ id: 'zone', layerId, kind: 'zone', x: 300, z: 350, size: { width: 400, depth: 300 } }),
    createNode({ id: 'in', layerId, kind: 'box', x: 420, z: 440, size: { width: 80, depth: 60 } }),
  ]) {
    doc.nodes[node.id] = node
  }
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
  doc.edges.inb = createEdge({ id: 'inb', source: 'in', target: 'b' })
  return doc
}

const doc = (): ArchDocument => useDoc.getState().doc
const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

/** Carries the end of a connector that stands on "b" to the plan point (x, z), in two moves, and lets it go there. */
function carry(edgeId: string, x: number, z: number): EdgeEnd {
  const route = getRoutes(doc()).get(edgeId)!.points
  const end = route[route.length - 1]
  expect(startEndDrag(press(end.x, end.z), edgeId, 'target')).toBe(true)
  fire('pointermove', (end.x + x) / 2, (end.z + z) / 2)
  fire('pointermove', x, z)
  fire('pointerup', x, z)
  return doc().edges[edgeId].target
}

beforeEach(() => {
  useDoc.getState().setDocument(drawing())
  useUI.setState({ selection: { nodeIds: [], edgeIds: ['ab'] }, viewMode: '2d', gesture: null, toasts: [], focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null })
  useHandleState.setState({ ...IDLE })
})

describe('the end of a connector carried onto a zone', () => {
  it('over the middle of the zone it stands on the zone, attached automatically, in one undo step', () => {
    expect(carry('ab', 300, 350)).toEqual({ nodeId: 'zone', side: 'auto' })
    expect(useDoc.getState().past).toHaveLength(1)
    useDoc.getState().undo()
    expect(doc().edges.ab.target.nodeId).toBe('b')
  })

  it('on the ground of the zone near its frame it stands on the frame beside the pointer, on that side at that place', () => {
    const end = carry('ab', 112, 400)
    expect(end).toMatchObject({ nodeId: 'zone', side: 'w' })
    const stands = attachmentPoint(doc().nodes.zone, 'w', end.offset ?? 0)
    expect(stands.x).toBeCloseTo(100, 0)
    expect(stands.z).toBeCloseTo(400, 0)
  })

  it('on a box that stands in the zone it stands on the box', () => {
    expect(carry('ab', 420, 440).nodeId).toBe('in')
  })

  it('on the zone that the shape at its other end stands in it goes back, and says that an end needs a shape', () => {
    const before = doc()
    expect(carry('inb', 300, 350)).toEqual(before.edges.inb.target)
    expect(useDoc.getState().past).toHaveLength(0)
    expect(toasts()).toEqual([HANDLING_SAYS.noShape])
  })

  it('on the zone that has its other end it goes back, and says that the other end is there', () => {
    useDoc.getState().setDocument({ ...drawing(), edges: { zb: createEdge({ id: 'zb', source: 'zone', target: 'b' }) } })
    const before = doc()
    expect(carry('zb', 300, 350)).toEqual(before.edges.zb.target)
    expect(toasts()).toEqual([HANDLING_SAYS.otherEnd])
  })
})
