import { boxesOverlap } from '../kit/placement'
import type { Box } from '../kit/placement'

/**
 * Where the sign that says the layer in hand stands (./LayerSign.tsx): pure arithmetic on boxes of the window.
 *
 * Its home is the top middle of the free part of the stage. The sign stands for a few seconds and takes no
 * pointer, so it is the one that gives way: it steps straight down, to
 * stand under whatever stands on its place, and stays in the middle, where a room looks for it.
 *   - It always keeps off what a person reads or is about to press: a message of the app (with the interface
 *     hidden the messages stand at the top middle too) and a bar of the stage (the toolbar of the selection).
 *   - Where it can, it keeps off the selection as well: the shape that was just clicked or walked to is the
 *     one being looked at, and under the toolbar is where that shape stands.
 * It never leaves the free part of the stage by its foot: a selection too large to step under is stood on, and
 * where even the messages and the bars leave no room the sign stays at home.
 */

/** What the sign has to stand in, in pixels of the window. */
export interface SignRoom {
  /** The sign's box at its home. */
  home: Box
  /** How far it keeps under what it steps under: as far as its home keeps under the top of the free part. */
  gap: number
  /** The line its lower edge never comes under: the foot of the free part of the stage. */
  lowest: number
}

const footOf = (box: Box): number => box.top + box.height

/** The top of the first place at `at` or straight under it where a box of that size is clear of all of `taken`. */
function clearTop(at: Box, taken: readonly Box[], gap: number): number {
  const inTheWay = taken.filter((box) => boxesOverlap(at, box))
  if (inTheWay.length === 0) return at.top
  // Under the lowest of them. What it has stepped under is never met again: it only goes down.
  const top = Math.max(...inTheWay.map(footOf)) + gap
  return clearTop({ ...at, top }, taken.filter((box) => !inTheWay.includes(box)), gap)
}

/**
 * The top of the place the sign takes: clear of all it keeps off (`always`) and of what it keeps off where it
 * can (`whereItCan`); else clear of the first alone; else its home.
 */
export function signTop({ home, gap, lowest }: SignRoom, always: readonly Box[], whereItCan: readonly Box[]): number {
  const hasRoom = (top: number): boolean => top + home.height <= lowest
  const clearOfAll = clearTop(home, [...always, ...whereItCan], gap)
  if (hasRoom(clearOfAll)) return clearOfAll
  const clearOfMost = clearTop(home, always, gap)
  return hasRoom(clearOfMost) ? clearOfMost : home.top
}
