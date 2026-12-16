// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { footprintUnion } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import type { ArchDocument, ID, NodeItem, Vec2 } from '../../model/types'
import { sizedByHandles } from '../../solid/solid'
import { LEGO_PERSON } from '../../solid/testing/figures'
import { partsOf } from '../../solid/testing/partsOf'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { cancelHandleDrag } from './drag'
import { frameCorner, IDLE, useHandleState } from './handleStore'
import { startGroupResize } from './nodeDrags'
import { RESIZE_HANDLES, resizeTogether } from './resizeMath'
import type { ResizeHandle } from './resizeMath'

/**
 * A drag of a corner of the one frame round several shapes: every step lays what `resizeTogether` answers for
 * the shapes as they were at the press, in one step of Undo.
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

type Keys = { alt?: boolean; mod?: boolean }

function press(at: Vec2): ThreeEvent<PointerEvent> {
  const native = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: at.x, clientY: at.z })
  return { clientX: at.x, clientY: at.z, button: 0, pointerId: 1, pointerType: 'mouse', ctrlKey: false, nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}

/** Where the pointer was moved to last: a release is made there. */
let last: Vec2 = { x: 0, z: 0 }

function fire(type: 'pointermove' | 'pointerup', at: Vec2, keys: Keys = {}): void {
  last = at
  window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: at.x, clientY: at.z, altKey: keys.alt, ctrlKey: keys.mod, metaKey: keys.mod }))
}

const GROUP: readonly ID[] = ['a', 'b', 'c']
const corner = (id: string): ResizeHandle => RESIZE_HANDLES.find((handle) => handle.id === id)!
const CORNERS = ['nw', 'ne', 'se', 'sw'].map(corner)

/**
 * Three shapes that a frame takes (the second is turned) and a loose one beside them; a connector with a bend
 * between two of the three, and one with a bend from the first to the loose shape.
 */
function sample(): ArchDocument {
  const doc = createDocument('Test')
  const layerId = doc.layers[0].id
  for (const node of [
    createNode({ id: 'a', layerId, kind: 'box', x: 0, z: 0 }),
    createNode({ id: 'b', layerId, kind: 'box', x: 300, z: 0, rotation: 30 }),
    createNode({ id: 'c', layerId, kind: 'cylinder', x: 150, z: 200 }),
    createNode({ id: 'loose', layerId, kind: 'box', x: 700, z: 400 }),
  ]) {
    doc.nodes[node.id] = node
  }
  for (const edge of [
    createEdge({ id: 'between', source: 'a', target: 'b', waypoints: [{ x: 150, z: -90 }] }),
    createEdge({ id: 'outward', source: 'a', target: 'loose', waypoints: [{ x: 400, z: 300 }] }),
  ]) {
    doc.edges[edge.id] = edge
  }
  return doc
}

const doc = () => useDoc.getState().doc
const steps = () => useDoc.getState().past.length
const shapes = (ids: readonly ID[] = GROUP): NodeItem[] => ids.map((id) => doc().nodes[id])
const boxOf = (ids: readonly ID[] = GROUP): Rect2 => footprintUnion(shapes(ids))!
/** Where a corner of a box is, and the corner across from it. */
const cornerOf = (box: Rect2, handle: ResizeHandle): Vec2 => ({ x: handle.x > 0 ? box.maxX : box.minX, z: handle.z > 0 ? box.maxZ : box.minZ })
const acrossFrom = (box: Rect2, handle: ResizeHandle): Vec2 => ({ x: handle.x > 0 ? box.minX : box.maxX, z: handle.z > 0 ? box.minZ : box.maxZ })
const middleOf = (box: Rect2): Vec2 => ({ x: (box.minX + box.maxX) / 2, z: (box.minZ + box.maxZ) / 2 })
/** Where the pointer must be for the corner to be `factor` times as far from the point that stays as it was. */
const pointerFor = (from: Vec2, stays: Vec2, factor: number): Vec2 => ({ x: stays.x + (from.x - stays.x) * factor, z: stays.z + (from.z - stays.z) * factor })

/** What the shapes and the bends must be after a resize by `factor`, reckoned from the drawing as it was at the press. */
function expected(before: ArchDocument, ids: readonly ID[], handle: ResizeHandle, factor: number, fromCentre = false) {
  const answer = resizeTogether(ids.map((id) => before.nodes[id]), handle, factor, Object.values(before.edges), fromCentre)!
  return {
    factor: answer.factor,
    shapes: answer.shapes.map(({ id, position, width, depth }) => ({ id, position, size: { ...before.nodes[id].size, ...sizedByHandles(before.nodes[id], { width, depth }, false, before.files) } })),
    bends: answer.bends,
  }
}
const laid = (ids: readonly ID[] = GROUP) => shapes(ids).map(({ id, position, size }) => ({ id, position, size }))

/** Presses the corner of the frame round the shapes and drags it until it would be `factor` times as far from the point that stays. */
function dragCorner(handle: ResizeHandle, factor: number, keys: Keys = {}, ids: readonly ID[] = GROUP): void {
  const box = boxOf(ids)
  const from = cornerOf(box, handle)
  startGroupResize(press(from), ids, handle, 'nwse-resize')
  fire('pointermove', pointerFor(from, keys.alt ? middleOf(box) : acrossFrom(box, handle), factor), keys)
}
const release = (): void => fire('pointerup', last)

