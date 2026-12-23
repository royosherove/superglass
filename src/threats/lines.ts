import { rotateLocal } from '../model/geometry'
import type { DiagramContent, ID, NodeItem, Vec2 } from '../model/types'
import { LINES_A_CROSSING_ORDERS, STEPS_OF_A_CROSSING, STEPS_TO_ASK_A_LINE, STEPS_TO_LOOK, STEPS_TO_MEET_A_LINE, stepsOf } from './bound'
import type { Steps } from './bound'
import { LARGEST_SIDE, sideFor, squareKey } from './boundaries'
import { INCIDENT } from './stride'
import { isTreeNode } from './tree'

/**
 * Which flows cross a trust boundary that is drawn as a line. A line has no inside: a flow crosses it where
 * its two ends stand on its two sides. A line divides its own layer: a shape of another layer stands on no
 * side of it. Where the connector runs counts for nothing.
 *
 * What it costs: the lines of a drawing are gathered once into a grid of the plan, and each flow looks into
 * the squares that the stretch between its two ends passes, so a drawing twice as large takes about twice
 * the work. For a flow, every square is counted before it is looked into, every line of a square before its
 * list is walked, every line before it is asked, and the lines that the flow crosses before they are put in
 * order. Where the lines are gathered, the squares of one line are listed first, `MOST_SQUARES` at the most,
 * and counted after. A reading that passes its bound stops (`Steps`).
 */

/** The concept of the pack's trust boundary drawn as a line. */
export const BOUNDARY_LINE = 'threat-trust-line'

export function isBoundaryLine(shape: Pick<NodeItem, 'concept'>): boolean {
  return shape.concept === BOUNDARY_LINE
}

/** One side of a line or the other. Which is which is the line's own: turned by a half, the two change places. */
type Side = 1 | -1

/** One line that a flow crosses. */
export interface OverLine {
  line: ID
  /** The side of the line on which the flow begins; it ends on the other. */
  from: Side
}

export interface LineCrossing {
  connector: ID
  /** The side of the line on which the flow begins; it ends on the other. */
  from: Side
}

export interface BoundaryLines {
  /** What was read as a trust boundary drawn as a line, in the order of the file. */
  readonly all: readonly ID[]
  /** The lines that a flow from one shape to another crosses, in the order in which the stretch between the two meets them. */
  between(began: NodeItem, ended: NodeItem): readonly OverLine[]
}

type Diagram = Pick<DiagramContent, 'nodes' | 'edges'>

/** Nearer to the line than this, a place stands on it: a turned line is worked out with rounded numbers. */
const HAIR = 1e-6

/** A line is kept in so many squares of the grid at the most: a longer one is asked of every flow of its layer. */
const MOST_SQUARES = 1024

/** A square is no narrower than two to this power: shapes stand tens of units apart, and narrower squares would be looked into for nothing. */
const NARROWEST_SQUARE = 6

const NO_LINE: readonly OverLine[] = []

/** A line as it is asked again and again, worked out once. */
interface Kept {
  id: ID
  /** Its two ends on the plan. */
  ends: readonly [Vec2, Vec2]
  /** How far off the line a place stands, to one side (more than nothing) or the other (less); undefined where it stands on no side. */
  off: (place: Vec2) => number | undefined
}

/**
 * The line is the middle of its shape along the longer side (down the shape where the two are equal, as the
 * pack draws it), turned with the shape. A place stands on a side where, set square onto the line, it falls
 * within the line's length and not on the line itself; any other place, and every place where a number is
 * missing, stands on no side.
 */
function keptOf(line: NodeItem): Kept {
  const { width, depth } = line.size
  const along = depth >= width ? rotateLocal(line, 0, 1) : rotateLocal(line, 1, 0)
  const half = Math.max(width, depth) / 2
  const { x, z } = line.position
  return {
    id: line.id,
    ends: [
      { x: x - along.x * half, z: z - along.z * half },
      { x: x + along.x * half, z: z + along.z * half },
    ],
    off: (place) => {
      const [dx, dz] = [place.x - x, place.z - z]
      if (!(Math.abs(dx * along.x + dz * along.z) <= half)) return undefined
      const across = dx * along.z - dz * along.x
      return Math.abs(across) > HAIR ? across : undefined
    },
  }
}

/** Squares of a grid from one column to another and from one row to another. */
interface Squares {
  fromX: number
  toX: number
  fromZ: number
  toZ: number
}

