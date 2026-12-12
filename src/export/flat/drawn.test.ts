import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import { withManyHomeLoops } from '../../model/testing/homeLoops'
import type { ArchDocument } from '../../model/types'
import { buildFlatDiagram } from './build'
import { drawnOnPages, heldByDiagrams } from './drawn'
import { piecesOf } from './halfShown'
import { planSection } from './pages'
import type { Pt } from './path'
import { collectSections } from './sections'
import { crowdedDocument } from './testDiagrams'
import type { FlatConnector, FlatDiagram, FlatHomeLoop, FlatLayer, FlatShape } from './types'

/** Pages made by hand: the count reads how many things a page has and how many points a line has, and nothing else. */
const points = (count: number): Pt[] => Array.from({ length: count }, (_, at) => ({ x: at, y: 0 }))
const line = (count: number) => ({ points: points(count) }) as FlatConnector
const loop = (stretches: number, heads: number) =>
  ({ stretches: Array.from({ length: stretches }, () => points(2)), heads: Array.from({ length: heads }, () => ({ tip: { x: 0, y: 0 }, direction: { x: 1, y: 0 } })) }) as FlatHomeLoop
const layer = (shapes: number, connectors: FlatConnector[] = [], homeLoops: FlatHomeLoop[] = []) =>
  ({ shapes: Array.from({ length: shapes }, () => ({}) as FlatShape), connectors, homeLoops }) as FlatLayer
const page = (...layers: FlatLayer[]) => ({ layers }) as FlatDiagram

describe('drawnOnPages: how much the pages of an export draw', () => {
  it('counts nothing where nothing is drawn', () => {
    expect(drawnOnPages([])).toBe(0)
    expect(drawnOnPages([page(), page(layer(0))])).toBe(0)
  })

  it('counts one for each shape, one for each straight connector and one for each stretch of a loop', () => {
    expect(drawnOnPages([page(layer(3, [line(2), line(2)], [loop(2, 0)]))])).toBe(3 + 2 + 2)
  })

  it('counts every layer of a page', () => {
    expect(drawnOnPages([page(layer(3), layer(4, [line(2)]))])).toBe(3 + 4 + 1)
  })

  it.each([
    [2, 1],
    [3, 2],
    [27, 2],
    [28, 3],
    [44, 3],
    [86, 5],
  ])('counts a connector of %i points as %i: one for its line and one for each bend, however finely the corner is rounded', (count, counted) => {
    expect(drawnOnPages([page(layer(0, [line(count)]))])).toBe(counted)
  })

  it('does not count the arrowheads of a loop apart from its stretches', () => {
    expect(drawnOnPages([page(layer(0, [], [loop(2, 2)]))])).toBe(2)
    expect(drawnOnPages([page(layer(0, [], [loop(0, 0)]))])).toBe(0)
  })

  it('counts what stands on several pages once on each', () => {
    const drawn = layer(2, [line(2)], [loop(3, 2)])
    expect(drawnOnPages([page(drawn, layer(1)), page(drawn)])).toBe(6 + 1 + 6)
  })

  it('counts a connector with one end on the page by the pieces that are drawn in its place', () => {
    const doc = createDocument('Two layers')
    const upper = createLayer('Upper', 1, 'l_upper')
    doc.layers.push(upper)
    doc.nodes.a = createNode({ id: 'a', layerId: doc.layers[0].id, x: 0, z: 0, label: 'A' })
    doc.nodes.b = createNode({ id: 'b', layerId: upper.id, x: 600, z: 0, label: 'B' })
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
    doc.layers[0].visible = false
    const flat = buildFlatDiagram(doc, {})
    const [connector] = flat.layers.flatMap((drawn) => drawn.connectors)
    const pieces = piecesOf(connector)
    expect(pieces.length).toBeGreaterThan(1)
    expect(pieces.every((piece) => piece.points.length === 2)).toBe(true)
    expect(drawnOnPages([flat])).toBe(1 + pieces.length)
  })

  /** The pages of a diagram as a deck plans them: the whole of it, its parts, and the same for each of its layers. */
  const planned = (doc: ArchDocument): FlatDiagram[] => {
    const [section] = collectSections(doc, 'Drawing', (diagram) => buildFlatDiagram(diagram, {}), false)
    return planSection(section, true, { width: 12.5, height: 6 }, 72).map((plan) => plan.flat)
  }
  const loopsOn = (flat: FlatDiagram): number => flat.layers.reduce((sum, drawn) => sum + drawn.homeLoops.length, 0)

  it('counts a loop on the page of all layers and again on the page of its layer', () => {
    const doc = withManyHomeLoops(createDocument('Looped'), 2)
    const upper = createLayer('Upper', 1, 'l_upper')
    doc.layers.push(upper)
    doc.nodes.above = createNode({ id: 'above', layerId: upper.id, x: 0, z: 0, label: 'Above' })
    const pages = planned(doc)
    // The whole diagram, then its layers from the top down.
    expect(pages.map(loopsOn)).toEqual([2, 0, 2])
    const stretches = pages[0].layers.flatMap((drawn) => drawn.homeLoops).reduce((sum, drawn) => sum + drawn.stretches.length, 0)
    expect(stretches).toBeGreaterThanOrEqual(2)
    // Three shapes on the first page, one and two on the pages of the layers; the loops on two pages.
    expect(drawnOnPages(pages)).toBe(3 + 1 + 2 + 2 * stretches)
  })

  it('counts a diagram that is drawn in parts once for the whole and once more for each part', () => {
    const pages = planned(crowdedDocument(0, 0))
    // The whole, its parts, and for each of the ten layers its whole and its parts.
    expect(pages.length).toBeGreaterThan(2 * 11)
    expect(drawnOnPages(pages)).toBe(4 * 400)
    expect(drawnOnPages(pages)).toBe(pages.reduce((sum, one) => sum + drawnOnPages([one]), 0))
  })
})

