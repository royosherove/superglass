// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { dragOfShapes, getRoutes, ROUTES_IN_PARTS } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { docAsOf, thereIn } from '../../model/phases'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixtureTurned } from '../../model/phasesFixture'
import type { ArchDocument, ID, Vec3 } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { holdShapes, layerMotionFrame, letGoOfShapes, resetLayerMotion } from '../layerMotion/motion'
import { drawnRoutes, lineUnderShape, useDrawnRoutes } from './carried'
import { IDLE, useHandleState } from './handleStore'
import type { EndPreview } from './handleStore'

/**
 * The routes as they are drawn now (carried.ts): the router's own, but for the one connector whose end a person
 * carries over nothing it can attach to. Who asks for them is held by carried.list.test.ts.
 */

/** Three boxes: `ab` and `ba` join the two that stand side by side, `ca` comes up from the third. */
function drawing(): ArchDocument {
  const doc = createDocument('Test')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, x: 0, z: 0 })
  doc.nodes.b = createNode({ id: 'b', layerId, x: 400, z: 0 })
  doc.nodes.c = createNode({ id: 'c', layerId, x: 200, z: 300 })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
  doc.edges.ba = createEdge({ id: 'ba', source: 'b', target: 'a' })
  doc.edges.ca = createEdge({ id: 'ca', source: 'c', target: 'a' })
  return doc
}

/** The preview of the target end of `ab` as the end's drag writes it: over nothing unless `over` says more. */
function carry(point: Vec3 | null, over: Partial<EndPreview> = {}): void {
  useHandleState.setState({ endPreview: { edgeId: 'ab', end: 'target', point, onSheet: true, nodeId: null, side: null, anchor: null, ...over } })
}

const lastOf = (route: RoutedEdge): Vec3 => route.points[route.points.length - 1]

beforeEach(() => {
  useHandleState.setState({ ...IDLE })
  resetLayerMotion()
})

