import { convexHull } from '../../art/flatten'
import { distanceToPolygon } from '../../geometry/distanceToPolygon'
import type { AmountLies } from './amountUnderName'
import { NAME_ON_BODY, shareInside } from '../../geometry/onOtherBody'
import { zoneTab } from '../../geometry/zoneTab'
import type { TabbedZone } from '../../geometry/zoneTab'
import { cornerArcAt, roundForTitle, zoneTitle } from '../../geometry/zoneTitle'
import type { BrandType } from '../../look/brandType'
import { MONO_ADVANCE } from '../../look/mono'
import { resolveNodeFactory } from '../../model/factory'
import { leastAndMost } from '../../model/geometry'
import type { ArchDocument, ID, NodeItem, ShapeFont, Vec2 } from '../../model/types'
import type { Box } from '../factory/plateLayout'
import type { FontVariant } from '../nodes/fontMetrics'
import { needsSystemFont } from '../nodes/labelText'
import { advance } from '../nodes/textFit'

/**
 * The rule of a shape's readable name: which names are too
 * small to read, which of them show at the least size of read words, in what order, and where each stands.
 *
 * Everything here is arithmetic on boxes in pixels of the stage, y down, as `Box` of `plateLayout.ts`: no
 * three.js and no DOM. `ShapeNames.tsx` measures the stage with the camera of a drawing and asks this.
 */

/* ------------------------------------------------------------------ the size */

/** The least size of read words in this product, in pixels of the stage: the line under a shape, a callout, the editor. */
export const NAME_FLOOR = 11
/** Which height the floor is of: the letters as they would face the screen, or the height across the line as it is seen. */
export type NameMeasure = 'facing' | 'seen'
/** The floor is of the height a person SEES: a lying name seen at an angle is squashed. */
export const NAME_MEASURE: NameMeasure = 'seen'
/** While the camera moves a name turns small only this far under its floor, and back this far over it. */
export const NAME_EDGE = 0.25
/** While the camera moves a name that a shape hid is hidden for as long as so much of its letters is: no flutter at the edge of the shape. */
export const NAME_STILL_HIDDEN = 0.1
/** A hundredth of a pixel is no difference: at 100% a name is exactly its floor, and is not small. */
const SAME = 0.01
/** The height of a line of a name, in its font's size (`LINE_HEIGHT` of textFit.ts). */
export const NAME_LINE = 1.2
/** The soft rim round a readable name's words, in pixels of the stage. */
export const NAME_RIM = 3
/** What a pixel of a shape's own connector under its name counts for, where one of another's counts for 1. */
const OWN_LINE = 0.01
/**
 * How much of that rim is the name's own box: what stands this near its words would strike through them. The
 * rest of the rim is soft and may lie on a neighbour's rim: two names 2 px apart have their words 4 px apart.
 */
export const NAME_PAD = 1

/** The selected or the lit shapes are in hand while there are this many of them at the most. */
export const NAMES_IN_HAND = 6
/** A shape with this many connectors or more is busy. */
export const NAMES_BUSY = 5
/**
 * Readable names on the stage at once, at the most, however many shapes the drawing has. Under it room decides
 * who shows: with a bound of 60 a drawing of a hundred shapes named its first sixty and left the rest bare until
 * a person zoomed in on them.
 */
export const NAMES_MOST = 240
/** A readable name stands this far clear of its shape's box. */
export const NAME_CLEAR = 3
/** The air a name keeps from what stands before it. */
export const NAME_AIR = 2
/** A zone's title stands this far in from the west or the east edge of its zone. */
const TITLE_IN = 4
/** The air a name needs to come while the camera moves. */
export const NAME_AIR_MOVING = 6
/** While the camera moves without rest the names are laid out afresh this often, in seconds. */
export const NAME_REFRESH = 0.6
/** The share of another shape's picture that names may cover: one name, and all names together. */
export const NAME_COVER = 1 / 3
/** A name that a shape hides stands with no more than this share of itself on the picture of another shape while such a place is free. */
export const NAME_EDGE_ON = 0.1
/** A name with less of itself than this on the body of another shape does not touch it: that is a corner of its rim, and no letter. */
export const NAME_TOUCHES = 0.02
/**
 * In the 3D view the title of a zone keeps so far, in pixels, from the body of a shape that does not stand in its
 * zone: nearer it is read as the name of that shape, whose own name stands no further from it.
 */
export const TITLE_OFF = NAME_CLEAR * 2
/**
 * Out of its corner the title of a zone keeps so far, in pixels, from the name of a shape that does not stand in its
 * zone: beside it about the height of a letter, for two names on one line with a word's space between them read as
 * one; over and under it a pixel more than a name keeps from its own shape.
 */
export const TITLE_OFF_NAMES = { across: NAME_FLOOR, down: NAME_CLEAR + 1 }
/** How much of a name's width the breakpoint's sign of its own shape may cover where the name stands beside that sign: its beginning, and no more than this. */
export const NAME_SIGN_COVERS = 1 / 3
/** So near to a shape that is without its own name the title of a zone is read as that name, in pixels. */
export const TITLE_AS_NAME = TITLE_OFF * 2
/** So much of the title of a zone may lie over the sheet of another layer where no place is free of them all: its edge, and no more. */
export const TITLE_ON_SHEET = 1 / 4
/** The line of a shape hangs this far under a readable name that stands under the shape (`BADGE_UNDER`). */
export const NAME_STACK = 6
/** Its place among the see-through things of the scene: over shapes, sheets and connectors, under the work (50). */
export const NAME_ORDER = 45

/**
 * A name's own place among the names, from its shape's place in the document: where the soft rims of two
 * neighbours meet, the later shape's name is drawn over the other's. Every plate is drawn from one point, so
 * with one order for all of them the plate that was made last would lie on top, and a stage that has made its
 * plates anew (the other interface, another diagram) would show other pixels there than a page that opens so.
 * It stays under the next whole order.
 */
export function nameDrawOrder(index: number): number {
  return NAME_ORDER + Math.max(0, Math.min(index, 99999)) / 1e6
}

export interface Pt {
  x: number
  y: number
}

/** The floor of a name drawn at this size in the drawing's units: 11 px, or the size it is drawn at when that is smaller. */
export function nameFloor(drawnAt: number): number {
  return Math.min(NAME_FLOOR, drawnAt)
}

/** Pixels a unit of the drawing under a parallel camera: its zoom, times the scale of the stage's content. */
export function flatPixels(zoom: number, scale = 1): number {
  return zoom * scale
}

/** Pixels a unit at a place `depth` units in front of a lens: the stage's height over twice the depth times the tangent of half its angle. */
export function lensPixels(stageHeight: number, depth: number, fovDegrees: number, scale = 1): number {
  return (stageHeight / (2 * Math.max(depth, 1e-3) * Math.tan((fovDegrees * Math.PI) / 360))) * scale
}

/**
 * How tall one unit across a line of text is seen, from where one unit along the line and one unit up from it
 * land on screen: the distance between the baseline and the line above it, which a text that lies flat and is
 * seen at an angle shows squashed and slanted (as a layer's tab measures itself).
 */
export function seenAcross(along: Pt, up: Pt): number {
  const length = Math.hypot(along.x, along.y)
  if (length < 1e-9) return 0
  return Math.abs(along.x * up.y - along.y * up.x) / length
}

/** What a unit of the drawing is on screen at a name's place: facing the screen, and across the name's line as it lies. */
export interface NameScale {
  facing: number
  seen: number
}

/** A name's own size on screen: the size it is drawn at in units times the pixels a unit at its place. */
export function ownSize(drawnAt: number, scale: NameScale, measure: NameMeasure = NAME_MEASURE): number {
  return drawnAt * (measure === 'seen' ? scale.seen : scale.facing)
}

/**
 * True for a name under its floor. At rest the plain test. While the camera moves a name turns small only
 * under the floor less a quarter of a pixel, and one that is small turns back only from the floor and a quarter.
 */
export function isSmall(own: number, drawnAt: number, moving?: { was: boolean }): boolean {
  const floor = nameFloor(drawnAt)
  if (moving) return own < (moving.was ? floor + NAME_EDGE : floor - NAME_EDGE)
  return own < floor - SAME
}

/** The size a readable name's words are painted at: its floor. */
export function readableSize(drawnAt: number): number {
  return nameFloor(drawnAt)
}

/** No name that a shape hides is written larger than this, in pixels, however near the view is. */
export const NAME_BEHIND_MOST = 16

/** The size a name that a shape hides is written at: as large as it is seen where it lies, so that it stands among its neighbours as one of them, within bounds. */
export function sizeBehind(own: number, drawnAt: number): number {
  return Math.max(readableSize(drawnAt), Math.min(NAME_BEHIND_MOST, Math.round(own)))
}

/* ------------------------------------------------------------- measuring words */

/** The width of a line of words in the label font at `fontSize`, from the font's own table of advances, or in the font of a brand by what the drawing keeps of it. */
export function lineWidth(text: string, fontSize: number, variant: FontVariant, type?: BrandType): number {
  let width = 0
  for (const char of text) width += advance(char, variant, type) * fontSize
  return width
}

/** The width of a line of words in the monospace font at `fontSize`: every letter is the font's one advance wide, in its regular and in its bold cut. */
export function monoLineWidth(text: string, fontSize: number): number {
  let letters = 0
  for (const _ of text) letters++
  return letters * MONO_ADVANCE * fontSize
}

/** What measures a line of a name where the document breaks it: the one advance in the monospace font, else the widths of the brand's font or the label font's table. */
export function breakMeasure(mono: boolean, fontSize: number, variant: FontVariant, type?: BrandType): (text: string) => number {
  return mono ? (text) => monoLineWidth(text, fontSize) : (text) => lineWidth(text, fontSize, variant, type)
}

/**
 * True where a readable name is painted in the monospace font: its shape says the font, the page has the face
 * of the font, and the font draws every letter of the name and of the line under it. A plate is painted in one
 * font: a letter that the font lacks keeps the whole name in the usual one, as the shape's own name stays.
 */
export function nameInMono(font: ShapeFont | undefined, pageHasFace: boolean, name: string, under: string | null): boolean {
  return font === 'mono' && pageHasFace && !needsSystemFont(name, font) && (under === null || !needsSystemFont(under, font))
}

/** The block a readable name takes on the stage: its lines at `size` px and 1 px of its rim all round, on whole pixels. */
export function nameBlock(widths: readonly number[], size: number): { width: number; height: number } {
  const widest = widths.reduce((most, width) => Math.max(most, width), 0)
  return { width: Math.ceil(widest + NAME_PAD * 2), height: Math.ceil(Math.max(1, widths.length) * size * NAME_LINE + NAME_PAD * 2) }
}

/** Where a name lies on the face of a shape: the corners of its block round the middle of the shape, no further than the face has room, from the north-west on round. */
export function cornersOnFace({ x, z }: { x: number; z: number }, block: { width: number; height: number }, room: { maxWidth: number; maxHeight: number }): [Vec2, Vec2, Vec2, Vec2] {
  const [wide, deep] = [Math.min(block.width, room.maxWidth) / 2, Math.min(block.height, room.maxHeight) / 2]
  return [{ x: x - wide, z: z - deep }, { x: x + wide, z: z - deep }, { x: x + wide, z: z + deep }, { x: x - wide, z: z + deep }]
}

/**
 * A name's words on two lines and the block they take, for where it finds no place on one line
 * (`NameAsk.onTwoLines`): a name the document draws on one line of several words, broken at the space nearest
 * its middle (of two that are as near, the earlier). Null for a name of one word, for a name that is on several
 * lines already (a break that a person typed is kept) and for a zone's title, which has places of its own.
 */
export function wordsOnTwoLines(lines: readonly string[], lies: NameAsk['lies'], size: number, widthOf: (line: string) => number): { lines: [string, string]; width: number; height: number } | null {
  if (lies === 'corner' || lines.length !== 1) return null
  const [line] = lines
  const middle = (line.length - 1) / 2
  let at = -1
  for (let space = line.indexOf(' '); space >= 0; space = line.indexOf(' ', space + 1)) {
    if (at < 0 || Math.abs(space - middle) < Math.abs(at - middle)) at = space
  }
  if (at < 0) return null
  const broken: [string, string] = [line.slice(0, at).trimEnd(), line.slice(at + 1).trimStart()]
  return broken.includes('') ? null : { lines: broken, ...nameBlock(broken.map(widthOf), size) }
}

/* ------------------------------------------------------------------ the order */

/** What the order is read from, for one shape. */
export interface NameRank {
  id: ID
  /** The shape is pointed at. */
  pointed: boolean
  selected: boolean
  /** Lit while others are stepped back: the step in hand, the path of the work that is followed, a lens's group, a spotlight. */
  lit: boolean
  /** A shape the step in hand touches (`stepShapes` of the runtime), lit or not. */
  step?: boolean
  /** The sign of what work waits for that it carries; null for none. */
  sign: { holds: boolean; count: number } | null
  /** A tie of what work waits for that is shown runs through it: it is one of the tie's two ends. */
  tied?: boolean
  /** Where work comes in or goes out. */
  ends: boolean
  zone: boolean
  /** How many connectors it has in the open diagram. */
  degree: number
  /** Its footprint in the drawing's units: width times depth. */
  area: number
  /** Its place in the document. */
  index: number
}

/** What the order reads of the diagram itself: how many connectors each shape has, shown or not, and where its scenarios start work. */
export interface RankedBy {
  degree: ReadonlyMap<ID, number>
  starts: ReadonlySet<ID>
}

export function rankedBy(doc: ArchDocument): RankedBy {
  const degree = new Map<ID, number>()
  for (const edge of Object.values(doc.edges)) {
    degree.set(edge.source.nodeId, (degree.get(edge.source.nodeId) ?? 0) + 1)
    if (edge.target.nodeId !== edge.source.nodeId) degree.set(edge.target.nodeId, (degree.get(edge.target.nodeId) ?? 0) + 1)
  }
  const open = doc.openDiagramId ?? null
  const starts = new Set<ID>()
  for (const scenario of doc.factory?.scenarios ?? []) {
    for (const start of scenario.starts ?? []) if ((start.at.diagram ?? null) === open) starts.add(start.at.node)
  }
  return { degree, starts }
}

/** Where work comes in or goes out: a scenario starts work there, the model reads it as a source, or it is stored as a way out. */
export function endsWork(doc: ArchDocument, node: NodeItem, starts: ReadonlySet<ID>): boolean {
  if (starts.has(node.id) || node.sim?.role === 'sink') return true
  try {
    return resolveNodeFactory(doc, node).role === 'source'
  } catch {
    return false
  }
}

/** The place in the order of each shape of a diagram that nobody has in hand and no run is on. */
export function rankAtRest(doc: ArchDocument): (node: NodeItem) => NameRank {
  const { degree, starts } = rankedBy(doc)
  const index = new Map(Object.keys(doc.nodes).map((id, at) => [id, at]))
  return (node) => {
    const { id, kind, size } = node
    return { id, pointed: false, selected: false, lit: false, sign: null, ends: endsWork(doc, node, starts), zone: kind === 'zone', degree: degree.get(id) ?? 0, area: size.width * size.depth, index: index.get(id) ?? 0 }
  }
}

/**
 * The shapes in the order their names come in: the first wins. `beats`: the one shape whose sign beats.
 *
 * The names in hand first, among themselves the shape pointed at, the selected, the step's, the lit. Then, in
 * hand or not, every shape that wears a sign of what work waits for and every shape a shown tie runs through:
 * the one that beats, those that hold work up, those that wait, each by its count,
 * then the other ends of the ties. Then the rest: the selected and the lit past six, where work comes in or
 * goes out, the busy shapes, the zones, and so on.
 */
export function nameOrder<T extends NameRank>(shapes: readonly T[], beats: ID | null = null): T[] {
  const hand = namesInHand(shapes, beats)
  const first = (a: boolean, b: boolean): number => Number(b) - Number(a)
  const signRank = (shape: NameRank): number => (shape.sign === null ? (shape.tied ? 3 : 4) : shape.id === beats ? 0 : shape.sign.holds ? 1 : 2)
  const group = (shape: NameRank): number => (!shape.zone && shape.degree >= NAMES_BUSY ? 0 : shape.zone ? 1 : 2)
  const held = (a: NameRank, b: NameRank): number => first(a.pointed, b.pointed) || first(a.selected, b.selected) || first(a.step === true, b.step === true) || first(a.lit, b.lit)
  return [...shapes].sort(
    (a, b) =>
      first(hand.has(a.id), hand.has(b.id)) ||
      (hand.has(a.id) ? held(a, b) : 0) ||
      signRank(a) - signRank(b) ||
      (a.sign && b.sign ? b.sign.count - a.sign.count : 0) ||
      held(a, b) ||
      first(a.ends, b.ends) ||
      group(a) - group(b) ||
      (a.zone && b.zone ? b.area - a.area : 0) ||
      b.degree - a.degree ||
      b.area - a.area ||
      a.index - b.index,
  )
}

/**
 * The shapes whose name is in hand, and always shows: the one pointed at; the selected while six or fewer are;
 * the shapes of the step in hand; the lit while six or fewer are; the one whose sign beats; and the shapes that
 * wear a sign of what work waits for or that a shown tie runs through, while six or fewer do (where
 * the shape that waits has no name, a person takes its neighbour's). Past six, the selected, the
 * lit or the signed are not in hand: they go first in the order and keep the ordinary rule, so that twenty
 * signs do not cover the stage in names.
 */
export function namesInHand(shapes: readonly NameRank[], beats: ID | null = null): Set<ID> {
  const hand = new Set<ID>()
  const selected = shapes.filter((shape) => shape.selected)
  const lit = shapes.filter((shape) => shape.lit)
  for (const shape of shapes) if (shape.pointed || shape.step) hand.add(shape.id)
  if (selected.length <= NAMES_IN_HAND) for (const shape of selected) hand.add(shape.id)
  if (lit.length <= NAMES_IN_HAND) for (const shape of lit) hand.add(shape.id)
  const waits = shapes.filter((shape) => shape.sign !== null || shape.tied === true)
  if (waits.length <= NAMES_IN_HAND) for (const shape of waits) hand.add(shape.id)
  if (beats !== null && shapes.some((shape) => shape.id === beats)) hand.add(beats)
  return hand
}

/* ----------------------------------------------------------------- the places */

/**
 * Where a readable name stands by its shape. 'by-sign': beside the breakpoint's sign of its own shape, on the row
 * of the place over the shape (`besideSign`). The last four are a zone's title's.
 */
export type NamePlace = 'face' | 'under' | 'over' | 'right' | 'left' | 'by-sign' | 'corner' | 'above' | 'north-east' | 'south-west'

/** A place with how far beyond it a name stands there, in pixels: 0 at the place itself (`NAME_FAR` for the rest). */
export interface NameSpot {
  place: NamePlace
  out: number
}

/** A place that is free for a name: its box there, where the line of its shape hangs under it, and how far out it is. */
interface FreePlace {
  place: NamePlace
  box: Box
  hung: Box | null
  out?: number
}

