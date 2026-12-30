import { freehandHead } from '../../freehand/head'
import type { HeadEnd } from '../../freehand/head'
import { strokesOf } from '../../freehand/pieces'
import { freehandRun } from '../../freehand/run'
import { cableOf } from '../../geometry/bundles'
import type { CableOfStrand } from '../../geometry/bundles'
import type { StillEnds } from '../../freehand/run'
import {
  magnitude,
  measurePath,
  nearestDistance,
  normalize,
  pointAtDistance,
  slicePath,
  sub,
  tangentAtDistance,
} from '../../geometry/path'
import type { MeasuredPath } from '../../geometry/path'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { shownStretch, strengthAt, strengthAtFoot } from '../../geometry/shownStretch'
import type { ShownStretch, StretchView } from '../../geometry/shownStretch'
import type { EdgeEnd } from '../../model/halfShown'
import type { ArrowHead, EdgeStyle, ID, Vec3 } from '../../model/types'
import { arrowSize, dashPattern, dotRadius, headThickness } from './look'
import type { DashPattern } from './look'

/**
 * Turns a route into what is actually drawn: the line (stopping short where an arrowhead or the label sits),
 * the arrowheads and where the label goes. Pure geometry, so the picture can be tested without a renderer.
 */

/** A line lying on a layer keeps this far above it, beyond its own thickness. */
const SHEET_MARGIN = 1
/** A label lying flat sits this far above its line and arrowheads, so its plate covers whatever is beneath it. */
const LABEL_LIFT = 1
/** What is left of a line between two cuts is no piece of it when it is shorter than this. */
const LEAST_PIECE = 1e-6

/** A head takes no more than this share of a short connector, while that leaves it wide enough to read. */
const MAX_HEAD_SHARE = 0.45
/** An arrowhead and a dot are at least this many widths of their line across: narrower, the line hides them. */
const LEAST_HEAD_ACROSS = 3
/** The line runs this far (as a share of the head's length) into an arrowhead, so no gap can open between them. */
const LINE_INTO_ARROW = 0.4
/** A dotted line stops this far (in line widths) short of a head instead: its last dot stays whole, clear of the head. */
const DOTS_SHORT_OF_HEAD = 0.6
/** An arrowhead lies level where its line rises or falls by less than this share of its way. */
const LEVEL = 1e-3

export interface HeadPlacement {
  kind: 'arrow' | 'dot' | 'bar'
  /**
   * arrow: the tip, on the shape's outline. dot: the centre of the dot, which touches the outline. bar: the
   * middle of the face that lies against the outline.
   */
  at: Vec3
  /** Unit vector pointing at the shape. */
  direction: Vec3
  /** arrow: tip to base. dot: diameter. bar: how thick it is along the line, which is the line's own width. */
  length: number
  /** Across the line. A bar is as wide across as the arrowhead of its line would be. */
  width: number
  thickness: number
  /**
   * The connector it ends and which of its ends. The layout knows the route and no shape: whoever knows the
   * shapes stands the head back on its line where the shape hides it (headPlaced.ts), and lays a bar, which is laid
   * square to its line here, against the shape it touches, along its outline or across a dent of it where it
   * would not show otherwise (`barSeat`, src/ui/connectors/look/barFacing.ts).
   */
  of?: { edge: ID; end: 'source' | 'target' }
  /**
   * The head belongs at an end that is not shown (a connector of which one end is seen): it stands on the line
   * instead, in flight, pointing at that end. It has no `of`: nothing of the shape there decides what is drawn.
   */
  inFlight?: true
  /**
   * An arrowhead that a hand draws: its two strokes are pieces of the connector's line (`segments`), and the line
   * runs to its tip. The solid head is drawn in its place only where the strokes are too small on the screen to
   * be told apart (EdgeHead.tsx).
   */
  byHand?: true
}

/**
 * How the line of a connector with one end shown fades along its length, in the measure of the drawn line (which
 * begins where the line does and skips the gap of a label): the line is whole at `full`, at the strength
 * `atFoot` at `foot` and gone at `gone`, falling evenly between. It runs either way: for a line that is shown
 * at its target `gone` is where the line begins.
 */
export interface LineRamp {
  full: number
  foot: number
  gone: number
  atFoot: number
}

export interface LabelBox {
  /** Half the width and height of the label's plate, in world units. */
  halfWidth: number
  halfHeight: number
}

