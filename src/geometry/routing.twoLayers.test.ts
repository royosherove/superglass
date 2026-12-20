import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { NewEdgeInput, NewNodeInput } from '../model/defaults'
import { stageGapsOf, withStageGaps } from '../model/stageGaps'
import type { ArchDocument, EdgeRouting, ID } from '../model/types'
import { searchSteps } from './path'
import type { RoutedEdge } from './routeTypes'
import { dragOfShapes, getRoutes, routeEdge } from './routing'
import { makeDoc as drawingOf } from './testing/drawing'
import type { EdgeSpec as ConnectorSpec, NodeSpec as ShapeSpec } from './testing/drawing'
import { lengthInside } from './testing/insideShape'
import { MADE_DRAWINGS } from './testing/madeDrawings'
import { seeded, throughFile } from './testing/sankeysByHand'

/**
 * A connector between two layers and the shapes of those two layers: on the plan it goes round a shape of
 * either layer that stands in its way, and where nothing does it is the route it always was.
 */

type NodeSpec = Omit<NewNodeInput, 'layerId'> & { id: string; layer: number }
type EdgeSpec = Omit<NewEdgeInput, 'source' | 'target'>

const LOWER = 0
const UPPER = 1
const THIRD = 2

/** A drawing of three layers, with one connector `e` from `a` to `b`. */
function makeDoc(nodes: NodeSpec[], edge: EdgeSpec = {}): ArchDocument {
  const doc = createDocument('test')
  doc.layers.push(createLayer('Layer 2', UPPER, 'l2'), createLayer('Layer 3', THIRD, 'l3'))
  for (const { layer, ...spec } of nodes) doc.nodes[spec.id] = createNode({ label: '', ...spec, layerId: doc.layers[layer].id })
  doc.edges.e = createEdge({ id: 'e', source: 'a', target: 'b', ...edge })
  return doc
}

/** The same document with one shape moved (a new node object, as an edit makes it; the rest keep their identity). */
function moved(doc: ArchDocument, id: string, position: { x: number; z: number }): ArchDocument {
  return { ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[id], position } } }
}

const routeOf = (doc: ArchDocument): RoutedEdge => getRoutes(doc).get('e')!

const A: NodeSpec = { id: 'a', x: 0, z: 0, layer: LOWER }
const B: NodeSpec = { id: 'b', x: 480, z: 0, layer: UPPER }

/** A thin tall box half way between the two ends, on the line that joins them. */
const wall = (layer: number, more: Partial<NodeSpec> = {}): NodeSpec => ({ id: 'wall', x: 240, z: 0, kind: 'box', size: { width: 40, depth: 260 }, layer, ...more })

/** The same box where no line between the two ends comes near. */
const ASIDE = { x: 240, z: 900 }

const ROUND: EdgeRouting[] = ['orthogonal', 'curved']

/** The route from `a` to `b` as it was drawn when a connector between two layers looked at no shape. */
const AS_IT_WAS = [
  { x: 80, y: 12, z: 0 },
  { x: 240, y: 12, z: 0 },
  { x: 240, y: 252, z: 0 },
  { x: 400, y: 252, z: 0 },
]

describe('a connector between two layers', () => {
  it.each(ROUND)('goes round a shape of the upper layer that stands in its way (%s)', (routing) => {
    const doc = makeDoc([A, B, wall(UPPER)], { routing })
    expect(lengthInside(routeOf(doc), doc.nodes.wall)).toBe(0)
  })

  it.each(ROUND)('goes round a shape of the lower layer that stands in its way (%s)', (routing) => {
    const doc = makeDoc([A, B, wall(LOWER)], { routing })
    expect(lengthInside(routeOf(doc), doc.nodes.wall)).toBe(0)
  })

  it.each(ROUND)('still joins its two ends, one on each layer, when it goes round (%s)', (routing) => {
    const round = routeOf(makeDoc([A, B, wall(UPPER)], { routing }))
    const alone = routeOf(makeDoc([A, B], { routing }))
    expect([round.points[0].y, round.points[round.points.length - 1].y]).toEqual([alone.points[0].y, alone.points[alone.points.length - 1].y])
    expect(round.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z))).toBe(true)
  })

  it.each(ROUND)('with nothing in its way is the route of its two shapes alone, to the number (%s)', (routing) => {
    const alone = routeOf(makeDoc([A, B], { routing }))
    const beside = routeOf(makeDoc([A, B, wall(UPPER, ASIDE), wall(LOWER, { id: 'other', x: 240, z: -900 })], { routing }))
    expect(beside.points).toEqual(alone.points)
    expect(beside.samples).toEqual(alone.samples)
  })

  it('with nothing in its way is what it was before it looked at the shapes of its layers', () => {
    const { points } = routeOf(makeDoc([A, B, wall(UPPER, ASIDE)]))
    expect(points).toEqual(AS_IT_WAS)
  })

  it('passes a zone of either layer, as a connector on one layer does', () => {
    const alone = routeOf(makeDoc([A, B]))
    for (const layer of [LOWER, UPPER]) {
      expect(routeOf(makeDoc([A, B, wall(layer, { kind: 'zone' })])).points).toEqual(alone.points)
    }
  })

  it('looks at no shape of a third layer', () => {
    expect(routeOf(makeDoc([A, B, wall(THIRD)])).points).toEqual(routeOf(makeDoc([A, B])).points)
  })

  it('goes round nothing as a straight line, between layers as on one', () => {
    const doc = makeDoc([A, B, wall(UPPER)], { routing: 'straight' })
    expect(lengthInside(routeOf(doc), doc.nodes.wall)).toBeGreaterThan(0)
  })

  it('that stands straight between two stacked shapes stays straight beside a shape of either layer', () => {
    const stacked: NodeSpec = { ...B, x: 0 }
    const alone = routeOf(makeDoc([A, stacked]))
    expect(routeOf(makeDoc([A, stacked, wall(UPPER, { x: 120 }), wall(LOWER, { id: 'other', x: -120 })])).points).toEqual(alone.points)
  })
})

