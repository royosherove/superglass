import { Color as Paint } from 'three'
import { bandBetween, bandCuts, bandMiddle, bandPoint, type Band, type BandCourse, type BandMiddle } from '../../geometry/sankeyBand'
import { bandHeightAt, sankeyLaid, type SankeyLaid } from '../../geometry/sankeyLaid'
import { backgroundOf } from '../../model/backgroundOf'
import { sankeyColours } from '../../model/sankeyColours'
import { SANKEY_PICTURE, sankeyStyleOf } from '../../model/sankeyStyle'
import type { ArchDocument, Color, ID, Vec2, Vec3 } from '../../model/types'
import { barHue } from './barHue'

/**
 * The bands of one Sankey as the numbers of one mesh: a point for each corner of each piece of each band, a
 * colour for each point, and the order in which the pieces are painted. The colour of a point is four numbers:
 * its hue, and how strongly its band is drawn while a bar or a band is pointed at (`bandsLit`).
 *
 * EVERY BAND HAS THE SAME ROOM, in the order in which the bands were made: as many pieces as the longest band
 * may have. A band of fewer pieces fills its room from the start and ends it with its last two points, which
 * are pieces of no area. So a band that changes writes its own room and moves no other, and a band that is
 * not seen (a bar of it stands on a layer that is not shown, or the view says that the band is not on the
 * stage) keeps its room empty. So does a band that is too thin to be seen as a band: it is drawn as a line by
 * ./thinBands.ts.
 *
 * THE BANDS ARE PAINTED WIDEST FIRST, two of one width in the order made: the order names the rooms, so a
 * band that grows wider than another changes the order and no point.
 *
 * A band lies where the layout of its Sankey puts its two slots (../../geometry/sankeyLaid.ts), each end as
 * high as a band hangs at its bar as that bar stands now: on a staircase, near the top of a tall bar.
 *
 * A SANKEY THAT STEPS DOWN IS ONE MESH FOR EACH GAP BETWEEN TWO COLUMNS (`gapsDrawn`). Between two columns
 * every point of every band takes its height from where it stands along the flow, so all bands of a gap lie in
 * one sloped surface and none cuts through another; seen from above no point moves. A band that passes over a
 * column lies level over it and is cut there: each gap holds its part. The points of a gap are counted from
 * the middle of the gap, where its mesh stands, so the card paints the far gaps before the near ones. A
 * Sankey whose bars all stand at one height is one gap that holds every band whole.
 *
 * A BAR THAT STANDS BY HAND, or is as high as a hand set it, moves the bands of no other bar: the line of its
 * column stays where the layout lays it. Its own bands fall between the faces of their own two bars (`fallsOf`),
 * so they leave the one surface of their gap.
 *
 * A BAND WHOSE CONNECTOR SAYS A BEND is drawn bent where it keeps its width with that bend, else straight: the
 * line of the band says which (../../geometry/sankeyBand.ts), measured once, and no larger or smaller bend is
 * looked for. Its points, its cuts at the columns it passes and its height on a staircase are those of that line.
 *
 * IN A STYLE WHOSE BANDS HAVE A HAIRLINE every band has a second room, after the rooms of all fills: a fine line
 * along each of its long sides, inside the band, in the colour of its edge (`EDGE_ROOM`). The corners are then
 * ordered band by band, widest first, each fill and then its own two lines: so a band that hides what is under
 * it hides the lines of the wider band under it too. In a style without one the arrays hold the fills alone.
 * Such a style may also say that a band wears one colour, that of the bar through which less flows, and that
 * it runs level, slant, level (../../geometry/sankeyBand.ts): the cuts of its room stand on its two corners.
 */

/** The room of one band: its pieces, its points (two for each cut across it) and its corners (two triangles a piece). */
const PIECES = SANKEY_PICTURE.mesh.most
export const BAND_ROOM = { pieces: PIECES, points: (PIECES + 1) * 2, corners: PIECES * 6 } as const

/** The room of the two hairlines of one band: at each cut the outer and the inner point of the line toward -z, then the inner and the outer point of the line toward +z; two triangles a piece of each line. */
export const EDGE_ROOM = { points: (PIECES + 1) * 4, corners: PIECES * 12 } as const

