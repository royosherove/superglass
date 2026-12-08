import { placeKey } from '../../stageRoom'
import type { Declared, Placed, RoomAnswer, RoomInput, RoomPlaces, RoomSize } from '../../stageRoom'
import { sameData } from './sameData'

/**
 * THE FOLD: A SECOND ASK OF THE ONE FUNCTION. A thing that has a folded size (the tools
 * of a selection as one button) is asked for at its own sizes, as ever. ONLY WHERE THAT ANSWER HIDES IT is the
 * function asked once more, with the folded size as the thing's one size. Nothing here keeps one thing off
 * another: both answers are the function's, and where the full sizes have a place the first is returned as it
 * came.
 */

/** The folded size of each thing that has one, by the key of its place (`placeKey`). */
export type Folds = ReadonlyMap<string, RoomSize>

/** How long the room must have been told nothing new before a folded thing may stand whole again. */
export const FOLD_HOLDS_MS = 300

/** The size a folded thing stands in: one past its own sizes, where its folded form is among its forms. */
export const foldedSize = (thing: Declared): number => thing.sizes.length

/** True where the thing stands, folded. */
export function standsFolded(thing: Declared, place: Placed | null | undefined): boolean {
  return !!place && !place.hidden && place.size === foldedSize(thing)
}

export interface Folding {
  answer: RoomAnswer
  /** A thing was kept folded where it had a place whole (`moving`): its form is chosen anew once the room rests. */
  held: boolean
}

interface ToFold {
  thing: Declared
  key: string
  size: RoomSize
}

/** The last answer as the second ask reads it: a folded thing stood in its one size. A whole thing's last place is of another size, and is not kept. */
function asFolded(before: RoomPlaces | null, fold: readonly ToFold[]): RoomPlaces | null {
  if (!before) return null
  const own = new Map(before)
  for (const { thing, key } of fold) {
    const was = before.get(key)
    if (was && standsFolded(thing, was)) own.set(key, { ...was, size: 0 })
  }
  return own
}

/**
 * Every declared thing's place, the things of `folds` folded where they have no place whole.
 *
 * NO FLICKER: whole to folded at once, in the answer that would hide the thing; FOLDED TO WHOLE ONLY AT REST.
 * While the room is told anew (`moving`: the view moves, a panel slides) a thing that stood folded for this
 * selection stays folded, and `held` says that its form waits for a room at rest.
 */
export function placeFolding(ask: (input: RoomInput) => RoomAnswer, input: RoomInput, folds: Folds, moving: boolean): Folding {
  const whole = ask(input)
  const ids = input.selection?.ids ?? []
  const fold: ToFold[] = []
  const kept: ToFold[] = []
  for (const thing of input.things) {
    const key = placeKey(thing)
    const size = folds.get(key)
    if (!size) continue
    const was = input.before?.get(key)
    const keeps = moving && standsFolded(thing, was) && sameData(was?.stood?.ids, ids)
    if (keeps) kept.push({ thing, key, size })
    if (keeps || whole.places.get(key)?.hidden) fold.push({ thing, key, size })
  }
  if (fold.length === 0) return { answer: whole, held: false }

  const folding = new Map(fold.map((one) => [one.thing, one.size]))
  const things = input.things.map((thing): Declared => {
    const size = folding.get(thing)
    return size ? { ...thing, sizes: [size] } : thing
  })
  const again = ask({ ...input, things, before: asFolded(input.before, fold) })
  // A thing kept folded that has no place folded stands whole: the first answer, whole.
  if (kept.some(({ key }) => again.places.get(key)?.hidden !== false)) return { answer: whole, held: false }

  const places = new Map(again.places)
  for (const { thing, key } of fold) {
    const folded = again.places.get(key)
    const hidden = whole.places.get(key)
    if (folded && !folded.hidden) places.set(key, { ...folded, size: foldedSize(thing) })
    else if (hidden) places.set(key, hidden)
  }
  return { answer: { places, fit: whole.fit }, held: kept.some(({ key }) => whole.places.get(key)?.hidden === false) }
}