describe('a route between two layers that was kept from one document to the next', () => {
  it.each([LOWER, UPPER])('is worked out anew when a shape of layer %i comes into its way, and is the first one again when it leaves', (layer) => {
    const clear = makeDoc([A, B, wall(layer, ASIDE)])
    const first = routeOf(clear)
    const blocked = moved(clear, 'wall', { x: 240, z: 0 })
    const round = routeOf(blocked)
    expect(lengthInside(round, blocked.nodes.wall)).toBe(0)
    expect(round.points).toEqual(routeEdge(blocked, blocked.edges.e)!.points)
    expect(routeOf(moved(blocked, 'wall', ASIDE)).points).toEqual(first.points)
  })

  it('is the very same route while a shape moves where it never asked', () => {
    const clear = makeDoc([A, B, wall(UPPER, ASIDE)])
    expect(routeOf(moved(clear, 'wall', { x: 240, z: 1200 }))).toBe(routeOf(clear))
  })
})

/**
 * The layers of a drawing stand further apart or nearer (a Spread: `settings.layerSpacing`), or one of them is
 * raised (the room under a layer on the stage). A connector whose two shapes stand on one layer at one height
 * keeps what was worked out for it and is built at the new height: nothing is searched for it, and its route is
 * the route of the same drawing read from a file at that spacing.
 */

const spreadTo = (doc: ArchDocument, layerSpacing: number): ArchDocument => ({ ...doc, settings: { ...doc.settings, layerSpacing } })

/** The drawing read from the text of its file, with the room under its layers that the stage holds: nothing of it was routed before. */
const readAnew = (doc: ArchDocument): ArchDocument => withStageGaps(spreadTo(throughFile(doc), doc.settings.layerSpacing), stageGapsOf(doc))

/** Every route of the drawing as text, by its connector: every number of it to the last digit. */
const routesAsText = (doc: ArchDocument): Record<ID, string> => Object.fromEntries([...getRoutes(doc)].map(([id, route]) => [id, JSON.stringify(route)]))

/** The search steps that routing the drawing takes now. */
function stepsToRoute(doc: ArchDocument): number {
  const before = searchSteps()
  getRoutes(doc)
  return searchSteps() - before
}

const onOneLayer = (doc: ArchDocument, id: ID): boolean => doc.nodes[doc.edges[id].source.nodeId].layerId === doc.nodes[doc.edges[id].target.nodeId].layerId

/** The drawing with those of its connectors alone that `keeps` says. */
const withConnectors = (doc: ArchDocument, keeps: (id: ID) => boolean): ArchDocument => ({ ...doc, edges: Object.fromEntries(Object.entries(doc.edges).filter(([id]) => keeps(id))) })

/** The made drawing of two layers (./testing/madeDrawings.ts): connectors on each layer and connectors between the two. */
const twoLayers = (): ArchDocument => MADE_DRAWINGS.find(({ name }) => name === 'two-layers')!.make()

const SIDES_SAID = ['n', 'e', 's', 'w', 'up', 'down'] as const
const LINES: EdgeRouting[] = ['orthogonal', 'orthogonal', 'curved', 'orthogonal', 'straight']
const SHAPES = 12
const LAYERS = 3

/**
 * A small drawing of three layers by a seeded rule: shapes of several sizes and heights, every fifth lifted off
 * its layer, and connectors of every kind of line, most on one layer and some between two, with a side said at
 * some ends, a bend point in some, a loop and two connectors between the same two shapes.
 */
