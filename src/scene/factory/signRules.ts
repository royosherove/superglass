import type { Box } from './plateLayout'
import { gapWithin, lineGap, overlaps, TAG_ALONG, TAG_HEIGHT, TAG_OFF, TAG_PAD, tagBox } from './tagRules'

/**
 * The signs of a connector (src/factory/words/lineSigns.ts): how large they are and where they stand. An icon
 * in a ring says when its line is taken; the tile of a kind of work stands under the words that name it. ONE
 * RULE says where each stands, in this order:
 *
 * 1. A WORD THE DRAWING SHOWS IS NEVER LOST TO A SIGN. A sign keeps off every word: a shape's name, a zone's
 *    title, what a run prints, every connector's own text (its own too, at every size) and the place of every
 *    connector's tags (`SignGround.taken`, `texts`, `SignAsk.text`). Where it has no free place at its usual
 *    size it is left smaller (`SIGN_SMALL`), and where it has none then either it stands where it covers no
 *    letter of a connector's text, is itself seen, and has the fewest letters over it (`Burden`).
 * 2. ON ITS OWN LINE, on a stretch that is that line's alone, tried along the WHOLE line from the shape it
 *    leaves, the nearest place first: two lines that leave one dot share their first stretch, and each icon
 *    stands after the place where they part.
 * 3. BESIDE ITS LINE only where no such stretch is free, and then on ITS OWN BRANCH'S SIDE (`branchSide`): above
 *    a way that goes up, below one that goes down, away from the lines that leave it; never the first side
 *    that is free. The block of a kind of work stands beside its line always, by the same rule of sides.
 * 4. OFF every picture of a shape, every arrowhead and every other sign.
 * 5. A SIGN SAYS SOMETHING OF ITS OWN LINE AND OF NO OTHER (`itsOwnLines`): a ring or a tile, with its word, is
 *    drawn only where no other connector's line is nearer to it than ITS OWN LINE OR ITS OWN WORD (`toItsOwn`):
 *    the text of a ring's connector, however small it is printed; the tag that says a lone tile's word. A sign
 *    right beside its line's word is read with that word. And being its own puts a sign on nothing more than
 *    it would lie on otherwise (`lightestOfItsOwn`): a line with no such place wears no sign (the place is
 *    null), and its word stands where it stands with no sign about. BUT A RING IS NOT LEFT OUT FOR THAT: a
 *    line whose "When" is set wears its ring at the lightest of its own places wherever it is read there
 *    (`readThere`). There, and nowhere else in this rule, a ring ON ITS LINE may cover ITS OWN line's word where
 *    that word is under `WORD_READ` tall: nobody reads a word so small, and the ring says the same thing.
 *    AND A RING IS NO SHAPE'S MARK (`offEveryName`): it lies on no shape's name, and stands on no name's row
 *    nearer to that name than to what is its own, wherever it has a place that is read off every name; a line
 *    too short to carry a ring wears it ON ITS MIDDLE, between its own two shapes, before it wears it at a name
 *    (`leastTaken`). Only a line with no such place keeps its ring at a name, under it. A NAME IS ASKED WHERE A
 *    RING IS PLACED, NEVER WHERE ONE STANDS (`placeSign`): a name that comes, goes or changes moves no ring.
 * 6. A TILE AND ITS WORD ARE ONE THING. A tile stands under its word in one block, or, where the block has no
 *    room, alone BESIDE THE TAG THAT SAYS ITS WORD (`WORD_BESIDE`), which is then its own as its line is
 *    (`toItsOwn`); where it has no place there, or no tag says its word in the drawing in hand, it is not
 *    drawn: never a tile alone.
 * 7. LINES THAT RUN TOGETHER ON ONE LANE AND SAY THE SAME WEAR ONE TILE THERE (`wornOnItsLane`): the first of
 *    them in the document's order wears it, and the lane says it for all of them. Each of the others keeps its
 *    word, as a tag where the drawing shows it with no sign about.
 *
 * NO NAME AND NO TITLE MOVES FOR A SIGN: the names are laid out as they are with no sign about, and are drawn
 * over a sign that found no place off them.
 *
 * Pure: pixels of the stage, y down; no three.js and no DOM. `ConnectorTags.tsx` hands it what is seen.
 */

/**
 * Its place among the see-through things of the scene: over every line, and UNDER every readable name (45 and a
 * fraction) as under the work of a run (50) and the tags (55). Where a sign and a word cannot both stand, the
 * word is drawn whole over the sign: a word the drawing shows is never lost to it.
 */
export const LINE_SIGN_ORDER = 44

/** A sign is the stage's height over this across… */
const STAGE_OVER = 28
/** …never under this many pixels, never over that many, and a whole even number of them: its middle is on a pixel's edge. */
const SIGN_LEAST = 22
const SIGN_MOST = 30

/** How many pixels across a sign is on a stage this tall: 22 in a window of 1280 x 720, 26 there with the panels and bars hidden, 30 at 1920 x 1080. */
export function signPx(stageHeight: number): number {
  return Math.min(SIGN_MOST, Math.max(SIGN_LEAST, 2 * Math.round(stageHeight / STAGE_OVER / 2)))
}

/** The ring's own line, in pixels. */
export const RING_LINE = 2
/** The paper round the ring and round a tile, in pixels: the canvas colour, which stands them off whatever they lie on. */
export const RING_PAPER = 2
/** The drawing inside the ring, as a share of the ring: 14 px in a ring of 22. */
export const DRAWING_SHARE = 0.64
/** The stroke of the drawing, on the 24-unit grid it is drawn on. */
export const DRAWING_STROKE = 2.6

/**
 * Where a sign of the usual size has no free place it is LEFT SMALLER, this many pixels across: the words of
 * the drawing stand, and the icon is still told by its colour and its form (a drawing seen from far away has
 * 26 px between two shapes, and no room there for a box of 26).
 */
export const SIGN_SMALL = 14
/**
 * A SIGN NEVER GOES (signs are small and stay small until a person zooms in on them): however far out
 * the drawing is seen, flat and in 3D, and where it is left smaller too, a sign is this many pixels across at
 * the least: a plain dot in its colour there (`signForm`).
 */
const SIGN_NEVER_UNDER = 4
/** How many pixels across a sign of this size is where it is left smaller: `SIGN_SMALL` at every usual size, and smaller in its turn where the sign is asked smaller than that (`signAcross`), down to `SIGN_NEVER_UNDER`. */
export function leftSmaller(size: number): number {
  return Math.max(SIGN_NEVER_UNDER, Math.min(SIGN_SMALL, Math.round((size * SIGN_SMALL) / SIGN_LEAST)))
}

/**
 * THE DRAWING'S OWN SCALE, for every mark that stands on a line (a ring, a kind's block, the tags): how much of
 * its size at 100 per cent a mark has where one unit of the drawing takes `unit` pixels of the stage. At 100
 * per cent and nearer it is 1, the mark's most; zoomed out the mark shrinks with the shapes, so that against
 * the shape beside it it is never larger than it is at 100 per cent (but for a sign at its least size, which
 * remains: `signAcross`). In 3D the unit is taken where the mark
 * stands on its line: a far line's mark is smaller than a near one's. A picture that is taken is laid out with
 * the camera and the frame it is drawn with, so its marks are the stage's at that zoom.
 */
export function lineScale(unit: number): number {
  return Math.min(1, Math.max(0, unit))
}

