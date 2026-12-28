import { FREEHAND_SETS, SHIPPED_SETS } from '../art/shippedSets'
import { zoneDashLengths } from '../geometry/zoneWall'
import { READS } from '../look/palette'
import { contrast } from '../model/colors'
import { hasLineUnderName } from '../model/linkedDiagram'
import { amountSaid, barAmounts, readSankeys, sankeysOf } from '../model/sankey'
import type { Color, DiagramContent, DocSettings, EdgeItem, ID, NodeItem, ShapeDash, ShapeFont, ShapeKind, Vec2 } from '../model/types'
import { BRACKETS } from '../model/zoneWords'
import type { ZoneFrame } from '../model/zoneWords'
import { DASHES_MOST } from './dashes'
import { FILL } from './fillLines'
import { FREEHAND } from './line'
import { PEN_LETTERS, penInked, penJoined, penPair, penSteps } from './penSigns'
import { MOST_PIECES } from './run'

/**
 * THE ONE PLACE that says whether the lines of a drawing are drawn by hand, which of them, and how many passes
 * the size of the drawing allows.
 *
 * A drawing says it by its icon set alone (`settings.shapeTheme`): a shipped set whose small file says so
 * (src/art/shippedSets.ts) draws lines by hand, every other set draws them exact. Nothing is stored on a shape
 * or a connector, and there is no second switch: who wants exact lines chooses another set.
 *
 * Every painter asks here and compares no id itself (on.sources.test.ts holds that). A painter draws exactly the
 * plan: never less by the zoom, by what is shown or by how a person came there.
 *
 * The same place says whether the words of a text are written in the letters of the pen (`nameByHand`): by the
 * part `names`, by what the names of the drawing weigh together, and by what the pen can write.
 */

export type Lines = 'exact' | 'freehand'

/**
 * How the lines of a drawing are drawn, by the id of the set as the drawing stores it. The stored id and not the
 * set that is there: a build that leaves the pictures out holds no set and answers the same.
 */
export function linesOf(settings: Pick<DocSettings, 'shapeTheme'>): Lines {
  return FREEHAND_SETS.has(settings.shapeTheme) ? 'freehand' : 'exact'
}

/**
 * What a painter draws by hand: how often a line is drawn, whether the lines that grow with the drawing (of a
 * connector, an arrowhead, the dashes of a zone) are drawn by hand too, and whether the fill of a plain shape
 * gets lines.
 */
export interface FreehandPlan {
  passes: 1 | 2
  every: boolean
  hatch: boolean
}

/**
 * The whole budget: a drawing that weighs this or less has every line drawn twice, a heavier one once. And a
 * drawing that weighs this or less with its fill lines has them: they are the first that a heavy drawing loses.
 */
export const FREEHAND_FULL = 200_000

/**
 * The most that a drawing weighs with every line by hand: in a heavier one the lines that grow with the drawing
 * are exact, and the line round a shape, which has a bound of its own, keeps its one pass. And the most that the
 * shapes of a drawing weigh by themselves with any line by hand: over it the line round a shape is exact too.
 */
export const FREEHAND_MOST = 400_000

/**
 * What one shape weighs, by its kind: about the cubics that its outline takes, more for a kind of two rings. A
 * note, a text and a picture shape are never drawn by hand and weigh nought. A new kind says its weight here.
 */
const WEIGHT_OF_KIND: Readonly<Record<ShapeKind, number>> = {
  box: 8,
  diamond: 8,
  parallelogram: 8,
  hexagon: 12,
  roundedBox: 50,
  ellipse: 50,
  cloud: 50,
  cylinder: 50,
  pipe: 50,
  person: 80,
  actor: 80,
  zone: 50,
  image: 50,
  note: 0,
  text: 0,
  art: 0,
}
/** The same by a kind as a file says it: a kind that the table does not know weighs nought. */
const WEIGHTS: ReadonlyMap<unknown, number> = new Map(Object.entries(WEIGHT_OF_KIND))

/** A connector weighs this whatever its way: one arrowhead and the least of its line. */
const WEIGHT_OF_CONNECTOR = 8

/** And this more where it says an arrow at both ends: the second arrowhead. */
const WEIGHT_OF_SECOND_HEAD = 4

/**
 * And this more for every piece that the pen cuts its way into (src/freehand/run.ts): a long line by hand is
 * many times its exact line, which is two points, so a piece weighs more than its share of a cubic.
 */
const WEIGHT_OF_PIECE = 2