export interface EdgeLayout {
  /** The centre line of the connector as drawn (the route, lifted clear of any layer sheet it lies on). */
  path: MeasuredPath
  /** The visible line as pairs of points: [from, to, from, to, …]. Empty when nothing of it shows. */
  segments: Vec3[]
  /** Length of the visible line. */
  drawnLength: number
  dash: DashPattern | null
  heads: HeadPlacement[]
  /** Centre of the label, on the drawn path. */
  labelAt: Vec3
  /**
   * False while an arriving connector has not been drawn as far as its label yet, and for a connector with one
   * end shown whose label lies where the line has left its sheet.
   */
  labelShown: boolean
  /** How strong the label is drawn: 1, or the strength of a line with one end shown at the label's place. */
  labelStrength: number
  /** The fade along a line with one end shown; null for every other line. */
  ramp: LineRamp | null
  /** How far into the dash pattern the line begins: a line shown at its target keeps the dashes of the whole line. */
  dashOffset: number
  /**
   * The part of the centre line a pointer can be on, in the order of the path: all of it, or for a connector
   * with one end shown the stretch from that end to where a head in flight stands. Empty where nothing is drawn.
   */
  reach: readonly Vec3[]
  /** Half the height of the tallest thing drawn along the path (the line or an arrowhead). */
  halfThickness: number
}

/**
 * The route's samples with every stretch that lies on (or just above) a layer sheet raised clear of it, so the
 * line and its arrowheads are not half sunk into the sheet. A path that merely passes through a sheet on its
 * way up or down is left alone.
 */
export function clearOfSheets(samples: readonly Vec3[], sheets: readonly number[], clearance: number): readonly Vec3[] {
  if (sheets.length === 0 || !(clearance > 0)) return samples
  let lifted: Vec3[] | null = null
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i]
    const before = samples[Math.max(0, i - 1)]
    const after = samples[Math.min(samples.length - 1, i + 1)]
    const rise = Math.abs(after.y - before.y)
    const run = Math.hypot(after.x - before.x, after.z - before.z)
    if (rise > run * 0.5) continue
    for (const sheet of sheets) {
      const above = p.y - sheet
      if (above < -1e-6 || above >= clearance) continue
      lifted ??= samples.slice()
      lifted[i] = { x: p.x, y: sheet + clearance, z: p.z }
      break
    }
  }
  return lifted ?? samples
}

interface End {
  head: HeadPlacement | null
  /** How much of the path, from this end, the line leaves out. */
  trim: number
}

/**
 * How tall a bar is for the way its line points: as thick as the line where the line lies on a layer, and as
 * wide as the bar itself where the line stands on end. A bar on a riser is then a plate on the shape it
 * touches, which is a line across the riser's end from every side.
 */
function barThickness(lineWidth: number, width: number, verticality: number): number {
  const v = Math.max(0, Math.min(1, verticality))
  return lineWidth + (width - lineWidth) * v
}

/** An arrowhead at an end of a path: its tip, the unit vector it points along, and its size. */
export interface ArrowPlace {
  tip: Vec3
  direction: Vec3
  length: number
  width: number
}

/** An end of a path: how far along the path a place lies that is counted from it, its point, and the unit vector that points out of the path there. */
function endOf(path: MeasuredPath, atStart: boolean): { fromEnd: (distance: number) => number; tip: Vec3; facing: Vec3 } {
  const fromEnd = (distance: number) => (atStart ? distance : path.length - distance)
  const outward = tangentAtDistance(path, fromEnd(0))
  return { fromEnd, tip: pointAtDistance(path, fromEnd(0)), facing: atStart ? { x: -outward.x, y: -outward.y, z: -outward.z } : outward }
}

/** A line end by its two measures: along its line and across it. */
export interface HeadMeasure {
  length: number
  width: number
}

/** Whether both ends of a connector wear a line end: each then has half the path at the most. */
export function wearsBoth(start: ArrowHead, end: ArrowHead): boolean {
  return start !== 'none' && end !== 'none'
}

/**
 * How large a line end is on a path of that length. `whole` where the path has room for it. On a shorter path it
 * takes `MAX_HEAD_SHARE` of the path while that leaves it `LEAST_HEAD_ACROSS` widths of its line across; from
 * there it keeps that width and takes more of the path, and the line gives way. It is never longer than the
 * path, or than half of it where the other end wears a line end too (`paired`): an arrowhead without room for
 * its proportion is as wide and shorter, and a dot stays round. A bar gives way along its line alone: across it
 * stays as wide. A saved picture sizes its line ends by it too.
 */