/** How many whole pixels across a sign is asked to stand whose usual size is `most`, where one unit of the drawing takes `unit` pixels: at the drawing's own scale, and never under `SIGN_NEVER_UNDER`, at every zoom. */
export function signAcross(most: number, unit: number): number {
  return Math.max(SIGN_NEVER_UNDER, Math.round(most * lineScale(unit)))
}

/** Under this many pixels across a sign's drawing tells nothing: the sign is a plain dot in its colour. */
export const SIGN_DOT_UNDER = 7
/** THE TAGS ALONE (figures and words: "failed", "30%", "×8") are not drawn where they are under this many pixels tall: they cannot be read there. A sign never goes (`SIGN_NEVER_UNDER`). */
export const MARK_GONE_UNDER = 4

/** What is drawn of a sign this many pixels across: its drawing, or a plain dot in its colour. */
export function signForm(across: number): 'drawing' | 'dot' {
  return across < SIGN_DOT_UNDER ? 'dot' : 'drawing'
}

/** The side of a sign's box: the ring and its paper. */
export function signBox(size: number): number {
  return size + RING_PAPER * 2
}

/** The corner of the tile of a kind of work, as a share of its side: 4 px on a tile of 22. */
export const TILE_CORNER_SHARE = 0.18
/** The tile's frame, in pixels, in the drawing's ink: by it a tile is told from a piece of work, which wears none, and reads on a canvas of its own colour. */
export const TILE_FRAME = 1.5

/** The kind's block stands this far off its line: the words over the tile and the tile itself, beside the line. */
const BLOCK_OFF = 6
/** No stretch of its own line comes nearer to a block than this: that gap less a pixel, as the tags' rule keeps theirs (a bend is seen as short straight stretches). */
const BLOCK_KEEP = BLOCK_OFF - 1
/** How far along its line, as it is seen, the block of what a connector carries (or writes) stands: clear of the text in the middle and of the tags at a third. */
export const CARRIES_ALONG = 2 / 3
/** And the block of what alone it takes: a third of the way along, where its tag stood. */
export const ONLY_ALONG = TAG_ALONG

/** The kind's block as it is painted and placed: how large it is, and where in it its words and its tile are. */
export interface BlockLayout {
  width: number
  height: number
  /** The tile itself, `size` across with its frame. */
  tile: Box
  /** The wash its words stand on; null for a tile that stands alone. */
  words: Box | null
}

/**
 * The kind's block for a sign `size` across: the tile on its paper (the box of a sign), and over it, centred,
 * its words on the wash of a tag, `wordsWidth` pixels of letters wide. The wash ends where the tile's paper
 * begins: the words stand that paper's 2 px above the tile. With no words (null) it is the tile alone.
 */
export function blockLayout(size: number, wordsWidth: number | null): BlockLayout {
  const side = signBox(size)
  if (wordsWidth === null) return { width: side, height: side, tile: { x: RING_PAPER, y: RING_PAPER, width: size, height: size }, words: null }
  // A whole even number of pixels, as the tile is: the tile under its middle is then on whole pixels too.
  const wash = 2 * Math.ceil((wordsWidth + TAG_PAD * 2) / 2)
  const width = Math.max(side, wash)
  return {
    width,
    height: TAG_HEIGHT + side,
    tile: { x: (width - size) / 2, y: TAG_HEIGHT + RING_PAPER, width: size, height: size },
    words: { x: (width - wash) / 2, y: 0, width: wash, height: TAG_HEIGHT },
  }
}

/** A block's layout where its painting is drawn at `scale` of its size: its words shrink with its tile. */
export function scaledLayout(layout: BlockLayout, scale: number): BlockLayout {
  const scaled = (box: Box): Box => ({ x: box.x * scale, y: box.y * scale, width: box.width * scale, height: box.height * scale })
  return { width: layout.width * scale, height: layout.height * scale, tile: scaled(layout.tile), words: layout.words && scaled(layout.words) }
}

/** A line keeps this much of its start and of its end clear of a sign, where nothing stands there… */
export const START_KEPT = 5
export const END_KEPT = 12
/** …and this much more than what stands at that end: an arrowhead, a dot, a bar, an end mark, the end of a tie. */
const PAST_AN_END = 2

/** How much of an end of a line is kept clear of a sign: `least`, or what stands there (each how long along the line, in pixels) and a little more. */
export function keptRoom(least: number, standing: readonly number[]): number {
  let room = least
  for (const long of standing) room = Math.max(room, long + PAST_AN_END)
  return room
}

/** The places a sign tries on its line follow each other by half a ring and this many pixels. */
const STEP_PAST_HALF = 3
/** A line shorter than two rings and this many pixels cannot carry a sign: it stands beside the line's middle. */
const SHORT_SPARE = 8
/** Beside a word, a sign's box stands this far clear of it. */
const WORD_CLEAR = 2
/**
 * How tall a connector's own text is read, in pixels of its box as the stage sees it (the letters with their
 * plate's room): under this nobody reads the word, and its own line's ring may stand on it (`readThere`).
 */
const WORD_READ = 8
/** A place of the last drawing is where it was to half a pixel: boxes are set on whole pixels. */
const WHOLE_PIXEL = 0.5
/** A line has turned away from a point of another, or of itself, where it comes to lie this many pixels to one side of the way the line runs there. */
const BRANCH_TURNED = 8

/** A connector's line as it is seen: its points as x, y pairs, and the box round them (a sign asks a line only where it meets that box). */
export interface SeenLine {
  line: ArrayLike<number>
  points: number
  box: Box
  /** What stands at its ends as it is seen, each by the box round it: an arrowhead, a dot, a bar. Left out for a line with none. */
  heads?: readonly Box[]
}

/** The disc of a sign of what work waits for. */
export interface Disc {
  x: number
  y: number
  reach: number
}

/** What a sign stands among in the drawing in hand. */
export interface SignGround {
  /** The pictures of the shapes. */
  shapes: readonly Box[]
  /**
   * Every word a sign keeps off, connectors' own texts apart: the names under the shapes, the texts of the
   * stage's book (what a run prints, the readable names, the zones' titles), the words of the wait signs, and
   * where the tags of every connector stand in this drawing. A sign's own connector's tags (`PlaceAsk.ownTags`)
   * may be among them.
   */
  taken: readonly Box[]
  /** The readable names as they are drawn over a sign (each is among `taken` too): a ring is its line's only off every one of them (`offEveryName`). */
  names: readonly Box[]
  /**
   * Where the other connectors' signs stand: those placed before it in this drawing, the rest where the last
   * drawing left them. The sign's own place of the last drawing (the box of `SignAsk.last`) may be among them
   * and is not counted.
   */
  signs: readonly Box[]
  discs: readonly Disc[]
  /** The line of every connector that is drawn, with what stands at its ends: a sign's own (`SignAsk.own`) may be among them and is not counted. */
  lines: readonly SeenLine[]
  /** The own text of every connector: a sign's own (`SignAsk.text`) may be among them and is asked of apart. */
  texts: readonly Box[]
}

/** What the place of any sign of a connector is asked with. */
interface PlaceAsk {
  /** The connector's own line as it is seen, from its start. */
  own: SeenLine
  /** Where the connector's own text is seen; null for a connector with none. No sign stands on it, whatever its size and whatever it says. */
  text: { box: Box } | null
  /** Where the sign stood in the last drawing, while what is seen is what it was; null to place it anew. */
  last: LineSignPlace | null
  /**
   * The places it has left since the stage was last seen anew, because something took them. A sign that has
   * left one has stepped aside: it stays where it stands when a run prints there too, and never tries a place
   * it has left.
   */
  left: readonly Box[]
}

