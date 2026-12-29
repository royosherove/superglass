import { innerEnds } from '../../factory/engine/graph'
import type { FactoryGraph } from '../../factory/engine/types'
import { trailOf } from '../../model/diagrams'
import { getRoutes } from '../../geometry/routing'
import { contentBounds, footprintBounds, footprintCorners, nodeBaseY, nodeTopY } from '../../model/geometry'
import { endShapes } from '../../model/insideEnds'
import { isLayerVisible } from '../../model/layers'
import type { ArchDocument, DiagramFrame, EdgeItem, ID, NodeItem, Vec3 } from '../../model/types'
import { drawnBy, nameBy, nameOf, readEnd, stationId, wayName } from '../../ui/inside/ends'
import type { DrawnAs, EndName, EndReading } from '../../ui/inside/ends'
import { goHintWords, otherEnd, OUTSIDE_GONE } from '../../ui/inside/words'

/**
 * The rim arrows of an open diagram, as a pure function of the document: with the diagram inside a shape open,
 * each connector of the shape the person came through has a place just outside the box round the inside's
 * shapes, on the side its end has at that shape, several on one side in the order they meet it, and a plate
 * there that names the shape at its other end ("from Source control", "to Coding agent · failed", "calls LLM
 * gateway", "uses Cloud computers").
 *
 * A rim arrow is no shape and no connector of the inside. It is ONE arrow, in Basic and in AI factory alike:
 * the stage draws the connector itself at the shape of the inside it belongs to, fading toward that place
 * (`../edges/leavesInside.ts`). The shape is the one its end says; while nobody has said one, the one that is
 * chosen for it (`chosen`): the first shape for a connector that comes in, a last one for one that goes out.
 * Only where that connector cannot be drawn (no route, a line too short to fade) does the rim draw a short
 * arrow of its own with a plain line to the shape.
 *
 * A rim arrow is the LINK to the shape it is named for, in the diagram above: a press on it, or on that name
 * on its plate, goes there (`src/ui/inside/goOutside.ts`). Dragged onto a shape of the inside, it says that
 * shape (`rimDrag.ts`).
 */

export type RimSide = 'n' | 's' | 'e' | 'w'

/** How far outside the box round the shapes the inner end of a rim arrow stands, in the diagram's units. */
export const RIM_GAP = 50
/** How long a rim arrow's place is, from its end nearer the drawing to the one its plate stands at. */
export const RIM_LENGTH = 80
/** The least room between two rim arrows on one side. */
export const RIM_STEP = 90

export interface RimArrow {
  key: string
  edgeId: ID
  /** The end of the connector that is at the shape the person came through. */
  end: EndName
  side: RimSide
  /** An arriving connector points in, a leaving one out. */
  points: 'in' | 'out'
  /** The plate's words, whole and on one line: what is said of it, to whoever does not read the plate itself. */
  words: string
  /** What the plate draws (`plateWords`), and within it the name of the shape outside, which is underlined; null where that shape is gone. */
  drawn: string
  link: string | null
  /** The shape inside it is tied to, when its end says one that is there. */
  said: ID | null
  /**
   * Nothing said: the shape that is chosen. In AI factory, for an arriving hand-off or call, the first the app
   * sends the work to, and for a leaving hand-off the shape of the inside at which work ends (`innerEnds`), of
   * several the one nearest the arrow. For every other connector, and in Basic, the drawing's own connectors
   * tell it (`plainChoice`).
   */
  chosen: ID | null
  /** The shape it is named for, in the diagram above: where a press on it goes. Null where that shape is gone. */
  outside: { id: ID; name: string } | null
  /** What pointing says: on the words of its plate, on the ring's square of its plate, and on the arrow itself. */
  hint: string
  listHint: string
  goHint: string
  /** The end of its place at the rim nearer the drawing, and the one further out, where its plate stands, on the plane of the layer it stands on. */
  inner: { x: number; z: number }
  outer: { x: number; z: number }
  /** The layer whose sheet it stands at: its shape's, or the active layer's where it has none. */
  layerId: ID | null
  /** Where its line ends, at the side of the shape it is tied to (said or chosen): the stage draws the connector itself from that shape, fading, and this says where on the shape's side it leaves. */
  tie: { x: number; z: number } | null
}