/** How many numbers the points of one room are, and how many its colours. */
const NUMBERS = BAND_ROOM.points * 3
const COLOUR = 4
const COLOURS = BAND_ROOM.points * COLOUR
const EDGE_NUMBERS = EDGE_ROOM.points * 3
const EDGE_COLOURS = EDGE_ROOM.points * COLOUR

/** The fall of a band between two columns: the face it leaves and the face it reaches, toward the last column, each with the height of the band there. A face is that of the band's own bar at its two ends, and that of the line of a column between them. */
export interface BandFall {
  /** The gap, counted from the first column. */
  gap: number
  from: { x: number; y: number }
  to: { x: number; y: number }
}

/** A band as it is drawn. */
export interface BandDrawn {
  id: ID
  /** The middles of its two slots in the drawing, each as high as a band hangs at its bar; none while it is not seen. */
  ends?: { from: Vec3; to: Vec3 }
  /** How wide the layout makes it. */
  width: number
  /** The bend that its connector says, across the flow; none where it says none. */
  bow?: number
  /** The colour of each of its ends, before the strength of its style thins it: that of the bar it leaves and that of the bar it reaches. Between them it turns evenly along its way. */
  colour: { from: Color; to: Color }
  /** Where it steps down, from the first column it touches toward the last: one fall for each gap it crosses. None where its two ends stand at one height or in one column. */
  falls?: readonly BandFall[]
  /** The share of its way that a room holds, where a room holds a part of it. */
  part?: { from: number; to: number }
  /** The course it runs where that is not one S. */
  course?: BandCourse
  /** The colour of the hairline along its long sides, where its style has one. */
  edge?: Color
}

/** The bands of one gap between two columns, and where its mesh stands: the points of its bands are counted from there. */
export interface GapDrawn {
  at: Vec3
  /** A room for each band that crosses the gap, in the order made. */
  bands: readonly BandDrawn[]
}

/** The numbers of the mesh of one Sankey. */
export interface BandArrays {
  /** How many bands have a room. */
  bands: number
  /** Whether each band has a room for its hairlines too, after the rooms of all fills. */
  edged: boolean
  points: Float32Array
  colours: Float32Array
  corners: Uint32Array
  /** What the room of each band was last written for, and the rooms in the order in which they are painted. */
  said: string[]
  order: number[]
  /** How strongly each band is drawn while something is pointed at, as its room says it: 1 until `bandsLit` says less. */
  strong: number[]
}

/** What a writing of the bands did: the arrays (those handed in where they had the room), how many rooms were written, and which arrays hold something new. */
export interface BandsWritten {
  arrays: BandArrays
  rooms: number
  points: boolean
  colours: boolean
  corners: boolean
}

/** What was last answered for a laid Sankey, and what it was answered for beside the layout: the canvas, how high its bands hang at each bar that is seen, and the hue of each bar. */
type Answered = WeakMap<SankeyLaid, { stands: string; bands: readonly BandDrawn[] }>
const answered: Answered = new WeakMap()
/** The same for each set of bands that a view left out, by the set itself: who asks with a set and who asks with none each get their own answer back. */
const answeredWithout = new WeakMap<ReadonlySet<ID>, Answered>()

function answeredFor(off: ReadonlySet<ID> | undefined): Answered {
  if (!off) return answered
  let kept = answeredWithout.get(off)
  if (!kept) answeredWithout.set(off, (kept = new WeakMap()))
  return kept
}

/**
 * The bands of a Sankey of a drawing as they are drawn, in the order made; none where the drawing has no such
 * Sankey. Asked again while the Sankey lies as it did, on the same canvas and with every bar as high and as
 * seen as before, the very same bands come back.
 *
 * `off` is what a view of the stage hands: the bands that are not on the stage. Such a band is not seen. Asked
 * with the same set again, the very same bands come back, whoever asked with another set or with none between.
 */
