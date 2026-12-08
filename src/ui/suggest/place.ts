import { boxesOverlap } from '../kit/placement'
import type { Box } from '../kit/placement'

/**
 * Where the offers stand beside their shape: the first of its places that lies in the stage and on nothing
 * that is taken. Pure: boxes of the window in, a place out; ./seen.ts gathers the boxes.
 */

/** Air between the offers and what they stand beside. */
export const BESIDE = 8
/** How far under the shape's foot the top of a column may begin and still stand BESIDE the shape. */
const UNDER_FOOT = 40
/** How far over the shape's top the foot of a column may end and still stand BESIDE the shape. */
const OVER_TOP = 40
/** The step by which a column is tried further down or up. */
const STEP = 2
/** The step by which a place is tried further from the shape, and along its sides. */
const FAR_STEP = 8

export interface Size {
  width: number
  height: number
}

/** What the window shows around a shape, in pixels of the window. */
export interface Room {
  stage: Box
  /** The shape's body on the screen. */
  shape: Box
  /** The furthest its own things reach to its right (the east dot, the turn handle), to its left (the west dot, the move arrows), up (the north dot, in 3D the handle of its height) and down (its name, the line under it, the south dot). */
  reach: { right: number; left: number; top: number; bottom: number }
  /** Everything an offer may not lie on. */
  taken: readonly Box[]
}

/** How the offers are laid out: one under the other, side by side, or two abreast. */
export type Form = 'column' | 'row' | 'block'
const FORMS: readonly Form[] = ['column', 'row', 'block']

export interface Stand {
  form: Form
  left: number
  top: number
}

function within(box: Box, stage: Box): boolean {
  return box.left >= stage.left && box.top >= stage.top && box.left + box.width <= stage.left + stage.width && box.top + box.height <= stage.top + stage.height
}

/** True where `box` lies in the stage and on nothing that is taken, with `air` kept between its sides and what is taken. */
function isFree(box: Box, room: Room, air = 0): boolean {
  const withAir: Box = { ...box, left: box.left - air, width: box.width + 2 * air }
  return within(box, room.stage) && !room.taken.some((taken) => boxesOverlap(withAir, taken))
}

/** The air kept between the sides of the offers and what is taken: a column stands close, as it does beside its own shape. */
const airOf = (form: Form): number => (form === 'column' ? 0 : BESIDE)

/** True where the offers may stand at `stand`: whole in the stage and on nothing that is taken. */
export function standsFree(stand: Stand, room: Room, sizes: Record<Form, Size>): boolean {
  return isFree({ left: stand.left, top: stand.top, ...sizes[stand.form] }, room, airOf(stand.form))
}

/** A column with its left edge at `left`: at the first free place whose top lies between `from` and `to`, tried from `from` on, down or up. */
function columnAt(left: number, size: Size, room: Room, from: number, to: number): Stand | null {
  const step = to < from ? -STEP : STEP
  // On whole pixels: a dashed line of one pixel is drawn sharp there.
  for (let top = Math.round(from); step > 0 ? top <= to : top >= to; top += step) {
    if (isFree({ left, top, ...size }, room)) return { form: 'column', left, top }
  }
  return null
}

/**
 * Level with `top`, over or under the shape: centred on the shape where that is free, else as near to its
 * middle as is free, clear of what stands at its sides and never from over or under that middle.
 */
function across(form: Exclude<Form, 'column'>, size: Size, room: Room, top: number): Stand | null {
  const centred = Math.round(room.shape.left + room.shape.width / 2 - size.width / 2)
  for (let aside = 0; aside <= size.width / 2; aside += STEP) {
    for (const left of aside === 0 ? [centred] : [centred + aside, centred - aside]) {
      if (isFree({ left, top, ...size }, room, airOf(form))) return { form, left, top }
    }
  }
  return null
}