export interface RimOptions {
  factory: boolean
  graph?: FactoryGraph
  /** The layer a rim arrow with nothing said stands at. */
  activeLayerId?: ID | null
  /** How the stage draws a shape, for the names in the rim's words alone: every place is that of the document. Default: as the document has it. */
  as?: DrawnAs
}

/** The side of a shape that faces another. */
export function facingSide(shape: NodeItem, other: NodeItem | undefined): RimSide {
  if (!other) return 'w'
  const dx = other.position.x - shape.position.x
  const dz = other.position.z - shape.position.z
  if (Math.abs(dx) >= Math.abs(dz)) return dx >= 0 ? 'e' : 'w'
  return dz >= 0 ? 's' : 'n'
}

/** The side a connector meets its shape on: the compass side its end has, else the side that faces the other shape. */
export function rimSide(frame: DiagramFrame, edge: EdgeItem, end: EndName): RimSide {
  const side = edge[end].side
  if (side === 'n' || side === 's' || side === 'e' || side === 'w') return side
  return facingSide(frame.nodes[edge[end].nodeId], frame.nodes[edge[otherEnd(end)].nodeId])
}

/**
 * What pointing at a rim arrow says: `go` on the arrow itself (a press goes to the shape outside), `words` on
 * the words of its plate (the same, and what a drag does), `list` on the ring's square (a press opens the list).
 */
export function rimHints(reading: EndReading, outside: string | null): { go: string; words: string; list: string } {
  const way = reading.end === 'target' ? 'goes in' : 'comes out'
  const go = outside === null ? OUTSIDE_GONE : goHintWords(outside)
  const drag = reading.said ? `${reading.field} ${reading.said.name}: drag onto another shape to change it.` : `Drag onto a shape to say where this ${way}.`
  return { go, words: `${go} ${drag}`, list: `The list: where this ${way}.` }
}

/** Where along its side a connector meets the shape: by its place on the side, then by where the other shape lies. */
function meets(frame: DiagramFrame, edge: EdgeItem, end: EndName, side: RimSide): number {
  const offset = typeof edge[end].offset === 'number' ? edge[end].offset : 0
  const other = frame.nodes[edge[otherEnd(end)].nodeId]
  const along = other ? (side === 'n' || side === 's' ? other.position.x : other.position.z) : 0
  // The offset decides; the other shape's place settles a tie (both in the middle of the side).
  return offset * 1e6 + along
}

/** Of some shapes the one whose middle is nearest a point; of two as near, the first. */
export function nearestTo<T extends { position: { x: number; z: number } }>(shapes: readonly T[], point: { x: number; z: number }): T | undefined {
  let nearest: T | undefined
  let least = Infinity
  for (const shape of shapes) {
    const far = Math.hypot(shape.position.x - point.x, shape.position.z - point.z)
    if (far >= least) continue
    nearest = shape
    least = far
  }
  return nearest
}

/** The point of a shape's side nearest a point outside it: where a line from the rim ends. */
function sideOf(node: NodeItem, from: { x: number; z: number }): { x: number; z: number } {
  const box = footprintBounds(node)
  return { x: Math.max(box.minX, Math.min(box.maxX, from.x)), z: Math.max(box.minZ, Math.min(box.maxZ, from.z)) }
}

/**
 * The shape a connector stands at while nobody has said one and no run chooses, read from the inside's own
 * connectors: one that comes in stands at a shape no connector of the inside comes into, one that goes out at a
 * shape none leaves, and of several the one nearest where the connector meets the rim. A shape that takes no
 * part in a run is passed over while another can be chosen.
 */