export function bandsDrawn(doc: ArchDocument, id: ID, off?: ReadonlySet<ID>): readonly BandDrawn[] {
  const laid = sankeyLaid(doc, id)
  if (!laid) return []
  const canvas = backgroundOf(doc)
  const shown = new Set(doc.layers.filter((layer) => layer.visible).map((layer) => layer.id))
  const heights = new Map(laid.bars.map((bar) => [bar.id, shown.has(bar.layerId) ? bandHeightAt(doc, bar) : null]))
  const hues = laid.bars.map((bar) => barHue(doc, bar))
  const stands = `${canvas} ${laid.bars.map((bar, nth) => `${heights.get(bar.id)} ${hues[nth]}`).join(' ')}`
  const kept = answeredFor(off)
  const before = kept.get(laid)
  if (before?.stands === stands) return before.bands

  const { sankey, layout } = laid
  /** The middle of a slot in the drawing, as high as a band hangs at its bar. */
  const end = (slot: Vec2, height: number): Vec3 => ({ x: sankey.at.x + slot.x, y: height, z: sankey.at.z + slot.z })
  const style = sankeyStyleOf(sankey.style)
  /** The colours that a band takes from each bar. */
  const colours = new Map(laid.bars.map((bar, nth) => [bar.id, sankeyColours({ theme: sankey.theme, style: sankey.style, fill: hues[nth], canvas })]))
  const through = (bar: ID): number => Math.max(layout.bars.get(bar)?.in ?? 0, layout.bars.get(bar)?.out ?? 0)
  /** The bar whose colour a band wears at each of its ends: its own two bars, or at both the one through which less flows (the bar it leaves where as much flows through both). */
  const wears = ({ source, target }: SankeyLaid['bands'][number]): { from: ID; to: ID } => {
    if (style.bandFrom !== 'lesser') return { from: source.nodeId, to: target.nodeId }
    const lesser = through(target.nodeId) < through(source.nodeId) ? target.nodeId : source.nodeId
    return { from: lesser, to: lesser }
  }
  const along = columnsAlong(laid)
  const fallen = new Map<string, BandFall>()
  const bands = laid.bands.map((band): BandDrawn => {
    const place = layout.bands.get(band.id)
    const worn = wears(band)
    const drawn: BandDrawn = { id: band.id, width: place?.width ?? 0, colour: { from: colours.get(worn.from)?.band ?? canvas, to: colours.get(worn.to)?.band ?? canvas } }
    if (band.bow !== undefined) drawn.bow = band.bow
    if (laid.course !== 'curve') drawn.course = laid.course
    if (style.edge === 'hairline') drawn.edge = colours.get(worn.from)?.edge ?? canvas
    const from = heights.get(band.source.nodeId)
    const to = heights.get(band.target.nodeId)
    if (place && typeof from === 'number' && typeof to === 'number' && !off?.has(band.id)) {
      drawn.ends = { from: end(place.from, from), to: end(place.to, to) }
      const falls = fallsOf(laid, along, band, drawn.ends, fallen)
      if (falls.length > 0) drawn.falls = falls
    }
    return drawn
  })
  kept.set(laid, { stands, bands })
  return bands
}

/** The columns of the two bars of a band, the nearer to the first column first, and whether the band runs from that one. */
function columnsOf({ layout }: SankeyLaid, band: SankeyLaid['bands'][number]): { first: number; last: number; forward: boolean } {
  const from = layout.bars.get(band.source.nodeId)?.column ?? 0
  const to = layout.bars.get(band.target.nodeId)?.column ?? 0
  return { first: Math.min(from, to), last: Math.max(from, to), forward: from <= to }
}

/**
 * Where the line of each column of a laid Sankey stands along the flow in the drawing: where the layout lays the
 * middle of its bars, wherever one of them stands by hand. The columns stand evenly, so a column in which no bar
 * stands has its line where the first and the last of the others put it.
 */
function columnsAlong({ sankey, columnLines }: SankeyLaid): number[] {
  const known = [...columnLines.keys()]
  const [first, last] = [Math.min(...known), Math.max(...known)]
  const [start, end] = [columnLines.get(first) ?? 0, columnLines.get(last) ?? 0]
  const pitch = last > first ? (end - start) / (last - first) : 0
  return Array.from({ length: Math.max(0, last + 1) }, (_, column) => sankey.at.x + (columnLines.get(column) ?? start + (column - first) * pitch))
}