/** One name that is small, as the layout is asked for it. */
export interface NameAsk {
  id: ID
  /** Its block on the stage at the floor's size, rim included. */
  width: number
  height: number
  /** Where today's name lies: under its shape, on its face, or in a zone's corner. */
  lies: 'under' | 'face' | 'corner'
  /** Its shape's box as the shape is seen: the footprint raised to its standing height. */
  shape: Box
  /** A zone's corners as they are seen: north-west, north-east, south-east, south-west. */
  corners?: readonly Pt[]
  /** How far east of its north-west corner the picture before a zone's title ends as it is seen, where the stage draws one: the title in that corner begins past it. */
  picture?: number
  /**
   * The share of the north edge of a zone that the arc of a round corner takes at the row of its title: the
   * title in its own corner begins past the arc, and in its north-east corner it ends before the arc there.
   */
  arc?: number
  /**
   * For the title of a zone that draws its tab under it: how far east and south of the north-west corner of the
   * zone as it is seen the title begins in that corner (`titleOnTabAt`), where that is further in than the title
   * of every zone begins.
   */
  onTab?: Pt
  /**
   * For the title of a zone that opens a diagram, which wears a mark in its north-east corner: the mark's `box`
   * as it is drawn and seen, which the title keeps the names' air from, and the block of its lines as the
   * document breaks them (`drawn`). In its corner the title is asked by `width` and `height`, which may be of
   * its lines broken again before the mark; at its other places it has the document's lines.
   */
  mark?: { box: Box; drawn: { width: number; height: number } }
  /** Where today's name has its top, for a name that lies under its shape. */
  top?: number
  /**
   * Its shape wears the ring of a shape that is lit while someone presents: beside the shape the name begins no
   * nearer than this, in pixels (`litNameClear` of scene/nodes/ring.ts, by as much as the shape is lit).
   */
  clear?: number
  /** Today's name stands up over its shape (the low view; names that face the camera). */
  upright?: boolean
  /**
   * The name says less than its shape's label (`readableName` of firstLine.ts), so the label stays drawn and the
   * name never stands where the label is (`labelPlace`). Not said of a zone, whose title is whole.
   */
  labelStays?: boolean
  /**
   * The body of a shape stands before its letters where it lies (`nameBehind` of geometry/behindBodies.ts). It
   * stands over its shape first and under it last, where it would lie on the shape that hides it; it takes a place on
   * no other shape while one is free, and keeps clear of the names that stay as they are drawn (`NameStage.asDrawn`).
   */
  behind?: boolean
  /** Its shape carries a sign of what work waits for: the south corner is the sign's. */
  sign?: boolean
  /** Its shape wears a line: the size of that line's plate. */
  line?: { width: number; height: number } | null
  /** Its name is in hand. */
  hand?: boolean
  /** The place it has on the stage, which it keeps while that is free. */
  was?: NamePlace | null
  /** How far beyond that place it stands there (`NamePut.out`): beside its sign, how far short of the whole slide. */
  wasOut?: number
  /**
   * It lost its place less than 0.6 s ago, while the camera moved: it does not come again at the next fresh
   * layout of that move, so that no name is gone for one drawing of a clip and there again in the next.
   */
  left?: boolean
  /**
   * The place it had at the last rest with nothing in hand: a name that a name in hand, or a line that came up
   * with a selection, pushed aside goes back there as soon as that place is free again, so that pointing across
   * a drawing leaves its names where they were. It counts only where the layout is told that the camera stands
   * as it stood at that rest (`goHome`): after a camera move it is the place of another view.
   */
  home?: NamePlace | null
  /** Which of the places round its zone a title had then (`NamePut.out`): it goes back to that very one. */
  homeOut?: number
  /**
   * For a bar of a Sankey in which a bar stands by hand: the place its name has in the drawing as laid
   * (`sidesAsLaid`). A name that comes tries it before the places of the order, so it does not take the room
   * that a moved neighbour left; the place it stands at and its `home` still come first.
   */
  asLaid?: NamePlace
  /**
   * The places it does not try again until the stage changes: those it has left by its own doing and those a
   * line as drawn took it from (`nameBars.ts` keeps them for each name and says what gives them back).
   */
  barred?: readonly NameSpot[]
  /**
   * Its block with its words on two lines, for a name the document draws on one line of several words
   * (`wordsOnTwoLines`). An ordinary name that finds none of its places free on one line tries them once more
   * with this block, after every other name has had its turn on one line, before it gives way: it takes only
   * room that no name on one line took. On two lines the names take the same turns as on one: first back to
   * `home`, the place it had so at the last rest with nothing in hand (`goHome`); then `stands`, the place it
   * has so, which it also keeps while the camera moves; then by the order. A name with such a place keeps it
   * while it is free, as every name keeps the place it has: it is asked on one line again only once that
   * place is lost, as a name that comes, and wherever the names are laid from the order alone.
   *
   * It is a name's second block, whatever its lines: a name that says what its shape links to is asked by its
   * own lines with the link's under them, and here by its own lines alone (`nameBlocks` of `nameLink.ts`).
   */
  onTwoLines?: { width: number; height: number; stands?: NamePlace | null; home?: NamePlace | null }
}

/**
 * The boxes of the place beside a breakpoint's sign ('by-sign'), the longest slide first, each with how far short
 * of the whole slide it is: the box of the place over the shape (`over`) slid east along the shape's top edge,
 * the sign's `room` at its beginning. First the whole slide: its left edge at the least whole pixel that is clear
 * of the room by the names' air: the sign and then the whole name, as a bullet and its word.
 * Then a pixel shorter at a time, the sign over the name's first pixels (the longest
 * slide that is free): for as long as the sign covers the name's BEGINNING alone, less of
 * it than at the place over the shape, and no more than a third of its width (`NAME_SIGN_COVERS`).
 */
export function besideSign(over: Box, room: Box): Array<{ box: Box; out: number }> {
  const whole = Math.ceil(rightOf(room) + NAME_AIR)
  const atOver = Math.min(rightOf(over), rightOf(room)) - Math.max(over.x, room.x)
  const slides: Array<{ box: Box; out: number }> = []
  for (let x = whole; x > over.x && x >= room.x; x--) {
    const covered = rightOf(room) - x
    if (covered > 0 && (covered >= atOver || covered > over.width * NAME_SIGN_COVERS)) break
    slides.push({ box: { ...over, x }, out: whole - x })
  }
  return slides
}

/**
 * The share of the north edge of a zone `wide` units wide that the arc of a corner of `radius` takes at the row
 * where a readable title begins, on a stage where one unit covers `pixelsPerUnit`: at most half of the edge,
 * and nothing for a zone that draws no round corner.
 */
export function arcShare(radius: number | undefined, wide: number, pixelsPerUnit: number): number {
  const share = cornerArcAt(roundForTitle(radius), NAME_CLEAR / pixelsPerUnit) / wide
  return share > 0 ? Math.min(0.5, share) : 0
}

/**
 * The north-west and the north-east corner of a zone as its title is laid by them: each moved in along the
 * north edge as it is seen, by the share of that edge that the arc of a round corner takes (`NameAsk.arc`).
 */
export function titleCorners(corners: readonly Pt[], arc = 0): [Pt, Pt] {
  const [northWest, northEast] = corners
  const [x, y] = [(northEast.x - northWest.x) * arc, (northEast.y - northWest.y) * arc]
  return [
    { x: northWest.x + x, y: northWest.y + y },
    { x: northEast.x - x, y: northEast.y - y },
  ]
}

/**
 * Where the title of a zone begins in its own corner, across the screen: `TITLE_IN` east of the corner as it is
 * seen, past a picture that stands before it, and no further west than `TITLE_IN` east of `round`: that corner
 * moved in past the arc of a round corner (`titleCorners`). On a tab no further west than `onTab` has it
 * (`NameAsk.onTab`).
 */
export function titleBeginsAt(northWest: Pt, picture = 0, round: Pt = northWest, onTab?: Pt): number {
  return Math.max(northWest.x + TITLE_IN + picture, round.x + TITLE_IN, northWest.x + (onTab?.x ?? Number.NEGATIVE_INFINITY))
}

/**
 * The box of the title of a zone in its own corner, on whole pixels: it begins where `titleBeginsAt` has it,
 * the names' clearance under the north edge of the zone as that is seen, and on a tab no higher than `onTab`
 * has it.
 */
export function titleInCorner(ask: Pick<NameAsk, 'width' | 'height' | 'picture' | 'arc' | 'onTab'>, corners: readonly Pt[]): Box {
  const [northWest] = corners
  const [west] = titleCorners(corners, ask.arc)
  const top = Math.max(west.y + NAME_CLEAR, northWest.y + (ask.onTab?.y ?? Number.NEGATIVE_INFINITY))
  return { x: Math.round(titleBeginsAt(northWest, ask.picture, west, ask.onTab)), y: Math.round(top), width: ask.width, height: ask.height }
}

/** Where the title of a zone ends at the latest in its own row, across the screen: `TITLE_IN` west of the north-east corner as it is seen. */
export function titleEndsAt(northEast: Pt): number {
  return northEast.x - TITLE_IN
}

/** The place of a name at which a shape's own label is drawn: over a shape it stands up over, else on the face or under the shape, where it lies. */
function labelPlace(ask: Pick<NameAsk, 'lies' | 'upright'>): NamePlace {
  return ask.upright ? 'over' : ask.lies === 'face' ? 'face' : 'under'
}

/**
 * The places a name tries, in their order, each 3 px clear of its shape's box, or as far as the ring round a lit
 * shape reaches (`NameAsk.clear`). `stack`: a shape that wears a line may have its name under it, the line hung
 * under the name; without it such a name never stands under.
 *
 * `room`: the room of the breakpoint's sign of the name's OWN shape, where it wears one. Where the place over
 * the shape is not clear of that room the name has ONE place more, the last: 'by-sign', beside the sign: the
 * box it stands at there (`was`, `wasOut`), else the whole slide (`besideSign`; the layout tries the shorter
 * ones). Never a zone's title's. `stands`: a name that stands there finds its box though the place over its
 * shape has come clear of the room: for `keep`, so that it is kept for the length of a move of the view. With
 * no room the answer is the list of before.
 */
export function namePlaces(ask: NameAsk, stack = false, room: Box | null = null, stands = false): Array<{ place: NamePlace; box: Box }> {
  const { width, height, shape } = ask
  const at = (x: number, y: number, block: { width: number; height: number } = ask): Box => ({ x: Math.round(x), y: Math.round(y), width: block.width, height: block.height })
  if (ask.lies === 'corner' && ask.corners && ask.corners.length === 4) {
    const [northWest, , , southWest] = ask.corners
    const [, east] = titleCorners(ask.corners, ask.arc)
    const away = ask.mark?.drawn ?? ask
    const corner = { place: 'corner' as const, box: titleInCorner(ask, ask.corners) }
    const above = { place: 'above' as const, box: at(northWest.x - away.width / 2, northWest.y - NAME_CLEAR - away.height, away) }
    const south = { place: 'south-west' as const, box: at(southWest.x + TITLE_IN, southWest.y + NAME_CLEAR, away) }
    // The north-east corner of a zone that opens a diagram is its mark's: its title never stands there, nor in
    // its own corner where it would not keep the names' air from the mark.
    if (ask.mark) return boxesMeet(corner.box, ask.mark.box, NAME_AIR) ? [above, south] : [corner, above, south]
    return [corner, above, { place: 'north-east', box: at(titleEndsAt(east) - width, east.y + NAME_CLEAR) }, south]
  }
  const middleX = shape.x + shape.width / 2
  const middleY = shape.y + shape.height / 2
  const clear = Math.max(NAME_CLEAR, ask.clear ?? 0)
  const under = { place: 'under' as const, box: at(middleX - width / 2, Math.max(ask.top ?? Number.NEGATIVE_INFINITY, shape.y + shape.height + clear)) }
  const over = { place: 'over' as const, box: at(middleX - width / 2, shape.y - clear - height) }
  const right = { place: 'right' as const, box: at(shape.x + shape.width + clear, middleY - height / 2) }
  const left = { place: 'left' as const, box: at(shape.x - clear - width, middleY - height / 2) }
  let places: Array<{ place: NamePlace; box: Box }> = ask.sign || ask.behind ? [over, right, left, under] : ask.upright ? [over, under, right, left] : [under, over, right, left]
  if (ask.line && !stack) places = places.filter((entry) => entry.place !== 'under')
  if (ask.lies === 'face' && !ask.behind && width <= shape.width && height <= shape.height) places.unshift({ place: 'face', box: at(middleX - width / 2, middleY - height / 2) })
  if (ask.labelStays) {
    const label = labelPlace(ask)
    places = places.filter((entry) => entry.place !== label)
  }
  const stood = ask.was === 'by-sign'
  if (room !== null && (boxesMeet(over.box, room, NAME_AIR) || (stands && stood))) places.push({ place: 'by-sign', box: { ...over.box, x: Math.ceil(rightOf(room) + NAME_AIR) - (stood ? (ask.wasOut ?? 0) : 0) } })
  return places
}

/** So many places are tried for the title of a zone each time round it, at even distances. */
const ROUND = 48
/** The points of a title by which it is told how much of it lies over another sheet, each by how far along it and how far down it is. */
const ON_TITLE = [0.125, 0.375, 0.625, 0.875].flatMap((along) => [0.25, 0.75].map((down) => [along, down] as const))
/** So many titles look round their zones at the most, the first in the order of the names. */
const ROUND_TITLES = 60
/** So many titles that stand in the way of one without a place are asked to move for it. */
const TITLES_MOVED = 6

/**
 * The places of the title of a zone round the zone as it is seen, for a title that none of its four places takes:
 * first as clear of the zone as a name is of its shape, then half over its edge, and last a line's height further out; of each
 * those nearest its north-west corner first. Each is an 'above' with an `out` of its own (`NamePut.out`).
 */
export function placesRound(ask: NameAsk): Array<{ place: 'above'; box: Box; out: number }> {
  const { corners, mark } = ask
  if (corners?.length !== 4) return []
  const block = mark?.drawn ?? ask
  return [NAME_CLEAR, -block.height / 2, NAME_CLEAR + block.height].flatMap((off, turn) => onceRound(corners, block, off).map(({ box, at }) => ({ place: 'above' as const, box, out: (turn * ROUND + at + 1) * ROUND_STEP })))
    .filter(({ box }) => !mark || !boxesMeet(box, mark.box, NAME_AIR))
}

/** Where a block of this size goes round a figure of four corners, `off` pixels from it, nearest the first corner first; `at`: which it is on the way round. */
function onceRound(corners: readonly Pt[], { width, height }: { width: number; height: number }, off: number): Array<{ box: Box; at: number }> {
  // The middle of the block goes along the outline of the figure grown by half the block.
  const [wide, high] = [width / 2 + off, height / 2 + off]
  const way = convexHull(corners.flatMap(({ x, y }) => [{ x: x - wide, y: y - high }, { x: x + wide, y: y - high }, { x: x + wide, y: y + high }, { x: x - wide, y: y + high }]))
  const long = way.map((from, at) => Math.hypot(way[(at + 1) % way.length].x - from.x, way[(at + 1) % way.length].y - from.y))
  const all = long.reduce((sum, side) => sum + side, 0)
  const [first] = corners
  let [side, gone] = [0, 0]
  return Array.from({ length: ROUND }, (_, at) => {
    const along = (all * at) / ROUND
    while (side < way.length - 1 && gone + long[side] < along) gone += long[side++]
    const [from, to, share] = [way[side], way[(side + 1) % way.length], (along - gone) / Math.max(long[side], 1e-6)]
    const [x, y] = [from.x + (to.x - from.x) * share, from.y + (to.y - from.y) * share]
    return { box: { x: Math.round(x - width / 2), y: Math.round(y - height / 2), width, height }, at, away: Math.hypot(x - first.x, y - first.y) }
  }).sort((a, b) => a.away - b.away)
}

/* ------------------------------------------------------------------- geometry */

const rightOf = (box: Box): number => box.x + box.width
const bottomOf = (box: Box): number => box.y + box.height

/** True when two boxes are nearer than `apart`. */
export function boxesMeet(a: Box, b: Box, apart = 0): boolean {
  return a.x < rightOf(b) + apart && rightOf(a) + apart > b.x && a.y < bottomOf(b) + apart && bottomOf(a) + apart > b.y
}

/** A box with so many pixels more on each side. */
const grown = ({ x, y, width, height }: Box, by: number): Box => ({ x: x - by, y: y - by, width: width + by * 2, height: height + by * 2 })

/** How much of two boxes lies on each other, in square pixels. */
export function overlapArea(a: Box, b: Box): number {
  const wide = Math.min(rightOf(a), rightOf(b)) - Math.max(a.x, b.x)
  const high = Math.min(bottomOf(a), bottomOf(b)) - Math.max(a.y, b.y)
  return wide > 0 && high > 0 ? wide * high : 0
}

function middleOf(box: Box): Pt {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/**
 * True where the middle of a box is nearer the middle of its own shape than the middle of any other: what stands
 * there with nothing that ties it to its shape (a name, a line of numbers over its shape) is read as that shape's.
 */
export function nearestItsShape(box: Box, own: { id: ID; box: Box }, shapes: NameStage['shapes']): boolean {
  const middle = middleOf(box)
  const home = middleOf(own.box)
  const far = Math.hypot(middle.x - home.x, middle.y - home.y)
  for (const shape of shapes) {
    if (shape.id === own.id) continue
    const other = middleOf(shape.box)
    if (Math.hypot(middle.x - other.x, middle.y - other.y) <= far) return false
  }
  return true
}

/**
 * True where two names are read as two lines of one: their boxes overlap across, and one stands less than a
 * line's height over the other ("LLM gateway / Ask a person", "Checkpoint / Warm pool").
 */
function readAsOne(a: Box, b: Box): boolean {
  const across = Math.min(rightOf(a), rightOf(b)) - Math.max(a.x, b.x)
  const apart = Math.max(a.y - bottomOf(b), b.y - bottomOf(a))
  return across > 0 && apart < NAME_FLOOR * NAME_LINE
}

/** The box of a place pushed `out` pixels away from its shape: down from under it, up from over it, sideways from beside it. */
function pushedOut(side: { place: NamePlace; box: Box }, out: number): Box {
  const { place, box } = side
  return { x: box.x + (place === 'right' ? out : place === 'left' ? -out : 0), y: box.y + (place === 'under' ? out : place === 'over' ? -out : 0), width: box.width, height: box.height }
}

/** The box of a name that stands `out` pixels beyond one of its places, or of a title at that place round its zone. */
function outAt(ask: NameAsk, side: { place: NamePlace; box: Box }, out: number): Box {
  return (out > 0 && side.place === 'above' ? placesRound(ask).find((round) => round.out === out)?.box : undefined) ?? pushedOut(side, out)
}

/** True when a box is nearer than `apart` to a disc. */
export function boxMeetsDisc(box: Box, x: number, y: number, reach: number, apart = 0): boolean {
  const dx = x - Math.max(box.x, Math.min(x, rightOf(box)))
  const dy = y - Math.max(box.y, Math.min(y, bottomOf(box)))
  return Math.hypot(dx, dy) < reach + apart
}

/** True when a box is nearer than `apart` to a figure of four corners that bulges nowhere inward (a layer's tab as it is seen). */
export function boxMeetsQuad(box: Box, quad: readonly Pt[], apart = 0): boolean {
  if (quad.length < 3) return false
  const wide: Box = { x: box.x - apart, y: box.y - apart, width: box.width + apart * 2, height: box.height + apart * 2 }
  let minX = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const corner of quad) {
    minX = Math.min(minX, corner.x)
    maxX = Math.max(maxX, corner.x)
    minY = Math.min(minY, corner.y)
    maxY = Math.max(maxY, corner.y)
  }
  if (minX >= rightOf(wide) || maxX <= wide.x || minY >= bottomOf(wide) || maxY <= wide.y) return false
  const corners: Pt[] = [
    { x: wide.x, y: wide.y },
    { x: rightOf(wide), y: wide.y },
    { x: rightOf(wide), y: bottomOf(wide) },
    { x: wide.x, y: bottomOf(wide) },
  ]
  // A line that parts the two: along each side of the figure, the box wholly on its far side.
  for (let i = 0; i < quad.length; i++) {
    const from = quad[i]
    const to = quad[(i + 1) % quad.length]
    const nx = to.y - from.y
    const ny = from.x - to.x
    let lowQuad = Number.POSITIVE_INFINITY
    let highQuad = Number.NEGATIVE_INFINITY
    for (const corner of quad) {
      const along = corner.x * nx + corner.y * ny
      lowQuad = Math.min(lowQuad, along)
      highQuad = Math.max(highQuad, along)
    }
    let lowBox = Number.POSITIVE_INFINITY
    let highBox = Number.NEGATIVE_INFINITY
    for (const corner of corners) {
      const along = corner.x * nx + corner.y * ny
      lowBox = Math.min(lowBox, along)
      highBox = Math.max(highBox, along)
    }
    if (highBox <= lowQuad || lowBox >= highQuad) return false
  }
  return true
}