export interface SignAsk extends PlaceAsk {
  /** How many pixels across the sign is (`signPx`). */
  size: number
  /** How much of the line's start and of its end is kept clear (`keptRoom`). */
  startRoom: number
  endRoom: number
}

export interface LineSignPlace {
  box: Box
  /** On its line, or beside it. */
  stands: 'line' | 'beside'
  /** The point of the line it stands on or beside, and how many pixels along the line that is. */
  at: { x: number; y: number }
  along: number
  /** How many other connectors' lines pass through its box: 0 where it stands on its own line alone. */
  crossed: number
  /** How many pixels across the sign is drawn there: the size it was asked at, or left smaller (`leftSmaller`) where that found no free place. */
  size: number
}

/** A point of a line as it is seen, and the way the line runs there. */
interface LinePoint {
  x: number
  y: number
  dx: number
  dy: number
}

function onAny(box: Box, boxes: readonly Box[], but: Box | null = null): boolean {
  for (const other of boxes) if (other !== but && overlaps(box, other)) return true
  return false
}

/** True where the box lies on another connector's sign. */
function onOtherSign(box: Box, ask: PlaceAsk, ground: SignGround): boolean {
  return onAny(box, ground.signs, ask.last?.box)
}

/** How far two boxes are apart, in pixels: 0 where they touch or lie on each other. */
function apart(a: Box, b: Box): number {
  return Math.hypot(Math.max(a.x - (b.x + b.width), 0, b.x - (a.x + a.width)), Math.max(a.y - (b.y + b.height), 0, b.y - (a.y + a.height)))
}

function onDisc(box: Box, discs: readonly Disc[]): boolean {
  for (const disc of discs) if (apart(box, { x: disc.x, y: disc.y, width: 0, height: 0 }) < disc.reach) return true
  return false
}

/** True where the line of another connector passes through the box. */
function through(seen: SeenLine, box: Box): boolean {
  return overlaps(box, seen.box) && gapWithin(seen.line, seen.points, box, 0) === 0
}

/** How many other connectors' lines pass through the box. */
function linesThrough(box: Box, ask: PlaceAsk, ground: SignGround): number {
  let count = 0
  for (const seen of ground.lines) if (seen !== ask.own && through(seen, box)) count++
  return count
}

/** True where the box lies on what stands at an end of another connector's line: its own line's ends are kept by the room it is asked with. */
function onHead(box: Box, ask: PlaceAsk, ground: SignGround): boolean {
  for (const seen of ground.lines) if (seen !== ask.own && seen.heads && onAny(box, seen.heads)) return true
  return false
}

/** True for a place the sign has left before. */
function wasLeft(box: Box, left: readonly Box[]): boolean {
  for (const other of left) if (Math.abs(other.x - box.x) < WHOLE_PIXEL && Math.abs(other.y - box.y) < WHOLE_PIXEL) return true
  return false
}

/** What a sign's box is asked against, beside what the drawing holds: its connector's own text, and its connector's tags where the sign itself prints every word of them (they are then not drawn). */
interface Own {
  text: Box | null
  tags: Box | null
}

/** True where the box lies on a word a sign keeps off: a name, a text of the stage, a tag, a connector's own text. */
function onWord(box: Box, ask: PlaceAsk, ground: SignGround, own: Own): boolean {
  if (onAny(box, ground.taken, own.tags) || onAny(box, ground.texts, ask.text?.box)) return true
  return own.text !== null && overlaps(box, own.text)
}

/** True where the box lies on a thing a sign keeps off, lines and other signs apart: a word, a picture of a shape, a sign of waiting work, another line's arrowhead. */
function onKeptOff(box: Box, ask: PlaceAsk, ground: SignGround, own: Own): boolean {
  return onWord(box, ask, ground, own) || onAny(box, ground.shapes) || onDisc(box, ground.discs) || onHead(box, ask, ground)
}

/** True where the box lies on nothing a sign keeps off and is no place it has left. */
function free(box: Box, ask: PlaceAsk, ground: SignGround, own: Own): boolean {
  if (wasLeft(box, ask.left) || onOtherSign(box, ask, ground) || onKeptOff(box, ask, ground, own)) return false
  return linesThrough(box, ask, ground) === 0
}

/** A sign's box where it is drawn: on whole pixels (a ring between two pixels is soft). */
export function onWholePixels(box: Box): Box {
  return { x: Math.round(box.x), y: Math.round(box.y), width: box.width, height: box.height }
}

/** What is drawn of a sign in its box: the box less the paper round its ring or its tile. A tile under its words has paper under it alone. */
function drawnIn(box: Box, underWords: boolean): Box {
  const whole = onWholePixels(box)
  if (underWords) return { ...whole, height: whole.height - RING_PAPER }
  return { x: whole.x + RING_PAPER, y: whole.y + RING_PAPER, width: whole.width - RING_PAPER * 2, height: whole.height - RING_PAPER * 2 }
}

/** How far a box is from what is a sign's own: its connector's line, or its own word (`word`, null for none) where that is the nearer. */
function toItsOwn(box: Box, ask: PlaceAsk, word: Box | null): number {
  const toLine = lineGap(ask.own.line, ask.own.points, box)
  return word ? Math.min(toLine, apart(box, word)) : toLine
}

/**
 * True where a sign is ITS OWN LINE'S: no other connector's line comes nearer than its own line or its own
 * word (`toItsOwn`), by half a pixel or more, to the middle of its ring or tile (`middle`), nor to the edge of
 * what is drawn of it (`drawn`: the ring, or the tile with its words). A line that shares the stretch a sign
 * stands beside is as near as its own and no nearer: lines that share a lane each wear their sign on it.
 */
function itsOwnLines(drawn: Box, middle: { x: number; y: number }, ask: PlaceAsk, ground: SignGround, word: Box | null): boolean {
  const point = { x: middle.x, y: middle.y, width: 0, height: 0 }
  const toMiddle = toItsOwn(point, ask, word)
  const toEdge = toItsOwn(drawn, ask, word)
  for (const seen of ground.lines) {
    if (seen === ask.own) continue
    if (near(seen.box, point, toMiddle) && gapWithin(seen.line, seen.points, point, toMiddle) + WHOLE_PIXEL < toMiddle) return false
    if (near(seen.box, drawn, toEdge) && gapWithin(seen.line, seen.points, drawn, toEdge) + WHOLE_PIXEL < toEdge) return false
  }
  return true
}

/**
 * True where a ring is NO SHAPE'S MARK: what is drawn of it (`drawn`) lies on no shape's name (a name is drawn
 * over it, and a ring half under a name is that name's ornament), and stands on no name's row nearer to that
 * name than to what is its own (`toOwn`: `toItsOwn`): a ring right after a name's last letter is read with the
 * name, as one right beside its line's word is read with that word.
 */
function offEveryName(drawn: Box, toOwn: number, names: readonly Box[]): boolean {
  for (const name of names) {
    const onItsRow = drawn.y < name.y + name.height && drawn.y + drawn.height > name.y
    if (overlaps(drawn, name) || (onItsRow && apart(drawn, name) + WHOLE_PIXEL < toOwn)) return false
  }
  return true
}

/** True where a ring at a place is no shape's mark (`offEveryName`), its connector's text being its own word. */
function ringOffNames(place: LineSignPlace, ask: PlaceAsk, ground: SignGround): boolean {
  const drawn = drawnIn(place.box, false)
  return offEveryName(drawn, toItsOwn(drawn, ask, ask.text ? ask.text.box : null), ground.names)
}