/**
 * The falls of a band between its two ends, the lines of the columns standing at `along`. It falls from the
 * face of its own bar in its first column to the face of its own bar in its last, each where that bar stands.
 * Over a column between the two it lies level, by even steps between the heights of its ends, so on a
 * staircase of even steps it lies on every step. A column that one of its bars stands past by hand is not
 * passed: the band is there as high as at that bar, and its fall beside that column has no run.
 * Two bands that fall alike through a gap are handed the very same fall.
 */
function fallsOf(laid: SankeyLaid, along: readonly number[], band: SankeyLaid['bands'][number], ends: { from: Vec3; to: Vec3 }, fallen: Map<string, BandFall>): BandFall[] {
  const { first, last, forward } = columnsOf(laid, band)
  const high = forward ? ends.from.y : ends.to.y
  const low = forward ? ends.to.y : ends.from.y
  if (first === last || high === low) return []
  const half = laid.thickness / 2
  /** Where a bar of the band stands along the flow: on the line of its column, or where it stands by hand. */
  const standsAt = (bar: ID, column: number): number => {
    const place = laid.layout.bars.get(bar)
    return place ? laid.sankey.at.x + place.x : along[column]
  }
  const [near, far] = forward ? [band.source.nodeId, band.target.nodeId] : [band.target.nodeId, band.source.nodeId]
  const leaves = { x: standsAt(near, first) + half, y: high }
  const reaches = { x: standsAt(far, last) - half, y: low }
  /** The level stretch of the band at a column: where it comes to it and where it goes on from it. A bar stands past a column where it stands past the near face of that column and past the face of its own. */
  const levelAt = (column: number): { comes: BandFall['to']; goes: BandFall['from'] } => {
    const [west, east] = [along[column] - half, along[column] + half]
    if (column === first || (column !== last && leaves.x > Math.max(west, along[first] + half))) return { comes: leaves, goes: leaves }
    if (column === last || reaches.x < Math.min(east, along[last] - half)) return { comes: reaches, goes: reaches }
    const y = high + ((low - high) * (column - first)) / (last - first)
    return { comes: { x: west, y }, goes: { x: east, y } }
  }
  const falls: BandFall[] = []
  for (let gap = first; gap < last; gap++) {
    const fall: BandFall = { gap, from: levelAt(gap).goes, to: levelAt(gap + 1).comes }
    const says = JSON.stringify(fall)
    const same = fallen.get(says)
    if (!same) fallen.set(says, fall)
    falls.push(same ?? fall)
  }
  return falls
}

/** The slope of a fall, as a band that runs straight along the flow from its one face to its other: the S of every band (../../geometry/sankeyBand.ts). */
const slopes = new WeakMap<BandFall, BandMiddle>()

function slopeOf(fall: BandFall): BandMiddle {
  let slope = slopes.get(fall)
  if (!slope) {
    slope = bandMiddle({ x: fall.from.x, y: fall.from.y, z: 0 }, { x: fall.to.x, y: fall.to.y, z: 0 })
    slopes.set(fall, slope)
  }
  return slope
}

/** How high a band of these falls lies where it stands at `x` along the flow: level before its first fall, over each column it passes and after its last. */
function heightOn(falls: readonly BandFall[], x: number): number {
  const fall = falls.find((one) => x <= one.to.x) ?? falls[falls.length - 1]
  const run = fall.to.x - fall.from.x
  return slopeOf(fall).pointAt(run > 0 ? (x - fall.from.x) / run : x < fall.from.x ? 0 : 1).y
}

/** The share of a band's way at which its middle line stands at `x` along the flow. */
function shareAt(middle: BandMiddle, x: number): number {
  const forward = middle.to.x >= middle.from.x
  let low = 0
  let high = 1
  for (let round = 0; round < SHARE_ROUNDS; round++) {
    const half = (low + high) / 2
    if (middle.pointAt(half).x < x === forward) low = half
    else high = half
  }
  return (low + high) / 2
}

/** How many times the stretch that holds a cut is halved: after them the cut is told to the last digits. */
const SHARE_ROUNDS = 40

const ORIGIN: Vec3 = { x: 0, y: 0, z: 0 }
const NO_GAPS: readonly GapDrawn[] = []

/** What was last answered for the bands of a Sankey as they are drawn. */
const gapsAnswered = new WeakMap<readonly BandDrawn[], readonly GapDrawn[]>()