beforeEach(() => {
  cancelHandleDrag()
  useHandleState.setState({ ...IDLE })
  useDoc.getState().setDocument(sample())
  useUI.setState({ selection: { nodeIds: [...GROUP], edgeIds: [] }, gesture: null })
})

describe('a drag of a corner of the frame round several shapes', () => {
  it.each(CORNERS.flatMap((handle) => [1.5, 0.6].map((factor) => ({ handle, factor }))))(
    'from the corner $handle.id by $factor: every place and size is what the maths of resizing together answers',
    ({ handle, factor }) => {
      const before = doc()
      const stays = acrossFrom(boxOf(), handle)
      dragCorner(handle, factor)
      const want = expected(before, GROUP, handle, factor)
      expect(want.factor).toBeCloseTo(factor, 10)
      expect(laid()).toEqual(want.shapes)
      // The corner across stays where it was, and the box is the box before by that factor.
      expect(acrossFrom(boxOf(), handle).x).toBeCloseTo(stays.x, 1)
      expect(acrossFrom(boxOf(), handle).z).toBeCloseTo(stays.z, 1)
      release()
      expect(laid()).toEqual(want.shapes)
    },
  )

  it('a corner dragged away and brought back to where it was pressed adds no step of Undo; let go anywhere else it adds one', () => {
    const before = doc()
    const handle = corner('se')
    dragCorner(handle, 1.5)
    expect(laid()).not.toEqual(GROUP.map((id) => ({ id, position: before.nodes[id].position, size: before.nodes[id].size })))
    fire('pointermove', cornerOf(footprintUnion(GROUP.map((id) => before.nodes[id]))!, handle))
    release()
    expect(doc()).toBe(before)
    expect(steps()).toBe(0)
    dragCorner(handle, 1.5)
    release()
    expect(steps()).toBe(1)
  })

  it('keeps the turn, the height, the lift and the text size of every shape', () => {
    const before = shapes().map(({ rotation, lift, size, style }) => ({ rotation, lift, height: size.height, style }))
    dragCorner(corner('se'), 1.5)
    release()
    expect(shapes().map(({ rotation, lift, size, style }) => ({ rotation, lift, height: size.height, style }))).toEqual(before)
  })

  it('keeps the spot that was grabbed under the pointer', () => {
    const before = doc()
    const box = boxOf()
    const from = cornerOf(box, corner('se'))
    const off = { x: 3, z: -2 }
    startGroupResize(press({ x: from.x + off.x, z: from.z + off.z }), GROUP, corner('se'), 'nwse-resize')
    const to = pointerFor(from, acrossFrom(box, corner('se')), 1.5)
    fire('pointermove', { x: to.x + off.x, z: to.z + off.z })
    expect(laid()).toEqual(expected(before, GROUP, corner('se'), 1.5).shapes)
  })

  it('with Alt held the middle of the frame stays', () => {
    const before = doc()
    const middle = middleOf(boxOf())
    dragCorner(corner('se'), 1.5, { alt: true })
    expect(laid()).toEqual(expected(before, GROUP, corner('se'), 1.5, true).shapes)
    expect(middleOf(boxOf()).x).toBeCloseTo(middle.x, 1)
    expect(middleOf(boxOf()).z).toBeCloseTo(middle.z, 1)
  })

  it('knows no grid: Ctrl or Cmd held changes nothing', () => {
    const before = doc()
    dragCorner(corner('ne'), 1.37, { mod: true })
    expect(laid()).toEqual(expected(before, GROUP, corner('ne'), 1.37).shapes)
  })

  it('a figure of parts keeps its body whole, its height following', () => {
    useDoc.getState().apply((d) => {
      d.nodes.c = { ...d.nodes.c, kind: 'art', parts: partsOf(LEGO_PERSON), size: { width: 120, depth: 147, height: 147 } }
    })
    const before = doc()
    dragCorner(corner('se'), 2)
    const want = expected(before, GROUP, corner('se'), 2)
    expect(laid()).toEqual(want.shapes)
    const figure = doc().nodes.c.size
    expect(figure.height).toBeGreaterThan(147)
    expect(figure.height).toBe(figure.depth)
  })

  it('moves the bends between two of the shapes along, and leaves the bends to a shape outside and the loose shape where they are', () => {
    const before = doc()
    dragCorner(corner('se'), 1.5)
    release()
    expect(doc().edges.between.waypoints).toEqual(expected(before, GROUP, corner('se'), 1.5).bends[0].waypoints)
    expect(doc().edges.between.waypoints).not.toEqual(before.edges.between.waypoints)
    expect(doc().edges.outward).toBe(before.edges.outward)
    expect(doc().nodes.loose).toBe(before.nodes.loose)
  })

  it('writes nothing at the press, and a press that is let go where it was made adds no step', () => {
    const before = doc()
    const from = cornerOf(boxOf(), corner('se'))
    startGroupResize(press(from), GROUP, corner('se'), 'nwse-resize')
    expect(doc()).toBe(before)
    fire('pointerup', from)
    expect(doc()).toBe(before)
    expect(steps()).toBe(0)
  })

  it('writes nothing for a pointer that is far beyond any drawing', () => {
    const before = doc()
    const from = cornerOf(boxOf(), corner('se'))
    startGroupResize(press(from), GROUP, corner('se'), 'nwse-resize')
    fire('pointermove', { x: from.x + 30000, z: from.z + 30000 })
    expect(doc()).toBe(before)
  })
})

