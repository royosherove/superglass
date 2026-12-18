// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { nodeBaseY } from '../../model/geometry'
import type { ArchDocument, EdgeEnd, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useVisuals } from '../interaction/visuals'
import { startEndDrag } from './edgeDrags'
import { IDLE, useHandleState } from './handleStore'

/**
 * The end of a connector carried on the wall of a shape that stands tall, against the real drag, the real
 * stores and the document's own router. The scene is a stand-in camera with one pixel per world unit: in the
 * 3D view it looks north and down at 45 degrees, so the south walls stand before it; in the flat view it looks
 * straight down.
 */
const view = vi.hoisted(() => ({ flat: false }))
const S = Math.SQRT1_2

vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) =>
    view.flat
      ? { origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }
      : { origin: { x, y: (3000 - y) * Math.SQRT1_2, z: (3000 + y) * Math.SQRT1_2 }, direction: { x: 0, y: -Math.SQRT1_2, z: -Math.SQRT1_2 } },
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: view.flat ? y : 2 * y * Math.SQRT1_2 + planeY }),
  worldToScreen: (p: Vec3) => ({ x: p.x, y: view.flat ? p.z : (p.z - p.y) * Math.SQRT1_2, behind: false }),
  invalidate: () => {},
}))
vi.mock('../interaction', () => ({ interaction: { claimPointer: vi.fn() } }))

interface Pixel {
  x: number
  y: number
}

function press(at: Pixel): ThreeEvent<PointerEvent> {
  const native = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: at.x, clientY: at.y })
  return { clientX: at.x, clientY: at.y, button: 0, pointerId: 1, pointerType: 'mouse', ctrlKey: false, nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}

function fire(type: 'pointermove' | 'pointerup', at: Pixel): void {
  window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: at.x, clientY: at.y }))
}

const TALL = { width: 200, depth: 120, height: 120 }

/**
 * A low box and two boxes 120 high in a row, and a connector from the low box to the south wall of the first
 * tall one, 40 world units east of its middle: 0.408 of the way along a side whose corners are rounded.
 */
function drawing(target: Partial<EdgeEnd> = {}): ArchDocument {
  const doc = createDocument('t')
  const layerId = doc.layers[0].id
  for (const node of [
    createNode({ id: 'low', layerId, kind: 'box', x: -400, z: 300 }),
    createNode({ id: 'tall', layerId, kind: 'box', x: 0, z: 0, size: TALL }),
    createNode({ id: 'next', layerId, kind: 'box', x: 400, z: 0, size: TALL }),
  ]) {
    doc.nodes[node.id] = node
  }
  const edge = createEdge({ id: 'line', source: 'low', target: 'tall', targetSide: 's', targetOffset: 0.408 })
  Object.assign(edge.target, target)
  doc.edges.line = edge
  return doc
}

const doc = (): ArchDocument => useDoc.getState().doc
const end = (): EdgeEnd => doc().edges.line.target

/** The pixel at which the south wall of a tall box is seen `along` world units from its middle, `height` over its base. */
function onWall(id: 'tall' | 'next', along: number, height: number): Pixel {
  const node = doc().nodes[id]
  const z = node.position.z + node.size.depth / 2
  const y = nodeBaseY(doc(), node) + height
  return { x: node.position.x + along, y: view.flat ? z : (z - y) * S }
}

/** The pixel at which the top face of a tall box is seen at a plan point given from its middle. */
function onTop(id: 'tall' | 'next', x: number, z: number): Pixel {
  const node = doc().nodes[id]
  return { x: node.position.x + x, y: (node.position.z + z - nodeBaseY(doc(), node) - node.size.height) * S }
}

/** Picks the end on "tall" up where it is drawn and carries it through `over`, without letting go. */
function pickUp(...over: Pixel[]): Pixel {
  const route = getRoutes(doc()).get('line')!.points
  const at = route[route.length - 1]
  const home = { x: at.x, y: view.flat ? at.z : (at.z - at.y) * S }
  expect(startEndDrag(press(home), 'line', 'target')).toBe(true)
  for (const pixel of over) fire('pointermove', pixel)
  return home
}

function carry(...over: Pixel[]): EdgeEnd {
  pickUp(...over)
  fire('pointerup', over[over.length - 1])
  return end()
}

function open(flat: boolean, target: Partial<EdgeEnd> = {}): void {
  view.flat = flat
  useDoc.getState().setDocument(drawing(target))
  useUI.setState({ selection: { nodeIds: [], edgeIds: ['line'] }, viewMode: flat ? '2d' : '3d', gesture: null, toasts: [], focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null })
  useHandleState.setState({ ...IDLE })
  useVisuals.setState({ carriedTo: null })
}