/** The lines of one layer: by the squares of the grid that each passes, and those that no grid can keep. */
interface Layer {
  /** The number of the layer in the keys of the squares. */
  at: number
  /** The squares that keep a line of this layer lie within these. */
  within: Squares
  /** The lines that no square keeps: every flow of the layer asks them. */
  apart: number[]
}

const finite = ({ x, z }: Vec2): boolean => Number.isFinite(x) && Number.isFinite(z)

/** What the lines that one flow crosses count: each as a crossing, and where they are many, more by as much as putting them in order takes more comparisons a line. */
function stepsToKeep(crossed: number): number {
  const ordered = Math.log2(LINES_A_CROSSING_ORDERS)
  return Math.ceil((crossed * STEPS_OF_A_CROSSING * Math.max(ordered, Math.log2(crossed))) / ordered)
}

/**
 * The squares, as keys, that the stretch from one place to another passes, a column after the other; with
 * `within`, those of them that lie there. A hair more than it passes: that costs reads, never an answer.
 * `room` is asked before the squares of each column are listed, with their number: where it says no, there
 * is no answer.
 */
function squaresAlong(from: Vec2, to: Vec2, side: number, layer: number, room: (squares: number) => boolean, within?: Squares): number[] | undefined {
  const hair = 1e-9 * Math.max(side, Math.abs(from.x), Math.abs(to.x), Math.abs(from.z), Math.abs(to.z))
  const [west, east] = from.x <= to.x ? [from, to] : [to, from]
  const square = (place: number): number => Math.floor(place / side)
  const firstX = Math.max(square(west.x - hair), within?.fromX ?? -Infinity)
  const lastX = Math.min(square(east.x + hair), within?.toX ?? Infinity)
  const slope = (east.z - west.z) / (east.x - west.x)
  /** How far down the stretch is where it is so far east; at its two ends, to the letter. */
  const downAt = (x: number): number => (x <= west.x ? west.z : x >= east.x ? east.z : west.z + (x - west.x) * slope)
  const keys: number[] = []
  const upright = east.x === west.x
  // Counted, not only compared: far out on the plan a square and the next are one number.
  for (let across = 0; across <= lastX - firstX; across += 1) {
    const x = firstX + across
    const [a, b] = upright ? [west.z, east.z] : [downAt(x * side), downAt((x + 1) * side)]
    const firstZ = Math.max(square(Math.min(a, b) - hair), within?.fromZ ?? -Infinity)
    const lastZ = Math.min(square(Math.max(a, b) + hair), within?.toZ ?? Infinity)
    // A column that is looked at and holds no square counts as one.
    if (!room(Math.max(1, lastZ - firstZ + 1))) return undefined
    for (let down = 0; down <= lastZ - firstZ; down += 1) keys.push(squareKey(x, firstZ + down, layer))
  }
  return keys
}

/**
 * The boundary lines of one diagram, gathered once. Each line is kept in the squares of a grid of the plan
 * that it passes; a square is about as wide as the mean length of the lines, so most lines are kept in a few. A
 * flow asks only the lines of the squares that the stretch between its two ends passes, each once; a long line
 * is met again in every such square that keeps it, and each meeting is counted.
 */