/* ------------------------------------------------------------------ the layout */

/** A name that is drawn all the same lies on a sign or its words this many times as heavily as on a plate: the sign's words would be read under the wrong name. */
export const NAME_ON_SIGN = 4
/** And on another name as heavily: two names on each other are both lost. */
export const NAME_ON_NAME = 4
/** And on the pile of work at a shape as heavily: the work is drawn over a name, and what lies under it is not read at all. */
export const NAME_ON_PILE = 4
/**
 * A name in hand that finds none of its places free stands further out before it is drawn on anything: its
 * places pushed away from its shape this many pixels at a time, the nearest first, as far as `NAME_FAR` (over
 * the words of its own sign, past the pile at its door, beside its sign's disc). 28 px is the least that reads
 * Reviewers' name over its sign's words at the moment most work waits on "Review becomes the bottleneck";
 * further out a name with no hairline reads as a neighbour's. It is a switch as well: 0 turns it off.
 *
 * As far goes a name that nobody has in hand and that the body of another shape leaves no place at its own
 * (`besideWithLine`): it has its hairline all the way to its shape.
 */
export const NAME_FAR_STEP = 4
export const NAME_FAR = 28
/** From one place of a title round its zone (`placesRound`) to the next in `NamePut.out`: more than a name is taken to glide by (`samePlace`). */
const ROUND_STEP = NAME_FAR_STEP + 1
/** The last of those places that touch the zone or stand right at it: further out a title stands only where its own zone is the nearest. */
const ROUND_NEAR = ROUND * 2 * ROUND_STEP
/** Further than the last of those places. */
const ROUND_ALL = (ROUND * 3 + 1) * ROUND_STEP

/** A sign of what work waits for as it stands in the drawing (`signPlace` of waitSource.ts). */
export interface NameSign {
  x: number
  y: number
  reach: number
  text: Box | null
}

/** What the names are laid out among, in one drawing. */
export interface NameStage {
  frame: { width: number; height: number }
  /** Rows 1 and 2 of the table: the caption, the plates, the legend's plate, what is printed at a diagram's rim, the bars and cards; and every text and note that is drawn, whose words a name laid over them would hide. */
  before: readonly Box[]
  /**
   * The boxes of `before` that are the rooms of the breakpoints' signs, each with the shape its sign is set on: a
   * name takes a place clear of them where it has one, and stays under a sign where it has none (a sign never
   * costs a name); the name of a sign's own shape takes its turn before the other ordinary names, and where it
   * would stay under its own sign it stands beside the sign instead, where a slide is free ('by-sign').
   */
  rooms?: ReadonlyArray<Box & { shape: ID }>
  /**
   * The boxes of `before` that lie over the drawing for a while or in a corner of it: the bar of a reader that comes
   * with the pointer, and the cube. Every name looks for a place clear of them first, and is laid out as if nothing
   * were ever under one. Those that found none then have a last turn with these boxes open to them, so no name that
   * stands clear gives way to one that does not. In the 3D view a name that stands under one even so goes clear of it
   * further out, where its hairline has room. A name keeps its place under one while the view turns.
   */
  avoided?: readonly Box[]
  /**
   * At rest the names are laid out as if the boxes to avoid were not there, and only then each that stands under one
   * goes clear of it where a place is free: so none goes, and none comes to stand under one, for another that goes clear.
   */
  clearAfter?: boolean
  /**
   * The bar over a selection, where it is one of `before`, with the selected shapes: THEIR names are laid out
   * WITHOUT it. The bar keeps off the name of what is selected (the stage's room, src/stageRoom); a name that
   * answered the bar moved its shape's marker, and the marker the bar, without end.
   */
  ownBar?: { box: Box; over: ReadonlySet<ID> } | null
  /**
   * For a shape that stands on a note, or under a text that is laid over it: those boxes of `before`. ITS name
   * is laid out WITHOUT them, so the title of a table keeps its corner over the rows of the table.
   */
  ownNotes?: ReadonlyMap<ID, readonly Box[]>
  /**
   * In a single picture where the tag of one name lies on the tag of another: the tags that stay, and the names
   * whose own tag gave way. THOSE names keep clear of the tags as of what stands before every name; no other
   * name is laid among them.
   */
  tagsStand?: { boxes: readonly Box[]; clear: ReadonlyMap<ID, readonly Box[]> }
  /**
   * The names that stay as they are drawn, large enough to be read where they lie, by their corners as seen. The
   * names that a shape hides (`NameAsk.behind`) keep clear of them; no other name is laid among them. Left out
   * where no name is hidden.
   */
  asDrawn?: ReadonlyArray<readonly Pt[]>
  /**
   * In the 3D view the words of the connectors as they are seen. A name keeps the names' air from them, as from
   * another name. One that finds no place so lies where it covers least of them: a name is worth more than a letter
   * of theirs. In a flat picture that is written the lines of the connectors, each with the shapes that it joins
   * (`lineCounts`). Left out in the flat view itself.
   */
  words?: ReadonlyArray<Box & { joins?: readonly ID[] }>
  /** Row 3: every sign that is drawn, with its text. */
  signs: readonly NameSign[]
  /**
   * Row 3 too: the pile of work at each shape as it is drawn, tile by tile with what
   * a tile carries (a count, a lap, a reason, the count of the rest): what waits in line at its door, what is
   * worked on at its north edge and what is held beside it. The work is drawn over the names, so a name under
   * it cannot be read. Left out where no run is on the stage.
   */
  piles?: readonly Box[]
  /** Row 4: every layer's name tab that is drawn, by its four corners as seen. */
  tabs: ReadonlyArray<readonly Pt[]>
  /** Row 6: the lines under shapes, each with the shape that wears it where that is known. */
  lines: ReadonlyArray<{ id: ID | null; box: Box }>
  /**
   * Every shape of the stage that is no zone, as it is seen: what a name is nearest to, and what it may cover a third of.
   * `body`, in the 3D view: the corners of the block that it fills, as they are seen. A name with more than half of
   * itself on it stands at that shape and not at its own (`NAME_ON_BODY`); one that touches it takes a place that
   * touches none first, and has its hairline where it finds none.
   */
  shapes: ReadonlyArray<{ id: ID; box: Box; body?: readonly Pt[] }>
  /** True where the first of two shapes stands on or in the other: the body of that one is the ground of its name. */
  standsIn?: (id: ID, other: ID) => boolean
  /**
   * True where a floor hides the place a shape's name would stand at: a solid sheet lies between that place, at
   * the shape's own height, and the eye. A name drawn there would lie on the floor that hides what is under it.
   * Left out where the drawing has no floor.
   */
  covered?: (id: ID, box: Box) => boolean
  /**
   * The sheets of the layers as they are seen in the 3D view: the layer whose sheet is the nearest to the eye at a point
   * of the stage (null beside them all), and the layer of a shape. Out of its corner the title of a zone lies over no
   * sheet but its own layer's. Left out where fewer than two are drawn.
   */
  sheets?: { at: (x: number, y: number) => ID | null; of: (id: ID) => ID | undefined }
}

/** One readable name as it is laid out. */
export interface NamePut {
  id: ID
  place: NamePlace
  box: Box
  /** It is a name in hand. */
  hand: boolean
  /** Its middle is nearer the middle of its own shape than the middle of any other (always true of a zone's title). */
  near: boolean
  /** It stands under its shape with the shape's line hung under it; where the line then hangs. */
  line: Box | null
  /** No place was free: it lies on something that stands before it, and is drawn all the same (the one exception). */
  forced: boolean
  /**
   * How far beyond its place it stands, in pixels: a name in hand that found none of its places free (`NAME_FAR`),
   * and one that the body of another shape left none, with its hairline.
   * Beside its sign ('by-sign'): how far short of the whole slide, the sign over its first pixels (`besideSign`).
   * Absent: at its place.
   */
  out?: number
  /**
   * Under its shape and with a hairline up to it, since it stands further out or touches the body of another shape:
   * how far past the clear of a name its top is from its shape, in pixels.
   */
  below?: number
  /** It stands by its second block: none of its places was free for the first (`NameAsk.onTwoLines`). */
  twoLines?: true
  /** The amount of its bar stands with it, and its box holds both: how that box lies to the name's own (`amountUnderName.ts`). */
  amount?: AmountLies
}

/** A layout as far as it has come. */
export interface NameLayout {
  names: Map<ID, NamePut>
  /** How much of each shape's picture lies under names that are not its own, in square pixels. */
  cover: Map<ID, number>
  /** For each ordinary name that does not show: what kept it from each of its places ("under: nearest; over: name"). */
  why: Map<ID, string>
  /** The ordinary names that do not show because the place that was left lies on the body of another shape, each with that shape. */
  keptOff: Map<ID, ID>
  /** The ordinary names of the first layout that a line as drawn lay on, each with the place it was taken from. */
  taken?: Map<ID, NamePlace>
}

export interface NameOptions {
  /** The stack is tried: a shape that wears a line may have its name under it, the line under the name. */
  stack?: boolean
  /** How many names show at the most; names in hand always show. */
  most?: number
  /**
   * `first`: the names in hand, then (with the stack) the names of the shapes that wear a line. `second`: every
   * other name against the lines as drawn, from the layout `from`. Neither: all of it in one go.
   */
  phase?: 'first' | 'second'
  from?: NameLayout
  /**
   * The camera moves: every name keeps its place while that is free; none comes and none changes place, but a
   * name in hand, which comes at once.
   */
  moving?: boolean
  /**
   * The camera has moved for a while without rest (every 0.6 s): the names that do not show come by the order
   * all the same, each where it has this much air round it (`NAME_AIR_MOVING`) instead of 2 px, so that a name
   * that comes while the stage turns is not gone in the next drawing.
   */
  refresh?: boolean
  /**
   * The camera stands as it stood at the last rest with nothing in hand, so what has changed since is a hand or
   * a selection: every name first goes back to the place it had then (`home`), where that is free (when the
   * selection is dropped the stage is back at its very names and places). Without it the
   * place of an earlier rest counts for nothing: after a camera move a name that shows keeps the place it has
   * while that is free (section 5).
   */
  goHome?: boolean
  /** What stands before the names is not all read yet: a name that has a place looks for no better one. */
  still?: boolean
  /** A test asks for the walk over every shape: one cell holds them all (`shapeCells`). The app never gives it. */
  everyShape?: boolean
}

/**
 * How much of a box lies under any of these boxes, in square pixels: where two of them lie on each other the
 * ground under both is counted once (the tiles of a pile overlap when the stage is seen from far away).
 */
export function coveredArea(box: Box, others: readonly Box[]): number {
  const cut: Box[] = []
  for (const other of others) {
    const x = Math.max(box.x, other.x)
    const y = Math.max(box.y, other.y)
    const right = Math.min(box.x + box.width, other.x + other.width)
    const bottom = Math.min(box.y + box.height, other.y + other.height)
    if (right > x && bottom > y) cut.push({ x, y, width: right - x, height: bottom - y })
  }
  if (cut.length === 0) return 0
  if (cut.length === 1) return cut[0].width * cut[0].height
  const xs = [...new Set(cut.flatMap((one) => [one.x, one.x + one.width]))].sort((a, b) => a - b)
  const ys = [...new Set(cut.flatMap((one) => [one.y, one.y + one.height]))].sort((a, b) => a - b)
  let area = 0
  for (let i = 0; i + 1 < xs.length; i++) {
    for (let j = 0; j + 1 < ys.length; j++) {
      const x = (xs[i] + xs[i + 1]) / 2
      const y = (ys[j] + ys[j + 1]) / 2
      if (cut.some((one) => x > one.x && x < one.x + one.width && y > one.y && y < one.y + one.height)) area += (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j])
    }
  }
  return area
}

/**
 * The shape whose line a box of the book is, where that can be told: the book's boxes carry no shape, but a
 * line that hangs where the lines' own sums put a shape's line today (`today`, worked out for the same drawing)
 * is that shape's. A line that was moved (under another kept line, clear of its shape's dots, under its shape's
 * readable name) is nobody's here: it counts as a line as drawn, wherever it hangs.
 */
export function whoseLine(box: Box, today: ReadonlyArray<{ id: ID | null; box: Box }>): ID | null {
  const same = (a: number, b: number): boolean => Math.abs(a - b) <= 1
  for (const line of today) {
    if (line.id !== null && same(line.box.x, box.x) && same(line.box.y, box.y) && same(line.box.width, box.width) && same(line.box.height, box.height)) return line.id
  }
  return null
}

/** A cell of the shapes is no smaller than this, in pixels: about two lines of a name. */
const NAME_CELL = 24
/** So many cells across and down at the most, whatever the frame. */
const CELLS_MOST = 256
/** A box that lies in more cells than this is held once, beside the cells, and read with every name: it is near every name. */
const CELLS_WIDE = 64

/** The square about the middle of a box that reaches as far as the middle of its own shape, and a pixel more. */
function asFarAsItsShape(box: Box, own: Box): Box {
  const middle = middleOf(box)
  const home = middleOf(own)
  const far = Math.hypot(middle.x - home.x, middle.y - home.y) + 1
  return { x: middle.x - far, y: middle.y - far, width: far * 2, height: far * 2 }
}

/**
 * The shapes of a stage, or its words that stay, sorted into cells by where their boxes lie, so that a name is held against those
 * near it and not against every shape of the drawing. `hold` takes the shapes one by one; `near` answers every
 * shape that a box can meet, each once, as a list that is good until `near` is asked again: every shape whose
 * box reaches a cell that the box reaches. The middle of a shape lies in its box, so the shapes whose middles
 * lie in a box are among them too.
 *
 * The cells cover the frame, about as many as the stage has shapes, with one more at each end for what lies
 * beyond the frame on that side: a box is never walked further than the cells go, however large or far away it
 * is. A shape with a side that is no number meets no box and is held in no cell; a box asked about that is
 * endless or no number is held against every shape. `everyShape`: one cell holds every shape.
 */
function shapeCells<Held>(shapes: readonly Held[], frame: NameStage['frame'], everyShape: boolean): { hold: (at: number, box: Box) => void; near: (box: Box) => readonly Held[] } {
  if (everyShape) return { hold: () => {}, near: () => shapes }
  const side = Math.max(NAME_CELL, Math.sqrt((frame.width * frame.height) / Math.max(1, shapes.length)) || 0)
  const cellsIn = (length: number): number => Math.min(CELLS_MOST, Math.max(1, Math.ceil(length / side) || 1))
  const across = cellsIn(frame.width)
  const down = cellsIn(frame.height)
  /** The cell of a position along one side: 0 before the frame, the last one beyond it. */
  const cellOf = (position: number, cells: number): number => Math.max(0, Math.min(cells + 1, Math.floor(position / side) + 1))
  const cells: Array<number[] | undefined> = []
  const wide: number[] = []
  const found: Held[] = []
  /** The asking in which each shape was last found: a shape that lies in several cells is read once. */
  const foundAt = new Uint32Array(shapes.length)
  let asking = 0
  return {
    hold: (at, box) => {
      const right = rightOf(box)
      const bottom = bottomOf(box)
      if (Number.isNaN(box.x) || Number.isNaN(right) || Number.isNaN(box.y) || Number.isNaN(bottom)) return
      const west = cellOf(Math.min(box.x, right), across)
      const east = cellOf(Math.max(box.x, right), across)
      const north = cellOf(Math.min(box.y, bottom), down)
      const south = cellOf(Math.max(box.y, bottom), down)
      if ((east - west + 1) * (south - north + 1) > CELLS_WIDE) {
        wide.push(at)
        return
      }
      for (let y = north; y <= south; y++) for (let x = west; x <= east; x++) (cells[y * (across + 2) + x] ??= []).push(at)
    },
    near: (box) => {
      const right = rightOf(box)
      const bottom = bottomOf(box)
      if (!Number.isFinite(box.x) || !Number.isFinite(right) || !Number.isFinite(box.y) || !Number.isFinite(bottom)) return shapes
      asking += 1
      found.length = 0
      const east = cellOf(right, across)
      const south = cellOf(bottom, down)
      for (let y = cellOf(box.y, down); y <= south; y++) {
        for (let x = cellOf(box.x, across); x <= east; x++) {
          for (const at of cells[y * (across + 2) + x] ?? NO_SHAPES) {
            if (foundAt[at] === asking) continue
            foundAt[at] = asking
            found.push(shapes[at])
          }
        }
      }
      for (const at of wide) found.push(shapes[at])
      return found
    },
  }
}
/** A cell that holds no shape. */
const NO_SHAPES: readonly number[] = []

/**
 * Who shows and where. `asks`: every name that is small, in the order of `nameOrder`. A name in hand always
 * shows; an ordinary name takes its first free place or does not show. A name that shows on the stage (`was`)
 * first tries the place it has. An ordinary name of several words that has no free place on one line tries its
 * places once more with its words on two (`NameAsk.onTwoLines`), after every name has had its turn on one.
 */
/** No box of `before` a name may lie under. */
const NO_ROOMS: readonly Box[] = []