/**
 * The bands of a Sankey of a drawing by the gaps between its columns, the first gap first; none where the
 * drawing has no such Sankey. A Sankey on which no band steps down is one gap at the origin of the drawing
 * that holds every band whole. Asked again while the bands are drawn as they were, the very same gaps come back.
 * `off` is what `bandsDrawn` takes.
 */
export function gapsDrawn(doc: ArchDocument, id: ID, off?: ReadonlySet<ID>): readonly GapDrawn[] {
  const laid = sankeyLaid(doc, id)
  if (!laid) return NO_GAPS
  const bands = bandsDrawn(doc, id, off)
  const before = gapsAnswered.get(bands)
  if (before) return before
  const gaps = bands.some((band) => band.falls) ? steppedGaps(laid, bands) : [{ at: ORIGIN, bands }]
  gapsAnswered.set(bands, gaps)
  return gaps
}

/** The gaps of a Sankey that steps down: each band in every gap that its columns span, cut at the middle of each column it passes; a band between two bars of one column whole in the gap after that column, or in the last. */
function steppedGaps(laid: SankeyLaid, bands: readonly BandDrawn[]): GapDrawn[] {
  const along = columnsAlong(laid)
  const rooms: BandDrawn[][] = Array.from({ length: Math.max(1, along.length - 1) }, () => [])
  laid.bands.forEach((band, nth) => {
    const drawn = bands[nth]
    const { first, last, forward } = columnsOf(laid, band)
    if (last - first < 2) {
      rooms[Math.min(first, rooms.length - 1)].push(drawn)
      return
    }
    const middle = drawn.ends && bandBetween(drawn.ends.from, drawn.ends.to, drawn.width, drawn.bow, drawn.course).middle
    /** The share of the band's way at the middle of each column it touches, from its first column to its last. */
    const cuts = Array.from({ length: last - first + 1 }, (_, step) => (step === 0 ? (forward ? 0 : 1) : step === last - first ? (forward ? 1 : 0) : middle ? shareAt(middle, along[first + step]) : 0))
    for (let gap = first; gap < last; gap++) {
      const [one, other] = [cuts[gap - first], cuts[gap - first + 1]]
      rooms[gap].push({ ...drawn, part: { from: Math.min(one, other), to: Math.max(one, other) } })
    }
  })
  const across = laid.sankey.at.z + laid.sankey.across / 2
  return rooms.map((room, gap) => {
    const fall = room.flatMap((band) => band.falls ?? []).find((one) => one.gap === gap)
    return { at: { x: (along[gap] + (along[gap + 1] ?? along[gap])) / 2, y: fall ? (fall.from.y + fall.to.y) / 2 : 0, z: across }, bands: room }
  })
}

/** Whether a band that is seen is too thin to be seen as a band: thinner than a line, or of nought. */
export const drawnThin = (band: BandDrawn): boolean => band.ends !== undefined && band.width < SANKEY_PICTURE.thinBand

/** A band where its room has an area: the band whole, and the share of its way at which each cut of the room stands. */
interface RoomLaid {
  whole: Band
  shares: readonly number[]
}

const WHOLE = { from: 0, to: 1 } as const

/** The room of a band as it is laid: its cuts even over the part of the band that the room holds, the cuts past its last piece at its end. None for a band that is not seen or is drawn as a line. */
function roomLaid(band: BandDrawn): RoomLaid | null {
  if (!band.ends || drawnThin(band)) return null
  const whole = bandBetween(band.ends.from, band.ends.to, band.width, band.bow, band.course)
  const { from, to } = band.part ?? WHOLE
  const cuts = bandCuts(whole, from, to)
  return { whole, shares: Array.from({ length: BAND_ROOM.pieces + 1 }, (_, cut) => cuts[Math.min(cut, cuts.length - 1)]) }
}

/** A point of a band at a cut of its room and a share of its width, counted from an origin: on a band that steps down, as high as the staircase is where the point stands. */
function cornerAt(band: BandDrawn, laid: RoomLaid, origin: Vec3, cut: number, across: number): number[] {
  const at = bandPoint(laid.whole, laid.shares[cut], across)
  return [at.x - origin.x, (band.falls ? heightOn(band.falls, at.x) : at.y) - origin.y, at.z - origin.z]
}

