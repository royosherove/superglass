import type { RoutedEdge } from '../../geometry/routeTypes'
import { flowOf } from '../../hoverFlow/rule'
import { backgroundOf } from '../../model/backgroundOf'
import { readSankeys } from '../../model/sankey'
import type { ArchDocument, Color, ID, NodeItem } from '../../model/types'
import { isEdgeShown } from '../../store/selectors'
import { edgeLook, leastLinePx, ownWidth } from '../edges/look'
import { routeTable, sampleRoute } from '../flow/routeTable'
import type { RouteTable } from '../flow/routeTable'
import { DOT_PER_LINE, DOT_PX, HEAD_PER_DOT, MOST_A_LINE, ROOM, SPACE_PX } from './figures'

/*
 * The dots that show on the drawing which way a shape's connectors carry, as numbers: which connectors get a
 * row of dots, how far apart its dots stand for a camera, and where each stands at a moment of the beat. No
 * WebGL and no React: everything is handed in, but for whether the stage shows a connector at all (`isEdgeShown`,
 * src/store/selectors.ts). Which connectors carry is the rule's (src/hoverFlow/rule.ts), and
 * which of them is a band of a Sankey the model's (src/model/sankey.ts): a band gets no mark, its fade says its flow. A
 * route begins at the shape its connector leaves, so a row that runs from the start of its route to the end
 * moves toward the shape on what comes in and away from it on what goes out. Where less motion is asked, and on a large drawing, a line
 * gets one still arrowhead at its middle instead: its place and the direction of the line there.
 */

/** One connector that carries, with the row of its dots. The list makes it; `spaceDots` writes its last four fields. */
export interface FlowLine {
  id: ID
  /** Its route as it is drawn, sampled. */
  table: RouteTable
  /** The colour its line is drawn in. */
  color: Color
  /** How wide its line is, in units of the drawing. */
  width: number
  /** The table its dots are placed by: the route by its true length, or as seen from straight above; null where it has no length to be seen. */
  along: RouteTable | null
  /** From one dot to the next, in units of the drawing. */
  space: number
  /** How wide each dot is, in pixels of the stage. */
  px: number
  /** Its first slot among the dots of all lines, and how many it has: the most dots that stand on it at once. */
  first: number
  slots: number
}

const AT_REST = { selected: false, hovered: false }

/**
 * The connectors of `shape` that get dots, in the document's order: those that carry (`flowOf`), but for one
 * that the stage does not show (the phase in hand has it not), one that wears the sign of what work waits for,
 * one that has no route to be drawn on and a band of a Sankey, by one reading of the Sankeys a list.
 */
export function flowLines(doc: ArchDocument, shape: ID, routes: ReadonlyMap<ID, RoutedEdge>, onStage: (shape: NodeItem) => boolean, wearsWait: (connector: ID) => boolean): FlowLine[] {
  const lines: FlowLine[] = []
  const { isBand } = readSankeys(doc)
  for (const { connector } of flowOf(doc, shape, onStage)) {
    const route = routes.get(connector.id)
    if (!route || !isEdgeShown(connector) || wearsWait(connector.id) || isBand(connector)) continue
    const table = routeTable(route)
    if (table.segments === 0) continue
    lines.push({ id: connector.id, table, color: edgeLook(connector, backgroundOf(doc), AT_REST).line, width: ownWidth(connector), along: null, space: 0, px: 0, first: 0, slots: 0 })
  }
  return lines
}

const middle = new Float32Array(3)

/**
 * Spaces the dots of every line for a camera: `perPixel` answers how many units of the drawing a pixel of the
 * stage covers at a point, and `plan` says that the camera looks straight down, where a line is spaced by the
 * ground it covers so that no dot stands still on a riser. A line shorter than two spaces on the screen gets
 * none, a long line spaces its dots wider and keeps to the most, and a line that the room of the mesh has no
 * place for gets none. Answers how many slots the lines have together. Makes nothing.
 */
export function spaceDots(lines: readonly FlowLine[], perPixel: (x: number, y: number, z: number) => number, plan: boolean): number {
  let taken = 0
  for (const line of lines) {
    const along = plan ? line.table.plan : line.table
    line.along = along
    line.first = taken
    line.slots = 0
    if (!along) continue
    sampleRoute(along, 0.5, middle, 0)
    const pixel = perPixel(middle[0], middle[1], middle[2])
    if (!(pixel > 0) || along.length < 2 * SPACE_PX * pixel) continue
    line.space = Math.max(SPACE_PX * pixel, along.length / MOST_A_LINE)
    line.px = Math.max(DOT_PX, DOT_PER_LINE * Math.max(line.width / pixel, leastLinePx(line.width, true)))
    const slots = Math.min(MOST_A_LINE, Math.ceil(along.length / line.space))
    if (taken + slots > ROOM) continue
    line.slots = slots
    taken += slots
  }
  return taken
}

/**
 * Writes where every dot stands at `phase` (how far the beat has gone, from 0 up to 1) into `out`, sixteen
 * numbers a slot as a matrix: its size in pixels on the diagonal, its place in the last column. The dots of a
 * line stand at `phase` spaces from its start and every space after: a dot leaves the start when a beat
 * begins and goes on by one space a beat until it is at the end, so none jumps. A slot whose dot would stand
 * past the end has no size. Answers how many dots stand. Makes nothing.
 */
export function placeDots(lines: readonly FlowLine[], phase: number, out: Float32Array): number {
  let standing = 0
  for (const line of lines) {
    const along = line.along
    for (let k = 0; k < line.slots; k++) {
      const at = (line.first + k) * 16
      const reached = (k + phase) * line.space
      const stands = along !== null && reached < along.length
      const size = stands ? line.px : 0
      out[at] = size
      out[at + 5] = size
      out[at + 10] = size
      out[at + 15] = 1
      if (!stands) continue
      sampleRoute(along, reached / along.length, out, at + 12)
      standing++
    }
  }
  return standing
}

/**
 * Writes one still arrowhead for every line that has slots into `out`, sixteen numbers in the first slot of the
 * line: how long it is in pixels, then what it points along (the direction of its line at its place, of length
 * 1), and its place in the last column. It stands at the middle of the table that the dots of the line are
 * placed by and points along the stretch of that table it stands on, from the shape the connector leaves to the
 * shape it arrives at. The other slots of the line have no size. Answers how many arrowheads stand. Makes nothing.
 */
export function placeHeads(lines: readonly FlowLine[], out: Float32Array): number {
  let standing = 0
  for (const line of lines) {
    const along = line.along
    if (along === null || line.slots === 0) continue
    for (let k = 1; k < line.slots; k++) out[(line.first + k) * 16] = 0
    const at = line.first * 16
    out[at] = HEAD_PER_DOT * line.px
    out[at + 15] = 1
    sampleRoute(along, 0.5, out, at + 12)
    // The stretch that the middle is read from.
    const from = Math.min(along.segments - 1, Math.floor(along.segments / 2)) * 3
    const points = along.points
    const x = points[from + 3] - points[from]
    const y = points[from + 4] - points[from + 1]
    const z = points[from + 5] - points[from + 2]
    const span = Math.hypot(x, y, z) || 1
    out[at + 1] = x / span
    out[at + 2] = y / span
    out[at + 3] = z / span
    standing++
  }
  return standing
}
