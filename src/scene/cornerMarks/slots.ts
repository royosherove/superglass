import { WEAR } from './markRules'
import type { MarkSeat, MarkStands, Wear } from './markRules'

/**
 * The numbers of every mark of a stage in one flat array, a slot a shape that wears a mark. Pure bookkeeping
 * with no three.js: the one object of the marks (./markMesh.ts) hands the array to the graphics card.
 *
 * A shape takes a slot when it begins to wear a mark and gives it back when it stops. The slots in use are
 * the first of the array with no gap: the last one moves into the place of one that is given back. A number
 * is written only where it differs from what stands there, and the stretch of slots written since the
 * graphics card last took them is kept, so that nothing is sent where nothing moved.
 */

/** How many numbers a slot holds, and where each group of them begins. */
export const SLOT_FLOATS = 16
/** Where the shape stands (x, y, z) and how it is turned. */
export const STANDS_AT = 0
/** The point the mark is tucked into (x, y, z) and its cell of the picture. */
export const SEAT_AT = 4
/** Toward which side its corner lies (x, z), how wide the mark is and how wide it may grow. */
export const SIZE_AT = 8
/** How far the shape has grown, how solid it is, what the slot shows (`WEAR`), and the letters that a picture stands before (`SlotHeld.letters`). */
export const SHOWN_AT = 12

/** The slots the array has room for before it is made larger for the first time. */
const FIRST_ROOM = 64

/** The slot of one shape. Its place in the array changes as other shapes give theirs back. */
export interface MarkSlot {
  at: number
}

/** A run of slots: the first, and how many. */
export interface Stretch {
  from: number
  count: number
}

/** What a slot holds, read back. */
export interface SlotHeld {
  seat: MarkSeat
  stands: MarkStands
  cell: number
  wear: Wear
  /** The size of the letters of the title that a picture stands before, in units: a picture that stands hangs by its top where they are seen small (`hangs` of ./markRules.ts). 0: it never hangs. */
  letters: number
}

export interface MarkSlots {
  /** The array as it is now: another, larger one once more slots are taken than it had room for. */
  readonly data: Float32Array
  /** How many slots are in use. */
  readonly taken: number
  /** The slots written since `uploaded()`: none where its count is 0. One object, kept up to date. */
  readonly written: Readonly<Stretch>
  take: () => MarkSlot
  give: (slot: MarkSlot) => void
  /** Says where the mark of a slot sits, which cell of the picture it shows and what it shows there: a mark, unless said, that stands before no letters, unless said. */
  seat: (slot: MarkSlot, seat: MarkSeat, cell: number, wear?: Wear, letters?: number) => void
  /** Says how the shape of a slot stands. */
  stand: (slot: MarkSlot, stands: MarkStands) => void
  /** What the slot at a place of the array holds. */
  held: (at: number) => SlotHeld
  /** The graphics card has taken what was written. */
  uploaded: () => void
}

export function createMarkSlots(): MarkSlots {
  let data = new Float32Array(FIRST_ROOM * SLOT_FLOATS)
  const slots: MarkSlot[] = []
  const written: Stretch = { from: 0, count: 0 }

  const noteWritten = (at: number): void => {
    if (written.count === 0) {
      written.from = at
      written.count = 1
      return
    }
    const last = Math.max(written.from + written.count - 1, at)
    written.from = Math.min(written.from, at)
    written.count = last - written.from + 1
  }

  const put = (at: number, group: number, value: number): void => {
    const index = at * SLOT_FLOATS + group
    const kept = Math.fround(value)
    if (data[index] === kept) return
    data[index] = kept
    noteWritten(at)
  }

  return {
    get data() {
      return data
    },
    get taken() {
      return slots.length
    },
    written,
    take() {
      const at = slots.length
      if ((at + 1) * SLOT_FLOATS > data.length) {
        const larger = new Float32Array(data.length * 2)
        larger.set(data)
        data = larger
      }
      // A slot begins with nothing in it: its mark is not drawn until its shape has said how it stands.
      for (let group = 0; group < SLOT_FLOATS; group++) put(at, group, 0)
      const slot = { at }
      slots.push(slot)
      return slot
    },
    give(slot) {
      if (slots[slot.at] !== slot) return
      const last = slots.pop()
      if (last && last !== slot) {
        for (let group = 0; group < SLOT_FLOATS; group++) put(slot.at, group, data[last.at * SLOT_FLOATS + group])
        last.at = slot.at
        slots[slot.at] = last
      }
      slot.at = -1
    },
    seat(slot, seat, cell, wear = WEAR.mark, letters = 0) {
      if (slots[slot.at] !== slot) return
      put(slot.at, SEAT_AT, seat.x)
      put(slot.at, SEAT_AT + 1, seat.y)
      put(slot.at, SEAT_AT + 2, seat.z)
      put(slot.at, SEAT_AT + 3, cell)
      put(slot.at, SIZE_AT, seat.towardX)
      put(slot.at, SIZE_AT + 1, seat.towardZ)
      put(slot.at, SIZE_AT + 2, seat.across)
      put(slot.at, SIZE_AT + 3, seat.room)
      put(slot.at, SHOWN_AT + 2, wear)
      put(slot.at, SHOWN_AT + 3, letters)
    },
    stand(slot, stands) {
      if (slots[slot.at] !== slot) return
      put(slot.at, STANDS_AT, stands.x)
      put(slot.at, STANDS_AT + 1, stands.y)
      put(slot.at, STANDS_AT + 2, stands.z)
      put(slot.at, STANDS_AT + 3, stands.turn)
      put(slot.at, SHOWN_AT, stands.growth)
      put(slot.at, SHOWN_AT + 1, stands.solid)
    },
    held(at) {
      const from = at * SLOT_FLOATS
      return {
        seat: {
          x: data[from + SEAT_AT],
          y: data[from + SEAT_AT + 1],
          z: data[from + SEAT_AT + 2],
          towardX: data[from + SIZE_AT] < 0 ? -1 : 1,
          towardZ: data[from + SIZE_AT + 1] < 0 ? -1 : 1,
          across: data[from + SIZE_AT + 2],
          room: data[from + SIZE_AT + 3],
        },
        stands: {
          x: data[from + STANDS_AT],
          y: data[from + STANDS_AT + 1],
          z: data[from + STANDS_AT + 2],
          turn: data[from + STANDS_AT + 3],
          growth: data[from + SHOWN_AT],
          solid: data[from + SHOWN_AT + 1],
        },
        cell: data[from + SEAT_AT + 3],
        wear: data[from + SHOWN_AT + 2] === WEAR.standing ? WEAR.standing : data[from + SHOWN_AT + 2] === WEAR.lying ? WEAR.lying : WEAR.mark,
        letters: data[from + SHOWN_AT + 3],
      }
    },
    uploaded() {
      written.count = 0
    },
  }
}