/** The points of a band's room, counted from an origin: at each cut the edge toward -z, then the edge toward +z. */
function pointsOf(band: BandDrawn, laid: RoomLaid | null, origin: Vec3): Float32Array {
  const points = new Float32Array(NUMBERS)
  if (!laid) return points
  for (let cut = 0; cut <= BAND_ROOM.pieces; cut++) points.set([...cornerAt(band, laid, origin, cut, -1), ...cornerAt(band, laid, origin, cut, 1)], cut * 6)
  return points
}

/** The points of the hairlines of a band's room, counted from an origin: each line from the side of the band inward, as thick as the picture says and no thicker than half the band. */
function edgePointsOf(band: BandDrawn, laid: RoomLaid | null, origin: Vec3): Float32Array {
  const points = new Float32Array(EDGE_NUMBERS)
  if (!laid) return points
  const inner = Math.max(0, 1 - (SANKEY_PICTURE.hairline * 2) / band.width)
  for (let cut = 0; cut <= BAND_ROOM.pieces; cut++) points.set([-1, -inner, inner, 1].flatMap((across) => cornerAt(band, laid, origin, cut, across)), cut * 12)
  return points
}

/** The colours of the hairlines of a band's room: every point in the colour of its edge, and as strongly as the band is drawn while something is pointed at. */
function edgeColoursOf(edge: Color, strong: number): Float32Array {
  const colours = new Float32Array(EDGE_COLOURS)
  const here = [...paint.set(edge).toArray(), strong]
  for (let point = 0; point < EDGE_ROOM.points; point++) colours.set(here, point * COLOUR)
  return colours
}

const paint = new Paint()

/**
 * The colours of a band's room, as the card counts them: at each cut the colour of the band where the cut
 * stands on its way, which turns evenly from the colour of the bar it leaves to that of the bar it reaches.
 * So the parts of a band in two rooms meet in one colour, and a band that goes back turns along its own
 * length. A room of no area wears the colour of the bar its band leaves. The fourth number of every point is
 * how strongly the band is drawn while something is pointed at.
 */
function coloursOf(band: BandDrawn, laid: RoomLaid | null, strong: number): Float32Array {
  const colours = new Float32Array(COLOURS)
  const from = paint.set(band.colour.from).toArray()
  const to = paint.set(band.colour.to).toArray()
  for (let cut = 0; cut <= BAND_ROOM.pieces; cut++) {
    const share = laid?.shares[cut] ?? 0
    const here = from.map((value, at) => value + (to[at] - value) * share)
    colours.set([...here, strong, ...here, strong], cut * 2 * COLOUR)
  }
  return colours
}

/** How wide a band is drawn: nought for one that is not seen. */
const widthOf = (band: BandDrawn): number => (band.ends ? band.width : 0)

/** The rooms in the order in which they are painted: the widest band first and two of one width in the order made. */
function widestFirst(bands: readonly BandDrawn[]): number[] {
  return bands.map((_, room) => room).sort((a, b) => widthOf(bands[b]) - widthOf(bands[a]) || a - b)
}

/** Whether the bands have a hairline, and so a room for it: every band of a Sankey has one or none. */
const edgedOf = (bands: readonly BandDrawn[]): boolean => bands.some((band) => band.edge !== undefined)

/** The corners of every piece of the rooms, in the order of the rooms: where the bands have hairlines, after the fill of each band the pieces of its two lines. */
function cornersOf(rooms: readonly number[], edged: boolean): Uint32Array {
  const each = BAND_ROOM.corners + (edged ? EDGE_ROOM.corners : 0)
  const corners = new Uint32Array(rooms.length * each)
  rooms.forEach((room, nth) => {
    for (let piece = 0; piece < BAND_ROOM.pieces; piece++) {
      const cut = room * BAND_ROOM.points + piece * 2
      corners.set([cut, cut + 1, cut + 2, cut + 1, cut + 3, cut + 2], nth * each + piece * 6)
      if (!edged) continue
      const line = rooms.length * BAND_ROOM.points + room * EDGE_ROOM.points + piece * 4
      corners.set([line, line + 1, line + 4, line + 1, line + 5, line + 4, line + 2, line + 3, line + 6, line + 3, line + 7, line + 6], nth * each + BAND_ROOM.corners + piece * 12)
    }
  })
  return corners
}