/** The ground as a ring that stands is asked of it: with no readable name among the words it keeps off (each name is among `taken` as the same box). */
function withoutNames(ground: SignGround): SignGround {
  return { ...ground, taken: ground.taken.filter((box) => !ground.names.includes(box)) }
}

/** True where a ring at a place is its own line's (`itsOwnLines`), its connector's text being its own word: on its line it always is. */
function ringItsOwn(place: LineSignPlace, ask: PlaceAsk, ground: SignGround): boolean {
  const drawn = drawnIn(place.box, false)
  return itsOwnLines(drawn, { x: drawn.x + drawn.width / 2, y: drawn.y + drawn.height / 2 }, ask, ground, ask.text ? ask.text.box : null)
}

/** How long a line is as it is seen. */
function lengthOf(line: ArrayLike<number>, points: number): number {
  let length = 0
  for (let i = 0; i + 1 < points; i++) length += Math.hypot(line[i * 2 + 2] - line[i * 2], line[i * 2 + 3] - line[i * 2 + 1])
  return length
}

/** The point `along` pixels from the start of a line as it is seen, and the way the line runs there. */
function pointAlong(line: ArrayLike<number>, points: number, along: number): LinePoint {
  let left = Math.max(0, along)
  let last = { x: line[0], y: line[1], dx: 1, dy: 0 }
  for (let i = 0; i + 1 < points; i++) {
    const dx = line[i * 2 + 2] - line[i * 2]
    const dy = line[i * 2 + 3] - line[i * 2 + 1]
    const stretch = Math.hypot(dx, dy)
    if (stretch <= 0) continue
    const share = Math.min(1, left / stretch)
    last = { x: line[i * 2] + dx * share, y: line[i * 2 + 1] + dy * share, dx, dy }
    if (left <= stretch) return last
    left -= stretch
  }
  return last
}

/** How far (x, y) lies to one side of the way a line runs at a point of it, in pixels: positive on one side, negative on the other. */
function across(point: LinePoint, x: number, y: number): number {
  const length = Math.hypot(point.dx, point.dy)
  return length > 0 ? (point.dx * (y - point.y) - point.dy * (x - point.x)) / length : 0
}

/** The side of the line at `point` on which a box has its middle: 1 or -1, as `across` counts. */
function sideOf(point: LinePoint, box: Box): number {
  return Math.sign(across(point, box.x + box.width / 2, box.y + box.height / 2))
}

/** Where a line that passes a point of another turns furthest away from the way that one runs there, as `across` counts. */
function turnsTo(point: LinePoint, seen: SeenLine): number {
  let far = 0
  for (let i = 0; i < seen.points; i++) {
    const off = across(point, seen.line[i * 2], seen.line[i * 2 + 1])
    if (Math.abs(off) > Math.abs(far)) far = off
  }
  return far
}

/**
 * The side of its line a sign may stand on beside the point `point` of it: 1 or -1 as `across` counts, 0 for
 * either side, null for neither. Where no other line runs through the place a sign of `size` would have on the
 * line there, the stretch is the line's alone and either side is its own. Where another does (a fork, a join),
 * the side of ITS OWN BRANCH: the side its line turns to further on (below a way that goes down, above one
 * that goes up); where it runs straight on, the side AWAY from the lines that leave it; and neither side where
 * they leave it on both.
 */
function branchSide(ask: PlaceAsk, ground: SignGround, point: LinePoint, size: number): number | null {
  const here = { x: point.x - size / 2, y: point.y - size / 2, width: size, height: size }
  const others = ground.lines.filter((seen) => seen !== ask.own && through(seen, here))
  if (others.length === 0) return 0
  const end = (ask.own.points - 1) * 2
  const own = across(point, ask.own.line[end], ask.own.line[end + 1])
  if (Math.abs(own) > BRANCH_TURNED) return Math.sign(own)
  let side = 0
  for (const seen of others) {
    const far = turnsTo(point, seen)
    if (Math.abs(far) <= BRANCH_TURNED) continue
    if (side === Math.sign(far)) return null
    side = -Math.sign(far)
  }
  return side
}

/**
 * The places a sign `size` across tries on its line, from where the line leaves its shape to its end: the
 * first begins where the start's kept room ends, the next follow every half ring and a little, for as long as
 * its box keeps out of the end's room. None on a line too short to carry it. Each is made as it is asked for:
 * a line seen from close by is thousands of pixels long, and its ring fits on one of its first places.
 */
function* onLine(ask: SignAsk, size: number, length: number): Generator<LineSignPlace> {
  if (length < size * 2 + SHORT_SPARE) return
  const side = signBox(size)
  const step = size / 2 + STEP_PAST_HALF
  for (let along = ask.startRoom + side / 2; along + side / 2 <= length - ask.endRoom; along += step) {
    const { x, y } = pointAlong(ask.own.line, ask.own.points, along)
    yield { box: { x: x - side / 2, y: y - side / 2, width: side, height: side }, stands: 'line', at: { x, y }, along, crossed: 0, size }
  }
}

/** How far a text reaches from the line it stands on, across a line that runs the way (dx, dy). */
function reachAcross(text: Box, dx: number, dy: number): number {
  const length = Math.hypot(dx, dy)
  if (!(length > 0)) return Math.max(text.width, text.height) / 2
  return (Math.abs(dy / length) * text.width + Math.abs(dx / length) * text.height) / 2
}

/** True where two boxes come nearer to each other than `clear`. */
function near(a: Box, b: Box, clear: number): boolean {
  return a.x < b.x + b.width + clear && a.x + a.width > b.x - clear && a.y < b.y + b.height + clear && a.y + a.height > b.y - clear
}

/**
 * The box of a sign beside a point of its line, by the tags' one rule (`tagBox`): its nearest edge `off` from
 * the line, right beside it and nowhere further out (a ring a line's height from its line belongs to no line).
 * Beside the text of its connector the box stands clear of the text instead: the word stays whole beside its
 * sign.
 */
function boxBeside(ask: PlaceAsk, point: LinePoint, width: number, height: number, off: number, text: Box | null): Box {
  const boxOff = (gap: number): Box => tagBox(ask.own.line, ask.own.points, point, { x: point.dx, y: point.dy }, width, height, undefined, gap, false)
  const first = boxOff(off)
  return text && near(first, text, WORD_CLEAR) ? boxOff(reachAcross(text, point.dx, point.dy) + WORD_CLEAR) : first
}

/** The same box on the other side of the line: mirrored through the point of the line it stands beside. */
function acrossLine(box: Box, at: { x: number; y: number }): Box {
  return { x: 2 * at.x - box.x - box.width, y: 2 * at.y - box.y - box.height, width: box.width, height: box.height }
}

/**
 * The boxes a sign has beside a point of its line, on the sides that are its branch's (`branchSide`): the side
 * the tags' rule gives first, then the other, where either will do; the one that is its branch's; none where
 * neither is.
 */
function sidesBeside(ask: PlaceAsk, ground: SignGround, point: LinePoint, width: number, height: number, off: number, text: Box | null, reach: number): Box[] {
  const side = branchSide(ask, ground, point, reach)
  if (side === null) return []
  const first = boxBeside(ask, point, width, height, off, text)
  const both = [first, acrossLine(first, point)]
  return side === 0 ? both : both.filter((box) => sideOf(point, box) === side)
}

/**
 * The place of a ring RIGHT AT ITS LINE'S OWN WORD, for the place `from` beside its line: as near to the line
 * as the box stands clear of the word as it is printed (`WORD_CLEAR`) and off the line, tried a pixel apart.
 * Beside a line that runs aslant `boxBeside` keeps the ring further from the word, by the word's reach across
 * the line; between two lines that run close the ring is the word's only right at it. None where the word
 * has not moved the place out, or leaves it no nearer one.
 */