export function headFit(kind: Exclude<ArrowHead, 'none'>, whole: HeadMeasure, lineWidth: number, pathLength: number, paired: boolean): HeadMeasure {
  const shared = pathLength * MAX_HEAD_SHARE
  if (kind === 'bar') return { length: Math.min(whole.length, shared), width: whole.width }
  const fit = Math.max(Math.min(1, shared / whole.length), Math.min(1, (lineWidth * LEAST_HEAD_ACROSS) / whole.width))
  const length = Math.min(whole.length * fit, paired ? pathLength / 2 : pathLength)
  return { length, width: kind === 'dot' ? length : whole.width * fit }
}

/**
 * Where the arrowhead of a line of that width stands at an end of the path, and how large it is: as large as its
 * line asks (look.ts), smaller on a short connector (`headFit`), and aimed from where it begins on the path, so
 * that the line always enters the middle of its base, bend or no bend.
 */
export function arrowPlace(path: MeasuredPath, lineWidth: number, atStart: boolean, paired: boolean): ArrowPlace {
  const { fromEnd, tip, facing } = endOf(path, atStart)
  const { length, width } = headFit('arrow', arrowSize(lineWidth), lineWidth, path.length, paired)
  return { tip, direction: normalize(sub(tip, pointAtDistance(path, fromEnd(length))), facing), length, width }
}

/** Whether an arrowhead that points along `direction` lies level: only such a head is drawn by hand. */
export function liesLevel(direction: Vec3): boolean {
  return Math.abs(direction.y) < LEVEL
}

/**
 * `paired`: the other end of the path wears a line end too (`wearsBoth`).
 * `edge` is the connector whose end this is; null where no shape stands at the head.
 * `open`: an arrowhead that lies level is the two strokes of a hand, and the line runs to its tip.
 */
function placeHead(path: MeasuredPath, kind: ArrowHead, lineWidth: number, atStart: boolean, paired: boolean, dotted: boolean, edge: ID | null, open = false): End {
  if (kind === 'none' || !(path.length > 0)) return { head: null, trim: 0 }
  const { fromEnd, tip, facing } = endOf(path, atStart)
  const of = edge === null ? {} : { of: { edge, end: atStart ? ('source' as const) : ('target' as const) } }

  if (kind === 'dot') {
    const across = dotRadius(lineWidth) * 2
    const radius = headFit(kind, { length: across, width: across }, lineWidth, path.length, paired).length / 2
    const centre = pointAtDistance(path, fromEnd(radius))
    return {
      head: { kind, at: centre, direction: facing, length: radius * 2, width: radius * 2, thickness: radius * 2, ...of },
      trim: dotted ? radius * 2 + lineWidth * DOTS_SHORT_OF_HEAD : radius,
    }
  }

  if (kind === 'bar') {
    // A short line across the end, lying against the shape: as thick as the connector's own line and as wide
    // across as its arrowhead would be. The line runs to the middle of it, so no gap can open between them.
    const { length: along, width } = headFit(kind, { length: lineWidth, width: arrowSize(lineWidth).width }, lineWidth, path.length, paired)
    // (Adding nought makes plain zeros of the negative ones a turned-round tangent has.)
    const direction = { x: facing.x + 0, y: facing.y + 0, z: facing.z + 0 }
    return {
      head: {
        kind,
        at: tip,
        direction,
        length: along,
        width,
        thickness: barThickness(lineWidth, width, Math.abs(direction.y)),
        ...of,
      },
      trim: dotted ? along + lineWidth * DOTS_SHORT_OF_HEAD : along / 2,
    }
  }

  const { direction, length, width } = arrowPlace(path, lineWidth, atStart, paired)
  const thickness = headThickness(width, Math.abs(direction.y))
  if (open && liesLevel(direction)) return { head: { kind, at: tip, direction, length, width, thickness, byHand: true, ...of }, trim: 0 }
  return {
    head: { kind, at: tip, direction, length, width, thickness, ...of },
    trim: dotted ? length + lineWidth * DOTS_SHORT_OF_HEAD : length * (1 - LINE_INTO_ARROW),
  }
}

