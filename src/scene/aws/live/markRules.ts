import { getRoutes } from '../../../geometry/routing'
import { nodeCenter, nodeTopY } from '../../../model/geometry'
import type { ArchDocument, ID, NodeItem, Vec3 } from '../../../model/types'
import { signAt } from '../../edges/signAt'

/**
 * How the marks of a live event from AWS stand on the stage (docs/live-aws.md, "Routing"): the plate at the
 * middle of a connector, the red ring of a shape at which something failed, and the dashed line of a hop that
 * no connector carries. Pure: sizes, colours and places; ./AwsLiveMarks.tsx draws them.
 *
 * The plate is measured in pixels of the stage, so it is one size on the page at any zoom, AND THAT SIZE IS ONE A
 * ROOM READS (`roomScale`): digits at least 14 px high in a window 720 px high, 16 px in one of 1080, and 1.3 times
 * that while presenting. Only on a drawing that is small on the stage (in 3D beside a run's table) it grows smaller
 * with it, down to digits of 12 px, and the chip then says to zoom in. Plates that would lie on each other, or on
 * the two shapes of their own connector, give way: the drawing they speak of stays seen. The red ring lies flat
 * round the shape and is open to the south, where the shape's name stands: the mark of a failure in a run is a
 * small triangle at a shape's corner, and the two are never taken for each other.
 */

/** The plate as it is painted, in pixels: its one line, and the line of a failure's own words under it. */
export const PLATE = { height: 44, pad: 18, font: 24, radius: 22, rim: 2, why: { height: 24, font: 17 } } as const

/** Over the names and the tags of a connector, under the cards of a run and the callouts. */
export const LIVE_ORDER = 70

/** The names the marks wear in the scene, for whoever reads the scene and not its pixels (a browser test). */
export const MARK_NAMES = {
  plate: (connector: ID): string => `aws-plate:${connector}`,
  ring: (shape: ID): string => `aws-ring:${shape}`,
  undrawn: (from: ID, target: ID): string => `aws-undrawn:${from}>${target}`,
} as const

/** What a plate is painted in: one pair for every theme and background, dark with light words; red where the hop failed. */
export function plateInk(failed: boolean): { fill: string; rim: string; words: string } {
  return failed ? { fill: '#c62828', rim: '#ffffff', words: '#ffffff' } : { fill: '#101826', rim: '#e6edf7', words: '#ffffff' }
}

/** The colour of the red ring and of a failed hop's dashed line; of a hop that went well. */
export const FAILED_INK = '#e5383b'
export const LIT_INK = '#ffb020'

/** How wide a plate is for words of this width, in pixels of the stage. */
export const plateWidth = (wordsWide: number): number => Math.ceil(wordsWide + 2 * PLATE.pad)

/** The window's heights between which a plate grows, the share of its painted size it has at the lower one, and how much larger it is while presenting. */
const ROOM = { low: 720, high: 1080, atLow: 0.875, presenting: 1.3 } as const

/** The size a room reads, as a share of the painted plate: by the window's height, larger while presenting. */
export function roomScale(windowHigh: number, presenting: boolean): number {
  const grown = Math.min(1, Math.max(0, (windowHigh - ROOM.low) / (ROOM.high - ROOM.low)))
  return (ROOM.atLow + (1 - ROOM.atLow) * grown) * (presenting ? ROOM.presenting : 1)
}

/** A unit of the diagram takes at least this many pixels of the stage where a plate has the room's size (a drawing that fills a window of 1280 pixels in 2D takes more). */
const WHOLE_FROM = 0.4
/** The least share of its painted size a plate is drawn at: digits of 12 px, just over the least the app calls readable (under 11 px a shape's name is drawn a second time). */
const LEAST = 2 / 3
/** Digits under this many pixels are not read from the back of a room: the chip then says to zoom in. */
export const ROOM_READS = 14

/** How large a plate is drawn where a unit of the diagram takes this many pixels: the room's size, or smaller with a small drawing, never under the least. */
export const plateScale = (pixelsAUnit: number, room: number): number => Math.min(room, Math.max(LEAST, (room * pixelsAUnit) / WHOLE_FROM))

/** The zoom, in per cent, from which a failed plate has room for the stream's own words under its time. */
export const WHY_FROM_ZOOM = 40

/** A box on the stage: its middle and its size, in pixels, y upwards. */
export interface StageBox {
  x: number
  y: number
  width: number
  height: number
}

/** A plate as it would stand on the stage, with what else it keeps clear of: the two shapes of its own connector. */
export interface PlateBox extends StageBox {
  clearOf?: readonly StageBox[]
}

/** What two plates keep between them, in pixels. */
const CLEAR = 4
/** Two places nearer than this are one place: a sum of pixels is rounded, and a plate laid just clear of another must not count as lying on it. */
const SAME = 0.001

/**
 * HOW PLATES GIVE WAY: the newest stands at the middle of its connector; an older one that would lie on a plate
 * laid after it moves up or down, the nearer way, just clear of all of them; one that would lie on a shape of its
 * own connector moves UP, never down: a shape's name stands under it. The boxes come oldest first; the answer is
 * each one's move upwards, in pixels.
 */
