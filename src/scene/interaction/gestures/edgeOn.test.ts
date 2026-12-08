import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../../model/defaults'
import type { ArchDocument, ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { Mods, PointerSample, PressInfo } from '../pointer'
import { useVisuals } from '../visuals'
import { createMoveGesture } from './move'
import { createPlaceGesture } from './place'

/**
 * The gestures on a layer seen edge-on: a stand-in camera in the Front view, orthographic, looking along -Z
 * with one pixel per world unit. A pointer at client (x, y) is on the sight line through world (x, 300 - y):
 * left and right on the screen is the layer's X axis, and the layer's depth (Z) runs straight into the screen,
 * where the pointer cannot tell one position from another.
 */
vi.mock('../../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 300 - y, z: 2000 }, direction: { x: 0, y: 0, z: -1 } }),
  screenToPlane: () => null,
  worldToScreen: (p: { x: number; y: number }) => ({ x: p.x, y: 300 - p.y, behind: false }),
  invalidate: () => {},
}))
vi.mock('../stage', () => ({
  stageOrigin: () => ({ left: 0, top: 0 }),
  isOverStage: () => true,
}))

const NONE: Mods = { shift: false, alt: false, mod: false }
const at = (x: number, y: number, mods: Partial<Mods> = {}): PointerSample => ({ clientX: x, clientY: y, mods: { ...NONE, ...mods } })
const press = (x: number, y: number): PressInfo => ({ ...at(x, y), pointerId: 1, pointerType: 'mouse' })
const pos = (id: ID) => useDoc.getState().doc.nodes[id].position
const toasts = () => useUI.getState().toasts.map((t) => t.message)

beforeEach(() => {
  const doc: ArchDocument = createDocument('Test')
  doc.settings.shapeTheme = 'classic'
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  doc.nodes.a = createNode({ id: 'a', layerId: 'base', x: 0, z: 40 })
  doc.nodes.b = createNode({ id: 'b', layerId: 'base', x: 300, z: 40 })
  useDoc.getState().setDocument(doc)
  useUI.setState({
    tool: 'select',
    placing: null,
    selection: { nodeIds: [], edgeIds: [] },
    activeLayerId: 'base',
    focusLayerIds: [],
    ghostLayerIds: [],
    shownNodeIds: null,
    diagramTransition: null,
    editing: null,
    gesture: null,
    toasts: [],
  })
  useVisuals.setState({ marquee: null, guides: [], ghost: null, connection: null, dotHostId: null, hotDot: null })
})

describe('dragging a shape on a layer seen edge-on', () => {
  it('slides it along the axis that runs across the screen and never moves it in depth', () => {
    // Grabbed on its front face, 10 above the layer.
    const g = createMoveGesture(press(0, 290), 'a', 10)
    g.move(at(47, 290))
    expect(useUI.getState().gesture).toBe('move')
    expect(pos('a')).toEqual({ x: 40, z: 40 })
    // Up and down the screen is depth here: thirty pixels of it change nothing.
    g.move(at(47, 260))
    expect(pos('a')).toEqual({ x: 40, z: 40 })
    g.move(at(-83, 330))
    expect(pos('a')).toEqual({ x: -80, z: 40 })
    expect(g.release(at(-83, 330))).toBe('done')
    expect(useDoc.getState().past).toHaveLength(1)
    useDoc.getState().undo()
    expect(pos('a')).toEqual({ x: 0, z: 40 })
  })

  it('an unsteady click moves nothing', () => {
    const g = createMoveGesture(press(0, 290), 'a', 10)
    g.move(at(1, 286))
    g.release(at(1, 286))
    expect(pos('a')).toEqual({ x: 0, z: 40 })
    expect(useDoc.getState().past).toHaveLength(0)
  })

  it('says that shapes slide sideways only, once', () => {
    const g = createMoveGesture(press(0, 290), 'a', 10)
    g.move(at(40, 290))
    g.move(at(80, 290))
    g.release(at(80, 290))
    expect(toasts().filter((m) => /edge-on/.test(m))).toHaveLength(1)
    expect(toasts()[0]).toMatch(/slide sideways only/)
  })

  it('Mod still moves freely along that axis, and Shift has nothing left to constrain', () => {
    const g = createMoveGesture(press(0, 290), 'a', 10)
    g.move(at(33.4, 250, { mod: true }))
    expect(pos('a')).toEqual({ x: 33, z: 40 })
    g.move(at(61, 250, { shift: true }))
    expect(pos('a')).toEqual({ x: 60, z: 40 })
    g.cancel()
    expect(pos('a')).toEqual({ x: 0, z: 40 })
  })
})

describe('placing a shape on a layer seen edge-on', () => {
  it('drops nothing and says why', () => {
    useUI.getState().startPlacing({ kind: 'box' })
    createPlaceGesture(press(400, 300)).release(at(400, 300))
    expect(Object.keys(useDoc.getState().doc.nodes)).toHaveLength(2)
    expect(useUI.getState().tool).toBe('place')
    expect(toasts().at(-1)).toMatch(/seen edge-on from here/)
    // Clicking again does not stack the sentence.
    createPlaceGesture(press(420, 300)).release(at(420, 300))
    expect(toasts()).toHaveLength(1)
  })
})
