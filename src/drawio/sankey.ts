import type { Vec2 } from '../model/types'
import type { Connector, Connectors, End, FreeConnector } from './connectors'
import { DRAWIO_LIMITS } from './limits'
import type { Cell } from './read'
import type { Shape } from './shapes'

/**
 * WHETHER A PAGE OF A draw.io FILE IS A SANKEY. One of two marks says so. The table: a cell carries the Mermaid
 * text of a Sankey, and then its rows are the diagram and nothing is guessed. The bands: enough of the connectors
 * of the page are wide, of more than one width, and enough of those have no arrowhead; that is sure where as much
 * comes in as goes out at every shape that something flows through, and only a guess where at one it does not or
 * where there is no such shape. Nothing is written here: the answer is for whoever opens the page, and `flowOf`
 * says whether the bands are a flow, and whether one that opens as a Sankey or only for whoever asks for one.
 */

/** A connector that is a band of a Sankey: where it comes from, where it goes, and its width, which is its amount as drawn. */
export interface DrawnBand {
  connector: Connector | FreeConnector
  /** The shape that the end stands on: the one that the file ties it to, or the one whose edge its point lies near. Else its point. */
  source: End
  target: End
  width: number
}

/**
 * What a page is told as. `'no'`: no Sankey. `'table'`: one by the Mermaid text that a cell carries. `'bands'`: one
 * by its wide connectors, those that join two shapes first and each kind in the order of the file; `sure` where
 * their amounts say so too.
 */
export type PageTold = { sankey: 'no' } | { sankey: 'table'; text: string } | { sankey: 'bands'; bands: DrawnBand[]; sure: boolean }

const NO: PageTold = { sankey: 'no' }

/** The line that opens and closes the settings at the head of a Mermaid text, and what a line of comment begins with. */
const SETTINGS = '---'
const COMMENT = '%%'

/** The word that the Mermaid text of a Sankey begins with, as it is written now and as it was written first. */
const SANKEY_WORD = /^sankey(?:-beta)?(?:\s|$)/

/**
 * A Mermaid text is that of a Sankey: its first line that says something begins with the word. Empty lines and
 * lines of comment say nothing, and neither do the settings, which stand before everything else between two
 * lines of dashes. The text is walked a line at a time, once, and no further than that line.
 */
function saysSankey(text: string): boolean {
  let first = true
  let inSettings = false
  for (let at = 0; at < text.length; ) {
    const end = text.indexOf('\n', at)
    const next = end < 0 ? text.length : end + 1
    const line = text.slice(at, next).trim()
    at = next
    if (inSettings) inSettings = line !== SETTINGS
    else if (line === '') continue
    else if (first && line === SETTINGS) inSettings = true
    else if (!line.startsWith(COMMENT)) return SANKEY_WORD.test(line)
    first = false
  }
  return false
}

/** The least width of a band. draw.io draws a line 1 wide, and a person who thickens one goes to 2, 3 or 4. */
const BAND_WIDTH = 5

/** The width that draw.io draws a line with whose style says none. */
const PLAIN_WIDTH = 1

/**
 * A page of bands has this many at the least, they say this many widths, and they are this share of its
 * connectors. A width that a band does not say is none of those: it is the same 1 on every line that was left as
 * it came. And this share of them has no head at either end: an arrow that was thickened keeps its head, and a
 * flowchart of such arrows is no Sankey.
 */
const FEWEST_BANDS = 3
const FEWEST_WIDTHS = 2
const SHARE_OF_CONNECTORS = 0.5
const SHARE_WITH_NO_HEAD = 0.5

/** How far from the edge of a shape the point of a free end still stands on it: under one step of the grid of draw.io. */
const NEAR = 8

/** The share of the larger of two amounts that they may differ by and still be equal: a drawing is made by hand. */
const EQUAL_WITHIN = 0.15

/** The share that they may differ by at every shape of a page that is turned down as uneven and is still nearly a Sankey: a drawing of thick lines that is no flow differs by more at some shape. */
const NEARLY_WITHIN = 0.24