/** How far the label's plate reaches along the line, either side of its centre. */
function gapAlong(direction: Vec3, box: LabelBox): number {
  // The plate is `halfWidth` wide along x and `halfHeight` tall along z (lying flat) or along y (facing the camera).
  const acrossPlate = Math.hypot(direction.y, direction.z)
  const alongX = Math.abs(direction.x) > 1e-6 ? box.halfWidth / Math.abs(direction.x) : Infinity
  const alongOther = acrossPlate > 1e-6 ? box.halfHeight / acrossPlate : Infinity
  return Math.min(alongX, alongOther)
}

function toPairs(points: readonly Vec3[], into: Vec3[]): number {
  let length = 0
  for (let i = 0; i + 1 < points.length; i++) {
    const piece = magnitude(sub(points[i + 1], points[i]))
    if (!(piece > 1e-6)) continue
    into.push(points[i], points[i + 1])
    length += piece
  }
  return length
}

export interface LayoutOptions {
  /** Heights of the layer sheets the connector could be lying on. */
  sheets: readonly number[]
  /** The label's plate, when a label is shown: the line leaves a gap for it. */
  label: LabelBox | null
  /**
   * The 2D view, which looks straight down on labels that lie flat: the gap is every stretch of the line that lies
   * inside the plate on the page, at whatever height it runs. Absent: the gap is measured along the line, either
   * side of the label.
   */
  flat?: boolean
  /**
   * How much of the connector is drawn, 0 … 1 of its length from the source: less than 1 while it arrives and
   * draws itself (docs/ARCHITECTURE.md §4.15). The line stops there; the arrowhead at the far end grows out of
   * the line as it gets there, and the label appears when the line reaches it. Absent: all of it.
   */
  reveal?: number
  /**
   * Only one end of the connector is seen (src/model/halfShown.ts): the line is drawn from that end as far as
   * `shownStretch` says and fades as it goes, an arrowhead that belongs at the other end flies on it, and the
   * label shows only before the line leaves its sheet. Absent: both ends are seen.
   */
  half?: HalfView
  /**
   * The line is drawn by hand, in so many passes: what the drawing's plan says (src/freehand/on.ts). A dashed or
   * dotted line and a line with one end shown are drawn once whatever this says: their dashes and their fade are
   * read along one line. Absent: the exact line.
   */
  byHand?: 1 | 2
  /**
   * With `byHand`: the most pieces that the pen cuts the whole line into, where the drawing allows fewer than the
   * pen's own most (src/freehand/on.ts). Absent: the pen's own most.
   */
  pieces?: number
  /**
   * With `byHand`: an arrowhead that lies level at an end of a solid, whole line is drawn by hand too, as two
   * strokes of that line. A dot, a bar, a head on a riser, in flight, or on a dashed or dotted line stays solid.
   */
  openHeads?: boolean
}

/** How a connector of which one end is shown is seen: which end, and how the stage sees it. */
export interface HalfView extends StretchView {
  shown: EdgeEnd
}

/** A head as it is while the line is still on its way to it: grown by the share of it the line has reached. */
function grown(head: HeadPlacement | null, share: number): HeadPlacement | null {
  if (!head || share >= 1) return head
  if (!(share > 0)) return null
  return { ...head, length: head.length * share, width: head.width * share, thickness: head.thickness * share }
}

/** The parts of a connector's style that shape its geometry (colour and opacity do not). */
export type EdgeGeometryStyle = Pick<EdgeStyle, 'width' | 'dash' | 'arrowStart' | 'arrowEnd'>

/** A stretch of the line, from one station of the path to another. */
/** A stretch of a line: the two distances along it between which it is drawn. */
type Piece = readonly [begin: number, finish: number]

/** What lies of `pieces` between two stations of the path. */
function between(pieces: readonly Piece[], from: number, to: number): Piece[] {
  const kept: Piece[] = []
  for (const [begin, finish] of pieces) {
    const upTo = Math.min(finish, to)
    const start = Math.max(begin, from)
    if (upTo > start) kept.push([start, upTo])
  }
  return kept
}

/**
 * The stretches of a line that are drawn around the plate of its label. The line is drawn from `from` to `to`
 * (distances along it), and the middle of the label stands at `station`, where the line runs along `direction`:
 * the line stops where the plate begins and goes on where it ends. The stage and the saved files (SVG, PDF,
 * PowerPoint) both ask here, each with the plate that it draws. The whole line where no label is drawn or the
 * plate does not reach it; nothing where all of it lies under the plate.
 */
