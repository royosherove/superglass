import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { drawnAsFile, wearNames } from '../../commands/phaseShownTestkit'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { forgetMoves } from '../../ui/moveInto/door'
import type { Gesture } from '../interaction/gesture'
import { createMoveGesture } from '../interaction/gestures/move'
import type { Mods, PointerSample } from '../interaction/pointer'
import { DROP_HOLD_MS } from './hold'
import { useDropInto } from './offer'

/**
 * The whole way of a drag that rests, with nothing stood in for but the camera: the real move gesture with the
 * rest behind it, the real pick, the rule and its door. The camera looks straight down with one pixel a unit, so
 * a pointer at client (x, y) is over the plan's point (x, z = y). "A", "B" and "C" stand in a row on the ground
 * layer, a connector runs from A to C; "L" is on a locked layer over "F".
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../interaction/stage', () => ({ stageOrigin: () => ({ left: 0, top: 0 }), isOverStage: () => true }))

const NONE: Mods = { shift: false, alt: false, mod: false }
const at = (x: number, y: number, mods: Partial<Mods> = {}): PointerSample => ({ clientX: x, clientY: y, mods: { ...NONE, ...mods } })

function load(): void {
  const doc: ArchDocument = createDocument('Drag into')
  doc.settings.shapeTheme = 'classic'
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  doc.layers[1].locked = true
  doc.nodes.a = createNode({ id: 'a', layerId: 'base', x: 0, z: 0, label: 'A' })
  doc.nodes.b = createNode({ id: 'b', layerId: 'base', x: 300, z: 0, label: 'B' })
  doc.nodes.c = createNode({ id: 'c', layerId: 'base', x: 600, z: 0, label: 'C' })
  doc.nodes.f = createNode({ id: 'f', layerId: 'base', x: 300, z: 300, label: 'F' })
  doc.nodes.l = createNode({ id: 'l', layerId: 'upper', x: 300, z: 300, label: 'L' })
  doc.nodes.t = createNode({ id: 't', layerId: 'base', kind: 'text', x: 0, z: 300, label: 'A word' })
  doc.edges.ac = createEdge({ id: 'ac', source: 'a', target: 'c' })
  useDoc.getState().setDocument(doc)
  useUI.setState({ tool: 'select', viewMode: '2d', placing: null, selection: { nodeIds: [], edgeIds: [] }, activeLayerId: 'base', focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null, gesture: null, toasts: [] })
  useDropInto.setState({ offer: null, landed: null })
  forgetMoves()
}

const doc = () => useDoc.getState().doc
const steps = () => useDoc.getState().past.length
const offer = () => useDropInto.getState().offer

/** Presses the shape at (x, y), drags it to the place in a few moves and rests there; `mods`: the keys held. */
function dragTo(from: [number, number], to: [number, number], restMs: number, mods: Partial<Mods> = {}): Gesture {
  const id = Object.values(doc().nodes).find((node) => node.position.x === from[0] && node.position.z === from[1] && node.layerId === 'base')!.id
  const gesture = createMoveGesture({ ...at(...from), pointerId: 1, pointerType: 'mouse' }, id, null)
  for (let i = 1; i <= 4; i++) gesture.move(at(from[0] + ((to[0] - from[0]) * i) / 4, from[1] + ((to[1] - from[1]) * i) / 4, mods))
  vi.advanceTimersByTime(restMs)
  return gesture
}

beforeEach(() => {
  vi.useFakeTimers()
  load()
})
afterEach(() => {
  if (useDoc.getState().inGesture()) useDoc.getState().cancel()
  vi.useRealTimers()
})

describe('a shape dragged onto another shape and rested there', () => {
  it('is offered the diagram inside after 450 ms, and nothing is saved by the offer: Escape leaves the document and the undo stack as they were', () => {
    const before = doc()
    const stepsBefore = steps()
    const gesture = dragTo([0, 0], [300, 0], DROP_HOLD_MS - 1)
    expect(offer()).toBeNull()
    vi.advanceTimersByTime(1)
    expect(offer()).toMatchObject({ targetId: 'b', ids: ['a'], says: 'Make a diagram inside B with A', refused: false, makes: true })
    expect(Object.keys(doc().nodes)).toHaveLength(Object.keys(before.nodes).length)
    expect(doc().diagrams ?? {}).toEqual({})
    gesture.cancel()
    expect(offer()).toBeNull()
    expect(doc()).toEqual(before)
    expect(steps()).toBe(stepsBefore)
  })

  it('is offered it by the names that a step of a told story gives the two shapes', () => {
    onTestFinished(drawnAsFile)
    wearNames({ a: 'Taster', b: 'Yard' })
    const gesture = dragTo([0, 0], [300, 0], DROP_HOLD_MS)
    expect(offer()?.says).toBe('Make a diagram inside Yard with Taster')
    expect(offer()?.bar).toContain('Let go to put Taster inside Yard.')
    gesture.cancel()
  })

  it('let go under the offer it goes inside as ONE undo step whose "before" is the document before the drag', () => {
    const before = doc()
    const gesture = dragTo([0, 0], [300, 0], DROP_HOLD_MS)
    expect(gesture.release(at(300, 0))).toBe('done')
    expect(doc().nodes.a).toBeUndefined()
    expect(doc().nodes.b.explodesTo).toBeTruthy()
    expect(doc().edges.ac.source.nodeId).toBe('b')
    expect(useUI.getState().selection.nodeIds).toEqual(['b'])
    expect(steps()).toBe(1)
    expect(useDropInto.getState()).toEqual({ offer: null, landed: { targetId: 'b', makes: true } })
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
  })

  it('let go at once, with no rest, it is laid on the shape as any drag: no offer, no diagram, the move\'s one step', () => {
    const gesture = dragTo([0, 0], [300, 0], 0)
    gesture.release(at(300, 0))
    vi.advanceTimersByTime(4 * DROP_HOLD_MS)
    expect(offer()).toBeNull()
    expect(doc().nodes.a.position).toEqual({ x: 300, z: 0 })
    expect(doc().nodes.b.explodesTo).toBeFalsy()
    expect(steps()).toBe(1)
  })

  it('moved off the shape the offer goes, and the letting go is the move\'s own', () => {
    const gesture = dragTo([0, 0], [300, 0], DROP_HOLD_MS)
    expect(offer()).not.toBeNull()
    gesture.move(at(300, 160))
    expect(offer()).toBeNull()
    gesture.release(at(300, 160))
    expect(doc().nodes.a.position).toEqual({ x: 300, z: 160 })
    expect(doc().nodes.b.explodesTo).toBeFalsy()
  })

  it('with Ctrl held, or with a text in hand, nothing is offered however long it rests', () => {
    dragTo([0, 0], [300, 0], 4 * DROP_HOLD_MS, { mod: true }).cancel()
    expect(offer()).toBeNull()
    dragTo([0, 300], [300, 0], 4 * DROP_HOLD_MS).cancel()
    expect(offer()).toBeNull()
  })

  it('over a shape of a locked layer that lies over a free shape: the layer\'s sentence, no frame, and never an offer from the shape behind', () => {
    const gesture = dragTo([0, 0], [300, 300], DROP_HOLD_MS)
    expect(offer()).toMatchObject({ targetId: 'l', refused: true })
    expect(offer()?.says).toMatch(/locked/)
    expect(offer()?.bar).toBe(`${offer()?.says} Let go to lay it here.`)
    gesture.release(at(300, 300))
    expect(doc().nodes.a.position).toEqual({ x: 300, z: 300 })
    expect(doc().nodes.l.explodesTo ?? doc().nodes.f.explodesTo).toBeFalsy()
  })
})
