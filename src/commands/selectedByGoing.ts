import type { Selection } from '../model/types'

/**
 * Whether what is selected was selected by a going: the finder, "Go back" and "Go forward", the keys that walk
 * from item to item, and every other road that selects through `selectWhereTheyStand` (./context.ts); a thing
 * to fix gone to in Build, a pressed name in a table of Observe, a diagram closed back to its shape, a Show of
 * Observe, a shape that Simulate or Bottleneck goes to and the connector of a step that Story shows in Design,
 * which select in their own way. A click, a box drawn round shapes, Select all, a paste, an undo and what a fix
 * made are none.
 *
 * A going leaves its selection here. The store lays a new selection at every change, so the selection in hand
 * is that of a going exactly while it is the very one left here: nothing listens, counts or is kept.
 */

let left: Selection | null = null

/** Said by a going right after it selected, with the selection that it left. */
export function goingSelected(selection: Selection): void {
  left = selection
}

/** Whether `selection`, what is selected now, holds an item and was laid by a going. */
export function selectedByGoing(selection: Selection): boolean {
  return selection === left && selection.nodeIds.length + selection.edgeIds.length > 0
}