/**
 * The most looks of a free end at a shape that one page is given: what the largest page that the reader keeps can
 * ask, each of its connectors a band with two free ends. A page that asks more is no Sankey here, and none of
 * its shapes is looked at.
 */
const MOST_LOOKS = 2 * DRAWIO_LIMITS.ofEach ** 2

/** An end of a connector that joins two shapes is its shape. */
const endOf = (end: Shape | End): End => ('cell' in end ? { shape: end } : end)

/** The bands among the connectors of a page, the widths that they say, each once, and how many of them have no head at either end. */
interface Drawn {
  bands: DrawnBand[]
  widths: Set<number>
  headless: number
}

/** The bands of a page: each connector that is drawn filled, or is wide enough. One walk, which reads each connector once. */
function bandsOf({ joined, free }: Connectors): Drawn {
  const drawn: Drawn = { bands: [], widths: new Set(), headless: 0 }
  for (const connectors of [joined, free]) {
    for (const connector of connectors) {
      const { filledLine, lineWidth, arrowStart, arrowEnd } = connector.cell.style
      if (!filledLine && lineWidth < BAND_WIDTH) continue
      if (lineWidth > 0) drawn.widths.add(lineWidth)
      if (arrowStart === 'none' && arrowEnd === 'none') drawn.headless++
      drawn.bands.push({ connector, source: endOf(connector.source), target: endOf(connector.target), width: lineWidth || PLAIN_WIDTH })
    }
  }
  return drawn
}

/** The bands are enough to make a page a Sankey: so many, such a share of all its connectors, not all of one width, and such a share of them with no head. */
const enough = ({ bands, widths, headless }: Drawn, connectors: number): boolean =>
  bands.length >= FEWEST_BANDS && bands.length >= SHARE_OF_CONNECTORS * connectors && widths.size >= FEWEST_WIDTHS && headless >= SHARE_WITH_NO_HEAD * bands.length

/** How far a point lies from the edge of a shape: outside, from the nearest of its sides and corners; inside, from its nearest side. */
function fromEdge({ x, z, width, depth }: Shape, at: Vec2): number {
  const across = Math.abs(at.x - x) - width / 2
  const along = Math.abs(at.z - z) - depth / 2
  return across <= 0 && along <= 0 ? Math.min(-across, -along) : Math.hypot(Math.max(across, 0), Math.max(along, 0))
}

/** An end where it stands: a free one on the shape whose edge lies nearest its point, the first of the file where two are as near; left free where none lies near. */
function stood(end: End, shapes: readonly Shape[]): End {
  if ('shape' in end) return end
  let nearest: Shape | undefined
  let least = NEAR
  for (const shape of shapes) {
    const far = fromEdge(shape, end.at)
    if (far < least || (far === least && !nearest)) {
      nearest = shape
      least = far
    }
  }
  return nearest ? { shape: nearest } : end
}

const freeEnds = (bands: readonly DrawnBand[]): number => bands.reduce((count, { source, target }) => count + ('at' in source ? 1 : 0) + ('at' in target ? 1 : 0), 0)

/** Why bands that bear every other mark of a flow open as a Sankey only for whoever asks: a shape gives out more than it takes in, or less; no shape both takes in and gives out; the bands close a ring. */
export type TurnedDown = 'uneven' | 'noThrough' | 'ring'

/** What comes into a shape that takes in and gives out, and what goes out of it. */
type Through = readonly [comes: number, goes: number]

/**
 * The amounts at each shape that takes in and gives out. A band that stands on no shape, or goes from a shape
 * back to itself, says nothing of what flows through one.
 */
