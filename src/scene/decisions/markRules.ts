import { decisionsHere, tagOf } from '../../model/decisions'
import type { Decision } from '../../model/decisions'
import { isLayerVisible } from '../../model/layers'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { signShift, signSide } from '../aws/boundRules'
import { markStands } from '../breakpoints/breakRules'
import type { MarkSeat } from '../breakpoints/breakRules'
import { liesOn } from '../factory/badgeRules'
import type { Box } from '../factory/plateLayout'
import { plainThere, roomOnPage } from '../startEnd/scaleThere'

/**
 * The tag of a decision on the stage: which shapes wear one, what it says, how large it is and where it stands.
 * Pure. A tag "D1" beside a shape that a decision names ("D1 +2" for three): beside the SOUTH-WEST corner,
 * outside, else beside the NORTH-EAST; the cloud of a bound shape stands at the south-east and no flag takes the
 * north-east. Neither corner is free at every moment (a breakpoint, a flag, a wait's sign may stand there), so
 * the tag CHOOSES LAST and never lies on anything: where neither place is clear it is not drawn. The card, the
 * fold and the list still say the decision.
 *
 * IT IS AS LARGE AS THE DRAWING IS WHERE IT STANDS, by the one rule of a mark's size on the page
 * (../startEnd/scaleThere.ts), as a flag is: its full size at 100 per cent and nearer; zoomed out it shrinks
 * with its shape, and where its letters could not be read it is a plain plate in its colour.
 */

/** The corners of `markCorners` a tag tries, in its order: south-west, then north-east. */
export const TAG_CORNERS = [1, 2] as const
/** Which way from its corner each place stands: to the left of the south-west, to the right of the north-east. */
const AWAY = [-1, 1] as const

export interface Tag {
  /** "D1", or "D1 +2" where three decisions that stand name the shape. */
  words: string
  /** The decision that leads: the lowest number that is not replaced. */
  record: Decision
}

/** What the tag of a shape says for the decisions that name it; null where all of them are replaced. */
function tagFor(records: readonly Decision[]): Tag | null {
  const standing = records.filter((record) => record.state !== 'replaced')
  if (standing.length === 0) return null
  return { words: standing.length === 1 ? tagOf(standing[0]) : `${tagOf(standing[0])} +${standing.length - 1}`, record: standing[0] }
}

/** The shapes of the open diagram that wear a tag, each on a layer that shows, with what the tag says. */
export function taggedShapes(doc: ArchDocument): Array<{ node: NodeItem; tag: Tag }> {
  const out: Array<{ node: NodeItem; tag: Tag }> = []
  for (const [id, records] of decisionsHere(doc).shapes) {
    const tag = tagFor(records)
    const node = doc.nodes[id]
    if (tag && isLayerVisible(doc, node.layerId)) out.push({ node, tag })
  }
  return out
}

/** A tag's size on the page at 100 per cent and nearer, in pixels: as high as the cloud's sign is there, as wide as its words. */
export function tagSize(words: string): { width: number; height: number } {
  const height = signSide(100)
  return { width: Math.round(height * (0.5 * words.length + 0.6)), height }
}

/** A plain plate has one form whatever its tag would say: the shortest tag's. */
const PLATE = tagSize(tagOf({ number: 1 }))
/** Letters under this many pixels cannot be read: the tag is a plain plate there. */
const LETTERS_FROM = 6

/** How tall the letters are in a tag this high, in pixels. */
export const tagLetters = (height: number): number => Math.round(height * 0.72)

/** The room a tag takes on the page, and whether it is a plain plate there: no letters. */
export interface TagRoom {
  width: number
  height: number
  plain: boolean
}

/**
 * The room a tag takes where one unit of the drawing takes `unit` pixels, beside a shape that takes `shape` on
 * the page (none for a zone): by the one rule of a mark's size (`roomOnPage`). A plain plate where its shape is
 * too small for a mark to tell anything (`plainThere`) and where its letters could not be read.
 */
export function tagRoom(words: string, unit: number, shape: Box | undefined): TagRoom {
  const room = roomOnPage(tagSize(words), unit, shape)
  if (!plainThere(shape) && tagLetters(room.height) >= LETTERS_FROM) return { ...room, plain: false }
  return { ...roomOnPage(PLATE, unit, shape), plain: true }
}

/** How far the tag's middle stands from the corner at one of its places, in pixels: beside it, clear of the corner's handle, as the cloud is. */
export const tagShift = (place: number, width: number): number => AWAY[place] * signShift(width)

/** The room a tag takes at each of its two places, from where the two corners are seen on the page; null for a corner behind the camera. */
export function tagSeats(corners: ReadonlyArray<{ x: number; y: number } | null>, size: { width: number; height: number }): Array<MarkSeat | null> {
  return corners.map((corner, place) => {
    if (!corner) return null
    const middle = corner.x + tagShift(place, size.width)
    const box = { x: Math.round(middle - size.width / 2), y: Math.round(corner.y - size.height / 2), width: size.width, height: size.height }
    return { form: 'corner', foot: { x: middle, y: box.y + box.height }, box }
  })
}

/**
 * The place a tag takes, or null where it is not drawn: by the one rule of a mark's place (`markStands`: the
 * place it holds while that is clear, else the first clear one), and only a place that is whole on the stage and
 * lies on nothing that is `taken`.
 */
function tagStands(seats: ReadonlyArray<MarkSeat | null>, taken: readonly Box[], frame: { width: number; height: number }, was: number | null): number | null {
  if (seats.every((seat) => seat === null)) return null
  const at = markStands(seats, taken, frame, was)
  const box = seats[at]?.box
  if (!box) return null
  const whole = box.x >= 0 && box.y >= 0 && box.x + box.width <= frame.width && box.y + box.height <= frame.height
  return whole && !taken.some((other) => liesOn(box, other)) ? at : null
}

/** Where a tag stands in a drawing: at which of its places, and with what room. */
export interface TagStands {
  place: number
  room: TagRoom
}

/** What the tags of a drawing are placed among: what is taken already, the room every shape takes on the page (a tag keeps off every shape but its own) and the stage's size. */
export interface TagsAmong {
  taken: readonly Box[]
  rooms: ReadonlyMap<ID, Box>
  frame: { width: number; height: number }
}

/**
 * Where every tag of a drawing stands, by its shape: placed in their order, each against what is taken, its
 * neighbours' shapes and the tags placed before it. A shape with no entry wears no tag in this drawing. IN 3D A
 * SHAPE IN HAND WEARS NONE: its controls stand at the south-west corner.
 */
export function tagsStand(
  tags: ReadonlyArray<{ id: ID; room: TagRoom; seats: ReadonlyArray<MarkSeat | null> }>,
  among: TagsAmong,
  was: ReadonlyMap<ID, TagStands>,
  inHandIn3D: ReadonlySet<ID>,
): Map<ID, TagStands> {
  const stand = new Map<ID, TagStands>()
  const all = [...among.taken]
  for (const { id, room, seats } of tags) {
    if (inHandIn3D.has(id)) continue
    const neighbours = [...among.rooms].flatMap(([shape, box]) => (shape === id ? [] : [box]))
    const at = tagStands(seats, [...all, ...neighbours], among.frame, was.get(id)?.place ?? null)
    if (at === null) continue
    stand.set(id, { place: at, room })
    all.push((seats[at] as MarkSeat).box)
  }
  return stand
}