function plainChoice(doc: ArchDocument, reading: EndReading, at: { x: number; z: number }): NodeItem | undefined {
  const takes = reading.rows.filter((row) => !row.greyed)
  const shapes = (takes.length > 0 ? takes : reading.rows).map((row) => row.node)
  return nearestTo(endShapes(doc, reading.end === 'target' ? 'in' : 'out', shapes), at)
}

/**
 * The words of a plate, made here and nowhere else. `words` is the whole of them on one line, as every list
 * says them. `drawn` is what the plate shows: the first line of the other shape's text and of the connector's,
 * so that a plate is no wider than a name and the open diagram keeps the stage (the fit takes the plates in).
 * `link` is the other shape's name within `drawn`. A shape has the name that `drawnOf` draws it with.
 */
export function plateWords(frame: DiagramFrame, edge: EdgeItem, end: EndName, drawnOf: (shape: NodeItem) => NodeItem = (shape) => shape): Pick<RimArrow, 'words' | 'drawn' | 'link'> {
  const other = frame.nodes[edge[otherEnd(end)].nodeId]
  return { words: wayName(frame, edge, end, 'all', drawnOf), drawn: wayName(frame, edge, end, 'first', drawnOf), link: other ? nameBy(drawnOf(other), 'first') : null }
}

/**
 * Each plate says all that it leaves out. Two that would draw the same words for different whole words each
 * draw the whole, so that they are told apart at sight; any other that draws less than the whole says the
 * whole first where the pointer rests on its words, on a line of its own.
 */
function nothingLost(arrows: readonly RimArrow[]): RimArrow[] {
  return arrows.map((arrow) => {
    if (arrow.drawn === arrow.words) return arrow
    const alike = arrows.some((other) => other !== arrow && other.drawn === arrow.drawn && other.words !== arrow.words)
    return alike ? { ...arrow, drawn: arrow.words, link: arrow.outside?.name ?? null } : { ...arrow, hint: `${arrow.words}\n${arrow.hint}` }
  })
}

/** The shape of the open diagram that a rim arrow is tied to: the one its connector's end says, else the one the app chooses. */
export function tiedTo(arrow: Pick<RimArrow, 'said' | 'chosen'>): ID | null {
  return arrow.said ?? arrow.chosen
}

