import { flattenToRoot, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, DiagramContent, ID } from '../model/types'
import { boundariesOf } from './boundaries'
import { stepsOf } from './bound'
import type { Steps } from './bound'
import type { Boundaries } from './boundaries'
import { boundaryLinesOf } from './lines'
import { isTreeNode } from './tree'

/**
 * Which trust boundaries each connector of a diagram crosses and which levels of trust it passes. A level of
 * trust is a layer. A flow crosses the boundaries that hold exactly one of its two ends, and the boundaries
 * drawn as a line that have its two ends on their two sides: where its line runs counts for nothing.
 */

/**
 * Which way trust grows through the layers: the least trusted level stands on top, so a lower layer is more
 * trusted. The one place that says it: turned, every `trust` below turns with it.
 */
export const LEAST_TRUSTED_ON_TOP: boolean = true

export interface Crossing {
  boundary: ID
  /** `in`: the flow ends inside the boundary and begins outside it; `out`: the other way; `over`: the boundary is a line, and the flow begins on one side of it and ends on the other. */
  way: 'in' | 'out' | 'over'
}

export interface Flow {
  connector: ID
  /** In the order the flow meets them: the boundaries it leaves, the innermost first, then those it enters, the outermost first; then the boundary lines it crosses. */
  crosses: readonly Crossing[]
  /** The layer the flow begins on and the layer it ends on. */
  from: ID
  to: ID
  /** By the layers of its two ends: it falls to a lower layer, climbs to a higher one or stays on its level. */
  move: 'falls' | 'climbs' | 'stays'
  /** Whether it ends in more trust than it began in, in less or in the same. */
  trust: 'more' | 'less' | 'same'
  /** The levels it skips, in the order it passes them: the layers between its two ends that hold a shape. */
  past: readonly ID[]
}

export interface Reading {
  boundaries: Boundaries
  /** What was read as a trust boundary drawn as a line, in the order of the file. */
  lines: readonly ID[]
  /** The levels of trust from the lowest up: the layers that hold a shape, in the order of the file. */
  levels: readonly ID[]
  /** One for each connector whose two ends are there and are no nodes of an attack tree, in the order of the file. */
  flows: readonly Flow[]
}

type Diagram = Pick<DiagramContent, 'nodes' | 'edges' | 'layers'>

const TRUST_AFTER = {
  stays: 'same',
  falls: LEAST_TRUSTED_ON_TOP ? 'more' : 'less',
  climbs: LEAST_TRUSTED_ON_TOP ? 'less' : 'more',
} as const satisfies Record<Flow['move'], Flow['trust']>

/** How a flow moves from one level to another, each said by its place among the levels from the lowest up (-1: no level). */
function passage(levels: readonly ID[], began: number, ended: number): Pick<Flow, 'move' | 'trust' | 'past'> {
  const move = ended < began ? 'falls' : ended > began ? 'climbs' : 'stays'
  const between = levels.slice(Math.min(began, ended) + 1, Math.max(began, ended))
  return { move, trust: TRUST_AFTER[move], past: Object.freeze(move === 'falls' ? between.reverse() : between) }
}

/** The boundaries, the boundary lines and the flows of one diagram. The steps are counted, and past their bound the reading throws `NotRead`. */
export function readingOf(content: Diagram, steps: Steps = stepsOf()): Reading {
  const boundaries = boundariesOf(content, steps)
  const lines = boundaryLinesOf(content, steps)
  // A layer that holds no shape is no level.
  const held = new Set(Object.values(content.nodes).map((shape) => shape.layerId))
  const levels = content.layers.map((layer) => layer.id).filter((layer) => held.has(layer))
  const placeOf = new Map<ID, number>()
  levels.forEach((level, place) => placeOf.set(level, placeOf.get(level) ?? place))
  // All flows from one level to another share one passage: its list of levels is made once and never changed.
  const passages = new Map<number, Pick<Flow, 'move' | 'trust' | 'past'>>()
  const passageOf = (from: ID, to: ID): Pick<Flow, 'move' | 'trust' | 'past'> => {
    const [began, ended] = [placeOf.get(from) ?? -1, placeOf.get(to) ?? -1]
    const pair = (began + 1) * (levels.length + 1) + ended + 1
    const known = passages.get(pair) ?? passage(levels, began, ended)
    passages.set(pair, known)
    return known
  }

  const flows: Flow[] = []
  for (const { id, source, target } of Object.values(content.edges)) {
    // An id may be any word: the drawing's own entries alone are asked.
    if (!Object.hasOwn(content.nodes, source.nodeId) || !Object.hasOwn(content.nodes, target.nodeId)) continue
    const [began, ended] = [content.nodes[source.nodeId], content.nodes[target.nodeId]]
    // A line of an attack tree, and a line between a node of one and the part it attacks, is the tree's to read.
    if (isTreeNode(began) || isTreeNode(ended)) continue
    const [from, to] = [began.layerId, ended.layerId]
    const { left, entered } = boundaries.between(source.nodeId, target.nodeId)
    const over = lines.between(began, ended)
    const crosses = [...left.map((boundary): Crossing => ({ boundary, way: 'out' })), ...entered.map((boundary): Crossing => ({ boundary, way: 'in' })), ...over.map(({ line }): Crossing => ({ boundary: line, way: 'over' }))]
    flows.push({ connector: id, crosses, from, to, ...passageOf(from, to) })
  }
  return { boundaries, lines: lines.all, levels, flows }
}

/**
 * The reading of the main diagram (`diagramId` null), then of each diagram inside a shape, whichever is open.
 * All of them share one count of steps: a document is read under one bound.
 */
export function readingsOf(doc: ArchDocument, steps: Steps = stepsOf()): (Reading & { diagramId: ID | null })[] {
  const flat = flattenToRoot(doc)
  return [{ diagramId: null, ...readingOf(flat, steps) }, ...Object.entries(subDiagramsOf(flat)).map(([diagramId, inner]) => ({ diagramId, ...readingOf(inner, steps) }))]
}