describe('heldByDiagrams: how much the diagrams of an export hold, before anything is built', () => {
  /** A diagram of two layers: A, B and the two shapes of two loops below, C above; A to B with two bend points, A to C; A and B lead into one diagram of three shapes and one connector. */
  const drawing = (): ArchDocument => {
    const doc = withManyHomeLoops(createDocument('Held'), 2)
    const upper = createLayer('Upper', 1, 'l_upper')
    doc.layers.push(upper)
    const below = doc.layers[0].id
    doc.nodes.a = createNode({ id: 'a', layerId: below, x: 0, z: 0, label: 'A' })
    doc.nodes.b = createNode({ id: 'b', layerId: below, x: 600, z: 0, label: 'B' })
    doc.nodes.c = createNode({ id: 'c', layerId: upper.id, x: 0, z: 300, label: 'C' })
    doc.edges.ab = { ...createEdge({ id: 'ab', source: 'a', target: 'b' }), waypoints: [{ x: 200, z: 200 }, { x: 400, z: -200 }] }
    doc.edges.ac = createEdge({ id: 'ac', source: 'a', target: 'c' })
    const inside = newSubDiagram('Inside', 'g_inside')
    const within = inside.layers[0].id
    for (const id of ['x', 'y', 'z']) inside.nodes[id] = createNode({ id, layerId: within, x: id === 'x' ? 0 : 400, z: id === 'z' ? 300 : 0, label: id })
    inside.edges.xy = createEdge({ id: 'xy', source: 'x', target: 'y' })
    // It leads back into itself: it is still counted once.
    inside.nodes.z.explodesTo = inside.id
    doc.diagrams = { [inside.id]: inside }
    doc.nodes.a.explodesTo = inside.id
    doc.nodes.b.explodesTo = inside.id
    return doc
  }

  it('counts each shape, each connector with its bend points and each loop of the open diagram', () => {
    // Five shapes; A to B is one and its two bend points; A to C; two loops.
    expect(heldByDiagrams(drawing(), undefined, false)).toBe(5 + 3 + 1 + 2)
  })

  it('counts the diagrams inside the shapes too when they are asked, each once', () => {
    expect(heldByDiagrams(drawing(), undefined, true)).toBe(11 + 3 + 1)
  })

  it('counts less for one layer that is asked for: its shapes, the connectors between them, the loops at home there', () => {
    const doc = drawing()
    expect(heldByDiagrams(doc, ['l_upper'], false)).toBe(1)
    expect(heldByDiagrams(doc, [doc.layers[0].id], false)).toBe(4 + 3 + 2)
    // A shape that is not drawn leads into no diagram.
    expect(heldByDiagrams(doc, ['l_upper'], true)).toBe(1)
  })

  it('leaves out a layer that is hidden, keeps a connector that fades toward it, and leaves out one that joins no shape', () => {
    const doc = drawing()
    doc.layers[1].visible = false
    doc.edges.lost = createEdge({ id: 'lost', source: 'gone', target: 'nowhere' })
    expect(heldByDiagrams(doc, undefined, false)).toBe(4 + 3 + 1 + 2)
  })

  it('counts a diagram inside whose shapes lead on to more diagrams than one call takes arguments', () => {
    const doc = createDocument('Leads on')
    const inside = newSubDiagram('Many', 'd_many')
    const shape = createNode({ id: 'm', layerId: inside.layers[0].id, x: 0, z: 0, label: 'M' })
    const MANY = 130_000
    for (let at = 0; at < MANY; at++) inside.nodes[`m_${at}`] = { ...shape, id: `m_${at}`, explodesTo: 'd_nowhere' }
    doc.nodes.holder = { ...createNode({ id: 'holder', layerId: doc.layers[0].id, x: 0, z: 0, label: 'Holder' }), explodesTo: inside.id }
    doc.diagrams = { [inside.id]: inside }
    expect(heldByDiagrams(doc, undefined, true)).toBe(1 + MANY)
  })
})