/** The rim arrows of the open diagram, for the shape the person came through, one for each of its connectors. None at the root. */
export function rimArrows(doc: ArchDocument, options: RimOptions): RimArrow[] {
  const trail = trailOf(doc)
  const frame = trail[trail.length - 1]
  if (!frame) return []
  const through = frame.nodes[frame.viaNodeId]
  if (!through) return []
  const shown = Object.values(doc.nodes).filter((node) => isLayerVisible(doc, node.layerId))
  if (shown.length === 0) return []
  const box = contentBounds(doc)
  // AI factory: the shapes of the inside at which work ends, for a leaving hand-off that says none.
  const graph = options.factory ? options.graph : undefined
  const ends = new Set(graph ? innerEnds(graph, stationId(doc, 'above', through.id)).map((id) => graph.stations.get(id)?.nodeId) : [])

  interface Found {
    edge: EdgeItem
    end: EndName
    side: RimSide
    reading: EndReading
    meets: number
  }
  const found: Found[] = []
  const drawnOf = drawnBy(doc, options)
  for (const end of ['target', 'source'] as const) {
    for (const edge of Object.values(frame.edges)) {
      if (edge[end].nodeId !== through.id) continue
      const reading = readEnd(doc, edge.id, end, { where: 'above', factory: options.factory, graph: options.graph, as: options.as })
      if (!reading) continue
      const side = rimSide(frame, edge, end)
      found.push({ edge, end, side, reading, meets: meets(frame, edge, end, side) })
    }
  }

  const arrows: RimArrow[] = []
  for (const side of ['w', 'n', 'e', 's'] as const) {
    const here = found.filter((one) => one.side === side).sort((a, b) => a.meets - b.meets)
    const across = side === 'n' || side === 's'
    const from = across ? box.min.x : box.min.z
    const to = across ? box.max.x : box.max.z
    const middle = (from + to) / 2
    here.forEach((one, index) => {
      const along = middle + (index - (here.length - 1) / 2) * RIM_STEP
      const edgeOfBox = side === 'w' ? box.min.x : side === 'e' ? box.max.x : side === 'n' ? box.min.z : box.max.z
      const outward = side === 'w' || side === 'n' ? -1 : 1
      const near = edgeOfBox + outward * RIM_GAP
      const far = near + outward * RIM_LENGTH
      const inner = across ? { x: along, z: near } : { x: near, z: along }
      const outer = across ? { x: along, z: far } : { x: far, z: along }
      const said = one.reading.said?.id ?? null
      const { role } = one.reading
      // What the app chooses is shown for work that arrives (a hand-off or a call into the shape: the first
      // shape it is sent to) and for a hand-off that leaves (a shape at which work ends; work that ends at any
      // of several leaves by the hand-off its outcome asks for, so the line goes to the one nearest its arrow).
      // By its id, never by its name: two shapes inside may share one, and the line goes to the one the app chooses.
      const arrives = one.end === 'target' && (role === 'flow' || role === 'call') ? one.reading.choosesIds[0] : undefined
      const leaves = one.end === 'source' && role === 'flow' ? nearestTo(one.reading.rows.filter((row) => ends.has(row.id)).map((row) => row.node), inner)?.id : undefined
      const byTheRun = options.factory ? (arrives ?? leaves) : undefined
      // Every connector has its one arrow at a shape, so that there is always an arrow to take: where no run
      // chooses, the drawing's own connectors do.
      const chosenNode = said !== null ? undefined : ((byTheRun === undefined ? undefined : doc.nodes[byTheRun]) ?? plainChoice(doc, one.reading, inner))
      const tied = said !== null ? doc.nodes[said] : chosenNode
      const other = frame.nodes[one.edge[otherEnd(one.end)].nodeId]
      const outside = other ? { id: other.id, name: nameOf(drawnOf(other)) } : null
      const hints = rimHints(one.reading, outside?.name ?? null)
      arrows.push({
        key: `${one.edge.id}.${one.end}`,
        edgeId: one.edge.id,
        end: one.end,
        side,
        points: one.end === 'target' ? 'in' : 'out',
        ...plateWords(frame, one.edge, one.end, drawnOf),
        said,
        chosen: chosenNode?.id ?? null,
        outside,
        hint: hints.words,
        listHint: hints.list,
        goHint: hints.go,
        inner,
        outer,
        layerId: tied?.layerId ?? options.activeLayerId ?? null,
        tie: tied ? sideOf(tied, inner) : null,
      })
    })
  }
  return nothingLost(arrows)
}

/** How far along its line from its shape the name of an arrow a person said begins, in the diagram's units: clear of the shape's outline. */
export const NAME_OFF = 14

/**
 * Where an arrow's name stands: the two ends of its place, and the side its plate steps away on where another
 * plate is in its way (`clearOfPlates`). At the rim while its line runs there. For an arrow a person said, and
 * for one that stands at its shape though nobody said it (`atShape`: its end is in the hand over a shape, or it
 * came to a side that faces the camera), AT ITS LINE (`reach`: what is drawn of it, from
 * its shape to where it has faded out): from a little off its shape to its faded end, so that the plate stands
 * above a line that runs across and beyond the tail of one that runs up or down (`plateBoxAt`), and steps the
 * way the line leaves its shape. The name goes with its arrow wherever its end is put.
 */