describe('the routes as they are drawn now', () => {
  it('with no end in the air they are the router\'s own, the very same object', () => {
    const doc = drawing()
    expect(drawnRoutes(doc)).toBe(getRoutes(doc))
    // Over a shape the end's drag writes the document: what is drawn is the document.
    carry({ x: 380, y: 12, z: 10 }, { nodeId: 'b', side: 'auto' })
    expect(drawnRoutes(doc)).toBe(getRoutes(doc))
    // Back where it was picked up: no point.
    carry(null)
    expect(drawnRoutes(doc)).toBe(getRoutes(doc))
  })

  it('an end in the air: that one connector is routed to the pointer, and every other route is the same object', () => {
    const doc = drawing()
    const routes = getRoutes(doc)
    const point = { x: 250, y: lastOf(routes.get('ab')!).y, z: 120 }
    carry(point)
    const drawn = drawnRoutes(doc)
    expect(drawn).not.toBe(routes)
    expect([...drawn.keys()]).toEqual([...routes.keys()])
    expect(drawn.get('ab')).not.toBe(routes.get('ab'))
    expect(lastOf(drawn.get('ab')!)).toEqual(point)
    // The end that stays is where the document has it: in its lane beside `ba`.
    const stays = drawn.get('ab')!.points[0]
    const stood = routes.get('ab')!.points[0]
    expect(Math.hypot(stays.x - stood.x, stays.y - stood.y, stays.z - stood.z)).toBeLessThan(1e-9)
    expect(drawn.get('ba')).toBe(routes.get('ba'))
    expect(drawn.get('ca')).toBe(routes.get('ca'))
    // Nothing was laid into the document.
    expect(getRoutes(doc)).toBe(routes)
  })

  it('the same document and the same pointer are the same object again; a pointer that moved is another', () => {
    const doc = drawing()
    carry({ x: 250, y: 12, z: 120 })
    const drawn = drawnRoutes(doc)
    expect(drawnRoutes(doc)).toBe(drawn)
    carry({ x: 251, y: 12, z: 120 })
    const moved = drawnRoutes(doc)
    expect(moved).not.toBe(drawn)
    expect(lastOf(moved.get('ab')!).x).toBe(251)
    // The end is put down: the router's own again.
    useHandleState.setState({ endPreview: null })
    expect(drawnRoutes(doc)).toBe(getRoutes(doc))
  })

  it('over the shape at its other end the connector is a plain line from the end that stays to the pointer, never the line as it was', () => {
    const doc = drawing()
    const routes = getRoutes(doc)
    // The router has no route there: a connector does not run from a shape to itself.
    const point = { x: 20, y: lastOf(routes.get('ab')!).y, z: 10 }
    carry(point)
    const drawn = drawnRoutes(doc)
    expect(drawn.get('ab')).not.toBe(routes.get('ab'))
    expect(drawn.get('ab')!.points).toEqual([routes.get('ab')!.points[0], point])
    expect(drawn.get('ba')).toBe(routes.get('ba'))
    expect(getRoutes(doc)).toBe(routes)
  })

  it('off the sheet the end was picked up from (seen edge-on) it is that plain line too, to the pointer where it is', () => {
    const doc = drawing()
    const routes = getRoutes(doc)
    const above = { x: 250, y: 90, z: 0 }
    carry(above, { onSheet: false })
    expect(drawnRoutes(doc).get('ab')!.points).toEqual([routes.get('ab')!.points[0], above])
  })

  it('only over the shape at its other end does a shape hide the carried connector\'s line: not in the air, not off its sheet, and never another connector\'s', () => {
    const doc = drawing()
    const y = lastOf(getRoutes(doc).get('ab')!).y
    expect(lineUnderShape(doc, 'ab')).toBe(false)
    carry({ x: 20, y, z: 10 })
    expect(lineUnderShape(doc, 'ab')).toBe(true)
    expect(lineUnderShape(doc, 'ba')).toBe(false)
    carry({ x: 250, y, z: 120 })
    expect(lineUnderShape(doc, 'ab')).toBe(false)
    carry({ x: 20, y: 90, z: 10 }, { onSheet: false })
    expect(lineUnderShape(doc, 'ab')).toBe(false)
    // Put down: nothing is carried, nothing is hidden.
    useHandleState.setState({ endPreview: null })
    expect(lineUnderShape(doc, 'ab')).toBe(false)
  })

  it('a connector that is gone from the drawing (another hand took it out during the drag) leaves the router\'s own', () => {
    const doc = drawing()
    carry({ x: 250, y: 12, z: 120 }, { edgeId: 'gone' })
    expect(drawnRoutes(doc)).toBe(getRoutes(doc))
  })

  it('a drawing that cannot be routed has no routes: an empty map, with an end in the air or without', () => {
    const broken = { ...drawing(), layers: null } as unknown as ArchDocument
    expect(() => getRoutes(broken)).toThrow()
    expect(drawnRoutes(broken).size).toBe(0)
    carry({ x: 250, y: 12, z: 120 })
    expect(drawnRoutes(broken).size).toBe(0)
  })

  it('a component that asks through the hook is drawn again when the end in the air moves, and when it lands', () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    const doc = drawing()
    const seen: Array<ReadonlyMap<ID, RoutedEdge>> = []
    function Reader() {
      seen.push(useDrawnRoutes(doc))
      return null
    }
    const root = createRoot(document.createElement('div'))
    act(() => root.render(createElement(Reader)))
    expect(seen).toEqual([getRoutes(doc)])

    act(() => carry({ x: 250, y: 12, z: 120 }))
    act(() => carry({ x: 260, y: 12, z: 120 }))
    expect(seen).toHaveLength(3)
    expect(lastOf(seen[1].get('ab')!).x).toBe(250)
    expect(lastOf(seen[2].get('ab')!).x).toBe(260)

    // Over a shape the document is what moves: the preview alone draws nothing again.
    act(() => carry({ x: 380, y: 12, z: 10 }, { nodeId: 'b', side: 'auto' }))
    expect(seen).toHaveLength(4)
    expect(seen[3]).toBe(getRoutes(doc))
    act(() => carry({ x: 385, y: 12, z: 10 }, { nodeId: 'b', side: 'auto' }))
    expect(seen).toHaveLength(4)
    act(() => root.unmount())
  })

  it('a component that asks through the hook is drawn again when a drag of shapes ends, from the routes worked out anew for the same document', () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    const start = drawing()
    getRoutes(start)
    const nodes = Object.fromEntries(Object.values(start.nodes).map((node) => [node.id, { ...node, position: { x: node.position.x + 40, z: node.position.z + 20 } }]))
    const doc: ArchDocument = { ...start, nodes }
    dragOfShapes.step(doc, start)
    const seen: Array<ReadonlyMap<ID, RoutedEdge>> = []
    function Reader() {
      seen.push(useDrawnRoutes(doc))
      return null
    }
    const root = createRoot(document.createElement('div'))
    act(() => root.render(createElement(Reader)))
    expect(seen).toHaveLength(1)
    // While the drag is held: the routes of before, moved with their shapes.
    expect(lastOf(seen[0].get('ab')!).x).toBe(lastOf(getRoutes(start).get('ab')!).x + 40)

    act(() => dragOfShapes.end())
    expect(seen).toHaveLength(2)
    expect(seen[1]).not.toBe(seen[0])
    expect(seen[1]).toBe(getRoutes(doc))
    expect(JSON.stringify([...seen[1]])).toBe(JSON.stringify([...getRoutes(JSON.parse(JSON.stringify(doc)) as ArchDocument)]))
    act(() => root.unmount())
  })

  it('a component that asks through the hook is drawn again once for each part of the routes after a drag of many shapes, and holds the routes worked out anew after the last', () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    const start = createDocument('Many')
    const layerId = start.layers[0].id
    const ids = Array.from({ length: ROUTES_IN_PARTS.over + 2 }, (_, i) => `g${i}`)
    ids.forEach((id, i) => (start.nodes[id] = createNode({ id, layerId, x: (i % 20) * 400, z: Math.floor(i / 20) * 300 })))
    ids.slice(1).forEach((id, i) => (start.edges[`c${i}`] = createEdge({ id: `c${i}`, source: ids[i], target: id })))
    getRoutes(start)
    const nodes = Object.fromEntries(Object.values(start.nodes).map((node) => [node.id, { ...node, position: { x: node.position.x + 40, z: node.position.z + 20 } }]))
    const doc: ArchDocument = { ...start, nodes }
    dragOfShapes.step(doc, start)
    const seen: Array<ReadonlyMap<ID, RoutedEdge>> = []
    function Reader() {
      seen.push(useDrawnRoutes(doc))
      return null
    }
    const root = createRoot(document.createElement('div'))
    act(() => root.render(createElement(Reader)))

    // The end of the drag works nothing out: the routes are those of the last step.
    act(() => void dragOfShapes.end())
    expect(seen).toHaveLength(2)
    expect(seen[1]).toBe(seen[0])

    const parts = Math.ceil((ids.length - 1) / ROUTES_IN_PARTS.each)
    for (let part = 1; part <= parts; part++) {
      act(() => void dragOfShapes.part())
      expect(seen).toHaveLength(2 + part)
      expect(seen[1 + part]).not.toBe(seen[part])
      // A connector of a later part keeps the very route of the last step.
      if (part < parts) expect(seen[1 + part].get(`c${ids.length - 2}`)).toBe(seen[0].get(`c${ids.length - 2}`))
    }
    expect(seen[1 + parts]).toBe(getRoutes(doc))
    expect(JSON.stringify([...seen[1 + parts]])).toBe(JSON.stringify([...getRoutes(JSON.parse(JSON.stringify(doc)) as ArchDocument)]))
    act(() => root.unmount())
  })

  it('a shape that a hand carries up the stack takes its connectors with it: the document\'s routes raised as each frame draws the shape, the same object for the same frame', () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    const doc = drawing()
    const routes = getRoutes(doc)
    const seen: Array<ReadonlyMap<ID, RoutedEdge>> = []
    function Reader() {
      seen.push(useDrawnRoutes(doc))
      return null
    }
    const root = createRoot(document.createElement('div'))
    act(() => root.render(createElement(Reader)))

    // The hand holds `b` 30 over its place: nothing is drawn again before a frame has drawn the shape there.
    act(() => holdShapes(new Map([['b', { units: 30, layers: 0.125 }]]), 'at once', 1000))
    expect(seen).toHaveLength(1)
    act(() => void layerMotionFrame(1010))
    expect(seen).toHaveLength(2)
    const held = seen[1]
    expect(held).toBe(drawnRoutes(doc))
    expect(lastOf(held.get('ab')!).y).toBeCloseTo(lastOf(routes.get('ab')!).y + 30)
    expect(held.get('ba')!.points[0].y).toBeCloseTo(routes.get('ba')!.points[0].y + 30)
    expect(held.get('ca')).toBe(routes.get('ca'))

    // A frame with the hand still draws nothing again; a frame that draws the shape elsewhere does.
    act(() => void layerMotionFrame(1026))
    expect(seen).toHaveLength(2)
    act(() => holdShapes(new Map([['b', { units: 44, layers: 0.2 }]]), null, 1030))
    act(() => void layerMotionFrame(1042))
    expect(seen).toHaveLength(3)
    expect(lastOf(seen[2].get('ab')!).y).toBeCloseTo(lastOf(routes.get('ab')!).y + 44)

    // Let go of at once: the next frame draws the shape at rest, and the routes are the router's own again.
    act(() => letGoOfShapes(['b'], 'at once', 1050))
    act(() => void layerMotionFrame(1060))
    expect(seen[seen.length - 1]).toBe(routes)
    expect(drawnRoutes(doc)).toBe(getRoutes(doc))
    act(() => root.unmount())
  })
})