function atItsWord(ask: PlaceAsk, from: LineSignPlace, text: Box): LineSignPlace[] {
  const { box, at } = from
  const far = Math.hypot(at.x - box.x - box.width / 2, at.y - box.y - box.height / 2)
  if (!near(box, text, far)) return []
  let nearest: Box | null = null
  for (let nearer = 1; nearer < far; nearer++) {
    const moved = { ...box, x: box.x + ((at.x - box.x - box.width / 2) / far) * nearer, y: box.y + ((at.y - box.y - box.height / 2) / far) * nearer }
    if (near(moved, text, WORD_CLEAR) || lineGap(ask.own.line, ask.own.points, moved) < RING_PAPER) break
    nearest = moved
  }
  return nearest ? [{ ...from, box: nearest }] : []
}

/**
 * Where a ring `size` across may stand beside its line, the nearest to the shape it leaves first: beside each
 * place it would try on the line (`on`), its box's edge the ring's paper off the line, on its own branch's
 * side. A line that can carry none: beside its middle, then beside its two ends (between two shapes that
 * stand close a name lies over the middle), there on no head of its own line: the room a place on the line
 * is asked with does not keep those. And after all of those, RIGHT OVER OR UNDER ITS OWN WORD
 * (`atItsWord`): a line of a few pixels has its word, and a ring right beside that word is the line's.
 */
function besideLine(ask: SignAsk, ground: SignGround, size: number, length: number, on: readonly LineSignPlace[], text: Box | null): LineSignPlace[] {
  const side = signBox(size)
  const carried = on.length > 0
  const alongs = carried ? on.map((place) => place.along) : [length / 2, 0, length]
  const places: LineSignPlace[] = []
  for (const along of alongs) {
    const point = pointAlong(ask.own.line, ask.own.points, along)
    const atAnEnd = !carried && along !== length / 2
    for (const box of sidesBeside(ask, ground, point, side, side, RING_PAPER, text, side)) {
      if (atAnEnd && ask.own.heads && onAny(box, ask.own.heads)) continue
      places.push({ box, stands: 'beside', at: { x: point.x, y: point.y }, along, crossed: 0, size })
    }
  }
  return text === null ? places : [...places, ...places.flatMap((place) => atItsWord(ask, place, text))]
}

/** What a place lies on where no place is free, the worst first. */
interface Burden {
  /** On another connector's sign: two signs on each other are told by nobody. */
  onSign: boolean
  /** How much of the connectors' own texts lies under it, in square pixels: a text is drawn under a sign, and those letters would be lost to it. */
  covers: number
  /** More than half of it lies under words that are drawn over it (a name, a title, a tag, what a run prints): nobody can say what it is. */
  hidden: boolean
  /** Beside its line, for a ring whose line can carry it (`leastTaken`): an icon is its line's. */
  offItsLine: boolean
  /** How much of those words lies over it, and of a picture it lies on by more than half (there it is read as that shape's own sign), in square pixels. */
  words: number
  /** How much of what else a sign keeps off lies under it: pictures of shapes, arrowheads, the discs of waiting work. */
  pictures: number
  /** On its own line, for a sign that stands beside it (the tile of a kind of work): never so for a ring, whose place is on its line. */
  onOwnLine: boolean
  /** How many other connectors' lines pass through it. */
  crossed: number
}

/** How much of a box lies on another, in square pixels. */
function shared(a: Box, b: Box): number {
  const wide = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const high = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return wide > 0 && high > 0 ? wide * high : 0
}

function sharedWith(box: Box, boxes: readonly Box[], but: Box | null = null): number {
  let area = 0
  for (const other of boxes) if (other !== but) area += shared(box, other)
  return area
}

function burdenOf(box: Box, ask: PlaceAsk, ground: SignGround, own: Own): Burden {
  const half = (box.width * box.height) / 2
  const over = sharedWith(box, ground.taken, own.tags)
  let words = over
  let pictures = 0
  for (const shape of ground.shapes) {
    const on = shared(box, shape)
    if (on > half) words += on
    else pictures += on
  }
  for (const seen of ground.lines) if (seen !== ask.own && seen.heads) pictures += sharedWith(box, seen.heads)
  for (const disc of ground.discs) pictures += shared(box, { x: disc.x - disc.reach, y: disc.y - disc.reach, width: disc.reach * 2, height: disc.reach * 2 })
  return {
    onSign: onOtherSign(box, ask, ground),
    covers: sharedWith(box, ground.texts, ask.text?.box) + (own.text ? shared(box, own.text) : 0),
    hidden: over > half,
    offItsLine: false,
    words,
    pictures,
    onOwnLine: false,
    crossed: linesThrough(box, ask, ground),
  }
}

/** True where the first of two burdens is the lighter one. */
function lighter(a: Burden, b: Burden): boolean {
  if (a.onSign !== b.onSign) return b.onSign
  if (a.covers !== b.covers) return a.covers < b.covers
  if (a.hidden !== b.hidden) return b.hidden
  if (a.offItsLine !== b.offItsLine) return b.offItsLine
  if (a.words !== b.words) return a.words < b.words
  if (a.pictures !== b.pictures) return a.pictures < b.pictures
  if (a.onOwnLine !== b.onOwnLine) return b.onOwnLine
  return a.crossed < b.crossed
}

/**
 * Of the places of a sign where none is free, the one with the lightest burden (`Burden`), of equals the first,
 * AMONG THOSE THAT ARE ITS OWN LINE'S (`itsOwn`); and none (null) where a place that is not its own line's has
 * less in its way than every one that is, unless the sign is read at its own place all the same (`read`). So
 * being its own line's never puts a sign on a letter, an arrowhead or another sign that it would have stood
 * clear of: the sign is then not drawn.
 */
function lightestOfItsOwn<Place>(places: readonly Place[], burdenAt: (place: Place) => Burden, itsOwn: (place: Place) => boolean, read: (place: Place, burden: Burden) => boolean): { place: Place; burden: Burden } | null {
  let least: Burden | null = null
  let best: { place: Place; burden: Burden } | null = null
  for (const place of places) {
    const burden = burdenAt(place)
    if (least === null || lighter(burden, least)) least = burden
    if ((best === null || lighter(burden, best.burden)) && itsOwn(place)) best = { place, burden }
  }
  return best !== null && least !== null && (!lighter(least, best.burden) || read(best.place, best.burden)) ? best : null
}

/**
 * How much of a connector's text a ring may cover and be read all the same, in square pixels: what lies under
 * it of ITS OWN line's word, where it stands ON that line and the word is under `WORD_READ` tall; nothing of a
 * word that is read, of another line's word, or for a ring beside its line.
 */
function ofItsSmallWord(place: LineSignPlace, ask: PlaceAsk): number {
  return place.stands === 'line' && ask.text !== null && ask.text.box.height < WORD_READ ? shared(place.box, ask.text.box) : 0
}

/**
 * True where a ring whose place has `burden` in its way is read as its line's all the same: on no other sign,
 * on no letter of a connector's text that is read (`ofItsSmallWord`: its own line's word under `WORD_READ`
 * tall may lie under a ring on that line), on no arrowhead (its own line's neither), not hidden under the
 * words that are drawn over it, and not by more than half on a shape's picture (there it is read as that
 * shape's own sign). The box of a picture is cut wider than the picture: a ring may reach over its edge.
 * `ownEnds`: what stands at its own line's ends may lie under it (`onItsMiddle`).
 */