export function boundaryLinesOf(content: Pick<DiagramContent, 'nodes'>, steps: Steps = stepsOf()): BoundaryLines {
  const shapes = Object.values(content.nodes).filter(isBoundaryLine)
  const kept = shapes.map(keptOf)
  const measured = kept.filter(({ ends }) => ends.every(finite))
  const mean = measured.reduce((sum, { ends: [a, b] }) => sum + Math.hypot(b.x - a.x, b.z - a.z), 0) / Math.max(1, measured.length)
  const side = 2 ** Math.min(LARGEST_SIDE, Math.max(NARROWEST_SQUARE, sideFor(mean)))
  const squares = new Map<number, number[]>()
  const layers = new Map<ID, Layer>()

  kept.forEach(({ ends: [a, b] }, line) => {
    const layer = layers.get(shapes[line].layerId) ?? { at: layers.size, within: { fromX: Infinity, toX: -Infinity, fromZ: Infinity, toZ: -Infinity }, apart: [] }
    layers.set(shapes[line].layerId, layer)
    let most = MOST_SQUARES
    const keys = finite(a) && finite(b) ? squaresAlong(a, b, side, layer.at, (count) => (most -= count) >= 0) : undefined
    if (!keys) {
      layer.apart.push(line)
      return
    }
    steps.take(STEPS_TO_LOOK * keys.length)
    for (const key of keys) {
      const list = squares.get(key)
      if (list) list.push(line)
      else squares.set(key, [line])
    }
    // A square more on every side: a line is kept in a hair more than it passes.
    const square = (place: number): number => Math.floor(place / side)
    const { within } = layer
    layer.within = {
      fromX: Math.min(within.fromX, square(Math.min(a.x, b.x)) - 1),
      toX: Math.max(within.toX, square(Math.max(a.x, b.x)) + 1),
      fromZ: Math.min(within.fromZ, square(Math.min(a.z, b.z)) - 1),
      toZ: Math.max(within.toZ, square(Math.max(a.z, b.z)) + 1),
    }
  })

  /** Every square that a flow looks into is counted before it is looked into. */
  const counted = (count: number): boolean => {
    steps.take(STEPS_TO_LOOK * count)
    return true
  }
  /** Which flow asked a line last: a line that stands in several squares is asked once. */
  const askedBy = new Int32Array(kept.length)
  let flow = 0

  return {
    all: shapes.map((shape) => shape.id),
    between(began, ended) {
      const layer = began.layerId === ended.layerId ? layers.get(began.layerId) : undefined
      if (!layer) return NO_LINE
      const [from, to] = [began.position, ended.position]
      const looked = finite(from) && finite(to) ? squaresAlong(from, to, side, layer.at, counted, layer.within) : undefined
      flow += 1
      /** Each line the flow crosses, with its place among the lines and how far along the stretch it is met. */
      const met: { line: number; from: Side; at: number }[] = []
      const ask = (line: number): void => {
        if (askedBy[line] === flow) return
        askedBy[line] = flow
        steps.take(STEPS_TO_ASK_A_LINE)
        const [off, lands] = [kept[line].off(from), kept[line].off(to)]
        if (off === undefined || lands === undefined || (off > 0) === (lands > 0)) return
        met.push({ line, from: off > 0 ? 1 : -1, at: off / (off - lands) })
      }
      /** A whole list is counted before it is walked: a line that the flow asked in another square is met again here. */
      const walk = (list: readonly number[]): void => {
        steps.take(STEPS_TO_MEET_A_LINE * list.length)
        list.forEach(ask)
      }
      walk(layer.apart)
      for (const key of looked ?? []) {
        const list = squares.get(key)
        if (list) walk(list)
      }
      if (met.length === 0) return NO_LINE
      steps.take(stepsToKeep(met.length))
      // Two lines that are met at one place: in the order of the file.
      return met.sort((a, b) => a.at - b.at || a.line - b.line).map(({ line, from: began }) => ({ line: kept[line].id, from: began }))
    },
  }
}

/** Whether a shape's lines are read by another reader: a node of an attack tree by the tree, an Incident by the response. */
const readElsewhere = (shape: NodeItem): boolean => isTreeNode(shape) || shape.concept === INCIDENT

/**
 * Whether a connector between two shapes is no flow. A line of an attack tree, and a line between a node of one
 * and the part it attacks, is the tree's to read; a line that begins or ends at an Incident is the response to
 * read. The one place that says it: the reading of boundaries and the connectors over one line both ask here.
 */
export function isNoFlow(began: NodeItem, ended: NodeItem): boolean {
  return readElsewhere(began) || readElsewhere(ended)
}

/**
 * The connectors that cross one boundary line, in the order of the file: none for a shape that is no boundary
 * line. As in the reading of boundaries, an end is the centre of its shape, and a line of an attack tree or at
 * an Incident is no flow. The picked line alone is gathered, as the lines of a drawing are for the reading: no other line of the
 * drawing costs a step.
 */
export function flowsOverLine(content: Diagram, line: ID, steps: Steps = stepsOf()): LineCrossing[] {
  // An id may be any word: the drawing's own entries alone are asked.
  const there = (id: ID): NodeItem | undefined => (Object.hasOwn(content.nodes, id) ? content.nodes[id] : undefined)
  const boundary = there(line)
  if (!boundary || !isBoundaryLine(boundary)) return []
  const alone = boundaryLinesOf({ nodes: { [line]: boundary } }, steps)
  const crossing: LineCrossing[] = []
  for (const { id, source, target } of Object.values(content.edges)) {
    const [began, ended] = [there(source.nodeId), there(target.nodeId)]
    if (!began || !ended || isNoFlow(began, ended)) continue
    const [over] = alone.between(began, ended)
    if (over) crossing.push({ connector: id, from: over.from })
  }
  return crossing
}
