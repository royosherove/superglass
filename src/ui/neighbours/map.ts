import type { Joined, Neighbour } from '../../model/neighbours'
import type { DiagramContent, ID, LinkRole, NodeItem } from '../../model/types'
import type { Obstacle } from '../connectTo/words'
import { asRead } from '../wrap/words'

/**
 * The small map of a shape's neighbours, as a model (a small flat map on the shape's card that shows what
 * else is connected to it): which neighbour stands on which side, in which order, how many rows a
 * side gets in the room a card has, what stands behind "and 4 more", and when the map is its one line. Pure:
 * what can be taken in hand is handed in, and every sentence is ./words.ts'.
 */

/** A side of the map: what comes in stands on the left, what goes out on the right. */
export type Side = 'in' | 'out'

export const SIDES: readonly Side[] = ['in', 'out']

/** One neighbour on one side: every connector that joins it to the shape that way. */
export interface Tile {
  other: NodeItem
  /** Its connectors that way, in the document's order: the first is the one the tile's stroke is drawn as. */
  joined: Neighbour[]
  /** What keeps the neighbour from being taken in hand now; null where nothing does. */
  barred: Obstacle | null
}

/**
 * The side a connector stands on, by the end of it that is at the shape: what ENDS at the shape comes in, what
 * STARTS at it goes out. A run and Tab follow a connector that way whatever arrowheads a person drew.
 */
export const SIDE_AT: Record<Joined['end'], Side> = { target: 'in', source: 'out' }

/** Where the connectors that are no hand-off stand on a side, after the hand-offs: calls, then uses, then relations. */
const AFTER_HAND_OFFS: Record<Exclude<LinkRole, 'flow'>, number> = { call: 2, uses: 3, link: 4 }

/** Where a tile stands on its side, by its first connector: the hand-off that waits for no outcome (the usual way) first, then one that waits for one. */
function rank({ says }: Neighbour): number {
  if (says.role === 'flow') return says.on === '' ? 0 : 1
  return AFTER_HAND_OFFS[says.role]
}

/**
 * The two sides of a shape's map from its connectors (`neighboursOf`): two connectors to one neighbour the same
 * way are ONE tile, and a shape joined both ways stands on both sides. On a side: hand-offs, calls, uses,
 * relations (`rank`), and within each as a person reads the diagram. `barred` says what keeps a shape from
 * being taken in hand.
 */
export function sidesOf(content: Pick<DiagramContent, 'layers' | 'nodes'>, neighbours: readonly Neighbour[], barred: (shape: NodeItem) => Obstacle | null): Record<Side, Tile[]> {
  const sides: Record<Side, Map<ID, Tile>> = { in: new Map(), out: new Map() }
  for (const one of neighbours) {
    const side = sides[SIDE_AT[one.end]]
    const tile = side.get(one.other.id)
    if (tile) tile.joined.push(one)
    else side.set(one.other.id, { other: one.other, joined: [one], barred: barred(one.other) })
  }
  const asReadAt = new Map(asRead(content, neighbours.map((one) => one.other.id)).map((shape, at) => [shape.id, at]))
  const readAt = (tile: Tile): number => asReadAt.get(tile.other.id) ?? 0
  const inOrder = (tiles: Map<ID, Tile>): Tile[] => [...tiles.values()].sort((a, b) => rank(a.joined[0]) - rank(b.joined[0]) || readAt(a) - readAt(b))
  return { in: inOrder(sides.in), out: inOrder(sides.out) }
}

/** True for what keeps a shape OFF THE STAGE: its layer's eye is closed, or something else keeps it from being drawn. A shape on a locked, a dimmed or a faded layer is on the stage. */
export const offStage = (kept: Obstacle | null): boolean => kept === 'hidden' || kept === 'away'

/** True for a neighbour that is NOT ON THE STAGE (`offStage`). */
export const notShown = (tile: Tile): boolean => offStage(tile.barred)

/** How many neighbours of a shape are not on the stage: a neighbour that stands on both sides is one. */
export function notShownAmong(sides: Record<Side, readonly Tile[]>): number {
  return new Set(SIDES.flatMap((side) => sides[side].filter(notShown).map((tile) => tile.other.id))).size
}

/* ------------------------------------------------------------------- rows */

/** The size of a card's letters at rest, in pixels: the token `--text-sm`. */
export const LETTER_PX = 12

/**
 * How high a card may be in front of a room AT THE LEAST, in its own letters, on a stage of 640 px or more: a
 * card may take 60 per cent of the stage, and a caption's letters are about a 45th of its height, to the whole
 * pixel and never under 15 px. It is 27 letters at 720 and at 1080; where the pixel is rounded up, or the stage
 * is low, a letter and a half fewer.
 */
export const ROOM_PRESENTING = 25.5

/** No side lists more rows than this, however high the card may be. */
const MOST_ROWS = 4

/*
 * THE MAP'S MEASURED PARTS, each at its tallest, in the card's letters (measured on the page at rest and in
 * front of a room; a hairline counts as it does at rest, where a pixel is the largest part of a letter). The
 * count of rows is made from these and from nothing else, so that no row and no line is cut by the map's box.
 */

/** What a card holds over its map: its padding (1.2), the kind's name (1.46) and a sentence of three lines (4.05), with the air between them and over the map (0.7). */
const OVER_THE_MAP = 7.45

/** What a card may show beside its map: each takes its part of the card's height (`TAKES`). */
export type Beside = 'inside' | 'words' | 'keys' | 'within'