export function layOutNames(asks: readonly NameAsk[], stage: NameStage, opts: NameOptions = {}): NameLayout {
  const layout: NameLayout = opts.from ?? { names: new Map(), cover: new Map(), why: new Map(), keptOff: new Map() }
  const { names, cover, why, keptOff } = layout
  const most = opts.most ?? NAMES_MOST
  const stack = opts.stack === true
  const { frame } = stage
  /** The lines of this drawing: a line that is stacked under its shape's name hangs there. */
  const lines = stage.lines.map((line) => ({ id: line.id, box: line.box }))
  for (const put of names.values()) {
    if (!put.line) continue
    const own = lines.find((line) => line.id === put.id)
    if (own) own.box = put.line
  }
  const areas = new Map<ID, number>()
  /** The shapes by where they lie: a name is held against those near it alone. */
  const cells = shapeCells(stage.shapes, frame, opts.everyShape === true)
  stage.shapes.forEach(({ id, box }, at) => {
    areas.set(id, Math.max(1, box.width * box.height))
    cells.hold(at, box)
  })
  /** The words that stay as they are drawn, by where they lie. */
  const stay = stage.asDrawn?.length ? shapeCells(stage.asDrawn, frame, opts.everyShape === true) : null
  stage.asDrawn?.forEach((words, at) => {
    const [xs, ys] = [leastAndMost(words.map(({ x }) => x)), leastAndMost(words.map(({ y }) => y))]
    stay?.hold(at, { x: xs.least, y: ys.least, width: xs.most - xs.least, height: ys.most - ys.least })
  })

  /** The words of the connectors, by where they lie. */
  const wordCells = stage.words?.length ? shapeCells(stage.words, frame, opts.everyShape === true) : null
  stage.words?.forEach((box, at) => wordCells?.hold(at, box))

  const inside = (box: Box): boolean => box.x >= 0 && box.y >= 0 && rightOf(box) <= frame.width && bottomOf(box) <= frame.height
  /** The air a name keeps from what stands before it: more for a name that comes while the camera moves. */
  let air = NAME_AIR
  /** The rooms of the breakpoints' signs among `before`. */
  const signRooms = stage.rooms ?? NO_ROOMS
  /** The shapes that wear a breakpoint's sign. */
  const signed = new Set(stage.rooms?.map((room) => room.shape))
  /** The room of a shape's own sign: the place beside it is that shape's name's alone (`namePlaces`). */
  const roomOf = (id: ID): Box | null => stage.rooms?.find((room) => room.shape === id) ?? null
  /** What a name may lie under, and the texts and notes that its own shape stands on or under. */
  const withOwnNotes = (id: ID, under: readonly Box[]): readonly Box[] => {
    const own = stage.ownNotes?.get(id)
    return own ? [...under, ...own] : under
  }
  /** What a name may lie under at a place: beside its own shape's sign, that sign's room too (a shorter slide: `besideSign`). */
  const underAt = (ask: NameAsk, place: NamePlace, under: readonly Box[]): readonly Box[] => (place === 'by-sign' ? [...withOwnNotes(ask.id, under), roomOf(ask.id)!] : withOwnNotes(ask.id, under))
  /** The bar over its own selection, for the name of a selected shape: the one box of `before` that name is laid out without. */
  const ownBarOf = (id: ID | undefined): Box | null => (id !== undefined && stage.ownBar?.over.has(id) ? stage.ownBar.box : null)
  const avoided = stage.avoided ?? NO_ROOMS
  /** The boxes to avoid are open to a name. */
  let opened = false
  /** The answer with the boxes to avoid open. */
  const withOpened = <Answer>(turn: () => Answer): Answer => {
    const was = opened
    opened = true
    const answer = turn()
    opened = was
    return answer
  }
  /** Rows 1 to 4: what no name lies on. `id`: the name in hand that asks, which its own selection's bar does not send away. */
  const onFixed = (box: Box, id?: ID, under: readonly Box[] = NO_ROOMS): boolean => {
    const own = ownBarOf(id)
    for (const other of stage.before) if (other !== own && !under.includes(other) && !(opened && avoided.includes(other)) && boxesMeet(box, other, air)) return true
    for (const sign of stage.signs) {
      if (boxMeetsDisc(box, sign.x, sign.y, sign.reach, air)) return true
      if (sign.text && boxesMeet(box, sign.text, air)) return true
    }
    if (stage.piles) for (const tile of stage.piles) if (boxesMeet(box, tile, air)) return true
    for (const tab of stage.tabs) if (boxMeetsQuad(box, tab, air)) return true
    return false
  }
  /** For a name whose own tag gave way in a single picture: the place meets a tag that stays. */
  const onTagsThatStand = (id: ID, box: Box): boolean => stage.tagsStand?.clear.has(id) === true && stage.tagsStand.boxes.some((tag) => boxesMeet(box, tag, air))
  const withAir = (box: Box): Box => grown(box, air)
  /** For a name that a shape hides: the place meets a name that stays as it is drawn. */
  const onNameThatStays = ({ behind }: NameAsk, box: Box): boolean => behind === true && !!stay && stay.near(withAir(box)).some((words) => boxMeetsQuad(box, words, air))
  /** The names that nothing but the words of connectors kept from a place. */
  const offWords = new Set<ID>()
  /**
   * How much a line under a name counts against its place: that of another shape's connector in full, one of its own
   * little, for the reader takes it for what it is. Not at all under the shape or on it, where its own lines begin,
   * and for the title of a zone, which may lie on any.
   */
  const lineCounts = (ask: NameAsk, box: Box, joins: readonly ID[]): number => {
    if (ask.lies === 'corner') return 0
    if (!joins.includes(ask.id)) return 1
    return box.y >= bottomOf(ask.shape) || overlapArea(box, ask.shape) > 0 ? 0 : OWN_LINE
  }
  /**
   * A name may touch a line with its rim; it lies on it from there on. The lines of its own shape bar a place only
   * to a name that has left the line of another's: for no other does it go anywhere.
   */
  const liesOnWords = (ask: NameAsk, box: Box, words: Box & { joins?: readonly ID[] }): boolean => (words.joins ? lineCounts(ask, box, words.joins) > (offWords.has(ask.id) ? 0 : OWN_LINE) && boxesMeet(box, words, -NAME_RIM) : boxesMeet(box, words, air))
  const meetsWords = (ask: NameAsk, box: Box): boolean => wordCells?.near(withAir(box)).some((words) => liesOnWords(ask, box, words)) ?? false
  /** While a name looks for the place where it covers least of such words: that place so far. */
  let least: { covers: number; stand: (() => void) | null } | null = null
  /**
   * A place that is free of all else: the name takes it where it is clear of the words of connectors, or `holds` it
   * already. While it looks for the place where it covers least of them the place is weighed, and not taken.
   */
  const settles = (ask: NameAsk, box: Box, stand: () => void, holds = false): boolean => {
    if (least) {
      const covers = wordCells?.near(box).reduce((sum, words) => sum + overlapArea(box, words) * (words.joins ? lineCounts(ask, box, words.joins) : 1), 0) ?? 0
      if (covers < least.covers) least = { covers, stand }
      return false
    }
    if (!holds && meetsWords(ask, box)) {
      offWords.add(ask.id)
      return false
    }
    stand()
    why.delete(ask.id)
    return true
  }
  /** A name that only the words of connectors kept from a place: of the places that `tried` walks, the one where it covers least of them. */
  const onLeastWords = (ask: NameAsk, tried: () => void): boolean => {
    if (!offWords.has(ask.id)) return false
    least = { covers: Number.POSITIVE_INFINITY, stand: null }
    tried()
    const { stand } = least
    least = null
    stand?.()
    if (stand) why.delete(ask.id)
    return stand !== null
  }
  /** The names by where they were put: one that was taken off again, or stands elsewhere by now, is read where it stands. */
  const turnOf = new Map<ID, number>()
  for (const id of [...asks.map((ask) => ask.id), ...names.keys()]) if (!turnOf.has(id)) turnOf.set(id, turnOf.size)
  const nameCells = shapeCells([...turnOf.keys()], frame, opts.everyShape === true)
  const holdName = ({ id, box }: NamePut): void => {
    nameCells.hold(turnOf.get(id)!, box)
  }
  for (const put of names.values()) holdName(put)
  const onNames = (box: Box, self: ID): boolean =>
    nameCells.near(withAir(box)).some((id) => {
      const put = id === self ? undefined : names.get(id)
      return put !== undefined && boxesMeet(box, put.box, air)
    })
  const onLines = (box: Box, self: ID, ownToo: boolean): boolean => {
    for (const line of lines) {
      if (!ownToo && line.id === self) continue
      if (boxesMeet(box, line.box, air)) return true
    }
    return false
  }
  /** A floor hides the place: the name would lie on the sheet that hides what is under it. */
  const underFloor = (ask: NameAsk, box: Box): boolean => stage.covered !== undefined && stage.covered(ask.id, box)
  const nearest = (ask: NameAsk, box: Box): boolean => ask.lies === 'corner' || nearestItsShape(box, { id: ask.id, box: ask.shape }, cells.near(asFarAsItsShape(box, ask.shape)))
  /** The shapes near the box that was asked about last: one place is asked about several times in a row, with other boxes asked about in between, so the list is a copy of its own. */
  let asked: { box: Box; shapes: ReturnType<typeof cells.near> } | null = null
  const nearTo = (box: Box): ReturnType<typeof cells.near> => (asked?.box === box ? asked : (asked = { box, shapes: [...cells.near(box)] })).shapes
  /** No more than a third of another shape's picture, for this name and for all names together. */
  const coversLittle = (ask: NameAsk, box: Box): boolean => {
    for (const shape of nearTo(box)) {
      if (shape.id === ask.id) continue
      const on = overlapArea(box, shape.box)
      if (on === 0) continue
      const area = areas.get(shape.id) ?? 1
      if (on / area > NAME_COVER || ((cover.get(shape.id) ?? 0) + on) / area > NAME_COVER) return false
    }
    return true
  }
  /** The pairs of shapes that were asked about: whether the one stands on or in the other. */
  const grounds = new Map<ID, Map<ID, boolean>>()
  const standsOn = (id: ID, other: ID): boolean => {
    if (!stage.standsIn) return false
    let known = grounds.get(id)
    if (!known) grounds.set(id, (known = new Map()))
    let stands = known.get(other)
    if (stands === undefined) known.set(other, (stands = stage.standsIn(id, other)))
    return stands
  }
  /** The bodies that were asked about, by their outlines as they are seen. */
  const outlines = new Map<ID, readonly Pt[]>()
  const outlineOf = ({ id, body }: NameStage['shapes'][number]): readonly Pt[] => {
    let outline = outlines.get(id)
    if (!outline) outlines.set(id, (outline = body ? convexHull(body) : []))
    return outline
  }
  /** Whether more of a name at a place than this share lies on the body of a shape that counts for it: not its own, nor one that its own stands on. */
  const liesOnBody = (ask: NameAsk, shape: NameStage['shapes'][number], box: Box, most: number): boolean =>
    shape.id !== ask.id && shape.body !== undefined && overlapArea(box, shape.box) > box.width * box.height * most && shareInside(box, outlineOf(shape)) > most && !standsOn(ask.id, shape.id)
  /** The shape whose body a name at a place has more than half of itself on: it would be read as the name of that one. */
  const onBodyOf = (ask: NameAsk, box: Box): ID | null => {
    return nearTo(box).find((shape) => liesOnBody(ask, shape, box, NAME_ON_BODY))?.id ?? null
  }
  /** Whether a name at a place touches the body of another shape, in the 3D view. */
  const touchesOther = (ask: NameAsk, box: Box): boolean => inDepth && nearTo(box).some((shape) => liesOnBody(ask, shape, box, NAME_TOUCHES))
  /** On no other shape, but for its very edge: by its body in the 3D view, else by its picture. */
  const offOthers = (ask: NameAsk, box: Box): boolean =>
    nearTo(box).every((shape) => (shape.body ? !liesOnBody(ask, shape, box, NAME_EDGE_ON) : shape.id === ask.id || overlapArea(box, shape.box) <= box.width * box.height * NAME_EDGE_ON))
  /** In the 3D view shapes stand before one another: there every name first looks for a place on no other shape, as one that a shape hides does. */
  const inDepth = stage.shapes.some((shape) => shape.body !== undefined)
  /**
   * In the 3D view, a name beside its own shape and on no other: it begins or ends at the very edge of its shape and
   * has its hairline to it, so it reads as that shape's however near the middle of another is. In a row of shapes
   * that is seen from its end the next one's always is.
   */
  const besideIts = (ask: NameAsk, place: NamePlace, box: Box): boolean => (inDepth || ask.behind === true) && (place === 'right' || place === 'left') && offOthers(ask, box)
  const isTitle = (ask: NameAsk): boolean => ask.lies === 'corner'
  /** The turn of the titles that found no place in their own, after every name. */
  let last = false
  /** Of those, the turn of the ones that found none there either: nearer to a shape that has its own name beside it, and nearer to their zone still. */
  let closer = false
  const STRANGER = 'at a shape outside its zone'
  const APART = 'at a name outside its zone, or on the sheet of another layer'
  /** What each shape that was asked about stands on, itself first. */
  const grounded = new Map<ID, ID[]>()
  /** Whether a shape stands in a zone: on its floor, or on a shape that does. */
  const inZone = ({ id, box }: NameStage['shapes'][number], zone: ID): boolean => {
    let own = grounded.get(id)
    if (!own) grounded.set(id, (own = [id, ...cells.near(box).flatMap((other) => (other.id !== id && standsOn(id, other.id) ? [other.id] : []))]))
    return own.some((one) => standsOn(one, zone))
  }
  /** Whether the title of a zone at a place lies on a shape outside the zone or right at it, in the 3D view: it would be read as that shape's name. */
  const atStranger = (ask: NameAsk, box: Box): boolean =>
    ask.lies === 'corner' && inDepth && strangersNear(ask, box, (shape) => (closer && names.has(shape) ? NAME_CLEAR + 1 : TITLE_OFF))
  /** Whether a shape that does not stand in the zone is so near to its title, in pixels. */
  const strangersNear = (ask: NameAsk, box: Box, apart: (shape: ID) => number): boolean =>
    bodiesAt(box, apart).some((shape) => !inZone(shape, ask.id))
  /** The shapes whose bodies are so near to a title. A list of its own, for `inZone` asks for other shapes in between. */
  const bodiesAt = (box: Box, apart: (shape: ID) => number): NameStage['shapes'] =>
    cells.near(grown(box, TITLE_AS_NAME)).filter((shape) => shape.body !== undefined && boxMeetsQuad(box, outlineOf(shape), apart(shape.id)))
  /** Whether a title at a place lies on a shape of its own zone, in the 3D view: that place is taken while any other is free. */
  const onItsShapes = (ask: NameAsk, box: Box): boolean => inDepth && isTitle(ask) && bodiesAt(box, () => 0).some((shape) => inZone(shape, ask.id))
  /** The shapes beside a title that have a name and are drawn without it: the title is read as the name of one. */
  const unnamedAt = (ask: NameAsk, box: Box): NameAsk[] =>
    bodiesAt(box, () => TITLE_AS_NAME).flatMap(({ id }) => {
      const shape = id === ask.id || names.has(id) ? undefined : byId().get(id)
      return shape && shape.lies !== 'corner' ? [shape] : []
    })
  let askOf: Map<ID, NameAsk> | null = null
  const byId = (): Map<ID, NameAsk> => (askOf ??= new Map(asks.map((ask) => [ask.id, ask])))
  /** A title looks for a place where it is read as the name of no shape. */
  let asNoName = false
  /** The boxes of the shapes by their ids: a zone is none of them, and its title counts by its own box. */
  let boxOf: Map<ID, Box> | null = null
  /** Whether a zone's title at a place lies over the sheet of another layer. One that lies over the zone itself does not count: under it the title has no other place. */
  const overOtherSheet = (ask: NameAsk, box: Box): boolean => onOtherSheet(ask, box, [[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0.5]]) > 0
  /** The share of these points of a title, each by how far along it and how far down it is, that lie over the sheet of another layer. */
  const onOtherSheet = (ask: NameAsk, { x, y, width, height }: Box, points: ReadonlyArray<readonly [number, number]>): number => {
    const { sheets } = stage
    const corners = ask.corners ?? []
    if (!sheets || corners.length === 0) return 0
    const own = [null, sheets.of(ask.id), sheets.at(corners.reduce((sum, at) => sum + at.x, 0) / corners.length, corners.reduce((sum, at) => sum + at.y, 0) / corners.length)]
    return points.filter(([along, down]) => !own.includes(sheets.at(x + width * along, y + height * down))).length / points.length
  }
  /**
   * Whether a zone's title at a place lies over the sheet of another layer, one that hides its zone too, and is nearer to
   * a shape outside the zone than to the zone: there it would be read as the name of that shape.
   */
  const readOverAnother = (ask: NameAsk, box: Box): boolean => {
    const { sheets } = stage
    if (!sheets || !ask.corners?.length) return false
    const own = [null, sheets.of(ask.id)]
    if (ON_TITLE.every(([along, down]) => own.includes(sheets.at(box.x + box.width * along, box.y + box.height * down)))) return false
    const middle = middleOf(box)
    const far = distanceToPolygon(middle, ask.corners)
    return cells.near(grown({ ...middle, width: 0, height: 0 }, far)).filter((shape) => shape.body !== undefined && distanceToPolygon(middle, outlineOf(shape)) < far).some((shape) => !inZone(shape, ask.id))
  }
  /**
   * Whether a zone's title at a place out of its corner reads with the name of a shape outside the zone, or lies over
   * the sheet of another layer, in the 3D view. A name that came with a hand moves no title that stands.
   */
  const awayFromZone = (ask: NameAsk, place: NamePlace, box: Box, out = 0): boolean => {
    if (!outOfCorner(ask, place)) return false
    if (overOtherSheet(ask, box) || readOverAnother(ask, box)) return true
    return atName(ask, place, box, false, out)
  }
  /** Whether a zone's title at a place reads with the name of a shape: of one that stands in the zone, or of one that does not. */
  const atName = (ask: NameAsk, place: NamePlace, box: Box, ofZone: boolean, out = 0): boolean => {
    boxOf ??= new Map(stage.shapes.map((shape) => [shape.id, shape.box]))
    const { across, down } = TITLE_OFF_NAMES
    const room: Box = { x: box.x - across, y: box.y - down, width: box.width + across * 2, height: box.height + down * 2 }
    return nameCells.near(grown(box, TITLE_OFF_NAMES.across)).some((id) => {
      const other = names.get(id)
      return id !== ask.id && other !== undefined && boxesMeet(room, other.box) && !(other.hand && holds(ask, place, out)) && inZone({ id, box: boxOf!.get(id) ?? other.box }, ask.id) === ofZone
    })
  }
  /** The zones whose titles are asked for, by where they lie. */
  const zones = asks.filter((other) => other.lies === 'corner' && other.corners?.length === 4)
  let zoneCells: ReturnType<typeof shapeCells<NameAsk>> | null = null
  const zonesNear = (box: Box): readonly NameAsk[] => {
    if (!zoneCells) {
      zoneCells = shapeCells(zones, frame, opts.everyShape === true)
      for (const [at, zone] of zones.entries()) zoneCells.hold(at, zone.shape)
    }
    return zoneCells.near(box)
  }
  /** Whether a zone's title at a place lies on another zone, but for one that its own zone stands in. */
  const onOtherZone = (ask: NameAsk, box: Box): boolean =>
    zonesNear(box).some((other) => other.id !== ask.id && boxMeetsQuad(box, other.corners!) && !standsOn(ask.id, other.id))
  /** Whether another zone is as near to a zone's title at a place as its own, but for one that its own zone stands in. */
  const asNearAnother = (ask: NameAsk, box: Box): boolean => {
    const middle = middleOf(box)
    const own = distanceToPolygon(middle, ask.corners ?? [])
    return zonesNear(grown({ ...middle, width: 0, height: 0 }, own + 1)).some((other) => other.id !== ask.id && distanceToPolygon(middle, other.corners!) <= own && !standsOn(ask.id, other.id))
  }
  /**
   * Whether a zone's title at a place would be read as something else than the title of its zone, in the 3D view: right
   * at a shape of the zone, beside the name of one, on another zone, or out of its corner with another zone as near as
   * its own. It takes such a place where no other is free.
   */
  const readsAsOther = (ask: NameAsk, place: NamePlace, box: Box, out = 0): boolean =>
    ask.lies === 'corner' && inDepth && (atName(ask, place, box, true, out) || onOtherZone(ask, box) || (outOfCorner(ask, place) && asNearAnother(ask, box)) || bodiesAt(box, () => TITLE_OFF).some((shape) => inZone(shape, ask.id)))
  /** A title looks for a place where it is read as nothing else, and takes no other. */
  let onlyAsTitle = false
  /** Where the line of a name's shape hangs under the name, and whether it has room there. */
  const lineUnder = (ask: NameAsk, box: Box): Box | null => {
    if (!ask.line) return null
    const hung: Box = { x: Math.round(box.x + box.width / 2 - ask.line.width / 2), y: bottomOf(box) + NAME_STACK, width: ask.line.width, height: ask.line.height }
    if (!inside(hung) || onNames(hung, ask.id)) return null
    for (const line of lines) if (line.id !== ask.id && boxesMeet(hung, line.box, air)) return null
    return hung
  }
  /** The asks made here for names with their words on two lines: a name that stands by one of them is marked so. */
  const asksOnTwoLines = new WeakSet<NameAsk>()
  /** A name asked with its words on two lines: the place it has so and the place it goes back to so are what it keeps. */
  const askedOnTwoLines = (ask: NameAsk): NameAsk => {
    const { width, height, stands = null, home = null } = ask.onTwoLines!
    const two: NameAsk = { ...ask, width, height, was: stands, wasOut: 0, home }
    asksOnTwoLines.add(two)
    return two
  }
  const put = (ask: NameAsk, place: NamePlace, box: Box, hand: boolean, line: Box | null, forced: boolean, out = 0): void => {
    const before = names.get(ask.id)
    if (before) take(before)
    const stands: NamePut = { id: ask.id, place, box, hand, near: nearest(ask, box), line, forced }
    if (out > 0) stands.out = out
    if (place === 'under' && (out > 0 || touchesOther(ask, box))) stands.below = Math.max(0, Math.round(box.y - bottomOf(ask.shape) - NAME_CLEAR))
    if (asksOnTwoLines.has(ask)) stands.twoLines = true
    names.set(ask.id, stands)
    holdName(stands)
    keptOff.delete(ask.id)
    for (const shape of nearTo(box)) {
      if (shape.id === ask.id) continue
      const on = overlapArea(box, shape.box)
      if (on > 0) cover.set(shape.id, (cover.get(shape.id) ?? 0) + on)
    }
    if (line) {
      const own = lines.find((entry) => entry.id === ask.id)
      if (own) own.box = line
      else lines.push({ id: ask.id, box: line })
    }
  }
  /** Takes a name off again: what it covered is free. */
  const take = (was: NamePut): void => {
    names.delete(was.id)
    for (const shape of cells.near(was.box)) {
      if (shape.id === was.id) continue
      const on = overlapArea(was.box, shape.box)
      if (on > 0) cover.set(shape.id, Math.max(0, (cover.get(shape.id) ?? 0) - on))
    }
  }
  /** The line of a name that is taken from under its shape hangs where the stage has it again. */
  const unhang = (id: ID): void => {
    const at = lines.findIndex((line) => line.id === id)
    if (at < 0) return
    if (at < stage.lines.length) lines[at].box = stage.lines[at].box
    else lines.splice(at, 1)
  }
  /** The name does not try this place again until the stage changes (`NameAsk.barred`). */
  const barredAt = (ask: NameAsk, place: NamePlace, out = 0): boolean => ask.barred?.some((spot) => spot.place === place && (spot.out === out || place === 'by-sign')) === true
  /** The place a name goes back to: the one it had at the last rest with nothing in hand, while the camera stands as it stood then. */
  const homeOf = (ask: NameAsk): NamePlace | null => (opts.goHome ? (ask.home ?? null) : null)
  /**
   * The places of a name: the one it has first, and before that the one it had when nothing was in hand. So a
   * name that the pointer pushed aside on its way stands where it stood when its own shape is pointed at. A
   * name that has neither begins with the side it has in the drawing as laid (`asLaid`).
   */
  const placesOf = (ask: NameAsk): Array<{ place: NamePlace; box: Box; out?: number }> => {
    // The stack is formed in the first layout only, before the lines are laid out: once they are drawn, a name
    // whose shape wears a line finds its own line where the stack would hang it (or on the place itself), and the
    // book's boxes carry no shape. A name that went under then would be gone in the next drawing, and so on.
    const places: Array<{ place: NamePlace; box: Box; out?: number }> = namePlaces(ask, stack && opts.phase !== 'second', roomOf(ask.id))
    for (const first of [ask.asLaid, ask.was, homeOf(ask)]) {
      const had = first ? places.findIndex((entry) => entry.place === first) : -1
      if (had > 0) places.unshift(...places.splice(had, 1))
    }
    // A title in hand stays at the place round its zone that it stands at.
    if (ask.hand && ask.was === 'above' && ask.wasOut) places.unshift(...placesRound(ask).filter(({ out }) => out === ask.wasOut))
    // Beside its own shape's sign a name tries the box it stands at, then every slide, the longest first.
    const beside = places.findIndex((entry) => entry.place === 'by-sign')
    const over = places.find((entry) => entry.place === 'over')
    if (beside >= 0 && over) {
      const stood = ask.was === 'by-sign' ? [{ box: places[beside].box, out: ask.wasOut ?? 0 }] : []
      const slides = [...stood, ...besideSign(over.box, roomOf(ask.id)!).filter((slide) => stood.every((at) => at.out !== slide.out))]
      places.splice(beside, 1, ...slides.map((slide) => ({ place: 'by-sign' as const, ...slide })))
    }
    return places
  }
  /** The places of the name that is looking which are free but for another shape that it touches there. */
  let touching: FreePlace[] = []
  const standsAt = (ask: NameAsk, { place, box, hung, out }: FreePlace): boolean => settles(ask, box, () => put(ask, place, box, false, hung, false, out))
  /** A name that has a place looks for a better one: not where a name stands that has no place in this drawing yet. */
  let settling = false
  const onOneAway = (box: Box, self: ID): boolean => standingNames().some((other) => other.id !== self && !names.has(other.id) && boxesMeet(box, other.box, air))
  /** An ordinary name: its first free place (3.2), or none. `only`: no other places than these. `apart`: none that lies on another shape; 'first': one that touches none, or stands on the face or in the corner of its own, before one that does so with its very edge; those that lie on another go to `touching`. */
  const ordinary = (ask: NameAsk, only: ReadonlyArray<NamePlace | null | undefined> | null = null, under: readonly Box[] = NO_ROOMS, apart: boolean | 'first' = false): boolean => {
    let kept = ''
    const edges: FreePlace[] = []
    /** The free places of a title where it would be read as something else: taken after the others. */
    const asOther: FreePlace[] = []
    for (const { place, box, out } of placesOf(ask)) {
      if (only !== null && !only.includes(place)) continue
      // A place it has left, or that a line as drawn took it from, is not tried again until the stage changes.
      if (barredAt(ask, place)) {
        kept += `${kept === '' ? '' : '; '}${place}: not tried again until the stage changes`
        continue
      }
      const stacked = ask.line && place === 'under'
      const hung = stacked ? lineUnder(ask, box) : null
      let reason = !inside(box)
        ? 'the frame'
        : underFloor(ask, box)
          ? 'under a floor'
          : onFixed(box, undefined, underAt(ask, place, under)) || onTagsThatStand(ask.id, box)
            ? 'a plate, a bar, a sign or a tab'
            : onNameThatStays(ask, box)
              ? 'a name that stays'
            : onNames(box, ask.id) || (settling && onOneAway(box, ask.id))
              ? 'a name before it'
              : place === 'by-sign' && onStanding(box, ask.id)
                ? 'where another name stands'
                : !nearest(ask, box) && !besideIts(ask, place, box)
                ? 'nearer another shape'
                : atStranger(ask, box)
                  ? STRANGER
                : awayFromZone(ask, place, box, out)
                  ? APART
                : !coversLittle(ask, box) || (apart === true && !offOthers(ask, box))
                  ? 'a third of another shape'
                  : onLines(box, ask.id, !stacked)
                    ? 'a line'
                    : stacked && !hung
                      ? 'no room for its line'
                      : null
      const other = reason === null ? onBodyOf(ask, box) : null
      if (other !== null) {
        reason = 'on another shape'
        keptOff.set(ask.id, other)
      }
      // It waits until every name has had its turn: a title that has to leave its place takes that of no shape's name.
      if (reason === STRANGER && !last) {
        why.set(ask.id, `${kept}${kept === '' ? '' : '; '}${place}: ${reason}`)
        return asOther.some((spot) => standsAt(ask, spot))
      }
      if (reason === null && apart === 'first' && (place === 'face' || place === 'corner' ? !offOthers(ask, box) : touchesOther(ask, box))) {
        ;(offOthers(ask, box) ? edges : touching).push({ place, box, hung, out })
        kept += `${kept === '' ? '' : '; '}${place}: touches another shape`
        continue
      }
      if (reason === null && (apart === 'first' || onlyAsTitle) && readsAsOther(ask, place, box, out)) {
        if (!onlyAsTitle) asOther.push({ place, box, hung, out })
        kept += `${kept === '' ? '' : '; '}${place}: at a shape of its zone, or on another`
        continue
      }
      if (reason === null && standsAt(ask, { place, box, hung, out })) return true
      kept += `${kept === '' ? '' : '; '}${place}: ${reason ?? 'the words of a connector'}`
    }
    if ([...edges, ...asOther].some((spot) => standsAt(ask, spot))) return true
    // No place is clear of every breakpoint's sign, and no slide beside its own shape's sign is free: the name takes the place it would have with no sign (where it went home to, where it stood, else by its order), and the sign is drawn over that part of it. A sign never costs a name.
    if (only === null && under === NO_ROOMS && signRooms.length > 0) return [homeOf(ask), ask.was].some((first) => first != null && ordinary(ask, [first], signRooms, apart)) || ordinary(ask, null, signRooms, apart)
    if (only === null) why.set(ask.id, kept)
    return false
  }
  /**
   * While the camera moves a name keeps the place it has until it comes to lie on something that stands before
   * it or on the body of another shape, or leaves the frame: not for coming nearer than 2 px to a neighbour, nor because another shape's middle
   * has passed nearer, nor for a breakpoint's sign that a zoom or a turn carries over it: it stays under the
   * sign for the length of the move. A name that stands beside its own shape's sign keeps that box too, also
   * where the move has brought the place over its shape clear of the sign (nothing more
   * goes out while the map moves because of a sign). What 3.2 asks of a place is asked again when the camera rests.
   */
  const keep = (ask: NameAsk): boolean => {
    const at = namePlaces(ask, stack, roomOf(ask.id), true).find((candidate) => candidate.place === ask.was)
    if (!at) return false
    const out = ask.wasOut ?? 0
    // One that stands further out with its hairline keeps that distance.
    const entry = at.place === 'by-sign' ? at : { place: at.place, box: outAt(ask, at, out) }
    const stacked = !!ask.line && entry.place === 'under'
    air = 0
    const hung = stacked ? lineUnder(ask, entry.box) : null
    const free = inside(entry.box) && onBodyOf(ask, entry.box) === null && !underFloor(ask, entry.box) && !onFixed(entry.box, undefined, withOwnNotes(ask.id, [...signRooms, ...avoided])) && !onTagsThatStand(ask.id, entry.box) && !onNameThatStays(ask, entry.box) && !onNames(entry.box, ask.id) && !onLines(entry.box, ask.id, !stacked) && (!stacked || hung !== null)
    air = NAME_AIR
    if (!free) return false
    put(ask, entry.place, entry.box, false, hung, false, out)
    return true
  }
  /** A place is free for a name in hand (3.3): by the frame and what stands before it; `own`: nearest its own shape too, and not on the body of another. */
  const freeInHand = (ask: NameAsk, box: Box, own: boolean, under: readonly Box[] = NO_ROOMS): boolean =>
    inside(box) && !underFloor(ask, box) && !onFixed(box, ask.id, under) && !onTagsThatStand(ask.id, box) && !onNameThatStays(ask, box) && !onNames(box, ask.id) && (!own || (nearest(ask, box) && onBodyOf(ask, box) === null && !atStranger(ask, box)))
  /**
   * A name in hand stands on the words of a connector where it stood before it was in hand, and while the view turns:
   * pointing at a shape moves no name.
   */
  const holds = (ask: NameAsk, place: NamePlace, out = 0): boolean => (opts.moving === true || opts.goHome === true) && place === ask.was && out === (ask.wasOut ?? 0)
  /** Whether a place is free for a name in hand; where it holds the place, under a box to avoid too. */
  const freeAsHeld = (ask: NameAsk, place: NamePlace, out: number | undefined, free: () => boolean): boolean => (holds(ask, place, out) ? withOpened(free) : free())
  /** A name in hand at one of its places: at one on no other shape, else at any. False where none is free. `under`: the signs' rooms it may lie under. */
  const atItsPlace = (ask: NameAsk, clearOfLines: boolean, own: boolean, under: readonly Box[] = NO_ROOMS): boolean => atOneOf(ask, clearOfLines, own, under, true) || atOneOf(ask, clearOfLines, own, under, false)
  /** `apart`: at none that lies on another shape, but for the one it holds. */
  const atOneOf = (ask: NameAsk, clearOfLines: boolean, own: boolean, under: readonly Box[], apart: boolean): boolean => {
    for (const { place, box, out } of placesOf(ask)) {
      if (apart && !holds(ask, place, out) && !offOthers(ask, box)) continue
      if (barredAt(ask, place) || !freeAsHeld(ask, place, out, () => freeInHand(ask, box, own && !besideIts(ask, place, box), underAt(ask, place, under))) || (own && awayFromZone(ask, place, box, out)) || (place === 'by-sign' && onStanding(box, ask.id))) continue
      const stacked = ask.line && place === 'under'
      if (clearOfLines && onLines(box, ask.id, !stacked)) continue
      const hung = stacked ? lineUnder(ask, box) : null
      if (stacked && !hung) continue
      if (settles(ask, box, () => put(ask, place, box, true, hung, false, out), holds(ask, place, out))) return true
    }
    return false
  }
  /** Where the ordinary names stand as this drawing begins: worked out when a name in hand first asks about a place further out. */
  let standing: Array<{ id: ID; box: Box }> | null = null
  const standingNames = (): Array<{ id: ID; box: Box }> => {
    if (standing !== null) return standing
    standing = []
    for (const other of asks) {
      if (other.hand) continue
      // A name that stands on two lines stands with that block.
      const stood = other.onTwoLines?.stands ? askedOnTwoLines(other) : other
      if (!stood.was) continue
      const stands = namePlaces(stood, stack, roomOf(stood.id)).find((entry) => entry.place === stood.was)
      if (stands) standing.push({ id: stood.id, box: inDepth ? outAt(stood, stands, stood.wasOut ?? 0) : stands.box })
    }
    return standing
  }
  /**
   * A place further out that is not nearest its own shape pushes no ordinary name from the place it has; nor does
   * a slide beside a sign, for an ordinary name or one in hand: a sign never costs a name.
   */
  const onStanding = (box: Box, self: ID): boolean => standingNames().some((other) => other.id !== self && boxesMeet(box, other.box, air))
  /**
   * A name there would be read as a second line of another shape's name: one that is laid out by now, or an
   * ordinary one where it stands (one that the place lies on does not count: it gives way, or bars the place).
   */
  const secondLine = (box: Box, self: ID): boolean => {
    const reads = (other: { id: ID; box: Box }): boolean => other.id !== self && !boxesMeet(box, other.box, air) && readAsOne(box, other.box)
    for (const other of names.values()) if (reads(other)) return true
    return standingNames().some((other) => !names.has(other.id) && reads(other))
  }
  /**
   * A place further out is free for a name in hand: as one of its places is, and against the lines as drawn (the
   * second layout) clear of every line, its own too. Out there no hairline ties it to its shape, so where it is
   * not nearest its own shape (`own` false) nothing says whose it is: there it lies on no more than a third of
   * another shape's picture and never where the name of another shape stands.
   */
  const freeFurtherOut = (ask: NameAsk, box: Box, clearOfLines: boolean, own: boolean): boolean =>
    freeInHand(ask, box, own, withOwnNotes(ask.id, NO_ROOMS)) && (own || (coversLittle(ask, box) && !onStanding(box, ask.id))) && !(clearOfLines && onLines(box, ask.id, true))
  /**
   * A name in hand that finds none of its places free stands further out, before it is drawn on anything: each
   * of its places pushed away from its shape 4 px at a time, as far as `NAME_FAR`, the nearest of all its sides
   * first. So the name of a shape whose sign's words stand over it, with the pile of its work at its door and
   * its sign's disc at its corner, is read over those words and not under the pile. Not a zone's title, nor a
   * name on its shape's face; not under a shape that wears a line (its line hangs there).
   *
   * It never stands where it reads as a second line of another shape's name, nor
   * further out on that side: that name would lie between it and its shape. There its side ends.
   */
  const furtherOut = (ask: NameAsk, clearOfLines: boolean, own: boolean): boolean => {
    if (ask.lies === 'corner') return false
    // The side it stands on comes first among its sides (`placesOf`).
    const sides = placesOf(ask).filter((entry) => entry.place === 'over' || entry.place === 'right' || entry.place === 'left' || (entry.place === 'under' && !ask.line))
    const ended = new Set<NamePlace>()
    const takes = (side: { place: NamePlace; box: Box }, out: number): boolean => {
      const box = pushedOut(side, out)
      if (secondLine(box, ask.id)) ended.add(side.place)
      if (ended.has(side.place) || barredAt(ask, side.place, out) || !freeAsHeld(ask, side.place, out, () => freeFurtherOut(ask, box, clearOfLines, own))) return false
      return settles(ask, box, () => put(ask, side.place, box, true, null, false, out), holds(ask, side.place, out))
    }
    // While the camera moves a name keeps its side, as far out as that has to go: what it stands clear of
    // comes nearer and goes, and a name that changed sides with it would come and go all the way (section 5).
    const kept = opts.moving ? sides.find((side) => side.place === ask.was) : undefined
    if (kept) for (let out = NAME_FAR_STEP; out <= NAME_FAR; out += NAME_FAR_STEP) if (takes(kept, out)) return true
    for (let out = NAME_FAR_STEP; out <= NAME_FAR; out += NAME_FAR_STEP) for (const side of sides) if (side !== kept && takes(side, out)) return true
    return false
  }
  /**
   * The title of a zone that none of its four places takes, outside an edge of its zone, in the 3D view: the first of
   * those places that is free (`placesRound`), and the one that it stands at before the rest. `only`: at that one alone.
   */
  const roundIts = (ask: NameAsk, only?: number): boolean => {
    if (ask.lies !== 'corner' || !inDepth) return false
    const places = placesRound(ask).filter(({ out }) => only === undefined || out === only)
    return places.some(({ place, box, out }) => {
      if (!coversNone(ask, place, box, out) || onItsShapes(ask, box) || atStranger(ask, box) || awayFromZone(ask, place, box, out) || (onlyAsTitle && (out > ROUND_NEAR || readsAsOther(ask, place, box, out)))) return false
      return settles(ask, box, () => put(ask, place, box, false, null, false, out))
    })
  }
  /** Whether a place round its zone is free for a title: in the frame, on nothing that is drawn, and a line further out at no other zone. */
  const coversNone = (ask: NameAsk, place: NamePlace, box: Box, out: number): boolean =>
    !barredAt(ask, place, out) && inside(box) && !(asNoName && unnamedAt(ask, box).length > 0) && !underFloor(ask, box) && !onFixed(box, undefined, withOwnNotes(ask.id, NO_ROOMS)) && !onTagsThatStand(ask.id, box) && !onNames(box, ask.id) && !(settling && onOneAway(box, ask.id)) &&
    onBodyOf(ask, box) === null && coversLittle(ask, box) && !onLines(box, ask.id, true) && !(out > ROUND_NEAR && asNearAnother(ask, box))
  /**
   * The title of a zone that no place takes by every rule stands all the same, in the 3D view: at the place that is the
   * least amiss of those where it covers no name, touches no shape outside its zone, and lies over the sheet of another
   * layer with its edge at the most (`TITLE_ON_SHEET`). Where only the words of connectors are in its way it covers the fewest
   * of them. `asItStood`: at the place that it stands at alone.
   */
  const leastAmiss = (ask: NameAsk, asItStood = false): boolean => {
    if (ask.lies !== 'corner' || !inDepth) return false
    const open = [...namePlaces(ask).map((at) => ({ ...at, out: 0 })), ...placesRound(ask)]
      .filter((at) => (!asItStood || standsThere(ask, at)) && coversNone(ask, at.place, at.box, at.out) && !strangersNear(ask, at.box, () => NAME_CLEAR) && !(outOfCorner(ask, at.place) && readOverAnother(ask, at.box)))
      .map((at) => ({ ...at, wrong: wrongAt(ask, at) }))
      .filter(({ wrong }) => wrong < Number.POSITIVE_INFINITY)
      .sort((a, b) => a.wrong - b.wrong)
    const tries = (): boolean => open.some(({ place, box, out }) => settles(ask, box, () => put(ask, place, box, false, null, false, out)))
    return tries() || onLeastWords(ask, tries)
  }
  const standsThere = (ask: NameAsk, { place, out }: { place: NamePlace; out: number }): boolean => place === ask.was && out === (ask.wasOut ?? 0)
  /**
   * How much is amiss with a place for a title that no place takes by every rule: an eighth of it over another sheet
   * counts as being read as something else does, and half as much as standing at a shape or a name outside its zone. Where
   * it stands it stays, but for a place that is better by more than one of these.
   */
  const wrongAt = (ask: NameAsk, at: { place: NamePlace; box: Box; out: number }): number => {
    const { place, box, out } = at
    const away = outOfCorner(ask, place)
    const over = away ? onOtherSheet(ask, box, ON_TITLE) : 0
    if (over > TITLE_ON_SHEET) return Number.POSITIVE_INFINITY
    const strange = [strangersNear(ask, box, () => TITLE_OFF), away && atName(ask, place, box, false, out)].filter(Boolean).length
    return over * 4 + strange + (readsAsOther(ask, place, box, out) ? 0.5 : 0) + (onItsShapes(ask, box) ? 1 : 0) - (standsThere(ask, at) ? 1 : 0)
  }
  /**
   * The title of a zone beside a shape that is drawn without its own name makes room for that name, and stands elsewhere at
   * its zone; where the name finds no place all the same the title goes to a place that is beside no such shape. With
   * neither it stays.
   */
  const notAsName = (ask: NameAsk, stood: NamePut): void => {
    const shapes = unnamedAt(ask, stood.box)
    if (shapes.length === 0) return
    takeOff(stood)
    const named = shapes.filter((shape) => ordinaryShown() < most - 1 && finds(shape))
    asNoName = true
    const stands = leastAmiss(ask)
    asNoName = false
    if (stands) return
    for (const { id } of named) takeOff(names.get(id)!)
    put(ask, stood.place, stood.box, false, null, false, stood.out)
    why.delete(ask.id)
  }
  /**
   * The name of a shape that found no place looks once more as the titles stand: it takes one that a title has left since,
   * or the room of a title out of its corner. That title then goes elsewhere at its zone. With no other place a title that
   * comes in this drawing is left out, and one that stood there stays.
   */
  const beforeTitles = (ask: NameAsk): boolean => {
    if (ordinaryShown() >= most) return false
    if (finds(ask)) return true
    const places = namePlaces(ask)
    return zones.some((title) => {
      const stood = names.get(title.id)
      if (!stood || stood.hand || !outOfCorner(title, stood.place) || !mayMove(title) || !places.some(({ box }) => boxesMeet(box, stood.box, air))) return false
      takeOff(stood)
      if (finds(ask)) {
        if (finds(title) || roundIts(title) || leastAmiss(title) || !title.was) return true
        takeOff(names.get(ask.id)!)
      }
      put(title, stood.place, stood.box, false, null, false, stood.out)
      why.delete(title.id)
      return false
    })
  }
  /** A title that stands on a shape of its zone goes beside it, where a place there is free. */
  const offItsShapes = (ask: NameAsk, stood: NamePut): void => {
    takeOff(stood)
    if (roundIts(ask) || leastAmiss(ask)) {
      const stands = names.get(ask.id)!
      if (!onItsShapes(ask, stands.box)) return
      takeOff(stands)
    }
    put(ask, stood.place, stood.box, false, null, false, stood.out)
    why.delete(ask.id)
  }
  /** A title moves for another name as the view comes to rest. While something is in a hand it does not, where it has a place to go back to. */
  const mayMove = (ask: NameAsk): boolean => !opts.still && !(opts.goHome && homeOf(ask))
  /** The title of a zone that finds no place since the title of another has it: the two stand where both have one, if there is such a place. */
  const inPlaceOfTitle = (ask: NameAsk): boolean => {
    const places = placesRound(ask)
    const inTheWay = zones.filter(({ id }) => {
      const other = names.get(id)
      return id !== ask.id && other !== undefined && !other.hand && mayMove(byId().get(id)!) && places.some(({ box }) => boxesMeet(box, other.box, air))
    })
    return inTheWay.slice(0, TITLES_MOVED).some((other) => {
      const stood = names.get(other.id)!
      takeOff(stood)
      if (leastAmiss(ask) && (finds(other) || roundIts(other) || leastAmiss(other))) return true
      const stands = names.get(ask.id)
      if (stands) takeOff(stands)
      put(other, stood.place, stood.box, false, null, false, stood.out)
      why.delete(other.id)
      return false
    })
  }
  /** It lies under one of the boxes to avoid, with more of itself than its very edge: nearer than that it reads, and stays where it is. */
  const underAvoided = (box: Box): boolean => avoided.some((other) => overlapArea(box, other) > NAME_TOUCHES * box.width * box.height)
  /**
   * Each name that stands under one of the boxes to avoid goes to a place clear of them, where one is free among the names
   * as they stand, further out with its hairline too; else it stays.
   */
  const goClear = (): void => {
    opened = false
    last = true
    for (const ask of asks) {
      const stood = names.get(ask.id)
      if (!stood || stood.hand || !underAvoided(stood.box)) continue
      takeOff(stood)
      if (finds(ask) || (ask.onTwoLines && finds(askedOnTwoLines(ask))) || besideWithLine(ask) || roundIts(ask) || leastAmiss(ask)) continue
      put(stood.twoLines ? askedOnTwoLines(ask) : ask, stood.place, stood.box, false, stood.line, false, stood.out)
      why.delete(ask.id)
    }
  }
  /** The hairline of a name that stands further out runs to its shape over the body of no other shape and over no other name. */
  const lineIsClear = (ask: NameAsk, place: NamePlace, box: Box): boolean => {
    const { x, y, width, height } = ask.shape
    const [middle, level] = [box.x + Math.floor(box.width / 2), box.y + Math.floor(box.height / 2)]
    const upright = place === 'over' || place === 'under'
    const from = place === 'over' ? bottomOf(box) : place === 'under' ? y + height : place === 'right' ? x + width : rightOf(box)
    const to = place === 'over' ? y : place === 'under' ? box.y : place === 'right' ? box.x : x
    const line: Box = upright ? { x: middle, y: from, width: NAME_TIE_WIDE, height: to - from } : { x: from, y: level, width: to - from, height: NAME_TIE_WIDE }
    return !onNames(line, ask.id) && cells.near(line).every((shape) => shape.id === ask.id || !shape.body || !boxMeetsQuad(line, outlineOf(shape)) || standsOn(ask.id, shape.id))
  }
  /**
   * An ordinary name further out than its places, with its hairline: `NAME_FAR_STEP` at a time as far as `NAME_FAR`,
   * the nearest of all its sides first, on no other shape. `only`: at this place alone.
   */
  const besideWithLine = (ask: NameAsk, only?: NameSpot): boolean => {
    if (ask.lies === 'corner') return false
    const sides = placesOf(ask).filter(({ place }) => (place === 'over' || place === 'right' || place === 'left' || (place === 'under' && !ask.line)) && !barredAt(ask, place))
    for (let out = NAME_FAR_STEP; out <= NAME_FAR; out += NAME_FAR_STEP) {
      if (only && only.out !== out) continue
      for (const side of sides) {
        if (only && only.place !== side.place) continue
        const box = pushedOut(side, out)
        if (barredAt(ask, side.place, out) || !inside(box) || underFloor(ask, box) || onFixed(box, undefined, withOwnNotes(ask.id, NO_ROOMS)) || onTagsThatStand(ask.id, box) || onNameThatStays(ask, box)) continue
        if (onNames(box, ask.id) || onStanding(box, ask.id) || !offOthers(ask, box) || !coversLittle(ask, box) || onLines(box, ask.id, true) || !lineIsClear(ask, side.place, box)) continue
        if (settles(ask, box, () => put(ask, side.place, box, false, null, false, out))) return true
      }
    }
    return false
  }
  /**
   * A name in hand: at one of its places nearest its own shape; else further out, still nearest its own shape
   * (a name over the pile at its own door is better than one across a neighbour's picture); then the same two
   * without its own shape. Before it goes further out it takes the place it would have with no breakpoint's
   * sign, the sign drawn over that part of it: a sign pushes no name out. Where only the words of connectors lie on
   * those nearest its own shape it stands where it covers least of them. With none of all these clear of the boxes to
   * avoid it takes the first under one. False where it has no place.
   */
  const atOrOut = (ask: NameAsk, clearOfLines: boolean, own: boolean): boolean =>
    atItsPlace(ask, clearOfLines, own) || (signRooms.length > 0 && atItsPlace(ask, clearOfLines, own, signRooms)) || furtherOut(ask, clearOfLines, own)
  const inHand = (ask: NameAsk, clearOfLines: boolean): boolean => {
    offWords.delete(ask.id)
    const stands = (): boolean => [true, false].some((own) => atOrOut(ask, clearOfLines, own) || onLeastWords(ask, () => atOrOut(ask, clearOfLines, own)))
    return stands() || (avoided.length > 0 && withOpened(stands))
  }
  /**
   * How much a name at a place lies on what stands before it, in square pixels, measured with the air it should
   * have kept. A sign with its words, the pile and another name weigh four times a plate: a plate hides the
   * name; a sign's words under the wrong name, and two names on each other, say what is not so.
   */
  const liesOn = (ask: NameAsk, box: Box): number => {
    const aired = grown(box, NAME_AIR)
    let on = Math.max(0, box.width * box.height - overlapArea(box, { x: 0, y: 0, width: frame.width, height: frame.height })) * 4
    if (underFloor(ask, box)) on += box.width * box.height * 4
    const own = ownBarOf(ask.id)
    const notes = withOwnNotes(ask.id, NO_ROOMS)
    for (const other of stage.before) if (other !== own && !notes.includes(other)) on += overlapArea(aired, other)
    if (stage.tagsStand?.clear.has(ask.id)) for (const tag of stage.tagsStand.boxes) on += overlapArea(aired, tag)
    for (const sign of stage.signs) {
      on += overlapArea(aired, { x: sign.x - sign.reach, y: sign.y - sign.reach, width: sign.reach * 2, height: sign.reach * 2 }) * NAME_ON_SIGN
      if (sign.text) on += overlapArea(aired, sign.text) * NAME_ON_SIGN
      // The middle of a disc on the name: the disc cuts the name in two ("Cloud compu" and then the disc), and
      // the name counts as lying on a sign with all of itself, more than under a floor, where it is still read.
      // (A disc that only just reaches a place takes that little of it, as before.)
      if (sign.x > aired.x && sign.x < rightOf(aired) && sign.y > aired.y && sign.y < bottomOf(aired)) on += box.width * box.height * (NAME_ON_SIGN + 1)
    }
    if (stage.piles) on += coveredArea(aired, stage.piles) * NAME_ON_PILE
    for (const tab of stage.tabs) if (boxMeetsQuad(box, tab, NAME_AIR)) on += box.width * box.height
    for (const other of names.values()) if (other.id !== ask.id) on += overlapArea(aired, other.box) * NAME_ON_NAME
    for (const words of wordCells?.near(aired) ?? []) on += overlapArea(aired, words)
    return on
  }
  /**
   * The one exception: a name in hand that has no place is drawn all the same, where it lies on least of what
   * stands before it. Every name in hand, the name of a shape that is in hand for its sign or its tie too (it is
   * always drawn). Not at a place it is barred from; barred from all, it stays at the
   * side it stands on.
   */
  const allTheSame = (ask: NameAsk): boolean => {
    const places = placesOf(ask).filter((entry) => !(ask.line && entry.place === 'under'))
    const open = places.filter((entry) => !barredAt(ask, entry.place))
    let best = open.length > 0 ? undefined : places.find((entry) => entry.place === ask.was)
    let least = Number.POSITIVE_INFINITY
    if (!best) {
      for (const entry of open.length > 0 ? open : places) {
        const on = liesOn(ask, entry.box)
        if (on < least) {
          least = on
          best = entry
        }
      }
    }
    if (!best) return false
    put(ask, best.place, best.box, true, null, true)
    why.delete(ask.id)
    return true
  }
  /**
   * A name that stands further out is tried once more where a name laid out after it has made its place a bad
   * one: one stands a line's height over or under it, or one that is drawn all the same has come to lie on it
   * (that one had no place to go to). With no other place it is drawn at its shape where it would be read with
   * the other (never a second line), and stays where the other lies on it.
   */
  const triedOnceMore = (ask: NameAsk): void => {
    const stands = names.get(ask.id)
    if (!stands || stands.forced || !stands.out) return
    const read = secondLine(stands.box, ask.id)
    if (!read && !onNames(stands.box, ask.id)) return
    take(stands)
    if (inHand(ask, false)) return
    if (read) allTheSame(ask)
    else put(ask, stands.place, stands.box, true, stands.line, false, stands.out)
  }
  const ordinaryShown = (): number => {
    let count = 0
    for (const entry of names.values()) if (!entry.hand) count++
    return count
  }
  /**
   * An ordinary name takes its first free place. In the 3D view that is one on no other shape, at its shape or
   * further out with its hairline, before one that touches another. Where only the words of connectors lie on its
   * places it stands where it covers least of them, in its own turn and not while the view turns: there no name
   * comes to lie on them.
   */
  const finds = (ask: NameAsk): boolean => {
    offWords.delete(ask.id)
    return walks(ask) || (!opts.moving && onLeastWords(ask, () => walks(ask)))
  }
  const walks = (ask: NameAsk): boolean => {
    if (!inDepth) return ask.behind ? ordinary(ask, null, NO_ROOMS, true) || besideWithLine(ask) || ordinary(ask) : ordinary(ask)
    touching = []
    // The side it has in the drawing as laid is kept as the place of a name that stands is (`stays`): with its very edge on another shape too.
    if (ask.asLaid && ordinary(ask, [ask.asLaid], NO_ROOMS, true)) return true
    if (ordinary(ask, null, NO_ROOMS, 'first')) return true
    const onOthers = touching.length > 0 || keptOff.has(ask.id) || ask.behind === true
    return (onOthers && besideWithLine(ask)) || touching.some((spot) => standsAt(ask, spot))
  }
  /**
   * It stands where it stood. In the 3D view a place that touches another shape, or one further out, or on the words of
   * a connector, is kept while no better one is free (`settle`). `home`: it is the place that it goes back to, and is kept.
   */
  const stays = (ask: NameAsk, home = false): boolean => {
    offWords.delete(ask.id)
    const out = inDepth ? ask.wasOut : 0
    if (!out && ordinary(ask, [ask.was], NO_ROOMS, inDepth)) {
      if (outOfCorner(ask, ask.was) && !home && !opts.still) uneasy.push(ask)
      return true
    }
    if (!inDepth) return false
    const asItStood = (): boolean => (!!ask.was && !!out && (besideWithLine(ask, { place: ask.was, out }) || roundIts(ask, out))) || ordinary(ask, [ask.was])
    if (!asItStood() && !onLeastWords(ask, asItStood) && !leastAmiss(ask, true)) return false
    if (!home && !opts.still) uneasy.push(ask)
    return true
  }
  /** The title of a zone stands elsewhere than in its corner in the 3D view: it goes back once the corner is free. */
  const outOfCorner = (ask: NameAsk, place: NamePlace | null | undefined): boolean => inDepth && ask.lies === 'corner' && !!place && place !== 'corner'
  /** The names that stand on another shape, on words, further out or, a title, out of its corner, since they stood there. */
  const uneasy: NameAsk[] = []
  /** How far a place is from a free one at the shape itself: further out, on another shape, on words. A title out of its corner is a little amiss, round its zone a little more, and where it is read as something else more than that. */
  const amiss = (ask: NameAsk, { place, box, out = 0 }: NamePut): number =>
    (meetsWords(ask, box) ? 3 * NAME_FAR : touchesOther(ask, box) ? 2 * NAME_FAR : ask.lies === 'corner' ? out / ROUND_ALL : out) + (outOfCorner(ask, place) ? 0.5 : 0) + (readsAsOther(ask, place, box, out) ? 2 : 0)
  const takeOff = (name: NamePut): void => {
    take(name)
    if (name.line) unhang(name.id)
  }
  /** Each of them goes to a better place where one is free, once every name that stands has its place: it takes none from another. */
  const settle = (): void => {
    settling = true
    for (const ask of uneasy) {
      const stood = names.get(ask.id)
      if (!stood) continue
      takeOff(stood)
      onlyAsTitle = true
      const home = outOfCorner(ask, stood.place) && ordinary(ask, ['corner'], NO_ROOMS, true)
      onlyAsTitle = false
      if (!home) finds(ask)
      const found = names.get(ask.id)
      if (found && amiss(ask, found) < amiss(ask, stood)) continue
      if (found) takeOff(found)
      put(ask, stood.place, stood.box, false, stood.line, false, stood.out)
      why.delete(ask.id)
    }
    settling = false
  }
  /** Back at the place it had with nothing in hand: in the 3D view as a name that stands there, so that it keeps its hairline and its distance. */
  const goesHome = (ask: NameAsk): boolean => (homeOf(ask) === 'above' && !!ask.homeOut && roundIts(ask, ask.homeOut)) || (inDepth && homeOf(ask) === ask.was ? stays(ask, true) : ordinary(ask, [homeOf(ask)], NO_ROOMS, inDepth))
  /** An ordinary name that comes, in its turn, while there is room for one name more. */
  const comes = (ask: NameAsk): void => {
    if (ordinaryShown() >= most) why.set(ask.id, `more than ${most} names`)
    else finds(ask)
  }
  /** It has a place on two lines to go back to or to keep: while it has that place it is not asked on one line. */
  const keepsTwoLines = (ask: NameAsk): boolean => !!ask.onTwoLines && (!!ask.onTwoLines.stands || (opts.goHome === true && !!ask.onTwoLines.home))

  if (opts.phase !== 'second') {
    // The names in hand, by the order, each where it has a place, at its shape or further out. Those that have
    // none are drawn all the same once the others stand, the names of the shapes that wear a sign first: a sign
    // beside which another shape's name stands is read as that shape's.
    const placeless: NameAsk[] = []
    for (const ask of asks) if (ask.hand && !names.has(ask.id) && !inHand(ask, false)) placeless.push(ask)
    for (const ask of [...placeless.filter((entry) => entry.sign), ...placeless.filter((entry) => !entry.sign)]) allTheSame(ask)
    for (const ask of asks) if (ask.hand) triedOnceMore(ask)
  }
  if (opts.phase !== 'first') {
    // A name of the first layout that a line as drawn lies on (the line of its own stack apart) is laid out
    // again: a name in hand takes its first place free of every line, and with none it stays; an ordinary name
    // gives way to the line (row 7 of the table) and is laid out below with the rest.
    for (const ask of asks) {
      const placed = names.get(ask.id)
      if (!placed || placed.forced) continue
      // While the camera moves an ordinary name keeps its place until a line comes to lie on it, not for coming
      // nearer than 2 px (what 3.2 asks of a place is asked again when the camera rests).
      if (opts.moving && !ask.hand) air = 0
      const lain = onLines(placed.box, ask.id, placed.line === null)
      air = NAME_AIR
      if (!lain) continue
      take(placed)
      if (ask.hand) {
        if (!inHand(ask, true)) put(ask, placed.place, placed.box, true, placed.line, false, placed.out ?? 0)
        continue
      }
      if (placed.line) unhang(ask.id)
      layout.taken ??= new Map()
      layout.taken.set(ask.id, placed.place)
    }
  }
  if (opts.phase === 'first' && !stack) return layout
  const openToAll = stage.clearAfter === true && !opts.moving
  if (openToAll) opened = true
  /** With the stack, the shapes that wear a line come before the lines are laid out; the rest after. */
  const mine = (ask: NameAsk): boolean => !ask.hand && !names.has(ask.id) && (opts.phase !== 'first' || !!ask.line)
  // While the camera moves none changes place: a name that shows keeps its place while nothing lies on it. At
  // rest, while the camera stands as it stood when nothing was in hand, every name first goes back to the place
  // it had then, where that is free (so that what a hand or a selection pushed aside stands where it stood once
  // the hand is gone, whatever came meanwhile); then a name that shows keeps the place it has; then the names
  // that do not show come by the order. After a camera move no name leaves a free place for an earlier one.
  if (opts.moving) {
    for (const ask of asks) if (mine(ask) && ask.was && ordinaryShown() < most) keep(ask)
    // A name that stands on two lines keeps them with its place, once the names on one line have kept theirs.
    if (opts.phase !== 'first') for (const ask of asks) if (mine(ask) && ask.onTwoLines?.stands && ordinaryShown() < most) keep(askedOnTwoLines(ask))
  } else {
    // The name of a shape that wears a breakpoint's sign takes its turn before every other ordinary name: none
    // that steps aside for a sign, or that comes, takes the place the sign's own name has with no sign (so the
    // name of the shape a run stops at is shown at the stop where it is shown with no breakpoint). In the first
    // layout too, line or none: the names of the shapes that wear a line are laid there, before the rest.
    for (const ask of asks) if (!ask.hand && !names.has(ask.id) && signed.has(ask.id) && !keepsTwoLines(ask) && ordinaryShown() < most) walks(ask)
    for (const ask of asks) if (mine(ask) && homeOf(ask) && ordinaryShown() < most) goesHome(ask)
    for (const ask of asks) if (mine(ask) && ask.was && ordinaryShown() < most) stays(ask)
    settle()
  }
  if (opts.moving && !opts.refresh) return layout
  // While the camera moves a name comes only where it has room to stay a while; and none changes place: a name
  // that has just lost its place (in this very layout, or less than 0.6 s ago) goes, and comes at a later one.
  if (opts.moving) air = NAME_AIR_MOVING
  for (const ask of asks) {
    if (!mine(ask) || (!opts.moving && keepsTwoLines(ask))) continue
    if (opts.moving && (ask.left || ask.was || ask.onTwoLines?.stands)) why.set(ask.id, 'lost its place a moment ago')
    else comes(ask)
  }
  // On two lines, last and only at rest: every name has had its turn on one line by now, in both layouts of a
  // drawing, so a name that takes a place here takes room that no name on one line took, and none gives way to
  // it. Among themselves they take the turns of the names on one line: back to where each stood with nothing in
  // hand, then where it stands, then by the order.
  if (opts.moving || opts.phase === 'first') return layout
  const onTwo = asks.filter((ask) => mine(ask) && ask.onTwoLines).map(askedOnTwoLines)
  const comesOnTwo = (two: NameAsk): void => {
    if (!waits(two)) return
    const onOne = why.get(two.id)
    if (!finds(two) && onOne !== undefined) why.set(two.id, `${onOne}; on two lines: ${why.get(two.id)}`)
  }
  const waits = (two: NameAsk): boolean => !names.has(two.id) && ordinaryShown() < most
  for (const two of onTwo) if (waits(two) && homeOf(two)) ordinary(two, [homeOf(two)])
  for (const two of onTwo) if (waits(two) && two.was) ordinary(two, [two.was])
  // A name that has lost the place it had on two lines is asked on one line now, as a name that comes.
  for (const ask of asks) if (mine(ask) && keepsTwoLines(ask)) comes(ask)
  for (const two of onTwo) comesOnTwo(two)
  const left = (titles: readonly NameAsk[], stands: (ask: NameAsk) => boolean): NameAsk[] => titles.filter((ask) => ordinaryShown() >= most || !stands(ask))
  /** The titles without a place, each in the rule of its turn: at its places, round its zone, and last at the place that is the least amiss. */
  const goRound = (): void => {
    last = true
    let round = left(asks.filter((ask) => isTitle(ask) && mine(ask)), finds).slice(0, ROUND_TITLES)
    round = left(round, (ask) => roundIts(ask))
    closer = true
    round = left(round, (ask) => roundIts(ask))
    closer = false
    round = left(round, (ask) => leastAmiss(ask))
    // A title that stands clear of the boxes to avoid makes room for none that stands under one.
    if (!opened || openToAll) left(round, inPlaceOfTitle)
  }
  // The titles that found none of their places take what room is left round their zones, once every name
  // has had its turn: a title takes no place that the name of a shape would have.
  if (inDepth) {
    // A name that came after such a title may stand beside it: the title then looks again.
    for (const ask of asks) {
      const stands = ask.lies === 'corner' && !ask.hand ? names.get(ask.id) : undefined
      if (stands && awayFromZone(ask, stands.place, stands.box, stands.out)) takeOff(stands)
    }
    goRound()
    // A title that would be read as something else goes where it is read as the title of its zone, if such a place is free
    // once every name has its own, and else stays. The place is chosen as the view comes to rest, and kept.
    const looking = opts.still ? [] : asks.filter((ask) => {
      const stands = ask.lies === 'corner' && !ask.hand ? names.get(ask.id) : undefined
      return stands !== undefined && !holds(ask, stands.place, stands.out) && readsAsOther(ask, stands.place, stands.box, stands.out)
    })
    onlyAsTitle = true
    for (const ask of looking.slice(0, ROUND_TITLES)) {
      const stood = names.get(ask.id)!
      takeOff(stood)
      if (!ordinary(ask, null, NO_ROOMS, 'first') && !roundIts(ask)) put(ask, stood.place, stood.box, false, null, false, stood.out)
      why.delete(ask.id)
    }
    onlyAsTitle = false
    for (const ask of zones) {
      const stands = ask.hand || !mayMove(ask) ? undefined : names.get(ask.id)
      if (stands && onItsShapes(ask, stands.box)) offItsShapes(ask, stands)
    }
    for (const ask of zones) {
      const stands = ask.hand || !mayMove(ask) ? undefined : names.get(ask.id)
      if (stands && outOfCorner(ask, stands.place)) notAsName(ask, stands)
    }
    if (zones.length > 0) for (const ask of asks) if (mine(ask) && !isTitle(ask)) beforeTitles(ask)
  }
  // The names that have no place clear of the boxes to avoid, once every other has its own: those of shapes before the titles of zones.
  if (avoided.length > 0 && !openToAll)
    withOpened(() => {
      for (const ask of asks) if (mine(ask) && !isTitle(ask)) comes(ask)
      for (const two of onTwo) comesOnTwo(two)
      if (inDepth) goRound()
      else for (const ask of asks) if (mine(ask)) comes(ask)
    })
  if (avoided.length > 0 && (openToAll || (inDepth && !opts.moving))) goClear()
  return layout
}

