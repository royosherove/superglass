import type { ID, NodeItem } from '../../model/types'
import { historyStep, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { notePut } from './store'

/**
 * Which shapes a person put: read from the store, with no line in any of the eleven doors that make a shape.
 * Every door of a person that makes ONE shape ends with that shape selected alone; nothing else does (an agent,
 * a program and another tab select nothing; a paste of several shapes selects them all; "Wrap" loses shapes as
 * it gains one; Undo and Redo are steps of the history; a file or an example opened is another document).
 */

/** The one id that `now` has and `before` lacks where it has exactly one more shape and lost none; else null. */
function oneGained(before: Readonly<Record<ID, NodeItem>>, now: Readonly<Record<ID, NodeItem>>): ID | null {
  const ids = Object.keys(now)
  if (ids.length !== Object.keys(before).length + 1) return null
  const gained = ids.filter((id) => !Object.hasOwn(before, id))
  return gained.length === 1 ? gained[0] : null
}

/** True where the shape is the one thing selected. */
function aloneInHand(id: ID): boolean {
  const { nodeIds, edgeIds } = useUI.getState().selection
  return nodeIds.length === 1 && nodeIds[0] === id && edgeIds.length === 0
}

/**
 * Notes every shape a person puts from now on (`notePut`): the open diagram gained exactly one shape in a
 * change that was no step of Undo or Redo, and ONE TASK LATER that shape is the one shape selected (a door
 * selects after it has written the shape).
 * @returns what ends the watch
 */
export function watchShapesPut(): () => void {
  return useDoc.subscribe((state, before) => {
    const [now, was] = [state.doc, before.doc]
    if (now.nodes === was.nodes || historyStep() !== null) return
    // Another drawing, or another diagram of this one, on the stage: its shapes were there before.
    if (now.id !== was.id || (now.openDiagramId ?? null) !== (was.openDiagramId ?? null)) return
    const id = oneGained(was.nodes, now.nodes)
    if (id !== null) setTimeout(() => aloneInHand(id) && notePut(id), 0)
  })
}