export function nameAt(arrow: Pick<RimArrow, 'said' | 'inner' | 'outer' | 'side'>, reach: readonly { x: number; z: number }[] | undefined, atShape: boolean): Pick<RimArrow, 'inner' | 'outer' | 'side'> {
  if ((arrow.said === null && !atShape) || !reach || reach.length < 2) return { inner: arrow.inner, outer: arrow.outer, side: arrow.side }
  const from = reach[0]
  const tail = reach[reach.length - 1]
  const dx = tail.x - from.x
  const dz = tail.z - from.z
  const length = Math.hypot(dx, dz)
  const share = length > 0 ? Math.min(1, NAME_OFF / length) : 0
  const side: RimSide = Math.abs(dx) >= Math.abs(dz) ? (dx >= 0 ? 'e' : 'w') : dz >= 0 ? 's' : 'n'
  return { inner: { x: from.x + dx * share, z: from.z + dz * share }, outer: { x: tail.x, z: tail.z }, side }
}

/* ------------------------------------------------------------ as it is seen */

/**
 * The plate of a rim arrow, fixed in pixels: its height, the size of its words (the least size of read words
 * on the stage), the room round them, the ring beside them (the one handle of a rim arrow), how far the plate
 * stands off the outer end of an arrow that runs up or down, and how far above the line of one that runs across.
 */
export const PLATE = { height: 20, font: 11, pad: 7, ring: 4, gap: 5, off: 6, above: 5 } as const

/** What a rim arrow adds on pointing where nobody said the shape inside: the app chose it. */
const APP_CHOOSES_HINT = 'The app chooses'

/** What a rim arrow adds on pointing, always, and what the status bar says while the pointer rests on one: that it can be taken and put somewhere else. */
export const ARROW_DRAG_HINT = 'Drag the arrow onto a shape, or along its edge, to put it there.'

/**
 * What pointing at a rim arrow says, wherever on it (what the stage draws of the connector itself, fading from
 * its shape; the rim's own shaft, head and line where it draws those): a press goes to the shape outside, where
 * nobody said the shape inside, that the app chose it, and that the arrow can be dragged.
 */
export function arrowHint(arrow: Pick<RimArrow, 'goHint' | 'said' | 'chosen'>): string {
  const chosen = arrow.said === null && arrow.chosen !== null ? ` ${APP_CHOOSES_HINT}.` : ''
  return `${arrow.goHint}${chosen} ${ARROW_DRAG_HINT}`
}

/** How wide the ring's square of a plate is, in pixels: the room before the ring, the ring, and the gap to the words, which begin there. */
export const PLATE_SQUARE = PLATE.pad + PLATE.ring * 2 + PLATE.gap

/** How wide a plate is for words of some width, in pixels: the ring, the words and the room round them. */
export function plateWidth(wordsWidth: number): number {
  return PLATE_SQUARE + Math.ceil(wordsWidth) + PLATE.pad
}

/** Where no canvas can measure them: a fair guess of how wide words are at the plate's size. */
export function guessWordsWidth(words: string): number {
  return words.length * 5.4
}

/** A point of the stage as it is seen: pixels, y down. */
export interface StagePoint {
  x: number
  y: number
}

/** A box of the stage as it is seen: pixels, y down. */
export interface StageBox {
  x: number
  y: number
  width: number
  height: number
}

/** True where an arrow runs across the screen rather than up or down it: its plate then stands above its line. */
export function runsAcross(outer: StagePoint, inner: StagePoint): boolean {
  return Math.abs(outer.x - inner.x) >= Math.abs(outer.y - inner.y)
}

/**
 * Where a plate stands, as its arrow is seen. An arrow that runs across the screen (the west and the east
 * rim) has its plate ABOVE its line, from the end nearer the drawing outward: the words then cost the stage no
 * more width than they are long, and a fit keeps the drawing larger. An arrow that runs up or down the screen
 * (the north and the south rim) has its plate beyond its outer end, clear of it by `PLATE.off`. An arrow seen
 * end-on (its two ends on one pixel) has its plate to the left.
 */