/** The names' places with nothing in hand, and the camera they are the places of (its matrices and the stage's size). */
export interface PlacesKept {
  camera: readonly number[]
  places: ReadonlyMap<ID, NamePlace | null>
}

/** What the stage keeps for the choice of "Shapes show": the choice and the stage of the last drawing, and the places the names had as the choice left Nothing. */
export interface ChoiceKept {
  choice: string
  stage: string
  plain: PlacesKept | null
}

/** Before the first drawing. */
export const NO_CHOICE: ChoiceKept = { choice: 'none', stage: '', plain: null }

/**
 * A drawing finds the choice of "Shapes show" (`choice`; 'none': nothing is chosen) on a stage, with the camera
 * as it stands. As the choice leaves Nothing, the places the names have with nothing in hand are kept with their
 * camera (`home`: null where the camera has moved since the rest they are the places of). When the choice is
 * Nothing again and the camera stands as it stood, `back` is those places: the stage goes back to its very names
 * and places, as it does when a selection is dropped.
 *
 * Where it is Nothing again with no such places to go back to (the camera has moved while the choice was on, or
 * another view was visited and what was kept went with its stage), the stage opens `anew`: nothing is kept, and
 * the names stand where they would if the drawing were opened as it is now. What a
 * choice moved (the legend's taller panel over a name's place) has gone with it and leaves no trace.
 */
