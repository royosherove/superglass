import type { ArchDocument, EdgeItem, EdgeRouting, ID } from '../../model/types'
import { searchSteps } from '../path'
import { getRoutes } from '../routing'
import { makeDoc as drawingOf } from './drawing'
import type { EdgeSpec as ConnectorSpec, NodeSpec as ShapeSpec } from './drawing'
import { MADE_DRAWINGS } from './madeDrawings'
import { throughFile } from './sankeysByHand'

/**
 * For rows that hold what the router keeps from one document to the next: the routes of a drawing as text, the
 * search steps a routing takes, the edits that make a new document the way the store does (the changed
 * shape or connector is a new object; everything else keeps its identity), and the drawings the rows edit.
 */

/** Every route of the drawing as text, by its connector: every number of it to the last digit. */
export const routesAsText = (doc: ArchDocument): Record<ID, string> => Object.fromEntries([...getRoutes(doc)].map(([id, route]) => [id, JSON.stringify(route)]))

/** The search steps that routing the drawing takes now (`searchSteps` of ../path.ts). */
export function stepsToRoute(doc: ArchDocument): number {
  const before = searchSteps()
  getRoutes(doc)
  return searchSteps() - before
}

/** The drawing with those of its connectors alone that `keeps` says. */
export const withConnectors = (doc: ArchDocument, keeps: (id: ID) => boolean): ArchDocument => ({ ...doc, edges: Object.fromEntries(Object.entries(doc.edges).filter(([id]) => keeps(id))) })

/** The same drawing with one shape at another place. */
export function moved(doc: ArchDocument, id: ID, position: { x: number; z: number }): ArchDocument {
  return { ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[id], position } } }
}

/** The same drawing with one connector changed. */
export function changed(doc: ArchDocument, id: ID, change: (edge: EdgeItem) => EdgeItem): ArchDocument {
  return { ...doc, edges: { ...doc.edges, [id]: change(doc.edges[id]) } }
}

/** The same drawing with every connector changed, in its place among the others. */
export function everyConnector(doc: ArchDocument, change: (edge: EdgeItem) => EdgeItem): ArchDocument {
  return { ...doc, edges: Object.fromEntries(Object.entries(doc.edges).map(([id, edge]) => [id, change(edge)])) }
}

/** The same drawing with each of these shapes moved by the same step, as a drag of them makes it. */
export function movedTogether(doc: ArchDocument, ids: readonly ID[], by: { x: number; z: number }): ArchDocument {
  return ids.reduce((next, id) => moved(next, id, { x: doc.nodes[id].position.x + by.x, z: doc.nodes[id].position.z + by.z }), doc)
}

/** The made drawing of that name (./madeDrawings.ts), made anew. */
export function madeDrawing(name: string): ArchDocument {
  const made = MADE_DRAWINGS.find((drawing) => drawing.name === name)
  if (!made) throw new Error(`No made drawing is named ${name}.`)
  return made.make()
}

const BOX = { width: 120, depth: 80 }

/** The id of the connector of `twoAndAThird`, which joins its shapes `a` and `b`; the third shape is `m`. */
export const FIRST = 'first'

/** Two shapes joined by one connector, and a third: between the two, where the connector must go round it, or `aside`, out of every way. Read from the text of its file. */
export function twoAndAThird(third: 'between' | 'aside', connector: ConnectorSpec = {}): ArchDocument {
  const shapes: ShapeSpec[] = [
    { id: 'a', x: 0, z: 0, size: BOX },
    { id: 'm', x: 240, z: third === 'between' ? 0 : 400, size: BOX },
    { id: 'b', x: 480, z: 0, size: BOX },
  ]
  return throughFile(drawingOf(shapes, [{ id: FIRST, ...connector }]))
}

/** How many shapes a seeded close drawing has: `s0` and on. */
export const SEEDED_SHAPES = 10
export const SIDES_SAID = ['n', 'e', 's', 'w'] as const
export const KINDS_OF_LINE: EdgeRouting[] = ['orthogonal', 'orthogonal', 'curved', 'orthogonal', 'straight']

/**
 * A small close drawing by a seeded rule: shapes of several sizes, every fourth on a second layer, and connectors
 * `c0` and on of every kind of line with a text each, a side said at some ends, a bend point in some, and two
 * between one pair of shapes.
 */
export function seededCloseDrawing(random: () => number): ArchDocument {
  const whole = (most: number): number => Math.floor(random() * most)
  const shapes: ShapeSpec[] = Array.from({ length: SEEDED_SHAPES }, (_, index) => ({
    id: `s${index}`,
    kind: 'roundedBox',
    label: `Box ${index}`,
    layer: index % 4 === 3 ? 1 : 0,
    x: whole(6) * 150,
    z: whole(4) * 120,
    size: { width: 80 + whole(4) * 20, depth: 60 + whole(3) * 20 },
  }))
  const connectors: ConnectorSpec[] = Array.from({ length: 12 }, (_, index) => {
    const from = index === 11 ? 0 : whole(SEEDED_SHAPES)
    const to = index === 11 ? 1 : (from + 1 + whole(SEEDED_SHAPES - 1)) % SEEDED_SHAPES
    return {
      id: `c${index}`,
      source: `s${from}`,
      target: `s${to}`,
      label: `Line ${index}`,
      routing: KINDS_OF_LINE[index % KINDS_OF_LINE.length],
      ...(index % 5 === 1 ? { sourceSide: SIDES_SAID[whole(SIDES_SAID.length)] } : {}),
      ...(index % 6 === 4 ? { waypoints: [{ x: whole(750), z: whole(360) }] } : {}),
    }
  })
  return drawingOf(shapes, [...connectors, { id: 'c12', source: 's0', target: 's1' }], 2)
}
