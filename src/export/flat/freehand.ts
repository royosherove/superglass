import { dashesRound } from '../../freehand/dashes'
import { FILL, freehandFill } from '../../freehand/fillLines'
import type { FillBlock } from '../../freehand/fillLines'
import { freehandHead } from '../../freehand/head'
import type { HeadEnd } from '../../freehand/head'
import { CUBIC } from '../../freehand/line'
import { fillByHand, lineByHand } from '../../freehand/on'
import type { FreehandPlan } from '../../freehand/on'
import { freehandOutline } from '../../freehand/outline'
import { strokesOf } from '../../freehand/pieces'
import { freehandRun } from '../../freehand/run'
import { measurePath } from '../../geometry/path'
import { bodyOutlines } from '../../geometry/shapes3d'
import { zoneDashLengths } from '../../geometry/zoneWall'
import type { CornerHanded } from '../../model/radiusWord'
import type { Color, ID, ShapeDash, ShapeKind, Vec3 } from '../../model/types'
import { arrowPlace, liesLevel, wearsBoth } from '../../scene/edges/layout'
import { planPolyline } from './connectors'
import { polygon } from './path'
import type { PathCommand, Pt } from './path'
import { DASHES_ROLE } from './symbols'
import type { FlatConnector, FlatPart } from './types'

/**
 * The outline of a shape as a hand draws it, for the flat drawing that the SVG and the PDF are written from.
 *
 * The line is the stage's: the pen (src/freehand/outline.ts) is asked with the shape's id and with the rings
 * that the stage draws the shape on (`bodyOutlines`), in the shape's own frame. So a shape has one line in
 * every view and in every file, and keeps it when it is moved or turned.
 *
 * So are the lines of its fill (src/freehand/fillLines.ts), where the stage gives it some: slanted strokes of the
 * pen over its solid fill, with the room of its name left free.
 */

/** The role of a part that is a line drawn by hand: it has no fill, and its strokes have round ends. */
export const FREEHAND_ROLE = 'freehand'

/** The role of a part that is the fill lines of a shape drawn by hand: strokes over its solid fill, with no fill of their own and round ends. */
export const FILL_LINES_ROLE = 'fill-lines'

/** Whether a part is the fill lines of a shape: they lie inside its line, and a picture too small for them leaves them out. */
export function isFillLines(part: Pick<FlatPart, 'role'>): boolean {
  return part.role === FILL_LINES_ROLE
}

/** Whether a part is strokes of the pen, the line round a shape or the lines of its fill: a writer ends them round, as a pen leaves them. */
export function penStrokes(part: Pick<FlatPart, 'role'>): boolean {
  return part.role === FREEHAND_ROLE || isFillLines(part)
}

/**
 * The cubics of the pen (8 numbers each: x0 z0 x1 z1 x2 z2 x3 z3) as a path. A cubic that begins to the bit
 * where the one before it ended goes on from there; every other one begins with a move.
 */
export function cubicsPath(cubics: Float64Array): PathCommand[] {
  const path: PathCommand[] = []
  let endX = Number.NaN
  let endY = Number.NaN
  for (let at = 0; at + CUBIC <= cubics.length; at += CUBIC) {
    const [x0, y0, x1, y1, x2, y2, x, y] = cubics.subarray(at, at + CUBIC) as unknown as [number, number, number, number, number, number, number, number]
    if (x0 !== endX || y0 !== endY) path.push({ op: 'M', x: x0, y: y0 })
    path.push({ op: 'C', x1, y1, x2, y2, x, y })
    endX = x
    endY = y
  }
  return path
}

/**
 * The kinds that the flat drawing draws as a symbol seen from the side (a can, a standing figure), where the
 * stage outlines what is seen from above: their parts are not the rings of the stage, and they stay exact.
 */
const SIDE_VIEWS: ReadonlySet<ShapeKind> = new Set<ShapeKind>(['cylinder', 'actor'])