export function choiceSeen(kept: ChoiceKept, now: { choice: string; stage: string; camera: readonly number[] }, home: () => PlacesKept | null): { kept: ChoiceKept; back: PlacesKept | null; anew: boolean } {
  if (kept.stage !== now.stage) return { kept: { choice: now.choice, stage: now.stage, plain: null }, back: null, anew: false }
  if (kept.choice === now.choice) return { kept, back: null, anew: false }
  if (kept.choice === 'none') return { kept: { ...kept, choice: now.choice, plain: home() }, back: null, anew: false }
  if (now.choice !== 'none') return { kept: { ...kept, choice: now.choice }, back: null, anew: false }
  const plain = kept.plain
  const stands = plain !== null && plain.camera.length === now.camera.length && plain.camera.every((value, index) => Math.abs(value - now.camera[index]) <= 1e-9)
  return { kept: { ...kept, choice: 'none', plain: null }, back: stands ? plain : null, anew: !stands }
}

/** How many names of a layout lie on what stands before them all the same (the one exception: a check counts it). */
export function forcedNames(layout: NameLayout): number {
  let count = 0
  for (const put of layout.names.values()) if (put.forced) count++
  return count
}

/* ---------------------------------------------------------------- the hairline */

/** How far the hairline of a name that stands beside or over its shape reaches into the shape's box, in pixels. */
export const NAME_TIE_INTO = 3
/**
 * The strength of that hairline: the name's ink at this much (at 40 % it was found, at
 * the size a diagram opens at, only by one who knew where it was).
 */