/*
 * A shape that is another shape from a later phase on: "Review", a reviewer of "Today", is a database of
 * 120 x 120 from "Pilot" on.
 */
describe('the routes while a phase is shown from which a shape is another shape', () => {
  const REVIEW = FIXTURE_TURNED.shape
  /** A press on a phase, as the window makes it. */
  const hold = (doc: ArchDocument, phase: ID): void => {
    const { shapes, gone } = thereIn(doc, phase, null)
    useUI.getState().holdPhase({ phase, shapes, gone })
  }
  /** The two ends of every connector of "Review" that is among `ids`, by its id. */
  const endsAtReview = (doc: ArchDocument, routes: ReadonlyMap<ID, RoutedEdge>, ids: readonly ID[]) =>
    ids
      .filter((id) => [doc.edges[id].source.nodeId, doc.edges[id].target.nodeId].includes(REVIEW))
      .map((id) => [id, routes.get(id)!.points[0], lastOf(routes.get(id)!)] as const)

  afterEach(() => useUI.getState().holdPhase(null))

  it('are the document’s own while no phase holds the stage and as of a phase before the change', () => {
    const doc = phasesFixtureTurned()
    expect(drawnRoutes(doc)).toBe(getRoutes(doc))
    hold(doc, FIXTURE_PHASES.today)
    expect(drawnRoutes(doc)).toBe(getRoutes(doc))
  })

  it('end on the outline of the shape as the stage draws it, where an export of that phase ends them', () => {
    const doc = phasesFixtureTurned()
    const before = endsAtReview(doc, getRoutes(doc), Object.keys(doc.edges))
    hold(doc, FIXTURE_PHASES.pilot)
    const exported = docAsOf(doc, FIXTURE_PHASES.pilot)
    const there = Object.keys(exported.edges)
    const drawn = endsAtReview(doc, drawnRoutes(doc), there)
    expect(drawn.length).toBeGreaterThan(0)
    expect(drawn).toEqual(endsAtReview(exported, getRoutes(exported), there))
    expect(drawn).not.toEqual(before.filter(([id]) => there.includes(id)))
    // Nothing was laid into the document: its own routes are what they were.
    expect(endsAtReview(doc, getRoutes(doc), Object.keys(doc.edges))).toEqual(before)
  })

  it('a component that asks through the hook is drawn again by a press on a phase that makes a shape another, and by no other press', () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    const doc = phasesFixtureTurned()
    const seen: Array<ReadonlyMap<ID, RoutedEdge>> = []
    function Reader() {
      seen.push(useDrawnRoutes(doc))
      return null
    }
    const root = createRoot(document.createElement('div'))
    act(() => root.render(createElement(Reader)))
    act(() => hold(doc, FIXTURE_PHASES.today))
    expect(seen).toEqual([getRoutes(doc)])
    act(() => hold(doc, FIXTURE_PHASES.pilot))
    expect(seen).toHaveLength(2)
    expect(seen[1]).toBe(drawnRoutes(doc))
    act(() => hold(doc, FIXTURE_PHASES.scale))
    expect(seen).toHaveLength(2)
    act(() => useUI.getState().holdPhase(null))
    expect(seen[seen.length - 1]).toBe(getRoutes(doc))
    act(() => root.unmount())
  })
})