function readThere(place: LineSignPlace, burden: Burden, ask: PlaceAsk, ground: SignGround, ownEnds = false): boolean {
  const { box } = place
  if (burden.onSign || burden.covers > ofItsSmallWord(place, ask) || burden.hidden || onHead(box, ask, ground) || (!ownEnds && ask.own.heads && onAny(box, ask.own.heads))) return false
  const half = (box.width * box.height) / 2
  return !ground.shapes.some((shape) => shared(box, shape) > half)
}

/**
 * Where a ring stands when no place is free. At the place with the lightest burden (`Burden`, the worst
 * first), of equals the first (at its usual size before the smaller one, on its line before beside it, the
 * nearest to its shape first): on no other sign; on no letter of a connector's text; where it is seen, not
 * hidden under a name; ON ITS OWN LINE where the line can carry it; then with the fewest letters over it, the
 * least of a picture or an arrowhead, the fewest other connectors' lines. So it is left smaller only where
 * that saves a letter, a picture or a line. A LINE WHOSE "When" IS SET WEARS ITS RING WHEREVER IT IS READ AS
 * THAT LINE'S (`readThere`): the lightest of its own places stands, whatever a place that is not its own
 * would have spared it; null only where even that place is not read (`lightestOfItsOwn`). AND OFF EVERY
 * SHAPE'S NAME FIRST (`ringOffNames`): the lightest of its own places that are no name's; then, for a line too
 * short to carry a ring that lost a place beside it to a name, ITS MIDDLE (`onItsMiddle`) where the ring is read
 * there over that line and nothing of another's; and only then the lightest of its own places at a name, under
 * that name: a line never loses its ring to a name.
 */
function leastTaken(ask: SignAsk, ground: SignGround, places: readonly LineSignPlace[], own: Own): LineSignPlace | null {
  const carried = places.some((place) => place.stands === 'line')
  const burdenAt = (place: LineSignPlace): Burden => ({ ...burdenOf(place.box, ask, ground, own), offItsLine: carried && place.stands === 'beside' })
  const itsOwn = (place: LineSignPlace): boolean => ringItsOwn(place, ask, ground)
  const offNames = (place: LineSignPlace): boolean => ringOffNames(place, ask, ground)
  const read = (place: LineSignPlace, burden: Burden): boolean => readThere(place, burden, ask, ground)
  const found = lightestOfItsOwn(places, burdenAt, (place) => offNames(place) && itsOwn(place), read)
  if (found) return { ...found.place, crossed: found.burden.crossed }
  if (!carried && !places.every(offNames)) {
    const middle = onItsMiddle(ask)
    const burden = burdenAt(middle)
    if (burden.crossed === 0 && offNames(middle) && readThere(middle, burden, ask, ground, true)) return middle
  }
  const atAName = lightestOfItsOwn(places, burdenAt, itsOwn, read)
  return atAName && { ...atAName.place, crossed: atAName.burden.crossed }
}

/**
 * The place of a ring ON THE MIDDLE of a line too short to carry one (`onLine`), left smaller: it lies on its
 * own line whole, on what stands at that line's ends and on the edges of the two shapes the line joins.
 */
function onItsMiddle(ask: SignAsk): LineSignPlace {
  const along = lengthOf(ask.own.line, ask.own.points) / 2
  const { x, y } = pointAlong(ask.own.line, ask.own.points, along)
  const size = leftSmaller(ask.size)
  const side = signBox(size)
  return { box: { x: x - side / 2, y: y - side / 2, width: side, height: side }, stands: 'line', at: { x, y }, along, crossed: 0, size }
}

/** True while a place on the line is clear of what is kept at the line's two ends (a tie that comes takes more of an end). */
function inItsRoom(place: LineSignPlace, ask: SignAsk, length: number): boolean {
  if (place.stands === 'beside') return true
  const half = signBox(place.size) / 2
  return place.along - half >= ask.startRoom - WHOLE_PIXEL && place.along + half <= length - ask.endRoom + WHOLE_PIXEL
}

/**
 * Where the ring of a connector stands.
 *
 * - The place of the last drawing, for as long as it is still free: a sign does not come and go with what a
 *   run prints. It looks for another only when its place is taken, never tries a place it has left, and STEPS
 *   ASIDE ONCE AT THE MOST: after that it stays where it stands, under what a run prints there. Only what
 *   is never covered moves it again: the end of a tie that comes to stand at an end of its line, another sign.
 *   AND NO NAME MOVES IT (`withoutNames`): a ring that stands keeps its place while its own line stands still,
 *   whatever name comes beside it or onto it; names are asked of a place it is given, in the lines below.
 * - Else ON ITS LINE, at the first place that is free, from the shape it leaves to the line's end: on no word
 *   (its connector's own text neither, at any size), on no picture of a shape, no sign of waiting work, no
 *   arrowhead, no other connector's sign and no other connector's line.
 * - Else, and on a line too short to carry it, BESIDE THE LINE on its own branch's side (`besideLine`), at the
 *   first place that is free.
 * - Else LEFT SMALLER (`SIGN_SMALL`), by the same two steps: on its line, then beside it.
 * - Where nothing is free: a sign that stood somewhere stays there (what the stage draws above it may cover
 *   it); one that is placed anew stands where the least is in its way (`leastTaken`): on its own line where
 *   the line can carry it.
 * - EVERY PLACE IT IS GIVEN IS ITS OWN LINE'S (`itsOwnLines`): one that stood where another line has come
 *   nearer is placed anew, and a line that has no such place wears no ring (null): one too short to carry a
 *   ring, with another line nearer on every side of it that would do. A ring that stands clear of its line's
 *   own word, right beside it, is that word's and so its line's, however small the word is printed.
 */
export function placeSign(ask: SignAsk, ground: SignGround): LineSignPlace | null {
  const { last } = ask
  const own: Own = { text: ask.text ? ask.text.box : null, tags: null }
  const itsOwn = (place: LineSignPlace): boolean => ringItsOwn(place, ask, ground)
  const length = lengthOf(ask.own.line, ask.own.points)
  // Its place is its own to keep while the line's two ends leave it that room, no other sign stands on it and no other line is nearer.
  const stays = last !== null && inItsRoom(last, ask, length) && !onOtherSign(last.box, ask, ground) && itsOwn(last)
  // It has stepped aside once: where a run prints on its second place too it stays, under what is printed. And a name alone takes no place from it.
  if (stays && (ask.left.length > 0 || free(last.box, ask, ground, own) || free(last.box, ask, withoutNames(ground), own))) return last
  const offNames = (place: LineSignPlace): boolean => ringOffNames(place, ask, ground)
  const fits = (place: LineSignPlace): boolean => free(place.box, ask, ground, own) && itsOwn(place) && offNames(place)
  const places: LineSignPlace[] = []
  for (const size of [ask.size, leftSmaller(ask.size)]) {
    const on: LineSignPlace[] = []
    for (const place of onLine(ask, size, length)) {
      if (fits(place)) return place
      on.push(place)
    }
    // Beside the line only once no place on it fits: every place there asks each line that passes it for its branch's side (`branchSide`).
    const beside = besideLine(ask, ground, size, length, on, own.text)
    const besideIt = beside.find(fits)
    if (besideIt) return besideIt
    places.push(...on, ...beside)
  }
  // Its place is taken and no other is free: it stays where it stands, under what the stage draws over it.
  if (stays) return last
  if (places.length > 0) return leastTaken(ask, ground, places, own)
  // A line too short to carry it, with branches on both of its sides: beside its middle all the same.
  const point = pointAlong(ask.own.line, ask.own.points, length / 2)
  const size = leftSmaller(ask.size)
  const side = signBox(size)
  const box = boxBeside(ask, point, side, side, RING_PAPER, own.text)
  const place: LineSignPlace = { box, stands: 'beside', at: { x: point.x, y: point.y }, along: length / 2, crossed: linesThrough(box, ask, ground), size }
  return itsOwn(place) ? place : null
}