export const NAME_TIE_INK = 0.7
/** How wide that hairline is, in pixels of the stage. */
export const NAME_TIE_WIDE = 1
/** Which way a hairline runs from a name's nearest edge to its shape. */
export type NameTie = 'down' | 'left' | 'right' | 'up'

/**
 * The hairline that ties a readable name to its shape where the name does not stand under it (a name
 * over or beside its shape lies between two pictures, and which it names had to be worked out): 1 px
 * from the middle of the name's nearest edge across the 3 px it keeps clear and 3 px into its shape's box. None
 * for a name under its shape or on its face, for a zone's title (it stands in its own corner), nor for a name
 * whose shape is `outlined`: pointed at, selected, lit or the step's, which ties the two already. (A name that is
 * in hand only for its shape's sign has its hairline: nothing else says whose it is.) None either for a name in
 * hand that stands further out than its place: what it stands clear of lies between the two. Any other name
 * out there has it, from under its shape too, as long as it is far out: nothing lies between (`besideWithLine`).
 * So has a name under its shape that touches the body of another: whose it is has to be said.
 */
export function nameTie(put: Pick<NamePut, 'place' | 'out' | 'below'> & { hand?: boolean }, outlined = false): NameTie | null {
  const out = (put.out ?? 0) > 0
  if (outlined || (out && put.hand !== false)) return null
  if (put.place === 'under') return out || put.below !== undefined ? 'up' : null
  return put.place === 'over' ? 'down' : put.place === 'right' ? 'left' : put.place === 'left' ? 'right' : null
}

/** How far past the clear of a name its hairline runs. */
export const tieOutOf = (put: Pick<NamePut, 'place' | 'out' | 'below'>): number => (put.place === 'under' ? put.below : undefined) ?? put.out ?? 0

/**
 * The colour a name is read against where it stands, which its rim is painted in. The title of a zone lies on
 * the floor of its zone at two of its places; at the other two it stands outside the zone and keeps the ground
 * of the drawing, also where the zone lies on a sheet or in another zone (`titleAgainst`).
 */
export function readAgainst(name: { rim: string; floor: string | null; tab?: string }, place: NamePlace | null, onTab = false): string {
  if (onTab && name.tab !== undefined && place === 'corner') return name.tab
  return name.floor !== null && (place === 'corner' || place === 'north-east') ? name.floor : name.rim
}

/** A zone as far as the small tab under its readable title goes: `fontSize` is the size of the letters that its title lies in. */
export type ZoneOfTab = TabbedZone

/** The tab under the readable title of a zone, as it is seen. */
export interface TabSeen {
  /** Its four sides, in whole pixels from the left and the top of the block of the readable title. */
  left: number
  top: number
  right: number
  bottom: number
  /** How round its corners are, in pixels: north-west, north-east, south-east, south-west. */
  round: readonly [number, number, number, number]
}

/**
 * THE TAB UNDER THE READABLE TITLE of a zone whose title is on a tab, where that title stands in its own corner
 * at `box`: the one rule of the plate (geometry/zoneTab.ts), asked for the readable words as they would lie in
 * the drawing (`pixelsPerUnit`: the pixels that one unit of the title covers; `size`: the letters in pixels) and
 * laid from the north-west `corner` of the zone as it is seen. So the plate begins inside the frame of the zone
 * as that is seen, and where the letters of the title are exactly as large as the readable ones it is the plate
 * that the stage draws. Far out, where the readable words end past that plate, it goes on to their end and the
 * names' air, never past the free edge of the floor: the same rule is asked for the plate as large as that, so
 * its corners are those of the plate that is drawn. West and north it is whole under the words and the soft
 * part of their rim: a wall is wider than a title stands in, and where the words begin on it the plate goes on
 * under them, in the paint that the wall has. Null where the zone keeps its title with no plate; where the tab
 * of the stage is cut to a round floor (the rule asked for the same words in the letters that the title lies
 * in): at every zoom, so a zone shows a small plate only where it shows a whole tab near; and where the plate as
 * large as it is drawn would be cut: the small plate has four sides and lies on the floor whole, or is not drawn.
 */
export function tabSeen(zone: ZoneOfTab, corner: Pt, pixelsPerUnit: number, box: Box, size: number): TabSeen | null {
  if (!(pixelsPerUnit > 0)) return null
  /** The words without the pixel of their rim that the block of a name holds on every side, where a unit covers so many pixels. */
  const wordsAt = (pixels: number): { width: number; height: number } => ({ width: (box.width - NAME_PAD * 2) / pixels, height: (box.height - NAME_PAD * 2) / pixels })
  // The tab of the stage: the same words in the letters that the title lies in, whatever the zoom.
  const onStage = zoneTab(zone, wordsAt(size / zone.fontSize))
  if (!onStage || onStage.cut) return null
  const units = (pixels: number): number => pixels / pixelsPerUnit
  const lettered = { ...zone, fontSize: units(size) }
  const words = wordsAt(pixelsPerUnit)
  const lying = zoneTab(lettered, words)
  if (!lying) return null
  const seen = (inUnits: number): number => inUnits * pixelsPerUnit
  const x = box.x - corner.x
  const y = box.y - corner.y
  // As much wider and taller as the readable words and their air end past the plate of the lying ones; a sign is as tall on both.
  const wider = Math.max(0, units(x + box.width + NAME_AIR) - lying.east)
  const taller = Math.max(0, units(y + box.height + NAME_AIR) - lying.south)
  const tab = zoneTab(lettered, { width: words.width + wider, height: Math.max(words.height, zone.signWidth) + taller })
  if (!tab || tab.cut) return null
  const round = (radius: number): number => Math.round(seen(radius) * 10) / 10
  /** Where the soft part of the rim of the words begins, from the left and the top of their block. */
  const rim = NAME_PAD - NAME_RIM
  return {
    left: Math.min(Math.round(seen(tab.west) - x), rim),
    top: Math.min(Math.round(seen(tab.north) - y), rim),
    right: Math.round(seen(tab.east) - x),
    bottom: Math.round(seen(tab.south) - y),
    round: [round(tab.corners.northWest), round(tab.corners.northEast), round(tab.corners.southEast), round(tab.corners.southWest)],
  }
}

/**
 * WHERE THE READABLE TITLE OF A ZONE ON A TAB BEGINS in its own corner, east and south of the north-west corner
 * of the zone as it is seen: where the lying title begins (geometry/zoneTitle.ts, asked for the readable letters
 * as `tabSeen` asks the plate), less the pixel of rim that the block of a name holds before its words. So the
 * readable words sit on the small tab as the lying ones sit on the tab of the stage, and where one takes over
 * from the other neither the words nor the plate move. Null on a stage that shows no unit.
 */
export function titleOnTabAt(zone: ZoneOfTab, pixelsPerUnit: number, size: number): Pt | null {
  if (!(pixelsPerUnit > 0)) return null
  const title = zoneTitle({ width: zone.size.width, fontSize: size / pixelsPerUnit, radius: zone.radius }, zone.signWidth)
  return { x: title.west * pixelsPerUnit - NAME_PAD, y: title.north * pixelsPerUnit - NAME_PAD }
}

/** A tab may lie this far outside its zone as that is seen, in pixels: what whole pixels and a view that is nearly level leave. */
export const TAB_OUT = 2