function seededDrawing(random: () => number): ArchDocument {
  const whole = (most: number): number => Math.floor(random() * most)
  const shapes: ShapeSpec[] = Array.from({ length: SHAPES }, (_, index) => ({
    id: `s${index}`,
    kind: 'roundedBox',
    label: `Box ${index}`,
    layer: index % LAYERS,
    x: whole(7) * 150,
    z: whole(5) * 130,
    size: { width: 80 + whole(5) * 20, depth: 60 + whole(4) * 20, height: 10 + whole(6) * 10 },
    lift: index % 5 === 4 ? 12.5 * (1 + whole(4)) : 0,
  }))
  const connectors: ConnectorSpec[] = Array.from({ length: 16 }, (_, index) => {
    const from = whole(SHAPES)
    const to = index === 9 ? from : index % 3 === 2 ? whole(SHAPES) : (from + LAYERS * (1 + whole(3))) % SHAPES
    return {
      id: `c${index}`,
      source: `s${from}`,
      target: `s${to}`,
      routing: LINES[index % LINES.length],
      ...(index % 5 === 1 ? { sourceSide: SIDES_SAID[whole(SIDES_SAID.length)] } : {}),
      ...(index % 7 === 2 ? { targetSide: SIDES_SAID[whole(SIDES_SAID.length)], targetRise: random() } : {}),
      ...(index % 6 === 4 ? { waypoints: [{ x: whole(900), z: whole(520) }] } : {}),
    }
  })
  return drawingOf(shapes, [...connectors, { ...connectors[0], id: 'twin' }], LAYERS)
}

/** One seeded change of the spacing: a Spread to a round or an odd number, or a layer raised, lowered or put back; before every third, a shape is moved. */
function spacingChanged(doc: ArchDocument, random: () => number): ArchDocument {
  let next = doc
  if (random() < 1 / 3) {
    const id = `s${Math.floor(random() * SHAPES)}`
    next = moved(next, id, { x: Math.floor(random() * 7) * 150, z: Math.floor(random() * 5) * 130 })
  }
  const pick = random()
  if (pick < 0.25) return spreadTo(next, [0, 60, 120, 240][Math.floor(random() * 4)])
  if (pick < 0.5) return spreadTo(next, random() * 400)
  const layer = next.layers[Math.floor(random() * next.layers.length)].id
  return withStageGaps(next, { ...stageGapsOf(next), [layer]: pick < 0.9 ? random() * 300 : 0 })
}

describe('a change of the spacing of the layers', () => {
  it('searches nothing for the connectors of one layer, at a Spread and at a raise of the upper layer', () => {
    const made = twoLayers()
    const opened = throughFile(withConnectors(made, (id) => onOneLayer(made, id)))
    expect(stepsToRoute(opened)).toBeGreaterThan(0)
    const spread = spreadTo(opened, opened.settings.layerSpacing + 80)
    expect(stepsToRoute(spread)).toBe(0)
    const raised = withStageGaps(spread, { [spread.layers[1].id]: 150 })
    expect(stepsToRoute(raised)).toBe(0)
    expect(routesAsText(raised)).toEqual(routesAsText(readAnew(raised)))
  })

  it('searches for the connectors between layers what they take alone, and gives every route of the drawing as a file read at that spacing', () => {
    const made = twoLayers()
    const opened = throughFile(made)
    const between = throughFile(withConnectors(made, (id) => !onOneLayer(made, id)))
    getRoutes(opened)
    const spread = spreadTo(opened, opened.settings.layerSpacing + 80)
    expect(stepsToRoute(spread)).toBe(stepsToRoute(spreadTo(between, spread.settings.layerSpacing)))
    expect(routesAsText(spread)).toEqual(routesAsText(readAnew(spread)))
  })

  it('works a route out anew that a drag moved with its two shapes', () => {
    const doc = throughFile(drawingOf([{ id: 'a', x: 0, z: 0, layer: 1 }, { id: 'b', x: 480, z: 130, layer: 1 }], [{}], 2))
    getRoutes(doc)
    const by = { x: 33.333, z: 7.77 }
    const dragged = ['a', 'b'].reduce((next, id) => moved(next, id, { x: doc.nodes[id].position.x + by.x, z: doc.nodes[id].position.z + by.z }), doc)
    dragOfShapes.step(dragged, doc)
    try {
      getRoutes(dragged)
      expect(dragOfShapes.moved(dragged).size).toBe(1)
      const spread = spreadTo(dragged, dragged.settings.layerSpacing + 80)
      const routes = getRoutes(spread)
      // No route of it stands moved: its routes are kept by the document, as those of any drawing outside a drag.
      expect(getRoutes(spread)).toBe(routes)
      expect(routesAsText(spread)).toEqual(routesAsText(readAnew(spread)))
    } finally {
      dragOfShapes.end()
    }
  })

  it('leaves every route what a file read at the new spacing gives, over 200 seeded changes of 50 seeded drawings', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const random = seeded(seed)
      let doc = throughFile(seededDrawing(random))
      getRoutes(doc)
      for (let change = 1; change <= 4; change++) {
        doc = spacingChanged(doc, random)
        expect(routesAsText(doc), `drawing ${seed}, change ${change}`).toEqual(routesAsText(readAnew(doc)))
      }
    }
  })
})