/** Whether the flat drawing draws the line round a shape by hand: where the stage does (src/freehand/on.ts), but for a symbol seen from the side. */
export function lineByHandInFlat(plan: FreehandPlan | null, kind: ShapeKind, dash?: ShapeDash): boolean {
  return lineByHand(plan, kind, dash) && !SIDE_VIEWS.has(kind)
}

/**
 * Whether the flat drawing lays lines over the fill of a shape: where the stage does (src/freehand/on.ts), asked
 * with the colour that the file draws the line of the shape in, and where that line is by hand in the file. So a
 * can, a symbol seen from the side, keeps its plain fill.
 */
export function fillLinesInFlat(plan: FreehandPlan | null, kind: ShapeKind, strokeWidth: number, line: Color | null, fill: Color): boolean {
  return line !== null && lineByHandInFlat(plan, kind) && fillByHand(plan, kind, strokeWidth, line, fill)
}

/** Strokes (each a line x z x z ...) as a path: a move to the start of each, then straight pieces. */
export function strokesPath(strokes: readonly Float64Array[]): PathCommand[] {
  const path: PathCommand[] = []
  for (const stroke of strokes) {
    for (let at = 0; at + 1 < stroke.length; at += 2) path.push({ op: at === 0 ? 'M' : 'L', x: stroke[at], y: stroke[at + 1] })
  }
  return path
}

/** What the pen needs of a shape: its id is the seed of its line, its kind and size give the rings. */
export interface DrawnShape {
  id: ID
  kind: ShapeKind
  width: number
  depth: number
  /** The corners that a box, a rounded box or a zone draws (`FlatShape.radius`): its ring goes round that corner, or along its chord where it is cut. */
  radius?: CornerHanded
  /** The dash that a zone says: its frame of dashes is then ONE pass of the pen in the pattern of that frame. */
  dash?: ShapeDash
  /** For a shape whose fill gets lines (`fillLinesInFlat`): the room that they leave free for its name, where it has one on its face. */
  fill?: { block: FillBlock | undefined }
}

/**
 * The parts of a shape with its outline drawn by hand, where the plan of the drawing says so for its kind
 * (`lineByHandInFlat`). Every part that has a fill and a line keeps its clean fill with no line; after the last
 * of them comes ONE line by hand with no fill, round all the rings of the shape, in the colour, the width and
 * the strength that their line had. Under that line, after the last clean fill, lie the lines of the fill of a
 * shape that gets them (`shape.fill`): the stage's own, in the paint of the line and `FILL.widthShare` as wide.
 *
 * A zone that says a dash has no such part: its frame of dashes (a line with no fill) becomes the dashes of ONE
 * pass of the pen, each a piece of the path, as wide and in the paint that the frame had. The dashes are the
 * stage's (src/freehand/dashes.ts): once round, a dash and its gap as long as the frame's before they are
 * stretched to close.
 *
 * The parts come back as they were handed in where there is no plan, where the kind is not drawn by hand, where
 * the plan leaves the dashes of a zone exact, where
 * the size is not finite or nought, where the pen gives nothing, and where no part has a fill and a line.
 */