export function plateBoxAt(outer: StagePoint, inner: StagePoint, width: number): StageBox {
  const dx = outer.x - inner.x
  const dy = outer.y - inner.y
  const length = Math.hypot(dx, dy)
  if (length < 1e-3) return { x: outer.x - PLATE.off - width, y: outer.y - PLATE.height / 2, width, height: PLATE.height }
  if (runsAcross(outer, inner)) {
    const x = dx < 0 ? inner.x - width : inner.x
    // The height of the line under the middle of the plate (beyond the outer end: the outer end's).
    const t = Math.max(0, Math.min(1, (x + width / 2 - inner.x) / dx))
    return { x, y: inner.y + dy * t - PLATE.above - PLATE.height, width, height: PLATE.height }
  }
  const ux = dx / length
  const uy = dy / length
  const reach = (Math.abs(ux) * width) / 2 + (Math.abs(uy) * PLATE.height) / 2 + PLATE.off
  return { x: outer.x + ux * reach - width / 2, y: outer.y + uy * reach - PLATE.height / 2, width, height: PLATE.height }
}

/** How far a plate steps to stand clear of another, in pixels: its height and a little air. */
export const PLATE_STEP = PLATE.height + 3

/**
 * A plate that would lie on one that stands already steps clear of it: further out at the north and the south
 * rim (up, or down), downward at the west and the east. Plates are wider than their arrows stand apart, so
 * two connectors that meet their shape on one side would otherwise print their words over each other.
 */
export function clearOfPlates(box: StageBox, placed: readonly StageBox[], side: RimSide): StageBox {
  const way = side === 'n' ? -1 : 1
  let y = box.y
  for (let tries = 0; tries < 16; tries++) {
    const top = y
    const lies = placed.some((other) => box.x < other.x + other.width + 2 && box.x + box.width + 2 > other.x && top < other.y + other.height + 2 && top + box.height + 2 > other.y)
    if (!lies) break
    y += way * PLATE_STEP
  }
  return y === box.y ? box : { x: box.x, y, width: box.width, height: box.height }
}

/** How much air a name keeps to a shape it has stepped off, in pixels. */
const SHAPE_AIR = 4

/**
 * The name of an arrow that stands at its shape lies on no shape and on no connector's head (`shapes`: their
 * boxes as they are seen). Where it would, it steps off: up or down the screen for an arrow that runs across,
 * left or right for one that runs up or down, the shorter way; where that way ends on another shape, on beyond it.
 */
export function clearOfShapes(box: StageBox, shapes: readonly StageBox[], across: boolean): StageBox {
  const under = (at: StageBox) => shapes.find((shape) => at.x < shape.x + shape.width && at.x + at.width > shape.x && at.y < shape.y + shape.height && at.y + at.height > shape.y)
  if (!under(box)) return box
  let nearest: StageBox | null = null
  for (const way of [-1, 1]) {
    let at = box
    for (let steps = 0; steps < 8; steps++) {
      const on = under(at)
      if (!on) break
      at = across ? { ...at, y: way < 0 ? on.y - at.height - SHAPE_AIR : on.y + on.height + SHAPE_AIR } : { ...at, x: way < 0 ? on.x - at.width - SHAPE_AIR : on.x + on.width + SHAPE_AIR }
    }
    const far = Math.abs(at.x - box.x) + Math.abs(at.y - box.y)
    if (!under(at) && (nearest === null || far < Math.abs(nearest.x - box.x) + Math.abs(nearest.y - box.y))) nearest = at
  }
  return nearest ?? box
}

/** How far back from its end at a shape a connector's arrowhead reaches at the most, in the diagram's units; and the air round it on the stage, in pixels. */
const HEAD_ROOM = 16
const HEAD_AIR = 4

/** The box round some points of the stage, with `air` round it. */
function boxRound(points: readonly StagePoint[], air = 0): StageBox {
  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  const x = Math.min(...xs) - air
  const y = Math.min(...ys) - air
  return { x, y, width: Math.max(...xs) + air - x, height: Math.max(...ys) + air - y }
}