/**
 * And this more for every waypoint: the pen draws every sample of a route, and a waypoint brings the samples of
 * a corner or a bend wherever it lies, also where it adds nothing to the way.
 */
const WEIGHT_OF_WAYPOINT = 16

/** A zone that says a dash weighs this more for every dash round it: a dash is two points and more. */
const WEIGHT_OF_DASH = 8

/**
 * How many pieces the pen cuts the line of a connector into, by the way that the file says: from the middle of
 * its first shape over its waypoints to the middle of its second, each leg along x and along z. None where an
 * end names no shape or a number is not finite: such a connector has no line by hand.
 */
function piecesOf(connector: EdgeItem, shapes: Record<ID, NodeItem>): number {
  const stops: (Vec2 | undefined)[] = [shapes[connector.source?.nodeId]?.position, ...(connector.waypoints ?? []), shapes[connector.target?.nodeId]?.position]
  let way = 0
  for (let at = 1; at < stops.length; at++) way += Math.abs((stops[at]?.x ?? Number.NaN) - (stops[at - 1]?.x ?? Number.NaN)) + Math.abs((stops[at]?.z ?? Number.NaN) - (stops[at - 1]?.z ?? Number.NaN))
  return Number.isFinite(way) ? Math.min(MOST_PIECES, Math.ceil(way / FREEHAND.runPiece)) : 0
}

/** What one connector weighs: the least, and more by a second arrowhead, by the pieces of its way and by its waypoints. */
function weightOf(connector: EdgeItem, shapes: Record<ID, NodeItem>): number {
  const secondHead = connector.style?.arrowStart === 'arrow' && connector.style?.arrowEnd === 'arrow' ? WEIGHT_OF_SECOND_HEAD : 0
  return WEIGHT_OF_CONNECTOR + secondHead + WEIGHT_OF_PIECE * piecesOf(connector, shapes) + WEIGHT_OF_WAYPOINT * (connector.waypoints?.length ?? 0)
}

/**
 * The pieces that the line of every connector may have beyond those that its way by the file gives: a route goes
 * round shapes and is longer than that way. They weigh nothing more: the weight of a connector carries them.
 */
const FREE_PIECES = 16

/**
 * The most pieces that the pen cuts the line of that connector into: those that it weighs by, and the free ones.
 * A painter hands it to the pen (src/freehand/run.ts), so a drawing never has more pieces by hand than it
 * weighs, however long the router makes a line.
 */
export function mostPieces(connector: EdgeItem, shapes: Record<ID, NodeItem>): number {
  return Math.min(MOST_PIECES, FREE_PIECES + piecesOf(connector, shapes))
}

/**
 * How many dashes go round a zone that says a dash, at the most: its two sides twice, by the dash and the gap of
 * the thinnest frame, and never more than one call of the pen makes. None for every other shape.
 */
function dashesOf(shape: NodeItem): number {
  const dash: ShapeDash | undefined = shape.kind === 'zone' ? shape.style?.dash : undefined
  if (dash !== 'dashed' && dash !== 'dotted') return 0
  const { ink, gap } = zoneDashLengths(0, dash)
  const round = 2 * (shape.size?.width + shape.size?.depth)
  return Number.isFinite(round) ? Math.min(DASHES_MOST, Math.max(0, Math.ceil(round / (ink + gap)))) : 0
}

/**
 * The kinds that are filled with lines: a plain solid under a flat top. Not a zone, whose fill is a wash under
 * other shapes; not an image, whose picture lies on its face; not a figure, a pipe, a note, a text or a picture
 * shape, which have no flat face of one fill to draw on.
 */