export function partsByHand(parts: FlatPart[], shape: DrawnShape, plan: FreehandPlan | null): FlatPart[] {
  if (plan === null || !lineByHandInFlat(plan, shape.kind, shape.dash)) return parts
  // A size that is no size has no ring: the geometry would draw one of its own smallest.
  if (!(shape.width > 0 && shape.depth > 0 && Number.isFinite(shape.width + shape.depth))) return parts
  const rings = bodyOutlines(shape.kind, shape.width, shape.depth, shape.radius)
  const penLine = (passes: 1 | 2): PathCommand[] => cubicsPath(freehandOutline(shape.id, rings, passes))
  const frame = shape.dash && parts.find((part) => part.role === DASHES_ROLE && part.stroke !== null && part.strokeWidth > 0)
  if (shape.dash && frame) {
    const { ink, gap } = zoneDashLengths(frame.strokeWidth, shape.dash)
    const dashes = strokesPath(dashesRound(strokesOf(freehandOutline(shape.id, rings, 1)), ink, gap))
    return dashes.length === 0 ? parts : parts.map((part) => (part === frame ? { ...part, path: dashes, dash: null } : part))
  }
  const outlined = parts.filter((part) => part.fill !== null && part.stroke !== null && part.strokeWidth > 0)
  const [first] = outlined
  if (!first) return parts
  const last = outlined[outlined.length - 1]
  const line = penLine(plan.passes)
  if (line.length === 0) return parts
  const byHand: FlatPart = { role: FREEHAND_ROLE, path: line, fill: null, stroke: first.stroke, strokeWidth: first.strokeWidth, dash: null, ...(first.strokeOpacity !== undefined && { strokeOpacity: first.strokeOpacity }) }
  // The very call of the stage (scene/nodes/freehandLine.ts): the same strokes on the stage and in a file.
  const fillLines = shape.fill ? cubicsPath(freehandFill(shape.id, rings, first.strokeWidth, shape.fill.block)) : []
  const filled: FlatPart[] = fillLines.length > 0 ? [{ ...byHand, role: FILL_LINES_ROLE, path: fillLines, strokeWidth: first.strokeWidth * FILL.widthShare }] : []
  return parts.flatMap((part) => {
    if (!outlined.includes(part)) return [part]
    const clean: FlatPart = { ...part, stroke: null, strokeWidth: 0 }
    // The line closes the ends of the fill lines: it lies over them.
    return part === last ? [clean, ...filled, byHand] : [clean]
  })
}

/** An end of a stretch that lies further than this from the route, as seen from above, is no place on it. */
const ON_THE_WAY = 0.1

/** A place on a route: how far along it in space from its first sample, and how far as seen from above. */
interface Place {
  station: number
  above: number
}

/**
 * The places where a route passes `p` as seen from above, in the order of the route: of every run of stretches
 * that come near it, the nearest place, and of two as near (a riser, seen from above, is one point) the earlier
 * one. A route that crosses itself passes the crossing twice.
 */
function placesOnWay(way: readonly Vec3[], p: Pt): Place[] {
  const places: Place[] = []
  let station = 0
  let above = 0
  /** How near the last place is while the route is still near `p`; null once it has left. */
  let nearest: number | null = null
  for (let i = 1; i < way.length; i++) {
    const [a, b] = [way[i - 1], way[i]]
    const [dx, dz] = [b.x - a.x, b.z - a.z]
    const level = dx * dx + dz * dz
    const share = level > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.z) * dz) / level)) : 0
    const gap = Math.hypot(p.x - (a.x + dx * share), p.y - (a.z + dz * share))
    const long = Math.hypot(dx, b.y - a.y, dz)
    if (!(gap < ON_THE_WAY)) nearest = null
    else if (nearest === null || gap < nearest) {
      const place = { station: station + long * share, above: above + Math.sqrt(level) * share }
      if (nearest === null) places.push(place)
      else places[places.length - 1] = place
      nearest = gap
    }
    station += long
    above += Math.sqrt(level)
  }
  return places
}

/**
 * Between which two stations of a route a stretch of it lies: of the places where the route passes the first
 * and the last point of the stretch, the two whose way between them, as seen from above, is nearest to the
 * length of the stretch. So a stretch that ends where the route passes twice is the piece that it was cut from.
 * Null where an end of the stretch is no place on the route, or no place of its end lies after one of its start.
 */