/** The places of a box of `size` that stand `away` from the shape's own things and whole in the stage: round them, a step apart. */
function ringOf({ stage, reach }: Room, size: Size, away: number): Array<{ left: number; top: number }> {
  const west = Math.round(reach.left - away - size.width)
  const east = Math.round(reach.right + away)
  const north = Math.round(reach.top - away - size.height)
  const south = Math.round(reach.bottom + away)
  const fitsAcross = (left: number): boolean => left >= stage.left && left + size.width <= stage.left + stage.width
  const fitsDown = (top: number): boolean => top >= stage.top && top + size.height <= stage.top + stage.height
  const places: Array<{ left: number; top: number }> = []
  for (const left of [west, east].filter(fitsAcross)) {
    for (let top = Math.max(north, Math.ceil(stage.top)); top <= south && fitsDown(top); top += FAR_STEP) places.push({ left, top })
  }
  for (const top of [north, south].filter(fitsDown)) {
    for (let left = Math.max(west, Math.ceil(stage.left)); left <= east && fitsAcross(left); left += FAR_STEP) places.push({ left, top })
  }
  return places
}

/**
 * The nearest free place of the stage, in any form: tried round the shape's own things, further and further
 * away, as far as the stage goes; of the places as far away, the one whose middle is nearest to the shape's.
 */
function nearest(room: Room, sizes: Record<Form, Size>): Stand | null {
  const { stage, shape, reach } = room
  const furthest = Math.max(reach.left - stage.left, stage.left + stage.width - reach.right, reach.top - stage.top, stage.top + stage.height - reach.bottom)
  const apart = (at: { left: number; top: number }, size: Size): number => Math.hypot(at.left + size.width / 2 - (shape.left + shape.width / 2), at.top + size.height / 2 - (shape.top + shape.height / 2))
  for (let away = BESIDE; away <= furthest; away += FAR_STEP) {
    let best: (Stand & { apart: number }) | null = null
    for (const form of FORMS) {
      for (const at of ringOf(room, sizes[form], away)) {
        const stand = { form, ...at, apart: apart(at, sizes[form]) }
        if ((!best || stand.apart < best.apart) && standsFree(stand, room, sizes)) best = stand
      }
    }
    if (best) return { form: best.form, left: best.left, top: best.top }
  }
  return null
}

/**
 * Where the offers stand: (1) a column at the shape's right, past its east dot and its turn handle; (2) the same
 * at its left, past its west dot and its move arrows; (3) a row under everything that stands under the shape;
 * (4) there too, two abreast: a block is narrower than a row, and stands where a shape at the right and another
 * under the shape leave room for neither a column nor a row. A SHAPE LOW ON THE STAGE HAS ROOM FOR NONE OF THE
 * FOUR, AND IS OFFERED AS MUCH (beside it where there is room, else above it, else at
 * the nearest free place): (5) a column at the right or the left further up, as far as its foot still stands
 * beside the shape; (6) a row, or two abreast, over everything that stands over the shape; (7) the nearest free
 * place of the stage, in any form: past the name of the shape that stands beside this one, as far as the stage
 * goes. Never on the shape or its own things. Null only where the stage has no free place for the offers in any
 * form: they are not drawn then, and the menu still has them.
 */
export function placeOffers(room: Room, sizes: Record<Form, Size>): Stand | null {
  const right = Math.round(room.reach.right + BESIDE)
  const left = Math.round(room.reach.left - BESIDE - sizes.column.width)
  const column = (from: number, to: number): Stand | null => columnAt(right, sizes.column, room, from, to) ?? columnAt(left, sizes.column, room, from, to)
  const under = Math.round(room.reach.bottom + BESIDE)
  const over = (form: Exclude<Form, 'column'>): Stand | null => across(form, sizes[form], room, Math.round(room.reach.top - BESIDE - sizes[form].height))
  return (
    column(room.shape.top, room.shape.top + room.shape.height + UNDER_FOOT) ??
    across('row', sizes.row, room, under) ??
    across('block', sizes.block, room, under) ??
    column(room.shape.top - STEP, room.shape.top - OVER_TOP - sizes.column.height) ??
    over('row') ??
    over('block') ??
    nearest(room, sizes)
  )
}