export function aroundLabel(from: number, to: number, station: number, direction: Vec3, label: LabelBox | null): Piece[] {
  const bare: Piece[] = to > from ? [[from, to]] : []
  if (!label) return bare
  const reach = gapAlong(direction, label)
  const gapFrom = Math.max(from, station - reach)
  const gapTo = Math.min(to, station + reach)
  return gapTo > gapFrom ? between([[from, gapFrom], [gapTo, to]], from, to) : bare
}

/** The share of the way from `a` to `b` that lies within `half` of `middle`, as where it begins and ends (0 … 1); it ends before it begins where none does. */
function within(a: number, b: number, middle: number, half: number): Piece {
  if (a === b) return Math.abs(a - middle) < half ? [0, 1] : [1, 0]
  const [one, other] = [(middle - half - a) / (b - a), (middle + half - a) / (b - a)]
  return [Math.max(0, Math.min(one, other)), Math.min(1, Math.max(one, other))]
}

/**
 * The stretches of a line between two stations of its path that lie clear of the plate of its label on the page,
 * with the middle of the label at `centre`. Heights are not read: a line that climbs from one layer to another
 * is over the plate on one side and beneath it on the other, and lies under the words on both.
 */
function clearOfPlate(path: MeasuredPath, from: number, to: number, centre: Vec3, label: LabelBox): Piece[] {
  const { samples, stations } = path
  const kept: Piece[] = []
  let clear = from
  for (let i = 0; i + 1 < samples.length; i++) {
    const [a, b] = [samples[i], samples[i + 1]]
    const [inX, outX] = within(a.x, b.x, centre.x, label.halfWidth)
    const [inZ, outZ] = within(a.z, b.z, centre.z, label.halfHeight)
    const [enters, leaves] = [Math.max(inX, inZ), Math.min(outX, outZ)]
    if (!(leaves > enters)) continue
    const long = stations[i + 1] - stations[i]
    kept.push([clear, stations[i] + long * enters])
    clear = Math.max(clear, stations[i] + long * leaves)
  }
  kept.push([clear, to])
  return between(kept, from, to).filter(([begin, finish]) => finish - begin > LEAST_PIECE)
}

function lengthOf(pieces: readonly Piece[]): number {
  return pieces.reduce((sum, [begin, finish]) => sum + (finish - begin), 0)
}

/** The pen of a line that is drawn by hand: the id of its connector is its seed, how often it goes over the line, the most pieces of the whole line where the drawing says so, how far from its two ends the line lies still, and what its cable says of a strand. */
interface Pen {
  id: ID
  passes: 1 | 2
  most?: number
  still: StillEnds
  cable?: CableOfStrand
}

/**
 * How far from an end of its path a line by hand lies still (src/freehand/run.ts): as far as the head there
 * reaches and as the line is cut for it, where the pen does not draw that head, so that the line meets it on its
 * axis. Nought at an end with no head and before a head of the pen, to whose tip the line runs.
 */
function stillBefore({ head, trim }: End): number {
  return head && !head.byHand ? Math.max(head.length, trim) : 0
}

/**
 * The same for both ends of a path, for a writer of a file that lays its own heads on it. `open`: a level
 * arrowhead is the pen's, as `LayoutOptions.openHeads` says for the stage.
 */
export function stillEnds(path: MeasuredPath, style: EdgeGeometryStyle, open: boolean): StillEnds {
  const lineWidth = Math.max(0.1, style.width)
  const dotted = style.dash === 'dotted'
  const paired = wearsBoth(style.arrowStart, style.arrowEnd)
  return [stillBefore(placeHead(path, style.arrowStart, lineWidth, true, paired, dotted, null, open)), stillBefore(placeHead(path, style.arrowEnd, lineWidth, false, paired, dotted, null, open))]
}

/**
 * The pieces as pairs of points, and the length of what was drawn. With a pen each piece is the pen's line
 * between the same two stations (src/freehand/run.ts): the wobble belongs to the place on the route, so a line
 * that grows, that is cut for a head or that leaves a gap for its label keeps it. A second pass lies in the same
 * pairs after the first, and the length is that of one pass.
 */