/**
 * Whether the tab under a title that stands at `box` lies in its zone as that is seen: none of its corners
 * further than `TAB_OUT` outside the figure of the four `corners` of the zone, whichever way they go round. In
 * a tilted view the corner of a zone is the point of a diamond, and a plate that is level with the screen lies
 * across it: there the zone keeps its title with no plate.
 */
export function tabInZone(tab: TabSeen, box: Box, corners: readonly Pt[]): boolean {
  const next = (index: number): Pt => corners[(index + 1) % corners.length]
  // Twice the area of the figure: its sign says which way the corners go round.
  const turn = Math.sign(corners.reduce((sum, from, index) => sum + from.x * next(index).y - next(index).x * from.y, 0))
  if (turn === 0) return false
  const plate: Pt[] = [
    { x: box.x + tab.left, y: box.y + tab.top },
    { x: box.x + tab.right, y: box.y + tab.top },
    { x: box.x + tab.right, y: box.y + tab.bottom },
    { x: box.x + tab.left, y: box.y + tab.bottom },
  ]
  return corners.every((from, index) => {
    const to = next(index)
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    // How far a corner of the plate lies on the outer side of this edge of the figure.
    const out = (at: Pt): number => (((to.y - from.y) * (at.x - from.x) - (to.x - from.x) * (at.y - from.y)) * turn) / length
    return length === 0 || plate.every((at) => out(at) <= TAB_OUT)
  })
}

/** How long that hairline is from the name's box: across the air to its shape and a little into it. */
export const NAME_TIE_LENGTH = NAME_CLEAR + NAME_TIE_INTO

/** A colour as it is written: red, green and blue, each from 0 to 1. */
export type Rgb = readonly [number, number, number]

/** Reads a colour written as `#rgb` or `#rrggbb`; null for any other writing. */
export function readHex(color: string): Rgb | null {
  const text = color.trim()
  const found = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(text) ?? /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(text)
  if (!found) return null
  const part = (digits: string): number => parseInt(digits.length === 1 ? digits + digits : digits, 16) / 255
  return [part(found[1]), part(found[2]), part(found[3])]
}

/** A colour as it is written, as light; and light as it is written (sRGB). */
const asLight = (value: number): number => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
const asWritten = (value: number): number => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055)

/**
 * What a plate shows of a texel painted in `color` at `alpha` (the shader of plate.ts): the canvas goes to the
 * graphics card with its colours, as they are written, multiplied by their alpha; there it is read as light,
 * divided by the alpha and written again. A solid texel comes out as it was painted. A see-through one comes
 * out darker, a light colour by much: 245 painted at seven tenths is shown as 201, so that over a dark ground a
 * person sees the ink at 56 %, not at 70 %.
 */
export function plateShows(color: Rgb, alpha: number): Rgb {
  if (!(alpha > 0)) return color
  const shown = (value: number): number => asWritten(asLight(value * alpha) / alpha)
  return [shown(color[0]), shown(color[1]), shown(color[2])]
}

/**
 * How the hairline is painted so that it is SEEN as the name's ink at seven tenths over
 * the colour the name is read against: the colour and the alpha of its texels. The alpha is seven tenths where a
 * plate can show the ink at that (a dark ink), else the least above it at which it can: the nearer seven tenths,
 * the less the line's strength depends on what lies under it (a sheet's tint, a zone's fill). At an alpha of 1
 * it is the ink mixed 70 : 30 with that colour, which a plate shows as it is painted.
 */
export function tiePaint(ink: Rgb, ground: Rgb, strength = NAME_TIE_INK): { color: Rgb; alpha: number } {
  const clamp = (value: number): number => Math.min(1, Math.max(0, value))
  for (let step = Math.round(strength * 100); step < 100; step++) {
    const alpha = step / 100
    // What the plate must show at this alpha for the page to hold the ink at `strength` over the ground,
    const shown = (k: number): number => (strength * ink[k] + (alpha - strength) * ground[k]) / alpha
    // and what must be painted for the plate to show that.
    const painted = (k: number): number => asWritten(alpha * asLight(shown(k))) / alpha
    const color: Rgb = [painted(0), painted(1), painted(2)]
    if (color.every((value) => value <= 1 + 1e-6)) return { color: [clamp(color[0]), clamp(color[1]), clamp(color[2])], alpha }
  }
  const mixed = (k: number): number => clamp(strength * ink[k] + (1 - strength) * ground[k])
  return { color: [mixed(0), mixed(1), mixed(2)], alpha: 1 }
}

/* -------------------------------------------------------------------- softly */

/** A name comes and goes in this long, in seconds. */
export const NAME_FADE = 0.15
/** A name that was pointed at stays this long after the pointer has left, in seconds. */
export const NAME_LINGER = 0.3
/** The camera is at rest when it has not moved for this long, in seconds. */
export const NAME_REST = 0.2
/** A drawing that comes after a pause counts as this long at the most, so that a fade is seen and not skipped. */
export const NAME_STEP_MOST = 0.05

/** One readable name as the stage draws it from drawing to drawing. */
export interface NameShown {
  /** What is drawn: where the name stands; null for nowhere. */
  put: NamePut | null
  /** How much of it is there, 0 to 1. */
  shown: number
}

/** A name that is nowhere. */
export const NAME_GONE: NameShown = Object.freeze({ put: null, shown: 0 })

/**
 * One name, one drawing on: `wanted` is where the layout of this drawing has it (null: it does not show),
 * `delta` the seconds since the last drawing. A name comes and goes in 150 ms; it changes place by going
 * there and coming here, never by sliding: it fades where it stood, and only then comes where it is wanted.
 * `whole`: no fade (reduced motion; a single picture): it is where the layout has it, at once. `atOnce`: the
 * shape is pointed at: its name is whole in this drawing.
 */
export function stepName(was: NameShown, wanted: NamePut | null, delta: number, opts: { whole?: boolean; atOnce?: boolean } = {}): NameShown {
  if (opts.whole || (opts.atOnce && wanted)) return wanted ? { put: wanted, shown: 1 } : NAME_GONE
  const step = Math.min(Math.max(delta, 0), NAME_STEP_MOST) / NAME_FADE
  if (was.put && wanted && samePlace(was.put, wanted)) {
    // It stays where it stands by its shape: its box is this drawing's, and it comes on.
    return { put: wanted, shown: Math.min(1, was.shown + step) }
  }
  if (was.put && was.shown > 0) {
    // It goes: from the stage, or from the place it leaves. The drawing in which it has gone from one place is
    // the first of its coming at the other: a name that changes place is in every drawing (a clip of ten frames a
    // second would show a drawing without it as a blink).
    const left = was.shown - step
    if (left > 1e-9) return { put: was.put, shown: left }
    return wanted ? { put: wanted, shown: Math.min(1, step) } : NAME_GONE
  }
  // It comes: nothing of it was drawn.
  return wanted ? { put: wanted, shown: Math.min(1, step) } : NAME_GONE
}

/** True while a name is still coming or going: the stage asks for one more drawing. */
export function nameFades(now: NameShown, wanted: NamePut | null): boolean {
  if (!wanted) return now.put !== null
  return now.put === null || !samePlace(now.put, wanted) || now.shown < 1
}

/**
 * True where two layouts have a name at one place by its shape: the same side, and as far out but for one step
 * (a name that stands further out moves that little with what it stands clear of; from its place to further
 * out, or back, it goes there and comes here).
 */
function samePlace(a: NamePut, b: NamePut): boolean {
  return a.place === b.place && Math.abs((a.out ?? 0) - (b.out ?? 0)) <= NAME_FAR_STEP && (a.out ?? 0) > 0 === (b.out ?? 0) > 0
}

/**
 * What the names' clock has come to, stepped by the seconds each drawing is handed (never by the page's own
 * clock: a clip and a stage that is driven drawing by drawing play the same rule at their pace, and two
 * recordings of one record show the same names). `moved`: the camera stands otherwise than in the last drawing.
 */
export interface NameClock {
  /** Seconds of drawings since the names were mounted. */
  now: number
  /** When the camera last moved. */
  movedAt: number
}

export function stepClock(clock: NameClock, delta: number, moved: boolean): NameClock {
  const now = clock.now + Math.max(delta, 0)
  return { now, movedAt: moved ? now : clock.movedAt }
}

/**
 * Whether a capture is a clip. A capture in which no time has passed yet is a single picture (or a clip's
 * drawings before its first frame): it is laid out at rest, every name whole. From its first drawing that takes
 * time it is a clip and plays the stage's own rule at its pace: a camera that turns counts as moving (names keep
 * their places, none comes but at a refresh), and a drawing that takes no time (the recorder draws a frame
 * again) changes nothing. What its exporter calls a single picture (`picture`) is none, whatever time its
 * drawings take: the stage may draw by its own clock while the capture begins.
 */
export function captureIsClip(was: boolean, delta: number, picture = false): boolean {
  return !picture && (was || delta > 0)
}

/** The stage looks for the layers' tabs in the scene this often, in seconds of drawings. */
const TABS_EVERY = 0.5

/**
 * Whether this drawing looks for the layers' tabs in the scene again, having last looked at `lookedAt` on the
 * names' clock. The stage looks once in half a second of drawings, and at once where the clock began anew. A
 * drawing whose names keep nothing (`anew`: a drawing that opens, a single picture) looks at once: a tab comes
 * when its font has, which may be after the stage last looked, and the places that such a layout gives are kept.
 */
export function looksForTabs(now: number, lookedAt: number, anew: boolean): boolean {
  return anew || now - lookedAt > TABS_EVERY || now < lookedAt
}

/**
 * Whether readable names are still on their way after a drawing: nothing is kept yet (`fresh`: the stage is
 * opening, and the layout that it will keep comes with one drawing more) and the layout was asked a name. A
 * stage that asks no name (no shape, or every name large enough as it is drawn) has nothing of theirs to wait
 * for, however long its opening lasts.
 */
export function namesArriving(fresh: boolean, asked: number): boolean {
  return fresh && asked > 0
}

/** The camera is at rest: it has not moved for 0.2 s of drawings. */
export function atRest(clock: NameClock): boolean {
  return clock.now - clock.movedAt >= NAME_REST - 1e-9
}

/**
 * The camera has come to rest where the app itself put it: the drawing in hand is laid out as an opening is,
 * nothing kept, the names from the order alone.
 *
 * `resting` after a move (`wasMoving`: the drawing before was laid out by the rule of a camera that moves) while
 * the framing is the `automatic` one: nobody has placed the camera since everything was last framed (a view that
 * opened, a stage that got another size, a fit). That is the view a drawing opens at. A place a name took on the
 * way there (given way to a bar that passed, come while the view was still on its way) is the way's and not the
 * view's: kept, the same drawing at the same view would show other names than a page that opens so. Where a
 * person has placed the camera, a name that shows keeps the place it has (section 5).
 */
export function restsAsOpened(resting: boolean, wasMoving: boolean, automatic: boolean): boolean {
  return resting && wasMoving && automatic
}

/**
 * How many drawings in a row a stage between two sizes counts as a view on its way (`awaitsSize`): more than a
 * panel takes to come under the drawing, and an end all the same. The rig does not wait for a size for ever
 * either (`SIZE_WAITS` of src/scene/stage/Rig.ts).
 */
export const NAME_SIZE_WAITS = 30

/**
 * How many drawings in a row have found the stage between two sizes, the one in hand among them: the page has
 * given the stage another size than the camera draws for yet (`stageBetweenSizes` of src/scene/stage/Rig.ts).
 * None once the size has come. Counted one past the bound and no further.
 */
export function sizeWaited(waits: number, betweenSizes: boolean): number {
  return betweenSizes ? Math.min(waits + 1, NAME_SIZE_WAITS + 1) : 0
}

/**
 * A stage that still waits for its size is a view on its way. The page's bars
 * stand where the new stage has them while the camera draws the old one: a name laid out at rest among them took
 * another place for a bar that only passed, rode the glide there and went back at the rest, a hop over its shape
 * and back inside a second. Laid out as a camera that moves lays it out, the name gives way to the bar (it goes,
 * and comes again at the rest) and takes no other place for it.
 *
 * For `NAME_SIZE_WAITS` drawings in a row and no longer: a size that never arrives must not keep the camera
 * "moving" for ever. Past the bound a drawing is laid out by what the camera itself does, and the stage comes to
 * rest (section 5, stillness).
 */
export function awaitsSize(waits: number): boolean {
  return waits > 0 && waits <= NAME_SIZE_WAITS
}

/**
 * Whether the person has taken the camera since a drawing came onto the stage: the rig has counted a move they
 * asked for (`turns` against the count as the drawing came: a turn of the wheel, a pinch, a key, a zoom button,
 * the view cube; `wheelTurnsMade` of src/scene/stage/framings.ts), or they have the camera in hand (`inHand`: a
 * pan or an orbit by the pointer).
 *
 * The opening ends there. Until its first layout at rest a drawing that has
 * just come is laid out from the order alone in every drawing, because it is still arriving; a person who moves
 * the camera in those seconds has seen the names where they stand, and at the end of their move the order alone
 * put names on another side of their shapes. From their first own move on a name that shows keeps the place it
 * has, as after every later move (section 5). The app's own framing is no such move: a fit, a view that opens,
 * a panel that comes.
 */
export function cameraTaken(turnsAsItCame: number, turns: number, inHand: boolean): boolean {
  return turns !== turnsAsItCame || inHand
}

/**
 * What the places of the names are remembered for: the document, the diagram on the stage, flat or 3D, and the
 * interface. While it stays the same a name that shows keeps the place it has; when it changes nothing is kept,
 * and the names come from the order alone, as in a browser that has shown nothing yet. The interface is among
 * them because a view of AI factory moves names for what it prints (a sign, a line under a shape, a caption, the
 * step in hand), and Basic prints none of it: reached from any view, Basic shows its names where Basic alone
 * puts them.
 */
export function nameStageKey(on: { doc: ID; diagram: ID | null | undefined; view: string; app: string }): string {
  return `${on.doc}|${on.diagram ?? ''}|${on.view}|${on.app}`
}

/** No stage: what the names remember before they have laid one out. The empty word is no stage's key. */
export const NO_STAGE = ''

/**
 * What the names remember of the stage (`nameStageKey`) after a drawing that had no name to lay out (an empty
 * drawing, a camera so near that no name is small, a diagram on its way in): the same while that drawing showed
 * the stage they remember, none once it showed another.
 *
 * The names see a stage only as they lay it out. So a drawing that was closed and opened again with an empty
 * one between came back as the very stage they remembered, after a camera move: its names came while the view
 * was still on its way, and the rest kept the places of that way. With no stage
 * remembered the one that comes next opens: nothing is kept, and its names come from the order alone.
 */
export function stageRemembered(remembered: string, shown: string): string {
  return remembered === shown ? remembered : NO_STAGE
}

/**
 * What a drawing's names are laid out among, but for what their own places move: the lines as they are drawn
 * (one hangs under its shape's name, one that is not kept gives way to a name in hand) and, through them, the
 * side a sign's words stand on (they keep off the lines of the last drawing). Drawings in a row with the same
 * ground: the stage stands as it stood, and whatever took a name from its place then was moved by the names
 * themselves (`nameBars.ts`, which keeps a name from such a place and says when it tries it again). The ring
 * round a lit shape is of the ground: a name it pushed from a place tries that place again once the ring has gone.
 */
export function nameGround(asks: readonly NameAsk[], stage: NameStage): string {
  const signs = stage.signs.map((sign) => [sign.x, sign.y, sign.reach, sign.text?.width ?? 0, sign.text?.height ?? 0])
  const names = asks.map((ask) => [ask.id, ask.hand === true, ask.width, ask.height, ask.clear ?? 0])
  return JSON.stringify([stage.frame, stage.before, signs, stage.piles ?? [], stage.tabs, stage.lines, stage.shapes.map(({ id, box }) => ({ id, box })), names])
}

/**
 * Where the names stand with nothing in a person's hand: the layout from the order alone with no shape pointed
 * at and none selected, each name with its place. `stage`: the stage without what a selection alone brings (the
 * bar that follows it). It is what a rest with nothing in hand leaves as each name's `home`, for a stage that
 * has had no such rest: the interface was changed, or a diagram opened, with a shape selected or pointed at.
 * Nothing is kept then, so without it the layout with the hand is made from the order alone, and what the hand
 * pushes aside has no place of its own to go back to when the hand is let go. What is in hand without a person
 * (the step's shapes, the lit, a sign) stays in hand.
 *
 * It is made as the stage makes a drawing, in its two layouts (the names in hand and, with the stack, the names
 * of the shapes that wear a line; then the rest): in one go by the order a name that wears a line came after a
 * neighbour it comes before on the stage, and the places were not those of a page left alone. `lent`: the
 * shapes that wear their line only because a person has them in hand (in Build the line of a shape comes up
 * while it is pointed at or selected), in this drawing or in the one the lines as drawn are of: here they wear
 * none, and that line is off the stage. `drawn`: the lines as they were last drawn, each with its shape where
 * that can be told (`whoseLine`): the second layout is made against them, as the stage's is (a line that gave
 * way is not drawn and holds no place; one that hangs under its shape's name hangs there); without them,
 * against the lines where their own sums hang them. They were drawn with the hand on the stage, so what this
 * answers is where the names very nearly stand: the drawing lays them out from the order alone once the hand
 * is let go.
 *
 * While a line is lent the lines as drawn are not used. A lent line that is drawn hangs under its shape's name,
 * where its box no longer says whose it is, and the lines of the drawing before still hold the line of a shape
 * the pointer has left since. Counted as a line of the stage, it sent a neighbour's name from the place it lay
 * on; where a diagram's opening ended in that very drawing, the name kept away for as long as anything stayed
 * selected, so the same road ended with a name under its shape or over it.
 */
export function namesAlone(
  shapes: ReadonlyArray<NameRank & { ask: NameAsk }>,
  stage: NameStage,
  opts: { beats?: ID | null; stack?: boolean; lent?: ReadonlySet<ID>; drawn?: ReadonlyArray<{ id: ID | null; box: Box }> } = {},
): Map<ID, NamePlace> {
  const beats = opts.beats ?? null
  const lent = opts.lent
  const free = shapes.map((shape) => ({ ...shape, pointed: false, selected: false }))
  const hand = namesInHand(free, beats)
  const asks = nameOrder(free, beats).map((shape): NameAsk => ({ ...shape.ask, line: lent?.has(shape.id) ? null : shape.ask.line, hand: hand.has(shape.id), was: null, home: null, left: false, barred: undefined }))
  const lends = lent !== undefined && lent.size > 0
  const on: NameStage = lends ? { ...stage, lines: stage.lines.filter((line) => line.id === null || !lent.has(line.id)) } : stage
  const first = layOutNames(asks, on, { phase: 'first', stack: opts.stack })
  const second = layOutNames(asks, opts.drawn && !lends ? { ...on, lines: opts.drawn } : on, { phase: 'second', from: first, stack: opts.stack })
  const places = new Map<ID, NamePlace>()
  // The places on one line: a name that is worked out on two lines goes back to none, and stands by the order.
  for (const put of second.names.values()) if (!put.twoLines) places.set(put.id, put.place)
  return places
}

/** A shape that was pointed at is still in hand: the pointer left it less than 0.3 s ago. */
export function lingers(sinceLeft: number): boolean {
  return sinceLeft >= 0 && sinceLeft < NAME_LINGER
}
