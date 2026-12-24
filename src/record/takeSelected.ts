import type { ID, Selection } from '../model/types'
import { countAt, TAKE_POINTER_MOST } from './take'
import type { Take } from './take'

/**
 * The selection of a take: which shapes and connectors were selected at each moment (the track `selection` of
 * ./take.ts, which the recorder notes). Pure. A written take holds it too (./takeWritten.ts).
 */

/** At the most this many entries of the selection are in one take: as many as the track of the pointer may hold. */
export const TAKE_SELECTED_MOST = TAKE_POINTER_MOST

/**
 * At the most this many ids are in all entries of one take together. Every shape of a drawing of 2,000 shapes
 * can be selected a hundred times over; written out at some ten letters an id, a track at this bound is about a
 * twentieth of what a written take may weigh.
 */
export const TAKE_SELECTED_IDS_MOST = 200_000

/** Nothing is selected: what stood before the first entry, and the entry that ends a track that met a bound. */
export const NOTHING_SELECTED: Selection = { nodeIds: [], edgeIds: [] }

/** How many ids an entry holds. */
export function idsIn(selection: Selection): number {
  return selection.nodeIds.length + selection.edgeIds.length
}

const sameIds = (a: readonly ID[], b: readonly ID[]): boolean => a === b || (a.length === b.length && a.every((id, at) => id === b[at]))

/** Whether two selections hold the same shapes and connectors in the same order: by the object first, then by its ids. */
export function sameSelected(a: Selection, b: Selection): boolean {
  return a === b || (sameIds(a.nodeIds, b.nodeIds) && sameIds(a.edgeIds, b.edgeIds))
}

/**
 * What was selected `ms` after the press: before the first entry nothing, between two entries the earlier one,
 * after the last one the last. The object is the one that the take holds: the same answer is the same object.
 * `looked` is told of every entry that is read.
 */
export function selectedAt(take: Take, ms: number, looked?: () => void): Selection {
  const track = take.selection
  if (!track) return NOTHING_SELECTED
  const count = countAt(track, ms, looked)
  return count === 0 ? NOTHING_SELECTED : track[count - 1].is
}

/** What was found of a take: a window asks at each of its drawings, and a track holds thousands of entries. */
const found = new WeakMap<Take, boolean>()

/**
 * True where a film of this take can show something selected: some entry of its selection holds a shape or a
 * connector. Read from the take once; asked again, the answer is the one that was found.
 */
export function takeShowsSelected(take: Take): boolean {
  let shows = found.get(take)
  if (shows === undefined) {
    shows = take.selection?.some((entry) => idsIn(entry.is) > 0) ?? false
    found.set(take, shows)
  }
  return shows
}