beforeEach(() => open(false))

describe('the end of a connector carried on the wall of a shape that stands tall', () => {
  it('carried straight up its own wall it stands at that height, in one undo step', () => {
    expect(carry(onWall('tall', 40, 30), onWall('tall', 40, 40))).toEqual({ nodeId: 'tall', side: 's', offset: 0.408, rise: 0.333 })
    expect(useDoc.getState().past).toHaveLength(1)
    useDoc.getState().undo()
    expect(end()).toEqual({ nodeId: 'tall', side: 's', offset: 0.408 })
    useDoc.getState().redo()
    expect(end().rise).toBe(0.333)
  })

  it('close to the middle and to the top of the wall it stands on them, and let go near the foot it has no rise again', () => {
    expect(carry(onWall('tall', 40, 64)).rise).toBe(0.5)
    expect(carry(onWall('tall', 40, 114)).rise).toBe(1)
    const low = carry(onWall('tall', 40, 16))
    expect(low).toEqual({ nodeId: 'tall', side: 's', offset: 0.408 })
    expect('rise' in low).toBe(false)
  })

  it('let go at the height it has, it has not moved and there is nothing to undo', () => {
    open(false, { rise: 0.333 })
    expect(carry(onWall('tall', 40, 60), onWall('tall', 40, 40.2))).toEqual({ nodeId: 'tall', side: 's', offset: 0.408, rise: 0.333 })
    expect(useDoc.getState().past).toHaveLength(0)
  })

  it('carried over the middle of the wall and let go over the middle of the top face of its shape it attaches automatically and has the height it had', () => {
    open(false, { rise: 0.7 })
    expect(carry(onWall('tall', 40, 60), onTop('tall', 5, 5))).toEqual({ nodeId: 'tall', side: 'auto', rise: 0.7 })
  })

  it('let go on the top face of its shape, off the middle, it stands at the top', () => {
    expect(carry(onWall('tall', 40, 60), onTop('tall', 40, 45))).toMatchObject({ nodeId: 'tall', side: 's', rise: 1 })
    expect(useDoc.getState().past).toHaveLength(1)
  })

  it('carried over the middle of the wall of another shape and let go back where it stood it leaves the document as it was', () => {
    open(false, { rise: 0.7 })
    const before = doc()
    const home = pickUp(onWall('next', 0, 60))
    expect(end()).toMatchObject({ nodeId: 'next', rise: 0.5 })
    fire('pointermove', home)
    fire('pointerup', home)
    expect(doc().edges.line).toEqual(before.edges.line)
    expect(useDoc.getState().past).toHaveLength(0)
  })

  it('carried to the wall of another shape it stands at the height of the let-go, and over the middle of its top face it has none', () => {
    open(false, { rise: 0.7 })
    expect(carry(onWall('next', 30, 40))).toMatchObject({ nodeId: 'next', side: 's', rise: 0.333 })
    open(false, { rise: 0.7 })
    const onFace = carry(onWall('next', 30, 60), onTop('next', 5, 5))
    expect(onFace).toEqual({ nodeId: 'next', side: 'auto' })
    expect('rise' in onFace).toBe(false)
  })

  it('while it is in hand its handle stands at the height of the landing, and the dot of the side grows only at the foot', () => {
    pickUp(onWall('tall', 0, 60))
    expect(useHandleState.getState().endPreview?.anchor?.y).toBeCloseTo(nodeBaseY(doc(), doc().nodes.tall) + 60, 5)
    expect(useVisuals.getState().carriedTo).toEqual({ nodeId: 'tall', dot: null })
    fire('pointermove', onWall('tall', 0, 14))
    expect(useVisuals.getState().carriedTo).toEqual({ nodeId: 'tall', dot: 's' })
    fire('pointerup', onWall('tall', 0, 14))
  })
})

describe('the end of a connector with a height, carried in the flat view', () => {
  beforeEach(() => open(true, { rise: 0.7 }))

  it('moved along its own shape it keeps its height', () => {
    expect(carry(onWall('tall', -50, 0))).toEqual({ nodeId: 'tall', side: 's', offset: -0.51, rise: 0.7 })
  })

  it('carried to another shape it has none', () => {
    const landed = carry(onWall('next', 30, 0))
    expect(landed).toMatchObject({ nodeId: 'next', side: 's' })
    expect('rise' in landed).toBe(false)
  })

  it('let go on the middle of a side of its own shape, where the dot holds it, it is at the foot', () => {
    expect(carry(onWall('tall', 2, 0))).toEqual({ nodeId: 'tall', side: 's', offset: 0 })
  })
})