describe('one step of Undo for a resize of a group', () => {
  it('however many steps the pointer takes, one Undo gives every place, size and bend back, and the shapes stay selected', () => {
    const before = doc()
    dragCorner(corner('se'), 1.2)
    for (const factor of [1.4, 1.7, 0.8, 1.5]) fire('pointermove', pointerFor(cornerOf(footprintUnion(GROUP.map((id) => before.nodes[id]))!, corner('se')), acrossFrom(footprintUnion(GROUP.map((id) => before.nodes[id]))!, corner('se')), factor))
    // Every step is reckoned from the shapes at the press, never from the step before.
    expect(laid()).toEqual(expected(before, GROUP, corner('se'), 1.5).shapes)
    release()
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(doc().nodes).toEqual(before.nodes)
    expect(doc().edges).toEqual(before.edges)
    expect(useUI.getState().selection.nodeIds).toEqual(GROUP)
  })

  it('Escape while the corner is held puts all back and adds no step', () => {
    const before = doc()
    dragCorner(corner('nw'), 1.8)
    expect(doc()).not.toBe(before)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(doc()).toBe(before)
    expect(steps()).toBe(0)
    expect(useUI.getState().selection.nodeIds).toEqual(GROUP)
    expect(frameCorner(useHandleState.getState())).toBeNull()
  })

  it('a shape that is deleted while the corner is held is passed over: the others are laid from their places at the press, and the release is one step', () => {
    const before = doc()
    dragCorner(corner('se'), 1.2)
    useDoc.getState().removeNodes(['b'])
    expect(doc().nodes.b).toBeUndefined()
    expect(doc().edges.between).toBeUndefined()
    fire('pointermove', pointerFor(cornerOf(footprintUnion(GROUP.map((id) => before.nodes[id]))!, corner('se')), acrossFrom(footprintUnion(GROUP.map((id) => before.nodes[id]))!, corner('se')), 1.5))
    const want = expected(before, GROUP, corner('se'), 1.5).shapes.filter(({ id }) => id !== 'b')
    expect(laid(['a', 'c'])).toEqual(want)
    expect(doc().nodes.b).toBeUndefined()
    expect(doc().edges.between).toBeUndefined()
    release()
    expect(steps()).toBe(1)
  })
})

describe('where a resize of a group stops', () => {
  it('all shapes stop together at the least size of the first that reaches it, and the handles know it while the corner is held there', () => {
    const before = doc()
    dragCorner(corner('se'), 0.01)
    const want = expected(before, GROUP, corner('se'), 0.01)
    expect(want.factor).toBeGreaterThan(0.01)
    expect(laid()).toEqual(want.shapes)
    expect(frameCorner(useHandleState.getState())).toBe('least')

    // Behind the corner across the shapes do not flip: they stay at their least.
    const box = footprintUnion(GROUP.map((id) => before.nodes[id]))!
    fire('pointermove', pointerFor(cornerOf(box, corner('se')), acrossFrom(box, corner('se')), -2))
    expect(laid()).toEqual(want.shapes)
    expect(frameCorner(useHandleState.getState())).toBe('least')

    // The pointer comes back: the stop is over.
    fire('pointermove', pointerFor(cornerOf(box, corner('se')), acrossFrom(box, corner('se')), 0.9))
    expect(frameCorner(useHandleState.getState())).toBe('held')
    release()
    expect(frameCorner(useHandleState.getState())).toBeNull()
  })

  it('at the largest that a file holds they stop the same way, and that is not the stop at the least size', () => {
    // A shape nearly as wide as a file holds: it can grow by one hundredth and no more.
    useDoc.getState().apply((d) => {
      d.nodes.a.size.width = 99000
    })
    const before = doc()
    dragCorner(corner('se'), 1.05)
    const want = expected(before, GROUP, corner('se'), 1.05)
    expect(want.factor).toBeLessThan(1.05)
    expect(laid()).toEqual(want.shapes)
    expect(frameCorner(useHandleState.getState())).toBe('held')
  })

  it('no corner is in hand before the pointer has travelled, under another handle and at rest', () => {
    expect(frameCorner(useHandleState.getState())).toBeNull()
    startGroupResize(press(cornerOf(boxOf(), corner('se'))), GROUP, corner('se'), 'nwse-resize')
    expect(frameCorner(useHandleState.getState())).toBeNull()
    cancelHandleDrag()
    expect(frameCorner({ ...IDLE, pressed: 'height', dragging: true })).toBeNull()
    expect(frameCorner({ ...IDLE, pressed: 'resize:se', dragging: true })).toBeNull()
  })
})