function drawPieces(path: MeasuredPath, pieces: readonly Piece[], pen: Pen | null): Pick<EdgeLayout, 'segments' | 'drawnLength'> {
  const segments: Vec3[] = []
  let drawnLength = 0
  for (const [begin, finish] of pieces) drawnLength += toPairs(pen ? freehandRun(pen.id, path.samples, begin, finish, 1, pen.most, pen.still, pen.cable) : slicePath(path, begin, finish), segments)
  if (pen?.passes === 2) for (const [begin, finish] of pieces) toPairs(freehandRun(pen.id, path.samples, begin, finish, 2, pen.most, pen.still, pen.cable), segments)
  return { segments, drawnLength }
}

/**
 * The strokes of the heads that a hand draws, as more pairs of the line: each of the two strokes of a head once,
 * and under a pen of two passes a second time (src/freehand/head.ts), level at the height of the tip. The id of
 * the connector and the end are their seed, so a head keeps its strokes whatever else of the connector changes.
 */
function drawHeads(start: HeadPlacement | null, end: HeadPlacement | null, pen: Pen | null, into: Vec3[]): void {
  if (!pen) return
  for (const [head, at] of [[start, 'start'], [end, 'end']] as const satisfies readonly (readonly [HeadPlacement | null, HeadEnd])[]) {
    if (!head?.byHand) continue
    for (const stroke of strokesOf(freehandHead(pen.id, at, head.at.x, head.at.z, head.direction.x, head.direction.z, head.length, pen.passes))) {
      const points: Vec3[] = []
      for (let i = 0; i < stroke.length; i += 2) points.push({ x: stroke[i], y: head.at.y, z: stroke[i + 1] })
      toPairs(points, into)
    }
  }
}

/** What differs from one way of drawing a connector to another: its line, its heads and whether its label shows. */
type Drawn = Pick<EdgeLayout, 'segments' | 'drawnLength' | 'dash' | 'heads' | 'labelShown' | 'labelStrength' | 'ramp' | 'dashOffset' | 'reach'>

/** A connector as it is when all of it is there: what every way of drawing it starts from. */
interface WholeLine {
  path: MeasuredPath
  style: EdgeGeometryStyle
  lineWidth: number
  start: End
  end: End
  /** The line in one piece, or in those that the label leaves of it. */
  pieces: Piece[]
  /** The line without the gap its label takes. */
  bare: Piece[]
  labelStation: number
  /** The pen, where the line is drawn by hand. */
  pen: Pen | null
}

/** All of the connector, or as much of it as has been drawn so far from its source. */
function drawnSoFar({ path, style, lineWidth, start, end, pieces, labelStation, pen }: WholeLine, reveal: number): Drawn {
  const arriving = reveal < 1
  /** How far along the path the drawing has got. */
  const reached = arriving ? path.length * reveal : path.length
  const line = drawPieces(path, between(pieces, 0, reached), pen)
  // The head at the source is there from the first moment, the one at the target only once the line is.
  const startHead = arriving && start.head ? grown(start.head, reached / start.head.length) : start.head
  const endHead = arriving && end.head ? grown(end.head, (reached - (path.length - end.head.length)) / end.head.length) : end.head
  drawHeads(startHead, endHead, pen, line.segments)
  return {
    ...line,
    // An arriving line has the dashes it will end up with from the start: they stay put as it grows.
    dash: dashPattern(style.dash, lineWidth, arriving ? lengthOf(pieces) : line.drawnLength),
    heads: [startHead, endHead].filter((head) => head !== null),
    labelShown: !arriving || reached >= labelStation,
    labelStrength: 1,
    ramp: null,
    dashOffset: 0,
    reach: path.samples,
  }
}

/**
 * The connector with one end shown: its line from that end as far as `stretch` goes, with the fade along it;
 * the head at the shown end whole, and the head that belongs at the other end on the line at `mark`, pointing
 * at the end that is not shown. Nothing where there is no stretch to draw.
 */
