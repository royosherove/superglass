import { endsOf, nothingStarts, scopeOf, startsOf } from '../factory/advice'
import type { FactoryGraph, Station } from '../factory/engine'
import { inReadingOrder } from '../factory/engine/readingOrder'
import type { ArchDocument, ID, NodeItem, ShapeKind } from '../model/types'

/**
 * Which shapes of the open diagram are a start point or an end point of a run: a person says so by a right
 * click, and some shapes are one without being told. Pure: the document and the app's one reading of it as a
 * factory are handed in.
 *
 * A SIGN: nothing here is read by a run. A person's word is the shape's `startPoint` and `endPoint` (true: it is
 * one; false: it is not, whatever the drawing reads). With nothing said a shape is what the app's own reading
 * says, which is the reading Build's sentence is made of ("Work starts at … and ends at …"), so a flag and that
 * sentence never differ; this file adds no rule of its own to it.
 */

/** Why a shape is a start point or an end point: a person said so, or the drawing reads it as one. */
export type Why = 'said' | 'read'

/** Which of the two points: where a run starts, where it ends. */
export type Which = 'start' | 'end'

/** Whether a shape is a start point and an end point, and why; null where it is not one. */
export interface PointsOfShape {
  start: Why | null
  end: Why | null
}

/** A text and a note are words about the drawing, not a place in a run: they are never a point, whatever they store. */
const NEVER_A_POINT: ReadonlySet<ShapeKind> = new Set<ShapeKind>(['text', 'note'])

/** What a shape is: a person's `true` wins, and so does a person's `false`; with nothing said, what the drawing reads. */
function whyPoint(field: boolean | undefined, reads: boolean): Why | null {
  if (field === true) return 'said'
  return field === undefined && reads ? 'read' : null
}

/** True for a shape that can be a start point or an end point: every shape but a text and a note. */
export function takesPoint(node: Pick<NodeItem, 'kind'>): boolean {
  return !NEVER_A_POINT.has(node.kind)
}

/** The engine's finding of a trigger that hands nothing on yet (its title: "Starts nothing"). */
const HANDS_NOTHING_ON = 'sourceGoesNowhere'

type Reading = Record<Which, ReadonlySet<ID>>
const NOTHING_READ: Reading = { start: new Set(), end: new Set() }

const shapesOf = (stations: readonly Station[]): Set<ID> => new Set(stations.map((station) => station.nodeId))

/**
 * What the drawing reads by itself in the open diagram. In the main diagram: the shapes Build's sentence names,
 * and none of them while it says "Nothing starts work yet."; and a trigger that hands nothing on yet, which is a
 * start as soon as it stands (a schedule is a start point because action starts there).
 * Inside a shape: the ways in that work from outside takes there, and the ends work can reach there. Nothing is
 * carried outward: the shape that holds a diagram is read by its own connectors alone.
 */
function readOf(doc: ArchDocument, graph: FactoryGraph): Reading {
  const scope = scopeOf(doc)
  if (scope !== '') return { start: shapesOf(startsOf(graph, scope)), end: shapesOf(endsOf(graph, scope)) }
  const named = !nothingStarts(doc, graph)
  const start = named ? shapesOf(startsOf(graph)) : new Set<ID>()
  for (const problem of graph.problems) {
    if (problem.code === HANDS_NOTHING_ON && 'node' in problem.at && !problem.at.diagram) start.add(problem.at.node)
  }
  return { start, end: named ? shapesOf(endsOf(graph)) : new Set<ID>() }
}

/** The found shapes in reading order: the order Build's sentence names them in. */
function inOrder(doc: ArchDocument, found: ReadonlyMap<ID, PointsOfShape>): ReadonlyMap<ID, PointsOfShape> {
  if (found.size < 2) return found
  const ordered = new Map<ID, PointsOfShape>()
  for (const node of inReadingOrder(doc)) {
    const points = found.get(node.id)
    if (points) ordered.set(node.id, points)
  }
  return ordered
}

/**
 * The shapes of the open diagram that are a start point, an end point or both, in reading order; a shape that
 * is neither is not in the map. With `byReading` false, or with no graph at hand, only a person's own `true`
 * counts (Basic: a plain drawing of boxes and arrows wears no flag until a person sets one).
 */
export function pointsOf(doc: ArchDocument, graph: FactoryGraph | null, byReading = true): ReadonlyMap<ID, PointsOfShape> {
  const reads = byReading && graph ? readOf(doc, graph) : NOTHING_READ
  const found = new Map<ID, PointsOfShape>()
  for (const id in doc.nodes) {
    const node = doc.nodes[id]
    if (!takesPoint(node)) continue
    const start = whyPoint(node.startPoint, reads.start.has(id))
    const end = whyPoint(node.endPoint, reads.end.has(id))
    if (start || end) found.set(id, { start, end })
  }
  return inOrder(doc, found)
}