/**
 * What the name of an arrow that stands at its shape keeps off, as it is seen (`onStage`: where a point of the
 * diagram is on the stage): each shape of the open diagram on a layer that is shown, as the box round it, and
 * each end of a connector between such shapes that wears an arrowhead. A zone is a backdrop: a name may stand on it.
 */
export function inTheWay(doc: ArchDocument, onStage: (point: Vec3) => StagePoint): StageBox[] {
  const shown = (node: NodeItem | undefined): node is NodeItem => node !== undefined && isLayerVisible(doc, node.layerId)
  const boxes: StageBox[] = []
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'zone' || !shown(node)) continue
    const levels = [nodeBaseY(doc, node), nodeTopY(doc, node)]
    boxes.push(boxRound(footprintCorners(node).flatMap((corner) => levels.map((y) => onStage({ x: corner.x, y, z: corner.z })))))
  }
  for (const route of getRoutes(doc).values()) {
    const edge = doc.edges[route.id]
    if (!edge || !shown(doc.nodes[edge.source.nodeId]) || !shown(doc.nodes[edge.target.nodeId])) continue
    const back = Math.min(1, HEAD_ROOM / Math.max(route.length, 1e-6))
    if (edge.style.arrowStart !== 'none') boxes.push(boxRound([onStage(route.pointAt(0)), onStage(route.pointAt(back))], HEAD_AIR))
    if (edge.style.arrowEnd !== 'none') boxes.push(boxRound([onStage(route.pointAt(1)), onStage(route.pointAt(1 - back))], HEAD_AIR))
  }
  return boxes
}

/** Where the name of the shape outside stands on a plate, in pixels from the plate's left edge. */
export interface NameSpan {
  from: number
  to: number
}

/** A plate where it was last drawn. */
export interface SeenPlate extends StageBox {
  key: string
  /** The name on it, which is what a link is pressed by; none where the shape outside is gone. */
  name?: NameSpan
}

/** The pointer has this much more than the plate itself to land on, in pixels. */
export const PLATE_SLACK = 2

/** The plate under a point of the stage, or null. Of two that overlap, the one drawn last. */
export function plateUnder(seen: readonly SeenPlate[], x: number, y: number): SeenPlate | null {
  for (let i = seen.length - 1; i >= 0; i--) {
    const plate = seen[i]
    if (x >= plate.x - PLATE_SLACK && x <= plate.x + plate.width + PLATE_SLACK && y >= plate.y - PLATE_SLACK && y <= plate.y + plate.height + PLATE_SLACK) return plate
  }
  return null
}

/**
 * Which part of a plate a point of the stage is on, by how far along the plate it lies: its first pixels are
 * the ring's square (a press there opens the list), the rest its words (a press there goes to the shape they
 * name). Asked of the point where a press WENT DOWN.
 */
export function platePart(plate: StageBox, x: number): 'square' | 'words' {
  return x < plate.x + PLATE_SQUARE ? 'square' : 'words'
}

/**
 * True where a point of a plate is on what a link is pressed by: the ring's square, or the name of the shape
 * outside. The rest of a plate (its first word, what follows the name, its edge) gives way to the head of an
 * arrow that moves a selected shape (`rimHit.ts`).
 */
export function onNameOrRing(plate: SeenPlate, x: number): boolean {
  if (platePart(plate, x) === 'square') return true
  return plate.name !== undefined && x >= plate.x + plate.name.from && x <= plate.x + plate.name.to
}

