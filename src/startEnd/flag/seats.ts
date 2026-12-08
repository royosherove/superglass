/**
 * Where a start or an end flag can stand: its places in the order it tries them, each with the room the flag
 * takes there. Pure: which of them it takes is the one rule of a mark's place (`markStands` of
 * `src/scene/breakpoints/breakRules.ts`), asked by the scene (`src/scene/startEnd/StartEndFlags.tsx`).
 *
 * The flag's FOOT is the foot of its pole, the lower left corner of its box: the cloth flies to the right, from
 * the north-west corner over its own shape's top and not towards the neighbour. THE NORTH-EAST CORNER IS NO
 * PLACE OF A FLAG: Build's warning mark, the chip of a diagram inside and held work stand there. A breakpoint's
 * mark asks the north-west corner first too; it is placed before the flags, and the flag moves on.
 */

interface Point {
  x: number
  y: number
}

/** A room on the page, in pixels of the stage, y down. */
export interface Room {
  x: number
  y: number
  width: number
  height: number
}

/**
 * A place a flag can take. `form` is the word the one rule of a mark's place asks of every place it is handed
 * (`MarkSeat` of src/scene/breakpoints/breakRules.ts: at a corner of the shape, on the line of its name, over
 * its name): with it a flag's places go to that rule as they are.
 */
export interface FlagSeat {
  form: 'corner' | 'head' | 'over'
  foot: Point
  box: Room
}

/** How far a flag at a name stands from the name's box: the gap a letter has. */
const NAME_GAP = 2

/** The place a flag takes first: on the north-west corner of its shape. */
export const FIRST_SEAT = 0
/** The places of `flagSeats` that are at the shape's readable name, and move with that name: its head, its tail, over it. */
export const NAME_SEATS: ReadonlySet<number> = new Set([1, 2, 5])

const standing = (form: FlagSeat['form'], foot: Point, size: { width: number; height: number }): FlagSeat => ({
  form,
  foot,
  box: { x: foot.x, y: foot.y - size.height, width: size.width, height: size.height },
})

/**
 * Every place a flag of a size can take, in the order it tries them: on the north-west corner of what is drawn
 * of its shape (as that corner is seen; null behind the camera); at the head of its shape's readable name,
 * straight before the first letter, its foot on the name's lower edge ("the flag, then Schedule"); at the name's
 * tail; on the south-east and the south-west corner; over the name. Null where no name is shown.
 */
export function flagSeats(corners: { northWest: Point | null; southEast: Point | null; southWest: Point | null }, name: Room | null, size: { width: number; height: number }): (FlagSeat | null)[] {
  const corner = (at: Point | null): FlagSeat | null => (at ? standing('corner', at, size) : null)
  const below = name ? name.y + name.height : 0
  return [
    corner(corners.northWest),
    name ? standing('head', { x: name.x - NAME_GAP - size.width, y: below }, size) : null,
    name ? standing('head', { x: name.x + name.width + NAME_GAP, y: below }, size) : null,
    corner(corners.southEast),
    corner(corners.southWest),
    name ? standing('over', { x: name.x + (name.width - size.width) / 2, y: name.y - NAME_GAP }, size) : null,
  ]
}