/* ------------------------------------------------------------ the kind's block */

/** Where the block of a kind of work stood, or stands: beside its line always. `size` is its tile's. */
export interface BlockPlace extends LineSignPlace {
  /** True where the tile stands alone: its words found no room anywhere along the line. */
  alone: boolean
}

interface BlockAsk extends PlaceAsk {
  /** How far along the line as it is seen the block stands, 0 to 1 (`CARRIES_ALONG`, `ONLY_ALONG`). */
  share: number
  /** How large the whole block is, its words over its tile (`blockLayout`)… */
  width: number
  height: number
  /** …and the side of the tile alone, on its paper (`signBox`). */
  tile: number
  last: BlockPlace | null
  /**
   * Where its connector's tags stand (a box of `SignGround.taken`), where the blocks of the connector print
   * every word of them: the tags are then not drawn, and the whole block may stand there. A tile that stands
   * alone prints no word and keeps off them. Null where a word of them stays a tag.
   */
  ownTags: Box | null
  /** Where the tag that says its word stands in the drawing in hand; null where no tag says it (the word is in none of the connector's tags, or the tag gave way). A tile stands alone only beside it. */
  word: Box | null
  /** What the block says: its kind of work and its words. Two blocks that say the same are the same sign. */
  says: string
  /** The blocks of the other connectors that the drawing in hand has drawn before this one. */
  drawn: readonly DrawnBlock[]
}

/** A block that is drawn in the drawing in hand: what it says (`BlockAsk.says`) and where it stands. */
export interface DrawnBlock {
  says: string
  place: BlockPlace
}

/**
 * The wash either side of the letters of a block's words is paper: where the whole block has no room, the
 * letters alone keep off what a sign keeps off, and the wash may touch it (the box of a picture is cut wider
 * than the picture, and a line of 56 px between two shapes has 40 px for a word of 38).
 */
const WASH = TAG_PAD
/** The places a block tries along its line are this share of its tile apart. */
const PLACES_APART = 1 / 2
/**
 * A tile that stands alone stands BESIDE ITS WORD: its box nearer than this (`apart`) to the tag that says the word. The
 * tag's distance from the line and the tile's, across the line from each other, and the pixel each of the two
 * is rounded by.
 */
const WORD_BESIDE = TAG_OFF + BLOCK_OFF + 2

/**
 * The places beside the point `along` pixels along the line, on its own branch's side (`sidesBeside`): for
 * the whole block (`tile` null), or for its tile alone, on paper `tile` across. What a block keeps off is
 * asked of each place part by part (`blockFree`), since its words reach over what its tile stands clear of.
 */
function sidesAt(ask: BlockAsk, ground: SignGround, text: Box | null, along: number, tile: number | null): BlockPlace[] {
  const point = pointAlong(ask.own.line, ask.own.points, along)
  const at = { x: point.x, y: point.y }
  const boxes = sidesBeside(ask, ground, point, tile ?? ask.width, tile ?? ask.height, BLOCK_OFF, text, ask.tile)
  return boxes.map((box) => ({ box, stands: 'beside', at, along, crossed: 0, alone: tile !== null, size: (tile ?? ask.tile) - RING_PAPER * 2 }))
}

/**
 * The parts of a block where it stands: the band of its words, and under the band's middle its tile on its
 * paper. `inset`: how much of the band at either end is not counted (`WASH`). A tile alone is its one part.
 */
function partsOf(place: Pick<BlockPlace, 'box' | 'alone'>, tile: number, inset: number): Box[] {
  const { box } = place
  if (place.alone) return [box]
  return [
    { x: box.x + inset, y: box.y, width: box.width - inset * 2, height: box.height - tile },
    { x: box.x + (box.width - tile) / 2, y: box.y + box.height - tile, width: tile, height: tile },
  ]
}

/**
 * True where the block's own line keeps its distance from the box: a block stands BESIDE its line. Where the
 * line bends, the side inside the bend has the line's next stretch through it and is no place for a block.
 */
function besideOwnLine(box: Box, ask: BlockAsk): boolean {
  return lineGap(ask.own.line, ask.own.points, box) >= BLOCK_KEEP
}

/**
 * True where a block at a place is its own line's (`itsOwnLines`), by the middle of its tile and the edge of
 * its words and its tile together. `word`: its own word beside its line, the tag that says a lone tile's;
 * null for a whole block, which prints its word itself, and for the lane's rule, which asks of lines alone.
 */
function blockItsOwn(place: BlockPlace, ask: BlockAsk, ground: SignGround, word: Box | null): boolean {
  const drawn = drawnIn(place.box, !place.alone)
  const tile = place.alone ? drawn.height : ask.tile - RING_PAPER * 2
  return itsOwnLines(drawn, { x: drawn.x + drawn.width / 2, y: drawn.y + drawn.height - tile / 2 }, ask, ground, word)
}

/** True where a tile that stands alone at `box` stands beside its word: the tag that says it is nearer than `WORD_BESIDE`. */
function besideItsWord(box: Box, ask: BlockAsk): boolean {
  return ask.word !== null && apart(box, ask.word) < WORD_BESIDE
}

/**
 * True where the line's lane wears its sign already: a block of another connector that says the same stands
 * where it is this line's as much as its own (`blockItsOwn`: the two lines run together there, and neither is
 * the nearer). Lines that share a lane wear ONE tile there, under one word.
 */
function wornOnItsLane(ask: BlockAsk, ground: SignGround): boolean {
  return ask.drawn.some((block) => block.says === ask.says && blockItsOwn(block.place, ask, ground, null))
}

/** What a block's parts are asked against: its connector's text, and for the whole block the tags it prints. */
function ownOf(ask: BlockAsk, place: Pick<BlockPlace, 'alone'>): Own {
  return { text: ask.text ? ask.text.box : null, tags: place.alone ? null : ask.ownTags }
}

/**
 * True where a block lies on nothing a sign keeps off, part by part, and is no place it has left. Of another
 * sign and of its own line it keeps off as a whole: a tile that stood under another tile's words would be read
 * as that word's. With `inset` the ends of its words' band are not asked of.
 */
function blockFree(place: BlockPlace, ask: BlockAsk, ground: SignGround, inset = 0): boolean {
  if (wasLeft(place.box, ask.left) || onOtherSign(place.box, ask, ground) || !besideOwnLine(place.box, ask)) return false
  const own = ownOf(ask, place)
  return partsOf(place, ask.tile, inset).every((part) => free(part, ask, ground, own))
}

/**
 * What is in the way of a block at a place, for a tile that stands alone and for the place a block stood: a
 * place it has left weighs as a word under it; its own line, which it stands beside, weighs more than another
 * connector's line under it.
 */
function tileBurden(place: BlockPlace, ask: BlockAsk, ground: SignGround): Burden {
  const burden = burdenOf(place.box, ask, ground, ownOf(ask, place))
  return { ...burden, words: burden.words + (wasLeft(place.box, ask.left) ? place.box.width * place.box.height : 0), onOwnLine: !besideOwnLine(place.box, ask) }
}