/** A line of a rim arrow where it was last drawn (what the stage draws of the connector itself, fading from its shape; or the rim's own shaft with its head and its line to a shape), with its arrow's key and what it says on pointing. */
export interface SeenLine {
  key: string
  /** The rim's own shaft with its head, at the rim; or the arrow's line at a shape of the inside (`rimReach.ts`). */
  part: 'shaft' | 'tie'
  ax: number
  ay: number
  bx: number
  by: number
  /**
   * How far along its line, from its own shape, this stretch begins (at `ax`, `ay`), in pixels of the stage. A
   * shaft says none: it stands at the rim, and of a shaft and a line as near the pointer the arrow itself answers.
   */
  along?: number
  /**
   * A stretch that is SEEN AND ANSWERS NOTHING: the first pixels of a fading connector at its own shape, which
   * are the shape's (`rimReach.ts`). Where it is what lies nearest the pointer, no other line answers for it.
   */
  kept?: true
  words: string
}

/** How near a line of a rim arrow the pointer is on it, in pixels. */
export const LINE_REACH = 5

/** Two lines whose distances from the pointer differ by less than this, in pixels, are as near as each other: they lie on each other. */
export const AS_NEAR = 0.5

/** How far a point of the stage is from a stretch of a line, in pixels, and how far along its line the nearest point of the stretch is. */
function fromLine(line: SeenLine, x: number, y: number): { far: number; way: number } {
  const dx = line.bx - line.ax
  const dy = line.by - line.ay
  const long = Math.hypot(dx, dy)
  const t = long === 0 ? 0 : Math.max(0, Math.min(1, ((x - line.ax) * dx + (y - line.ay) * dy) / (long * long)))
  return { far: Math.hypot(x - (line.ax + dx * t), y - (line.ay + dy * t)), way: line.along === undefined ? -Infinity : line.along + t * long }
}

/**
 * The line under a point of the stage, or null. Of several within reach THE NEAREST; of those as near, the one
 * that has come the shortest way from its own shape to that place; of two that have come as far, the one drawn
 * first (where lines that leave run together, each answers on its own stretch, and the
 * stretch they share is the line's that joined it nearest its shape). NULL ALSO WHERE THE ONE THAT WOULD ANSWER
 * IS A KEPT STRETCH: a line's first pixels at its own shape are the shape's for every line of the rim, so a
 * neighbour within reach does not answer on them either.
 */
export function lineUnder(seen: readonly SeenLine[], x: number, y: number): SeenLine | null {
  const reached = seen.map((line) => ({ line, ...fromLine(line, x, y) })).filter((one) => one.far <= LINE_REACH)
  // A kept stretch and the rest of its arrow's line are one line: it is under the pointer only where it is the
  // nearer of the two, so from its end on the line answers as if nothing were kept.
  const within = reached.filter((one) => !one.line.kept || reached.every((other) => other.line.kept || other.line.key !== one.line.key || one.far < other.far))
  const least = Math.min(...within.map((one) => one.far))
  let answers: (typeof within)[number] | null = null
  for (const one of within) {
    if (one.far >= least + AS_NEAR) continue
    if (answers === null || one.way < answers.way) answers = one
  }
  return answers === null || answers.line.kept ? null : answers.line
}

/**
 * What of the rim is under a point of the stage: a plate, which stands over every line; off every plate, the
 * line that answers there. THE ONE ANSWER of the pointing and of the press (`RimArrows.tsx`, `rimHit.ts`): what
 * the canvas says, what lights and where a press goes are of one arrow because all three ask here.
 */
export function rimAt(seen: { plates: readonly SeenPlate[]; lines: readonly SeenLine[] }, x: number, y: number): { plate: SeenPlate | null; line: SeenLine | null } {
  const plate = plateUnder(seen.plates, x, y)
  return { plate, line: plate ? null : lineUnder(seen.lines, x, y) }
}

/** What the status bar says while an arrow is carried over a shape that takes no part in a run (`refused`: its name): nothing is put there. */
export function refusedHint(end: EndName, refused: string): string {
  const way = end === 'target' ? 'goes in' : 'comes out'
  return `${refused} takes no part in a run: nothing ${way} there. Esc leaves it as it was.`
}