const FILL_KINDS: ReadonlySet<unknown> = new Set<ShapeKind>(['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'cylinder'])

/** A number of a file that a length can be: finite and above nought. */
function isLength(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

/**
 * What the fill lines of one shape weigh: about the strokes that its fill takes, which is the lines that cross
 * the box of the shape, five widths of its line apart and `FILL.lines` at the most. Nought for a kind that is
 * not filled and for a shape whose size or whose width of line is no length: the pen draws no fill line there.
 */
function fillOf(shape: NodeItem): number {
  if (!FILL_KINDS.has(shape.kind)) return 0
  const { width, depth } = shape.size ?? {}
  const wide = shape.style?.strokeWidth
  if (!isLength(width) || !isLength(depth) || !isLength(wide)) return 0
  return Math.min(FILL.lines, Math.ceil(((width + depth) * FILL.slantSine) / (FILL.gapWidths * wide)))
}

/**
 * What a diagram weighs: all of its lines, its shapes by their kinds alone (without their dashes and without the
 * connectors), and, aside from both, the lines of its fills.
 */
export interface FreehandLoad {
  all: number
  shapes: number
  fills: number
}

/** The loads that were reckoned, by the table of shapes: for which table of connectors, and the sums. */
const reckoned = new WeakMap<object, { edges: object; load: FreehandLoad }>()

/**
 * What a diagram weighs: the sum over its shapes and connectors, hidden or shown, of what the pen adds for each.
 * A shape weighs by its kind, and a zone that says a dash by its dashes too; a connector weighs by the length of
 * its way, by its waypoints and by a second arrowhead; the fill of a plain shape weighs aside, by its size and
 * the width of its line. The sums come from one walk. They are counted on the file, so they are the same at
 * every zoom and in every view, and remembered for the very tables they were asked with, so that asking again
 * while nothing changed walks nothing.
 */
export function freehandLoad(content: { nodes: Record<ID, NodeItem>; edges: Record<ID, EdgeItem> }): FreehandLoad {
  const kept = reckoned.get(content.nodes)
  if (kept?.edges === content.edges) return kept.load
  let shapes = 0
  let growing = 0
  let fills = 0
  for (const connector of Object.values(content.edges)) growing += weightOf(connector, content.nodes)
  for (const shape of Object.values(content.nodes)) {
    shapes += WEIGHTS.get(shape.kind) ?? 0
    growing += WEIGHT_OF_DASH * dashesOf(shape)
    fills += fillOf(shape)
  }
  const load = { all: shapes + growing, shapes, fills }
  reckoned.set(content.nodes, { edges: content.edges, load })
  return load
}

/**
 * The plan of a drawing of that load: none where its lines are exact, and none where its shapes alone weigh more
 * than the most; else two passes up to the whole budget and one over it, and every line by hand up to the most.
 * The first pass is the same curve in both, so nothing moves at the first bound but the second stroke, and at
 * each of the two others nothing but the lines that turn exact. The fills get lines where the drawing weighs the
 * whole budget or less with them: at that bound nothing moves but the fill lines.
 */
export function freehandPlan(settings: Pick<DocSettings, 'shapeTheme'>, load: FreehandLoad): FreehandPlan | null {
  if (linesOf(settings) === 'exact' || !(load.shapes <= FREEHAND_MOST)) return null
  return { passes: load.all <= FREEHAND_FULL ? 2 : 1, every: load.all <= FREEHAND_MOST, hatch: load.all + load.fills <= FREEHAND_FULL }
}

/** What a painter may draw by hand: the border of a plain shape, the solid line of a zone, the dashes of a zone that says a dash, the line of a connector, an arrowhead that lies level, the foot and the uprights of a shape in 3D, the lines of a fill, the names in the letters of the pen. */
export type Part = 'outline' | 'zone' | 'dashes' | 'connector' | 'head' | 'edges' | 'hatch' | 'names'

/**
 * The kinds of plain shape whose border is drawn by hand, as seen from above. A pipe is not one of them: its
 * outline lies on the ground under it, where a line by hand reads as a frame on the floor and not as the pipe.
 */
const FREEHAND_KINDS: ReadonlySet<ShapeKind | undefined> = new Set<ShapeKind>(['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'cylinder', 'person', 'actor', 'image'])

/**
 * The kinds whose foot and upright edges are drawn by hand in 3D: a plain solid under a flat top. A zone is not
 * one of them: its wall is low, and a foot a few units under its line reads as its frame drawn twice. A figure,
 * a picture shape and a pipe stand as they do under any set.
 */
const WIRE_KINDS: ReadonlySet<ShapeKind | undefined> = new Set<ShapeKind>(['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'cylinder'])

const YES = (): boolean => true

/** Each part with whether it is drawn by hand under a plan: one line a part. */
const BY_HAND: Readonly<Record<Part, (kind: ShapeKind | undefined) => boolean>> = {
  outline: (kind) => FREEHAND_KINDS.has(kind),
  zone: YES,
  dashes: YES,
  connector: YES,
  head: YES,
  edges: (kind) => WIRE_KINDS.has(kind),
  hatch: (kind) => FILL_KINDS.has(kind),
  names: (kind) => kind !== 'note',
}

/**
 * The parts that are by hand only where the plan says every line: those that grow with the drawing and have no
 * bound of their own, and the wire of a shape in 3D, which the load does not count (the load is the same in
 * every view): a wire is about its shape's outline again, so with it a drawing holds at the most about twice
 * what its shapes weigh.
 */
const GROWING: ReadonlySet<Part> = new Set<Part>(['dashes', 'connector', 'head', 'edges'])

/** Whether a painter draws that part by hand: never without a plan; for an outline, for the edges in 3D and for the fill lines, by the kind of the shape; for a part that grows with the drawing and for those edges, only under a plan of every line; for the fill lines, only under a plan that says them. */
export function byHand(plan: FreehandPlan | null, part: Part, kind?: ShapeKind): boolean {
  return plan !== null && BY_HAND[part](kind) && (plan.every || !GROWING.has(part)) && (plan.hatch || part !== 'hatch')
}

/**
 * Whether the line round a shape is drawn by hand: for a zone its solid line, or its dashes where it draws them
 * as its `frame`, and never its corner brackets, which are exact; the border for every other kind.
 */
export function lineByHand(plan: FreehandPlan | null, kind: ShapeKind, frame?: ZoneFrame): boolean {
  if (kind !== 'zone') return byHand(plan, 'outline', kind)
  return frame !== BRACKETS && byHand(plan, frame ? 'dashes' : 'zone')
}

/**
 * Whether a shape gets its fill lines, for the stage and for an exported drawing alike: under a plan that says
 * them, for a kind that is filled, where the shape wears a line by hand of some width and that line is told from
 * the fill. `line` is the colour that the line of the shape is drawn in, `fill` the solid fill under the lines:
 * a line that stands under what a wash needs against its ground would only cloud the fill, which then stands alone.
 */
export function fillByHand(plan: FreehandPlan | null, kind: ShapeKind, strokeWidth: number, line: Color, fill: Color): boolean {
  return byHand(plan, 'hatch', kind) && lineByHand(plan, kind) && isLength(strokeWidth) && contrast(line, fill) >= READS.wash
}

/** The most that the names of a drawing weigh by the pen: over it every name of the drawing keeps the usual letters. */
export const FREEHAND_NAMES = 100_000

/** The least size that a text is drawn at by the pen, in units of the drawing: a smaller text keeps the usual letters. */
export const FREEHAND_NAME_SIZE = 12

/** The most lines that a name has by the pen: a name of more keeps the usual letters. */
export const FREEHAND_NAME_LINES = 40

const LINE_FEED = 10

/**
 * Whether the words of a text are too long for the pen: more signs than the pen lays in one name, counted with
 * their spaces and line feeds, or more lines than a name has by the pen. It reads no sign past the most. Who
 * lays the words asks it before they are split, and counts the lines again once a room has broken them.
 */
export function nameLong(words: string): boolean {
  if (words.length > PEN_LETTERS.signs) return true
  let lines = 1
  for (let at = 0; at < words.length; at++) if (words.charCodeAt(at) === LINE_FEED && ++lines > FREEHAND_NAME_LINES) return true
  return false
}

/** The lines of the words of a text that is not too long: a line feed ends a line. */
function nameLines(words: string): string[] {
  return words.split('\n')
}

/**
 * What one label weighs by the pen: the cubics of every sign of it that the pen writes, a letter and the accent after
 * it as one, in one walk that splits nothing. The words are drawn without the white space round them and without signs that are not seen, and
 * none of those is a sign of the pen: so the weight is never under what the pen lays for the words as they are
 * drawn. Nought for a label that is no text and for one of more such signs than the pen lays in one name, which
 * stays in the usual letters; it reads no sign past the one that is too many. `beside`: the words that lie beside a
 * bar of a Sankey, which are the first line of its label, cut where it is long: as many signs as the pen lays weigh.
 */
function nameWeight(label: unknown, beside = false): number {
  if (typeof label !== 'string') return 0
  let cubics = 0
  let inked = 0
  for (let at = 0; at < label.length; at++) {
    const pair = penPair(label.charCodeAt(at), label.charCodeAt(at + 1))
    const steps = penSteps(pair || label.charCodeAt(at))
    if (pair) at++
    if (beside && inked > 0 && label.charCodeAt(at) === LINE_FEED) break
    if (steps === 0) continue
    if (++inked > PEN_LETTERS.signs) return beside ? cubics : 0
    cubics += steps
  }
  return cubics
}

/** The tables of a diagram that hold its names. */
type NamesHeld = Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>

/** The weights of names that were reckoned, by the table of shapes: for which tables of connectors and of Sankeys, and the sum. */
const namesReckoned = new WeakMap<object, { edges: object; records: object | undefined; names: number }>()

/**
 * What the names of a diagram weigh by the pen: the sum over the labels of its shapes and connectors, hidden or
 * shown, of the cubics of the signs that the pen writes. A note and a shape that is drawn with a line of a link or of an
 * id under its name are never written by the pen and weigh nought: so a drawing weighs the same as the file keeps it and
 * with its names as they are drawn. A bar of a Sankey draws no name: it weighs the words that lie beside it, its name and
 * its amount. It stands aside from the load of the lines: no plan reads it. Counted on the file in one walk, so it is the same
 * at every zoom and in every view, and remembered for the very tables it was asked with.
 */
export function freehandNames(content: NamesHeld): number {
  const { nodes, edges, sankeys: records } = content
  const kept = namesReckoned.get(nodes)
  if (kept?.edges === edges && kept.records === records) return kept.names
  const read = readSankeys(content)
  let names = 0
  for (const [id, shape] of Object.entries(nodes)) {
    if (read.sankeyOfBar(id)) names += nameWeight(shape.label, true)
    else if (shape.kind !== 'note' && !hasLineUnderName(shape)) names += nameWeight(shape.label)
  }
  for (const { id, unit } of sankeysOf(content)) for (const { amount } of barAmounts(content, id, read).values()) names += nameWeight(amountSaid(amount, unit))
  for (const connector of Object.values(edges)) names += nameWeight(connector.label)
  namesReckoned.set(nodes, { edges, records, names })
  return names
}

/** What a painter or a writer knows of one text that it is about to draw. */
export interface NameText {
  /** Its words as they are drawn; a line feed ends a line. */
  words: string
  /** The font that its style says; none for the usual font. */
  font?: ShapeFont
  /** The kind of its shape; none for the label of a connector. */
  kind?: ShapeKind
  /** Whether a line of a link or of an id is drawn under the name of its shape, or in its place (`hasLineUnderName`). */
  line?: boolean
  /** Whether its words wear more than one ink. */
  inks: boolean
  /** The size that it is drawn at, by the file: its size times its fit, whatever the zoom. */
  size: number
}

/**
 * Why a text keeps the usual letters: its part is not by hand, the drawing has no plan, the names of the drawing
 * weigh too much, its style says the monospace font, it is a note, a line of a link or of
 * an id stands under it, its words wear several inks, they are too
 * long (more signs than the pen lays in one name, counted with their spaces and line feeds, or more lines than
 * a name has by the pen), they hold a sign that the pen does not write, or it is drawn too small.
 */
export type UsualLetters = 'part' | 'plan' | 'weight' | 'mono' | 'note' | 'line' | 'inks' | 'long' | 'signs' | 'small'

/**
 * The first reason, in that rank, for which a text keeps the usual letters; null where the pen writes it.
 * `part` is whether names are a part by hand, `names` what the names of the drawing weigh (`freehandNames`). The words
 * are read with each letter and the accent after it as one sign.
 */
export function usualLetters(part: boolean, plan: FreehandPlan | null, names: number, text: NameText): UsualLetters | null {
  if (!part) return 'part'
  if (plan === null) return 'plan'
  if (!(names <= FREEHAND_NAMES)) return 'weight'
  if (text.font === 'mono') return 'mono'
  if (text.kind === 'note') return 'note'
  if (text.line) return 'line'
  if (text.inks) return 'inks'
  const words = penJoined(text.words)
  if (nameLong(words)) return 'long'
  if (penInked(nameLines(words)) === null) return 'signs'
  if (!(text.size >= FREEHAND_NAME_SIZE)) return 'small'
  return null
}

/**
 * Whether names are a part that is drawn by hand for a kind of shape, under any plan. A painter asks this first:
 * where they are not, it reads nothing of the drawing for a name.
 */
export function namesByHand(kind?: ShapeKind): boolean {
  return BY_HAND.names(kind)
}

/** Whether the words of a text are written by the pen, whole; else they keep the usual letters, whole. */
export function nameByHand(plan: FreehandPlan | null, names: number, text: NameText): boolean {
  return usualLetters(byHand(plan, 'names', text.kind), plan, names, text) === null
}

/** The set to choose for lines by hand: the first shipped set that says so, in the order of the choosers; null while none does. */
export function freehandSet(): string | null {
  return SHIPPED_SETS.find((set) => FREEHAND_SETS.has(set.id))?.id ?? null
}
