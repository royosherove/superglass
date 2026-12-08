import { Matrix4, Vector3 } from 'three'
import type { Camera, Object3D } from 'three'
import type { ConnectorLook } from '../../factory'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { footprintCorners, nodeBaseY, nodeStandingTopY, rotateLocal } from '../../model/geometry'
import { isLayerVisible } from '../../model/layers'
import type { ArchDocument, ArrowHead, EdgeItem, ID, NodeItem } from '../../model/types'
import { isEdgeShown, isNodeShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { arrowSize, dotRadius, EDGE_LABEL, estimateLabel, MIN_HEAD_PX, ownWidth, TIE_PX, tieEndRoom } from '../edges/look'
import { routeTable } from '../flow/routeTable'
import type { RouteTable } from '../flow/routeTable'
import { endMarksOf, MARK_BACK_PX, MARK_PX } from '../inside/markLayout'
import type { EndMark } from '../inside/markLayout'
import { captionBlock, footprintSouth } from '../nodes/labelLayout'
import { nodeUnderFloor } from '../stage/sheets/floorView'
import type { Box } from './plateLayout'
import { END_KEPT, keptRoom, START_KEPT } from './signRules'
import type { SeenLine } from './signRules'

/**
 * Where the things a connector's tags and signs stand among are seen in the drawing in hand, in pixels of the
 * stage: the pictures of the shapes and the names under them, every connector's line and its own text, and how
 * much of a line's two ends is taken by what stands there. `ConnectorTags.tsx` asks; the rules that place a
 * tag and a sign (`tagRules.ts`, `signRules.ts`) are handed what this sees.
 */

/** The line of a connector is looked at in at most this many stretches. */
export const LINE_POINTS = 128

const point = new Vector3()
const right = new Vector3()
const toScreen = new Matrix4()
const toContent = new Matrix4()
/** Where the point last asked of `see` is seen. */
export const at = { x: 0, y: 0 }

/** Looks at the stage's content through this camera: what is seen from here on is of its drawing. */
function lookThrough(camera: Camera, content: Object3D): void {
  toScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(content.matrixWorld)
  // The way that is level and across the picture, among the stage's content: a thing that faces the reader is measured along it.
  right.setFromMatrixColumn(camera.matrixWorld, 0).transformDirection(toContent.copy(content.matrixWorld).invert())
}

/** Where a point of the stage's content is seen with the camera in hand, into `at`; false behind the camera. */
export function see(x: number, y: number, z: number, width: number, height: number): boolean {
  point.set(x, y, z).applyMatrix4(toScreen)
  if (!(point.z > -1 && point.z < 1)) return false
  at.x = (point.x * 0.5 + 0.5) * width
  at.y = (0.5 - point.y * 0.5) * height
  return true
}

/** How many pixels one unit of the drawing takes where this point is seen, for a thing that faces the reader there; 0 where it is not seen. Writes into `at`. */
export function unitSeen(x: number, y: number, z: number, width: number, height: number): number {
  if (!see(x + right.x, y + right.y, z + right.z, width, height)) return 0
  const besideX = at.x
  const besideY = at.y
  return see(x, y, z, width, height) ? Math.hypot(besideX - at.x, besideY - at.y) : 0
}

/* ------------------------------------------------------------ the shapes and their names */

/** The room the name under a shape takes on its sheet, in the shape's own frame: across (half of it), and from where to where southward. */
interface NameRoom {
  half: number
  from: number
  to: number
}

/** Read once for a shape as it is: a changed shape is another object. */
const nameRooms = new WeakMap<NodeItem, NameRoom | null>()

/** The name written under a shape, as the nodes module lays it out (the block connectors keep clear of); null when it has none there. */
function nameUnder(node: NodeItem): NameRoom | null {
  let room = nameRooms.get(node)
  if (room !== undefined) return room
  room = null
  try {
    const block = captionBlock(node)
    if (block && block.width > 0 && block.depth > 0 && Number.isFinite(block.gap)) {
      const from = footprintSouth(node) + block.gap
      room = { half: block.width / 2, from, to: from + block.depth }
    }
  } catch {
    // A name the text layout cannot measure takes no room.
  }
  nameRooms.set(node, room)
  return room
}

const span = { minX: 0, minY: 0, maxX: 0, maxY: 0 }

function spanBegin(): void {
  span.minX = Infinity
  span.minY = Infinity
  span.maxX = -Infinity
  span.maxY = -Infinity
}

/** Takes a point of the stage's content into the span in hand; false when it is not seen. */
function spanTake(x: number, y: number, z: number, width: number, height: number): boolean {
  if (!see(x, y, z, width, height)) return false
  if (at.x < span.minX) span.minX = at.x
  if (at.x > span.maxX) span.maxX = at.x
  if (at.y < span.minY) span.minY = at.y
  if (at.y > span.maxY) span.maxY = at.y
  return true
}

/** Keeps the span in hand as a box, when any of it is on the stage. */
function spanKeep(into: Box[], width: number, height: number): void {
  if (span.maxX < 0 || span.maxY < 0 || span.minX > width || span.minY > height) return
  into.push({ x: span.minX, y: span.minY, width: span.maxX - span.minX, height: span.maxY - span.minY })
}

/** The shapes as they are seen: their pictures, and the names under them. */
interface ShapesSeen {
  pictures: Box[]
  names: Box[]
}

/**
 * Where the pictures of the shapes and the names under them are seen, each as a box in pixels of the stage:
 * tags and signs stand where they lie on none of them. A picture is its footprint as tall as the shape stands;
 * a name is the block it takes on its sheet (in the 3D view a name may be turned to the reader: the block is
 * where it lies before that). A zone is the ground its shapes stand on, not a picture.
 */
function shapesSeen(doc: ArchDocument, width: number, height: number): ShapesSeen {
  const pictures: Box[] = []
  const names: Box[] = []
  for (const id in doc.nodes) {
    const node = doc.nodes[id]
    // Nor a shape a layer's solid sheet hides: a tag does not step aside for what cannot be seen.
    if (node.kind === 'zone' || !isLayerVisible(doc, node.layerId) || !isNodeShown(id) || nodeUnderFloor(doc, node)) continue
    const base = nodeBaseY(doc, node)
    const top = nodeStandingTopY(doc, node)
    let whole = true
    spanBegin()
    for (const corner of footprintCorners(node)) {
      whole = whole && spanTake(corner.x, base, corner.z, width, height) && (top <= base || spanTake(corner.x, top, corner.z, width, height))
    }
    // A shape that is partly behind the camera has no outline to keep off.
    if (whole) spanKeep(pictures, width, height)
    const name = nameUnder(node)
    if (!name) continue
    whole = true
    spanBegin()
    for (let corner = 0; corner < 4; corner++) {
      const o = rotateLocal(node, corner % 2 === 0 ? -name.half : name.half, corner < 2 ? name.from : name.to)
      whole = whole && spanTake(node.position.x + o.x, base, node.position.z + o.z, width, height)
    }
    if (whole) spanKeep(names, width, height)
  }
  return { pictures, names }
}

/* ------------------------------------------------------------ the connectors */

/** A connector's line as it is seen, from its start: its points, the box round them, what stands at its ends, and how far along the connector each point is. */
export interface LineSeen extends SeenLine {
  line: Float32Array
  heads: readonly Box[]
  /** The route the points are of: from straight above, the route spaced by its length in plan. */
  table: RouteTable
  /** How far along that route each point is, 0 to 1. */
  shares: Float32Array
}

/** A connector's line as it is seen, in at most `LINE_POINTS` stretches, with what stands at its ends; null when less than a stretch of it is. */
function lineSeen(edge: EdgeItem, table: RouteTable, width: number, height: number): LineSeen | null {
  const stride = Math.max(1, Math.ceil(table.segments / LINE_POINTS))
  const most = Math.ceil(table.segments / stride) + 1
  const line = new Float32Array(most * 2)
  const shares = new Float32Array(most)
  let points = 0
  spanBegin()
  for (let i = 0; i < most; i++) {
    const a = Math.min(i * stride, table.segments)
    if (!spanTake(table.points[a * 3], table.points[a * 3 + 1], table.points[a * 3 + 2], width, height)) continue
    line[points * 2] = at.x
    line[points * 2 + 1] = at.y
    shares[points] = a / table.segments
    points++
  }
  if (points < 2) return null
  const box = { x: span.minX, y: span.minY, width: span.maxX - span.minX, height: span.maxY - span.minY }
  return { line, points, shares, table, box, heads: headsSeen(edge, table, width, height) }
}

/** How far along its route (0 to 1) the point of a seen line is that lies `along` pixels from its start. */
export function shareAlong(seen: LineSeen, along: number): number {
  const { line, shares, points } = seen
  let left = Math.max(0, along)
  for (let i = 0; i + 1 < points; i++) {
    const stretch = Math.hypot(line[i * 2 + 2] - line[i * 2], line[i * 2 + 3] - line[i * 2 + 1])
    if (left <= stretch) return shares[i] + (shares[i + 1] - shares[i]) * (stretch > 0 ? left / stretch : 0)
    left -= stretch
  }
  return shares[points - 1]
}

/** A connector's own text as it is seen: the box round it. */
interface TextSeen {
  box: Box
}

/**
 * The connector's own text as it is seen: a box round the point where it stands, as large as its block is
 * reckoned before the text renderer has measured it, with the room of its plate; null for a connector with no
 * text, or whose text is not seen.
 */
function textSeen(edge: EdgeItem, route: RoutedEdge, width: number, height: number): TextSeen | null {
  const text = edge.label.trim()
  if (text === '') return null
  const { x, y, z } = route.labelAt
  const unit = unitSeen(x, y, z, width, height)
  if (!(unit > 0)) return null
  const block = estimateLabel(text)
  const wide = (block.width + EDGE_LABEL.padX * 2) * unit
  const high = (block.height + EDGE_LABEL.padY * 2) * unit
  return { box: { x: at.x - wide / 2, y: at.y - high / 2, width: wide, height: high } }
}

/** How much of its line the head at an end takes, in pixels: as `headRoom` of handles/labelDrag.ts reckons it, and never less than a head is drawn. */
function headPx(kind: ArrowHead, edge: EdgeItem, unit: number): number {
  if (kind === 'none') return 0
  const lineWidth = ownWidth(edge)
  const long = kind === 'arrow' ? arrowSize(lineWidth).length : kind === 'dot' ? 2 * dotRadius(lineWidth) : lineWidth
  return Math.max(long * unit, MIN_HEAD_PX)
}

/**
 * What stands at the two ends of a connector's line as it is seen (an arrowhead, a dot, a bar), each by the
 * box round it: as long as the head, from the end of the line backward, and as wide. No sign stands on one.
 */
function headsSeen(edge: EdgeItem, table: RouteTable, width: number, height: number): Box[] {
  const heads: Box[] = []
  const last = table.segments * 3
  const take = (kind: ArrowHead, end: number, before: number): void => {
    if (kind === 'none') return
    const unit = unitSeen(table.points[end], table.points[end + 1], table.points[end + 2], width, height)
    if (!(unit > 0)) return
    const long = headPx(kind, edge, unit)
    const endX = at.x
    const endY = at.y
    // Its middle: half its length back along the line; on the end itself where the line is seen end-on there.
    let back = 0
    if (see(table.points[before], table.points[before + 1], table.points[before + 2], width, height)) {
      const reach = Math.hypot(at.x - endX, at.y - endY)
      back = reach > 0 ? Math.min(1, long / 2 / reach) : 0
    }
    const x = endX + (at.x - endX) * back
    const y = endY + (at.y - endY) * back
    heads.push({ x: x - long / 2, y: y - long / 2, width: long, height: long })
  }
  take(edge.style.arrowEnd, last, last - 3)
  take(edge.style.arrowStart, 0, 3)
  return heads
}

/** What the last look at the stage saw. */
export interface StageSeen {
  /** True in the drawing the stage was looked at anew in: the camera, the stage's size, the document, its routes as drawn or what "show only" shows had changed. */
  fresh: boolean
  /** The pictures of the shapes and the names under them: what the tags keep off… */
  shapes: readonly Box[]
  /** …and the two apart: a sign weighs a word more than a picture. */
  pictures: readonly Box[]
  names: readonly Box[]
  /** Every connector that is drawn, by its id and as a list: for a sign, which stands where only its own line runs. Empty while no connector wears a sign. */
  lines: ReadonlyMap<ID, LineSeen>
  everyLine: readonly LineSeen[]
  /** The connectors' own texts, likewise. */
  texts: ReadonlyMap<ID, TextSeen>
  everyText: readonly Box[]
  /** The ends that wear the mark of a shape inside the shape they are at. */
  marked: ReadonlySet<EndMark['key']>
}

interface Looked {
  matrix: Float64Array
  width: number
  height: number
  plan: boolean
  doc: ArchDocument | null
  routes: ReadonlyMap<ID, RoutedEdge> | null
  shown: readonly ID[] | null
  withLines: boolean
}

const NO_LINES: ReadonlyMap<ID, LineSeen> = new Map()
const NO_TEXTS: ReadonlyMap<ID, TextSeen> = new Map()
const NO_ENDS: ReadonlySet<EndMark['key']> = new Set()

/**
 * The keeper of what is seen: worked out again only when the camera, the stage's size, the document, its
 * routes as drawn or what "show only" shows changed. A stage that stands still, with a run playing on it or
 * without one, is not looked at twice.
 */
export function createStageLook(): (camera: Camera, content: Object3D, doc: ArchDocument, routes: ReadonlyMap<ID, RoutedEdge>, width: number, height: number, plan: boolean, withLines: boolean) => StageSeen {
  const looked: Looked = { matrix: new Float64Array(16), width: 0, height: 0, plan: false, doc: null, routes: null, shown: null, withLines: false }
  let seen: StageSeen = { fresh: false, shapes: [], pictures: [], names: [], lines: NO_LINES, everyLine: [], texts: NO_TEXTS, everyText: [], marked: NO_ENDS }
  return (camera, content, doc, routes, width, height, plan, withLines) => {
    lookThrough(camera, content)
    const shown = useUI.getState().shownNodeIds
    let same = looked.doc === doc && looked.routes === routes && looked.shown === shown && looked.width === width && looked.height === height && looked.plan === plan
    for (let i = 0; i < 16; i++) {
      same = same && looked.matrix[i] === toScreen.elements[i]
      looked.matrix[i] = toScreen.elements[i]
    }
    if (same && (looked.withLines || !withLines)) {
      seen.fresh = false
      return seen
    }
    Object.assign(looked, { width, height, plan, doc, routes, shown, withLines })
    let { shapes, pictures, names } = seen
    if (!same) {
      ;({ pictures, names } = shapesSeen(doc, width, height))
      shapes = [...pictures, ...names]
    }
    if (!withLines) {
      seen = { fresh: !same, shapes, pictures, names, lines: NO_LINES, everyLine: [], texts: NO_TEXTS, everyText: [], marked: NO_ENDS }
      return seen
    }
    const lines = new Map<ID, LineSeen>()
    const texts = new Map<ID, TextSeen>()
    for (const id in doc.edges) {
      const edge = doc.edges[id]
      const route = routes.get(id)
      const from = doc.nodes[edge.source.nodeId]
      const to = doc.nodes[edge.target.nodeId]
      if (!route || !from || !to || !isLayerVisible(doc, from.layerId) || !isLayerVisible(doc, to.layerId) || !isEdgeShown(edge)) continue
      const whole = routeTable(route)
      if (whole.segments === 0) continue
      // Seen from straight above a riser between two layers is a point: the line is the route as it is drawn there.
      const line = lineSeen(edge, plan && whole.plan ? whole.plan : whole, width, height)
      if (line) lines.set(id, line)
      const text = textSeen(edge, route, width, height)
      if (text) texts.set(id, text)
    }
    const marked = new Set(endMarksOf(doc, true).map((mark) => mark.key))
    seen = { fresh: !same, shapes, pictures, names, lines, everyLine: [...lines.values()], texts, everyText: [...texts.values()].map((text) => text.box), marked }
    return seen
  }
}

/**
 * How much of a connector's line is kept clear of a sign at its start and at its end, in pixels: what stands
 * there in this drawing and a little more. A head; the mark of a shape inside; the end of a tie that points
 * there. `line` is the connector as it is seen.
 */
export function endRooms(edge: EdgeItem, tie: ConnectorLook['tie'], line: LineSeen, marked: ReadonlySet<EndMark['key']>, width: number, height: number): { start: number; end: number } {
  const { table } = line
  const last = table.segments * 3
  const mark = MARK_BACK_PX + MARK_PX / 2
  const tied = tie && tie.end !== null ? tieEndRoom(tie.end, TIE_PX).along : 0
  const standing = (end: 'source' | 'target', head: ArrowHead, a: number): number[] => [
    headPx(head, edge, unitSeen(table.points[a], table.points[a + 1], table.points[a + 2], width, height)),
    marked.has(`${edge.id}.${end}`) ? mark : 0,
    tie && tie.toward === (end === 'source' ? 'from' : 'to') ? tied : 0,
  ]
  return {
    start: keptRoom(START_KEPT, standing('source', edge.style.arrowStart, 0)),
    end: keptRoom(END_KEPT, standing('target', edge.style.arrowEnd, last)),
  }
}