/** The points of a line past the point `along` pixels along it, either way and the nearest first: `step` pixels apart, `most` each way, none beyond an end of the line. */
function pointsPast(along: number, length: number, step: number, most: number): number[] {
  const points: number[] = []
  for (let further = 1; further <= most; further++) {
    for (const at of [along + step * further, along - step * further]) if (at >= 0 && at <= length) points.push(at)
  }
  return points
}

/** The points of a line a whole block is tried beside: where it was asked for, then every point half a tile apart and the line's middle, the nearest to where it was asked for first. */
function blockPoints(along: number, length: number, apart: number): number[] {
  const far = (at: number): number => Math.abs(at - along)
  return [along, ...[...pointsPast(along, length, apart, Math.ceil(length / apart)), length / 2].sort((a, b) => far(a) - far(b))]
}

/**
 * The points of its line a tile that stands alone is tried beside: where it was asked for, every point half a
 * tile apart along the whole line and the line's two ends (on a short line they are most of its room), the
 * nearest to where it was asked for first, as far as a tile beside them reaches its word. None for a block
 * whose word no tag says.
 */
function tilePoints(ask: BlockAsk, along: number, length: number, apart: number): number[] {
  const { word } = ask
  if (word === null) return []
  const reach = WORD_BESIDE + BLOCK_OFF + ask.tile
  return [...blockPoints(along, length, apart), 0, length].filter((at) => {
    const { x, y } = pointAlong(ask.own.line, ask.own.points, at)
    return near({ x, y, width: 0, height: 0 }, word, reach)
  })
}

/**
 * Where the block of a kind of work stands: BESIDE its line, a little off it, by the tags' one rule (`tagBox`),
 * at `share` of the way along the line as it is seen, on its own branch's side.
 *
 * - The place of the last drawing, for as long as it is still free, as a ring keeps its place (`placeSign`): it
 *   steps aside once at the most, and after that only another sign on its place moves it.
 * - Else the whole block, its words over its tile, where it is free (on no word, its connector's own text
 *   neither, no picture of a shape, no sign of waiting work, no arrowhead, no other sign, no other connector's
 *   line, and beside its own line: `blockFree`): where it was asked for, then ANYWHERE ALONG THE LINE, half a
 *   tile apart, the line's MIDDLE among those places (a short line between two shapes has the most room
 *   there), the place nearest to where it was asked for first: the icon stays under its word wherever the line
 *   has the room. It is free where its two parts are: the band of its words may reach over a thing its tile
 *   stands clear of. Where it has no room, the first of those places with the wash of the words not counted
 *   (`WASH`): the letters keep off, the paper may touch.
 * - Where the whole block is free nowhere THE TILE ALONE is placed by the same rule BESIDE ITS WORD
 *   (`tilePoints`, `besideItsWord`): the word it would stand under is then the tags' to say
 *   (`ConnectorTags.tsx`), and the tile stands at that tag. It stands where the least is in its way (`Burden`), the
 *   nearest such place first: on no other sign, on no letter of a connector's text, where it is seen, then
 *   with the fewest letters over it (its own word's tag among them), then the least of a picture, then beside
 *   its own line and not on it, then with the fewest other connectors' lines under it. Where nothing is in
 *   its way the place is free; where something is at every place of the tile at its usual size, the tile is
 *   LEFT SMALLER (`SIGN_SMALL`) where that has less in its way.
 * - A block that stood somewhere moves only to a place with less in its way; a tile that stands alone where
 *   something is in its way asks for its words again (a title that gave way, a print that went, leaves room).
 * - EVERY PLACE IT IS GIVEN IS ITS OWN LINE'S (`itsOwnLines`), the whole block's and the lone tile's alike: a
 *   line beside which another line is nearer at every place wears no tile (null), and its word stays a tag.
 * - NEVER A TILE ALONE: a tile whose word no tag says, or that has no place beside that tag, is not drawn; one
 *   that stood beside a tag that has gone goes with it.
 * - ONE TILE FOR A LANE: where a block that says the same stands on a stretch this line shares (`wornOnItsLane`),
 *   this line wears that one and none of its own.
 */
export function placeBlock(ask: BlockAsk, ground: SignGround): BlockPlace | null {
  if (wornOnItsLane(ask, ground)) return null
  const { last } = ask
  const itsOwn = (place: BlockPlace): boolean => blockItsOwn(place, ask, ground, place.alone ? ask.word : null)
  // A block covers no text, its connector's own word neither: the word is read beside the tile.
  const text = ask.text ? ask.text.box : null
  const stays = last !== null && !onOtherSign(last.box, ask, ground) && itsOwn(last) && (!last.alone || besideItsWord(last.box, ask))
  if (stays && (ask.left.length > 0 || blockFree(last, ask, ground, WASH))) return last
  const length = lengthOf(ask.own.line, ask.own.points)
  const along = length * ask.share
  const apart = ask.tile * PLACES_APART
  let touching: BlockPlace | null = null
  for (const at of blockPoints(along, length, apart)) {
    for (const place of sidesAt(ask, ground, text, at, null)) {
      if (blockFree(place, ask, ground) && itsOwn(place)) return place
      if (touching === null && blockFree(place, ask, ground, WASH) && itsOwn(place)) touching = place
    }
  }
  if (touching) return touching
  // The tile alone, beside its word, where the least is in its way: the first of equals, which is the usual size at the nearest place.
  const points = tilePoints(ask, along, length, apart)
  const tiles = [ask.tile, signBox(leftSmaller(ask.tile - RING_PAPER * 2))].flatMap((tile) => points.flatMap((at) => tilePlaces(ask, ground, text, at, tile))).filter((place) => besideItsWord(place.box, ask))
  // A tile says a kind beside its word: it is not drawn where that would put it on more than a place of another line's would.
  const found = lightestOfItsOwn(tiles, (place) => tileBurden(place, ask, ground), itsOwn, () => false)
  if (found === null) return stays ? last : null
  if (stays && !lighter(found.burden, tileBurden(last, ask, ground))) return last
  return { ...found.place, crossed: found.burden.crossed }
}

/**
 * The places the tile of a block may stand alone beside a point of its line (the point it was asked for,
 * then points a little further along the line, either way), in the order they are tried: the side of the line
 * that comes SECOND first. The word of a lone tile is a tag again, and tags stand on the side that comes first,
 * so the tile stands under its word, across the line.
 */
function tilePlaces(ask: BlockAsk, ground: SignGround, text: Box | null, along: number, tile: number): BlockPlace[] {
  return sidesAt(ask, ground, text, along, tile).reverse()
}

/* ------------------------------------------------------------ an opening drawing */

/** The readable names of a stage that has just been seen anew have come to rest within this many seconds: they are laid out once more a fifth of a second after the camera has stopped (`NAME_REST` of src/scene/names). */
const NAMES_SETTLE = 1

/**
 * True in a drawing in which the readable names have only now come to stand where they rest, so that every
 * sign is placed anew (`ConnectorTags.tsx`): the drawing in which the names of a drawing that has just opened
 * arrive (`before` of them stood in the last drawing, none; `now` some), and a drawing in which they stand
 * elsewhere than in the last one (`moved`) within a second of the stage being seen anew (`sinceSeenAnew`, in
 * seconds). A sign that was placed among names on their way stands off a place a name has left since, and
 * would keep it. Later the names move for what a run prints, and a sign keeps its place.
 */
export function namesSettled(before: number, now: number, moved: boolean, sinceSeenAnew: number): boolean {
  return (before === 0 && now > 0) || (moved && sinceSeenAnew <= NAMES_SETTLE)
}