function throughOf(bands: readonly DrawnBand[]): Through[] {
  const into = new Map<Shape, number>()
  const outOf = new Map<Shape, number>()
  for (const { source, target, width } of bands) {
    const from = 'shape' in source ? source.shape : undefined
    const to = 'shape' in target ? target.shape : undefined
    if (from === to) continue
    if (from) outOf.set(from, (outOf.get(from) ?? 0) + width)
    if (to) into.set(to, (into.get(to) ?? 0) + width)
  }
  const through: Through[] = []
  for (const [shape, comes] of into) {
    const goes = outOf.get(shape)
    if (goes !== undefined) through.push([comes, goes])
  }
  return through
}

/** At one of the shapes, what comes in and what goes out differ by more than this share of the larger. */
const apart = (through: readonly Through[], share: number): boolean => through.some(([comes, goes]) => Math.abs(comes - goes) > share * Math.max(comes, goes))

/**
 * `'even'`: at every shape that takes in and gives out, what comes in equals what goes out, as near as a drawing
 * by hand is, and there is such a shape. A drawing of thick lines that is no flow hangs a line of another width
 * on a shape somewhere, and that shape then gives out more than it takes in, or less.
 */
const balanceOf = (through: readonly Through[]): 'even' | Exclude<TurnedDown, 'ring'> => (through.length === 0 ? 'noThrough' : apart(through, EQUAL_WITHIN) ? 'uneven' : 'even')

/**
 * Tells a page as a Sankey or as none, from what was read of it: its connectors, its shapes, and the Mermaid texts
 * that its cells carry, in the order of the file. The first text that is a Sankey's is the answer; else the bands
 * are, where they are enough. The connectors are walked once, and so is each list after them.
 */
export function sankeyOf(connectors: Connectors, shapes: readonly Shape[], tables: readonly string[]): PageTold {
  const text = tables.find(saysSankey)
  if (text !== undefined) return { sankey: 'table', text }
  const drawn = bandsOf(connectors)
  if (!enough(drawn, connectors.joined.length + connectors.free.length)) return NO
  const free = freeEnds(drawn.bands)
  if (free * shapes.length > MOST_LOOKS) return NO
  const bands = free === 0 ? drawn.bands : drawn.bands.map((band) => ({ ...band, source: stood(band.source, shapes), target: stood(band.target, shapes) }))
  return { sankey: 'bands', bands, sure: balanceOf(throughOf(bands)) === 'even' }
}

/** The shape that an end stands on: none where it lies free. */
const shapeAt = (end: End): Shape | undefined => ('shape' in end ? end.shape : undefined)

/** A page of loose pieces has this many at the least, and they are this share of its shapes. */
const FEWEST_PIECES = 3
const SHARE_OF_SHAPES = 0.5

/**
 * A PAGE DRAWS A SANKEY OF LOOSE PIECES: pipes made of stretches and bends that touch, with no band that is one
 * thing and no amount anywhere. All of these hold: the page is told as no Sankey; enough of its shapes are pieces
 * (`Style.piece`) that stand on no other shape, which `onShape` answers of the cell of a piece, since a row of a
 * table is such an outline too and stands on its table; and no connector that is tied to a piece has a head at
 * either end, since the store of a data flow drawing is such an outline and a flow with a head ends on it. The
 * answer is for the sentence of whoever opens the page: nothing is drawn by it. One walk of the shapes and one of
 * the connectors, each looked at once.
 */
export function ofLoosePieces(told: PageTold, { joined, free }: Connectors, shapes: readonly Shape[], onShape: (cell: Cell) => boolean): boolean {
  if (told.sankey !== 'no') return false
  const pieces = new Set<Shape>()
  for (const shape of shapes) {
    const { cell } = shape
    if (cell.style.piece && !onShape(cell)) pieces.add(shape)
  }
  if (pieces.size < FEWEST_PIECES || pieces.size < SHARE_OF_SHAPES * shapes.length) return false
  const onPiece = (end: Shape | End): boolean => {
    const shape = shapeAt(endOf(end))
    return shape !== undefined && pieces.has(shape)
  }
  for (const connectors of [joined, free]) {
    for (const { cell, source, target } of connectors) {
      const { arrowStart, arrowEnd } = cell.style
      if ((arrowStart !== 'none' || arrowEnd !== 'none') && (onPiece(source) || onPiece(target))) return false
    }
  }
  return true
}