/**
 * What each takes at the most: the row of the diagram INSIDE the shape; a person's own WORDS at their least,
 * two lines and "More" under their hairline (they give way before the map does); the two lines of the KEYS' way
 * under the map; and WITHIN a diagram inside a shape, a line over a side that names that diagram on three lines
 * ("Nothing comes in within …") with what leads there from outside on two lines under it (the line that counts
 * the shapes outside and a slim tile: ./outside.ts).
 */
const TAKES: Record<Beside, number> = { inside: 6.5, words: 5.4, keys: 3, within: 5.7 }

/** What a card's head and a person's words take more in front of a room, where they are a quarter larger in the card's letters. */
const MORE_FOR_A_ROOM = { head: 0.25, words: 0.6 }

/** The map's own hairline with the air over it, the line over its sides and the air under that line. */
const HEAD_OF_THE_MAP = 2.2

/** A row at its tallest: two lines of name and the small line, with the tile's line, its padding and the row's air. */
const ROW_AT_MOST = 4.31

/** The shape itself at its tallest, from the first row's top: its picture and its own name on two lines. */
const SELF_AT_MOST = 5

/** The room a card has for its map. */
export interface Room {
  /** How high the card may be, in pixels of the window. */
  most: number
  /** The card stands in front of a room: its letters are a caption's. */
  presenting: boolean
  /** What the card shows beside the map. */
  beside: readonly Beside[]
}

/**
 * What a card holds beside the box of its map at the most, in the card's letters: the map's sheet keeps the
 * box out of that much of the card's height, and the count of rows leaves it free.
 */
export function besideTheMap({ presenting, beside }: Pick<Room, 'presenting' | 'beside'>): number {
  const more = presenting ? MORE_FOR_A_ROOM.head + (beside.includes('words') ? MORE_FOR_A_ROOM.words : 0) : 0
  return beside.reduce((letters, one) => letters + TAKES[one], OVER_THE_MAP + more)
}

/**
 * How many rows a side of the map gets in a card's room. Counted from the map's measured parts, never measured
 * on the page: the card is drawn once. None where the shape itself would not stand whole in what is left.
 */
export function rowsFor(room: Room): number {
  const letters = room.presenting ? ROOM_PRESENTING : room.most / LETTER_PX
  const left = letters - besideTheMap(room) - HEAD_OF_THE_MAP
  return left < SELF_AT_MOST ? 0 : Math.min(MOST_ROWS, Math.floor(left / ROW_AT_MOST))
}

/** What a side lists in its rows. */
export interface Listed {
  /** The neighbours that have a row. */
  tiles: Tile[]
  /** How many neighbours stand behind the row "and N more"; 0 where every one has a row. */
  more: number
  /** How many of those are not on the stage. */
  moreNotShown: number
}

/** What a side lists in `rows` rows: every neighbour where they fit, else one row fewer of them and the row "and N more". */
export function listed(tiles: readonly Tile[], rows: number): Listed {
  const behind = tiles.length <= rows ? [] : tiles.slice(Math.max(0, rows - 1))
  return { tiles: tiles.slice(0, tiles.length - behind.length), more: behind.length, moreNotShown: behind.filter(notShown).length }
}

/** True where the map is its one line: no row fits, or a side would be left its row "and N more" alone. */
export function folds(sides: Record<Side, readonly Tile[]>, rows: number): boolean {
  return rows < 1 || (rows === 1 && SIDES.some((side) => sides[side].length > 1))
}

/* -------------------------------------------- rows, by what the page measures */

/*
 * A CARD THAT GAVE WAY IN HEIGHT is as high as the page measured (src/ui/whatIs/place.ts), and its sentence,
 * its rows and the shape's own name are seldom at their tallest: the count from the parts at their tallest
 * (`rowsFor`) held against that height gives fewer rows than the card holds, and none where a few pixels are
 * short. So that count is only where such a card begins: the page then tries a row more for as long as the card
 * holds it by what its parts measure (`nextFit`; ./NeighbourMap.tsx measures).
 */

/** A count of rows as the page tries it on a card of one height. */
export interface Fit {
  /** The rows a side is drawn with. */
  rows: number
  /** The least count that is known to be too many for the card: nothing from it on is tried. */
  tooMany: number
}

/** What the page says of a map as it is drawn in its card, in pixels. */
export interface Measured {
  /** How high the map's box may be: what the card may be, less what it holds beside the map. */
  has: number
  /** How high the map is with the rows it draws, uncut. */
  needs: number
}

/** The pixel a map leaves free of what it may take: the page says its heights to the whole pixel. */
const SPARE_PX = 1

/** The most rows that draw something of these sides: as many as the longer side has neighbours (with its shapes outside the open diagram, which take the rows the neighbours leave free), and never more than a side lists. */
export const rowsWorthTrying = (sides: Record<Side, { readonly length: number }>): number => Math.min(MOST_ROWS, Math.max(...SIDES.map((side) => sides[side].length)))

/**
 * The count to draw next on a card that gave way in height, from what the page `measured` of this one: a row
 * fewer where the map does not fit, and this count is too many from then on; else a row more, where that is
 * `worth` drawing and not known to be too many; else `fit` itself: the map rests.
 */
export function nextFit(fit: Fit, { has, needs }: Measured, worth: number): Fit {
  if (needs + SPARE_PX > has) return fit.rows > 0 ? { rows: fit.rows - 1, tooMany: fit.rows } : fit
  const more = fit.rows + 1
  return more <= worth && more < fit.tooMany ? { rows: more, tooMany: fit.tooMany } : fit
}
