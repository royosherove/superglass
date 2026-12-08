// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../../model/defaults'
import type { NewNodeInput } from '../../../model/defaults'
import { edgeAttachY } from '../../../model/geometry'
import type { ArchDocument, EdgeItem } from '../../../model/types'
import { edgeArrival, resetLiveChanges, startLiveChanges } from '../../liveChanges'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { DotSide } from '../dots'
import type { Mods, PointerSample, PressInfo } from '../pointer'
import { useVisuals } from '../visuals'
import { createConnectGesture } from './connect'

/**
 * A new connector while it is pulled out of a dot (pulled.ts), against the real gesture, the real stores and the
 * document's own router. The camera is a stand-in that looks straight down with one pixel per world unit: a
 * pointer at client (x, y) is over the layer-plane point (x, z = y).
 */
vi.mock('../../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../stage', () => ({
  stageOrigin: () => ({ left: 0, top: 0 }),
  isOverStage: () => true,
}))

const NONE: Mods = { shift: false, alt: false, mod: false }
const at = (x: number, y: number): PointerSample => ({ clientX: x, clientY: y, mods: NONE })
const press = (x: number, y: number): PressInfo => ({ ...at(x, y), pointerId: 1, pointerType: 'mouse' })

/** An agent, a box 300 to its right and a computer below: nothing connects them yet. */
const SHAPES: Array<Omit<NewNodeInput, 'layerId'>> = [
  { id: 'a', concept: 'agent', x: 0, z: 0 },
  { id: 'b', x: 300, z: 0 },
  { id: 'c', concept: 'computer', x: 0, z: 400 },
]

function load(appMode: 'factory' | 'basic'): void {
  const drawing: ArchDocument = createDocument('Test')
  drawing.settings.shapeTheme = 'classic'
  for (const input of SHAPES) {
    const node = createNode({ ...input, layerId: drawing.layers[0].id })
    drawing.nodes[node.id] = node
  }
  useDoc.getState().setDocument(drawing)
  useUI.setState({ appMode, tool: 'select', placing: null, selection: { nodeIds: [], edgeIds: [] }, activeLayerId: drawing.layers[0].id, editing: null, gesture: null, toasts: [] })
  useVisuals.setState({ connection: null, pulled: null, carriedTo: null })
}

const doc = (): ArchDocument => useDoc.getState().doc
const pulled = () => useVisuals.getState().pulled
/** The pull out of the dot on that side of `a`, begun on the dot. */
const from = (side: DotSide) => createConnectGesture(press(side === 'e' ? 94 : 0, side === 'e' ? 0 : 54), { nodeId: 'a', side })
const made = (): EdgeItem => doc().edges[useUI.getState().selection.edgeIds[0]]

beforeEach(() => load('basic'))