/**
 * A band says its amount and where it flows. Its width is said in the file and kept as said: one that is not
 * said, is nought or no number, or is wider than a line is kept, is no amount. It has no head, since an arrow
 * that was thickened is no band. And it stands on a shape at one end at the least and on another at the other:
 * one with both ends free flows through nothing, and one that comes back to its shape carries nothing on.
 */
function flows({ connector, source, target }: DrawnBand): boolean {
  const { lineWidth, lineCut, arrowStart, arrowEnd } = connector.cell.style
  return lineWidth > 0 && !lineCut && arrowStart === 'none' && arrowEnd === 'none' && shapeAt(source) !== shapeAt(target)
}

/**
 * Some of the bands close a ring: what flows round comes from nowhere and goes nowhere, and a Sankey has a first
 * bar and a last. The shapes that no band comes into are taken first, then each shape whose bands in have all
 * been taken; a band that is never taken lies on a ring or behind one. Each band is looked at once, and nothing
 * calls itself, however long a chain is.
 */
function closesRing(bands: readonly DrawnBand[]): boolean {
  const onward = new Map<Shape, Shape[]>()
  const comesIn = new Map<Shape, number>()
  let left = 0
  for (const { source, target } of bands) {
    const from = shapeAt(source)
    const to = shapeAt(target)
    if (!from || !to) continue
    const next = onward.get(from)
    if (next) next.push(to)
    else onward.set(from, [to])
    comesIn.set(to, (comesIn.get(to) ?? 0) + 1)
    if (!comesIn.has(from)) comesIn.set(from, 0)
    left++
  }
  const first: Shape[] = []
  for (const [shape, count] of comesIn) if (count === 0) first.push(shape)
  for (let shape = first.pop(); shape; shape = first.pop()) {
    for (const to of onward.get(shape) ?? []) {
      const still = (comesIn.get(to) ?? 0) - 1
      comesIn.set(to, still)
      if (still === 0) first.push(to)
      left--
    }
  }
  return left > 0
}

/**
 * The bands of a page that are a flow. With `turnedDown` the page opens as any other unless a Sankey is asked for,
 * and that is why. `nearly`: and it is nearly a Sankey, so whoever opens it is told why it is none and how to
 * have it as one: its bands close a ring and are even, or its shapes are uneven by little (`NEARLY_WITHIN`).
 */
export interface Flow {
  bands: DrawnBand[]
  turnedDown?: TurnedDown
  nearly?: true
}

/**
 * THE BANDS OF A PAGE THAT CAN OPEN AS A SANKEY, or nothing where the page opens as any other whatever is asked.
 * The marks of bands: the page is told by its bands; each of its connectors is a band, and each band `flows`; and
 * each of its shapes is an end of a band, so that nothing of the page stands beside the flow. A wrong yes turns a
 * drawing into something that it is not, so a page with those marks opens as a Sankey by itself only where it is
 * sure and no bands close a ring: else it is turned down, for the first of the reasons that holds.
 */
export function flowOf(told: PageTold, { joined, free }: Connectors, shapes: readonly Shape[]): Flow | null {
  if (told.sankey !== 'bands' || told.bands.length !== joined.length + free.length || !told.bands.every(flows)) return null
  const stoodOn = new Set<Shape>()
  for (const { source, target } of told.bands) for (const end of [source, target]) if ('shape' in end) stoodOn.add(end.shape)
  if (!shapes.every((shape) => stoodOn.has(shape))) return null
  const through = throughOf(told.bands)
  const balance = balanceOf(through)
  const turnedDown = balance !== 'even' ? balance : closesRing(told.bands) ? 'ring' : undefined
  const nearly = turnedDown === 'ring' || (turnedDown === 'uneven' && !apart(through, NEARLY_WITHIN))
  return { bands: told.bands, ...(turnedDown && { turnedDown }), ...(nearly && { nearly }) }
}