export function plateMoves(boxes: readonly PlateBox[]): number[] {
  const placed: PlateBox[] = []
  const moves = boxes.map(() => 0)
  for (let index = boxes.length - 1; index >= 0; index--) {
    moves[index] = clearMove(boxes[index], placed)
    placed.push({ ...boxes[index], y: boxes[index].y + moves[index] })
  }
  return moves
}

/** The least move up or down that takes a plate clear of the plates that stand and of its own shapes. */
function clearMove(box: PlateBox, placed: readonly StageBox[]): number {
  const stands = [...placed, ...(box.clearOf ?? [])]
  const apart = (other: StageBox): number => (other.height + box.height) / 2 + CLEAR
  const lies = (y: number, on: readonly StageBox[]): boolean => on.some((other) => Math.abs(other.x - box.x) < (other.width + box.width) / 2 + CLEAR && Math.abs(other.y - y) < apart(other) - SAME)
  if (!lies(box.y, stands)) return 0
  const upOnly = lies(box.y, box.clearOf ?? [])
  // Just over and just under each thing that stands: the highest of them is always free.
  const free = stands.flatMap((other) => [other.y + apart(other), other.y - apart(other)]).filter((y) => !lies(y, stands) && (!upOnly || y > box.y))
  return free.reduce((best, y) => (Math.abs(y - box.y) < Math.abs(best - box.y) ? y : best), free[0]) - box.y
}

/** The dashes of an undrawn hop, in units of the diagram: as wide as a connector, so that a room sees them. */
export const DASH = { long: 16, gap: 12, wide: 5 } as const

/** Where the dashes of an undrawn hop lie between its two ends: the middle of each, evenly, at least one. */
export function dashCentres([from, to]: readonly [Vec3, Vec3]): Vec3[] {
  const count = Math.max(1, Math.floor(Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / (DASH.long + DASH.gap)))
  const along = (share: number): Vec3 => ({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share, z: from.z + (to.z - from.z) * share })
  return Array.from({ length: count }, (_, index) => along((index + 0.5) / count))
}

/** The red ring: how far outside the shape's corners it lies, and how wide it is, in units of the diagram. */
const RING = { clear: 10, wide: 7 } as const

/** Just over the middle of a shape's top: where a mark at the shape lies. */
const over = (doc: ArchDocument, node: NodeItem): Vec3 => ({ ...nodeCenter(doc, node), y: nodeTopY(doc, node) + 1 })

/**
 * Where the red ring of a shape lies: flat on the shape's top, round it, AND OPEN TO THE SOUTH by `open` radians,
 * from the shape's south edge on: the shape's name stands there and is read.
 */
export function ringOf(doc: ArchDocument, node: NodeItem): { at: Vec3; inner: number; outer: number; open: number } {
  const inner = Math.hypot(node.size.width, node.size.depth) / 2 + RING.clear
  const outer = inner + RING.wide
  return { at: over(doc, node), inner, outer, open: 2 * Math.acos(Math.min(1, node.size.depth / 2 / outer)) }
}

/** The two ends of an undrawn hop: over the middle of each shape's top. Null where a shape is not in the open diagram. */
export function undrawnEnds(doc: ArchDocument, from: ID, target: ID): [Vec3, Vec3] | null {
  const ends = [doc.nodes[from], doc.nodes[target]]
  if (ends[0] === undefined || ends[1] === undefined) return null
  return [over(doc, ends[0]), over(doc, ends[1])]
}

/** A shape at an end of a connector, as the connector's plate keeps clear of it: the middle of its top and half its longer side, in units of the diagram. */
export interface PlateEnd {
  at: Vec3
  half: number
}

/** The shapes a connector joins. None where the connector is gone. */
function endsOf(doc: ArchDocument, connector: ID): NodeItem[] {
  const edge = doc.edges[connector]
  if (edge === undefined) return []
  return [doc.nodes[edge.source.nodeId], doc.nodes[edge.target.nodeId]].filter((node) => node !== undefined)
}

/** Where the plate of a connector stands: where a sign of its line stands. Nothing where the connector has no line. */
export function plateAt(doc: ArchDocument, connector: ID): Vec3 | undefined {
  const route = getRoutes(doc).get(connector)
  return route && signAt(route)
}

/** The two shapes of a connector, for its plate to keep clear of. */
export const plateEnds = (doc: ArchDocument, connector: ID): PlateEnd[] => endsOf(doc, connector).map((node) => ({ at: over(doc, node), half: Math.max(node.size.width, node.size.depth) / 2 }))

/** What of a play stands on the stage. */
export interface Marks {
  plates: readonly { connector: ID }[]
  rings: readonly { shape: ID }[]
  undrawn: readonly { from: ID; target: ID }[]
}

/**
 * THE SHAPES AT WHICH A MARK OF A PLAY STANDS: both ends of a connector that wears a plate and of a dashed hop, and
 * a shape in a ring. Their signs rest meanwhile (../BoundSign.tsx): a plate is never under a cloud.
 */
export function markedShapes(doc: ArchDocument, { plates, rings, undrawn }: Marks): Set<ID> {
  const lit = plates.flatMap(({ connector }) => endsOf(doc, connector).map((node) => node.id))
  return new Set([...lit, ...rings.map((ring) => ring.shape), ...undrawn.flatMap((hop) => [hop.from, hop.target])])
}