function stretchOnWay(way: readonly Vec3[], line: readonly Pt[]): [from: number, to: number] | null {
  const ends = placesOnWay(way, line[line.length - 1])
  let length = 0
  for (let at = 1; at < line.length; at++) length += Math.hypot(line[at].x - line[at - 1].x, line[at].y - line[at - 1].y)
  let best: { off: number; from: number; to: number } | null = null
  // The places are in the order of the route, so the end that fits a later start is never an earlier one: one walk.
  let end = 0
  for (const start of placesOnWay(way, line[0])) {
    const off = (at: number): number => Math.abs(ends[at].above - start.above - length)
    while (end < ends.length && ends[end].station <= start.station) end++
    while (end + 1 < ends.length && off(end + 1) < off(end)) end++
    if (end >= ends.length) break
    if (best === null || off(end) < best.off) best = { off: off(end), from: start.station, to: ends[end].station }
  }
  return best && [best.from, best.to]
}

/**
 * A stretch of the line of a connector as a hand draws it, for a writer: `line` is the stretch as the writer
 * would lay it exact (the connector's `points`, or what a head, a page or a fade left of them). What comes back
 * is the pen's line between the two places where `line` begins and ends on the route (src/freehand/run.ts), so
 * every stretch of a connector has the wobble of the whole line, which is the stage's. A solid line is gone
 * over as often as the connector says; a dashed or a dotted one once, so that its pattern stays. Where the
 * connector says so the line lies still before its ends (`still`), and meets a solid head on its axis.
 *
 * Null, and the writer lays `line` as it is: a connector that is not drawn by hand, a stretch that is not on
 * the route (the short line of a connector between two layers that has none from above), a route with a number
 * that is not finite, a stretch too short for the pen.
 */
export function connectorLineByHand(connector: Pick<FlatConnector, 'id' | 'dash' | 'byHand'>, line: readonly Pt[]): PathCommand[] | null {
  const pen = connector.byHand
  if (!pen || line.length < 2 || !pen.way.every((at) => Number.isFinite(at.x + at.y + at.z))) return null
  const stretch = stretchOnWay(pen.way, line)
  if (stretch === null) return null
  const path: PathCommand[] = []
  for (const pass of connector.dash === 'solid' && pen.passes === 2 ? ([1, 2] as const) : ([1] as const)) {
    const drawn = planPolyline(freehandRun(connector.id, pen.way, stretch[0], stretch[1], pass, pen.pieces, pen.still, pen.cable))
    if (drawn.length < 2) return null
    // One command at a time: a stroke may hold more commands than a call takes arguments.
    for (const command of polygon(drawn, false)) path.push(command)
  }
  return path
}

/**
 * The arrowhead at an end of a connector as a hand draws it, for a writer: the two strokes of the stage's head
 * (src/freehand/head.ts, placed by `arrowPlace` of the stage on the same route), an open path that the writer
 * strokes with round ends as it strokes the line, which then runs to the tip.
 *
 * Null, and the writer lays the head of every other line: a connector whose heads are not drawn by hand, a
 * dashed or a dotted line, an end that is no arrow, a head that does not lie level, an end of `points` that is
 * not the end of the route (a connector cut for a page, the short line of one between two layers), a route with
 * a number that is not finite.
 */
export function headByHand(connector: Pick<FlatConnector, 'id' | 'dash' | 'width' | 'points' | 'startHead' | 'endHead' | 'byHand'>, end: HeadEnd): PathCommand[] | null {
  const pen = connector.byHand
  const atStart = end === 'start'
  if (!pen?.heads || connector.dash !== 'solid' || (atStart ? connector.startHead : connector.endHead) !== 'arrow') return null
  if (pen.way.length < 2 || !pen.way.every((at) => Number.isFinite(at.x + at.y + at.z))) return null
  const { tip, direction, length } = arrowPlace(measurePath(pen.way), Math.max(0.1, connector.width), atStart, wearsBoth(connector.startHead, connector.endHead))
  const drawn = connector.points[atStart ? 0 : connector.points.length - 1]
  if (!liesLevel(direction) || !(Math.hypot(drawn.x - tip.x, drawn.y - tip.z) < ON_THE_WAY)) return null
  const path = cubicsPath(freehandHead(connector.id, end, tip.x, tip.z, direction.x, direction.z, length, pen.passes))
  return path.length > 0 ? path : null
}