describe('a connector pulled out of a dot is drawn as the connector it will be', () => {
  it('over nothing it is a new connector routed to the pointer: from the dot\'s side, ending on the pointer, and not in the document', () => {
    const before = doc()
    const routes = getRoutes(before)
    const g = from('e')
    g.move(at(200, 150))
    const { edge, route } = pulled()!
    expect(edge).toMatchObject({ source: { nodeId: 'a', side: 'e' }, routing: 'orthogonal', style: createEdge({ source: 'a', target: 'b' }).style })
    expect(route.sourceSide).toBe('e')
    expect(route.points[route.points.length - 1]).toEqual({ x: 200, y: edgeAttachY(before, before.nodes.a), z: 150 })
    // Right-angled, as it will be: it turns once on its way down to the pointer.
    expect(route.points.length).toBeGreaterThan(2)
    expect(doc()).toBe(before)
    expect(getRoutes(doc())).toBe(routes)
    g.cancel()
    expect(pulled()).toBeNull()
  })

  it('over a shape it is the very connector that letting go then makes: the same ends, look and line', () => {
    const g = from('e')
    g.move(at(200, 60))
    // Onto the west edge of the box, 20 units below its middle: a place of its own.
    g.move(at(222, 20))
    const held = pulled()!
    expect(held.edge.target).toMatchObject({ nodeId: 'b', side: 'w' })
    expect(Object.keys(doc().edges)).toHaveLength(0)
    expect(g.release(at(222, 20))).toBe('done')
    expect(pulled()).toBeNull()
    expect({ ...made(), id: held.edge.id }).toEqual(held.edge)
    expect(getRoutes(doc()).get(made().id)!.points).toEqual(held.route.points)
  })

  it('between two shapes that a connector already joins it is drawn in the lane it will have, beside that connector and not on it: the landed line is the held line', () => {
    const first = useDoc.getState().addEdge({ source: 'a', target: 'b' })!
    const before = doc()
    const routes = getRoutes(before)
    const g = from('e')
    g.move(at(200, 60))
    g.move(at(300, 10))
    const held = pulled()!
    expect(held.edge.target).toMatchObject({ nodeId: 'b', side: 'auto' })
    expect(held.route.points).not.toEqual(routes.get(first)!.points)
    // Asked of a copy of the document: the document and its routes are what they were while it is held.
    expect(doc()).toBe(before)
    expect(getRoutes(doc())).toBe(routes)
    g.release(at(300, 10))
    expect(getRoutes(doc()).get(made().id)!.points).toEqual(held.route.points)
  })

  it('let go on a shape, the connector is there as it was drawn: it does not draw itself from its source once more, in one undo step', () => {
    const stop = startLiveChanges()
    try {
      // A connector made with nothing drawn beforehand arrives, as every new connector does.
      const arrives = useDoc.getState().addEdge({ source: 'a', target: 'c' })!
      expect(edgeArrival(arrives)).toBeLessThan(1)
      resetLiveChanges()
      const steps = useDoc.getState().past.length
      const g = from('e')
      g.move(at(200, 60))
      g.move(at(300, 10))
      expect(pulled()).not.toBeNull()
      g.release(at(300, 10))
      expect(edgeArrival(made().id)).toBe(1)
      expect(useDoc.getState().past.length).toBe(steps + 1)
      expect(useDoc.getState().inGesture()).toBe(false)
    } finally {
      stop()
      resetLiveChanges()
    }
  })

  it('in the AI factory interface it takes the look of what it is when the pointer finds a shape, and loses it over nothing again', () => {
    load('factory')
    const plain = createEdge({ source: 'a', target: 'c' }).style
    const g = from('s')
    g.move(at(60, 200))
    expect(pulled()!.edge.style).toEqual(plain)
    // Over the middle of the computer: an agent USES a computer, dashed with a dot at its end.
    g.move(at(0, 400))
    const held = pulled()!
    expect(held.edge.style).toMatchObject({ dash: 'dashed', arrowEnd: 'dot' })
    g.move(at(200, 250))
    expect(pulled()!.edge.style).toEqual(plain)
    g.move(at(0, 400))
    g.release(at(0, 400))
    expect(made().style).toEqual(held.edge.style)
    expect(made().flow).toEqual(held.edge.flow)
  })

  it('with the pointer back in the shape it came out of it is the loop that letting go then makes: the same ends, look and line', () => {
    const g = from('e')
    g.move(at(200, 60))
    g.move(at(40, 10))
    const held = pulled()!
    expect(held.edge).toMatchObject({ source: { nodeId: 'a', side: 'e' }, target: { nodeId: 'a', side: 'auto' } })
    expect([held.route.sourceSide, held.route.targetSide]).toEqual(['e', 'n'])
    // The pull ends where the loop comes back into its shape, never at the shape's own middle.
    expect(useVisuals.getState().connection).toMatchObject({ targetId: 'a', to: held.route.points[held.route.points.length - 1] })
    expect(Object.keys(doc().edges)).toHaveLength(0)
    g.release(at(40, 10))
    expect({ ...made(), id: held.edge.id }).toEqual(held.edge)
    expect(getRoutes(doc()).get(made().id)!.points).toEqual(held.route.points)
  })

  it('within the dot\'s own reach of where it was pressed there is no loop yet, and the pull draws its plain line', () => {
    // The pull begins on the shape itself, as where a dot is seen over its own shape in the 3D view.
    const g = createConnectGesture(press(45, 0), { nodeId: 'a', side: 'e' })
    g.move(at(200, 60))
    expect(pulled()).not.toBeNull()
    g.move(at(39, 8))
    expect(pulled()).toBeNull()
    expect(useVisuals.getState().connection).toMatchObject({ targetId: null })
    g.cancel()
  })

  it('in the AI factory interface a loop is drawn as a relation while it is pulled and once it is made: dotted, no arrowhead, data flow off, no role stored', () => {
    load('factory')
    const g = from('e')
    g.move(at(200, 60))
    g.move(at(40, 10))
    const held = pulled()!
    expect(held.edge.style).toMatchObject({ dash: 'dotted', arrowEnd: 'none' })
    expect(held.edge.flow).toMatchObject({ enabled: false })
    g.release(at(40, 10))
    expect(made().style).toEqual(held.edge.style)
    expect(made().flow).toEqual(held.edge.flow)
    expect(made().factory?.role).toBeUndefined()
  })

  it('the Connect tool draws its plain line, as it did: both its ends are automatic', () => {
    useUI.setState({ tool: 'connect' })
    const g = createConnectGesture(press(0, 0), { nodeId: 'a', side: null })
    g.move(at(150, 60))
    g.move(at(300, 0))
    expect(useVisuals.getState().connection).toMatchObject({ sourceId: 'a', targetId: 'b' })
    expect(pulled()).toBeNull()
    g.cancel()
  })
})