function drawnFromShown(whole: WholeLine, shown: EdgeEnd, stretch: ShownStretch | null): Drawn {
  const { path, style, lineWidth, pieces, bare, pen } = whole
  // The dashes are the whole connector's, whatever is drawn of it: none moves when a layer goes or comes.
  const dash = dashPattern(style.dash, lineWidth, lengthOf(pieces))
  if (!stretch) return { segments: [], drawnLength: 0, dash, heads: [], labelShown: false, labelStrength: 1, ramp: null, dashOffset: 0, reach: [] }

  const fromSource = shown === 'source'
  /** The station of a place that is counted from the shown end. */
  const station = (distance: number) => (fromSource ? distance : path.length - distance)
  const labelFromShown = fromSource ? whole.labelStation : path.length - whole.labelStation
  // The label shows before the line leaves its sheet; elsewhere the line leaves no gap for it.
  const labelShown = labelFromShown < stretch.foot
  const kept = between(labelShown ? pieces : bare, Math.min(station(0), station(stretch.gone)), Math.max(station(0), station(stretch.gone)))
  const line = drawPieces(path, kept, pen)
  /** A station in the measure of the drawn line. */
  const along = (at: number) => lengthOf(between(kept, 0, at))

  const near = fromSource ? whole.start.head : whole.end.head
  const way = measurePath(fromSource ? slicePath(path, 0, station(stretch.mark)) : slicePath(path, station(stretch.mark), path.length))
  const flying = placeHead(way, fromSource ? style.arrowEnd : style.arrowStart, lineWidth, !fromSource, false, style.dash === 'dotted', null).head
  const heads: HeadPlacement[] = []
  if (near) heads.push(near)
  if (flying) heads.push({ ...flying, inFlight: true })

  return {
    ...line,
    dash,
    heads,
    labelShown,
    labelStrength: strengthAt(stretch, labelFromShown),
    ramp: { full: along(station(stretch.full)), foot: along(station(stretch.foot)), gone: along(station(stretch.gone)), atFoot: strengthAtFoot(stretch) },
    // Counted from the shown end the dashes stand where the whole line's do.
    dashOffset: fromSource ? 0 : lengthOf(pieces) - line.drawnLength,
    reach: way.samples,
  }
}

export function layoutEdge(route: RoutedEdge, style: EdgeGeometryStyle, options: LayoutOptions): EdgeLayout {
  const lineWidth = Math.max(0.1, style.width)
  const halfThickness = Math.max(
    style.arrowStart === 'arrow' || style.arrowEnd === 'arrow' ? arrowSize(lineWidth).thickness / 2 : 0,
    lineWidth / 2,
  )
  const path = measurePath(clearOfSheets(route.samples, options.sheets, halfThickness + SHEET_MARGIN), route.tangentAt(0))

  const dotted = style.dash === 'dotted'
  const half = options.half
  // A dashed or dotted line and a line with one end shown are read along one line: one pass, and solid heads.
  const plain = style.dash === 'solid' && !half
  const open = options.byHand !== undefined && plain && options.openHeads === true
  const paired = wearsBoth(style.arrowStart, style.arrowEnd)
  const start = placeHead(path, style.arrowStart, lineWidth, true, paired, dotted, route.id, open)
  const end = placeHead(path, style.arrowEnd, lineWidth, false, paired, dotted, route.id, open)
  const pen: Pen | null = options.byHand ? { id: route.id, passes: plain ? options.byHand : 1, most: options.pieces, still: [stillBefore(start), stillBefore(end)], cable: cableOf(route) } : null
  const from = start.trim
  /** Where the line stops once the connector is all there. */
  const to = path.length - end.trim

  const labelStation = nearestDistance(path, route.labelAt)
  const labelAt = pointAtDistance(path, labelStation)

  const bare: Piece[] = to > from ? [[from, to]] : []
  const whole: WholeLine = {
    path,
    style,
    lineWidth,
    start,
    end,
    pieces:
      options.flat && options.label
        ? clearOfPlate(path, from, to, labelAt, options.label)
        : aroundLabel(from, to, labelStation, tangentAtDistance(path, labelStation), options.label),
    bare,
    labelStation,
    pen,
  }
  const reveal = options.reveal === undefined ? 1 : Math.max(0, Math.min(1, Number.isFinite(options.reveal) ? options.reveal : 1))
  const drawn = half ? drawnFromShown(whole, half.shown, shownStretch(path, half.shown, half)) : drawnSoFar(whole, reveal)
  return { path, labelAt, halfThickness, ...drawn }
}

/**
 * The height of a label that lies flat in the 2D view: over the highest place that is drawn of its line, heads
 * included, so that nothing of a connector that climbs to another layer is drawn over its own words.
 */
export function overLine({ labelAt, reach, halfThickness }: Pick<EdgeLayout, 'labelAt' | 'reach' | 'halfThickness'>): number {
  return reach.reduce((top, p) => Math.max(top, p.y), labelAt.y) + halfThickness + LABEL_LIFT
}