/** The corners of every piece of every band, the widest band first and two of one width in the order made. */
export function paintOrder(bands: readonly BandDrawn[]): Uint32Array {
  return cornersOf(widestFirst(bands), edgedOf(bands))
}

/** Lays `now` into `held` at `at` where the two differ, and says whether it did. */
function laidInto(held: Float32Array, now: Float32Array, at: number): boolean {
  if (now.every((value, nth) => held[at + nth] === value)) return false
  held.set(now, at)
  return true
}

/**
 * The bands written into the numbers of their mesh, their points counted from `origin`. Into the arrays handed
 * in, where they have a room for each band: then a band that is drawn as it was last written costs nothing, a
 * room is written only where it differs, and the order only where it changed. Else into new arrays.
 */
export function bandArrays(bands: readonly BandDrawn[], held?: BandArrays, origin: Vec3 = ORIGIN): BandsWritten {
  const edged = edgedOf(bands)
  const kept = held?.bands === bands.length && held.edged === edged
  const each = edged ? { points: NUMBERS + EDGE_NUMBERS, colours: COLOURS + EDGE_COLOURS, corners: BAND_ROOM.corners + EDGE_ROOM.corners } : { points: NUMBERS, colours: COLOURS, corners: BAND_ROOM.corners }
  const arrays: BandArrays = kept
    ? held
    : { bands: bands.length, edged, points: new Float32Array(bands.length * each.points), colours: new Float32Array(bands.length * each.colours), corners: new Uint32Array(bands.length * each.corners), said: [], order: [], strong: bands.map(() => 1) }
  const written: BandsWritten = { arrays, rooms: kept ? 0 : bands.length, points: !kept, colours: !kept, corners: !kept }
  bands.forEach((band, room) => {
    const says = JSON.stringify([band.ends, band.width, band.colour, band.falls, band.part, origin, band.bow, band.course, band.edge])
    if (arrays.said[room] === says) return
    arrays.said[room] = says
    const laid = roomLaid(band)
    let points = laidInto(arrays.points, pointsOf(band, laid, origin), room * NUMBERS)
    let colours = laidInto(arrays.colours, coloursOf(band, laid, arrays.strong[room]), room * COLOURS)
    if (band.edge !== undefined) {
      points = laidInto(arrays.points, edgePointsOf(band, laid, origin), bands.length * NUMBERS + room * EDGE_NUMBERS) || points
      colours = laidInto(arrays.colours, edgeColoursOf(band.edge, arrays.strong[room]), bands.length * COLOURS + room * EDGE_COLOURS) || colours
    }
    if (kept && (points || colours)) written.rooms++
    written.points ||= points
    written.colours ||= colours
  })
  const order = widestFirst(bands)
  if (order.some((room, nth) => arrays.order[nth] !== room)) {
    arrays.order = order
    arrays.corners.set(cornersOf(order, edged))
    written.corners = true
  }
  return written
}

/**
 * Writes how strongly each band is drawn while a bar or a band is pointed at: whole where the band is of the
 * reach (`lit`), the faded share of the picture where it is not. Only the fourth number of the points of a
 * band whose strength differs is written; the answer is how many bands were. With no reach nothing is
 * written: what the rooms say stays, and the mesh draws every band whole while nothing is pointed at.
 */
export function bandsLit(arrays: BandArrays, bands: readonly BandDrawn[], lit: ReadonlySet<ID> | null): number {
  if (!lit) return 0
  let written = 0
  bands.forEach((band, room) => {
    const strong = lit.has(band.id) ? 1 : SANKEY_PICTURE.fade.rest
    if (arrays.strong[room] === strong) return
    arrays.strong[room] = strong
    for (let point = 0; point < BAND_ROOM.points; point++) arrays.colours[(room * BAND_ROOM.points + point) * COLOUR + COLOUR - 1] = strong
    if (arrays.edged) for (let point = 0; point < EDGE_ROOM.points; point++) arrays.colours[(bands.length * BAND_ROOM.points + room * EDGE_ROOM.points + point) * COLOUR + COLOUR - 1] = strong
    written++
  })
  return written
}
