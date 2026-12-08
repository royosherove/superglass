import type { Selection } from '../model/types'
import { useUI } from '../store/uiStore'

/**
 * Adding to the selection from the keyboard (`select.add`, K).
 *
 * The mouse adds a shape with Shift-click; the keys that walk from shape to shape (Tab, Alt+arrows) replace the
 * selection, so on their own they can never pick two shapes that are not next to each other. Holding fixes
 * that: what is selected is kept, and the shape the walk arrives at joins it. Pressing K again keeps that one
 * too, so any set can be put together, in any order, without touching the mouse. Connecting, aligning and
 * spacing then work on it as usual.
 *
 * Holding ends by itself the moment the selection changes in any other way (a click, Select all, a delete, a
 * different diagram on the stage), and with Esc.
 */

let held: Selection | null = null
/** True while this module itself is changing the selection, so that the change does not end the hold. */
let ours = false
let unsubscribe: (() => void) | null = null
const listeners = new Set<() => void>()

function publish(): void {
  for (const listener of listeners) listener()
}

function watch(): void {
  unsubscribe ??= useUI.subscribe((state, prev) => {
    if (held && !ours && state.selection !== prev.selection) releaseSelection()
  })
}

/** What is being kept while the selection is added to, or null when it is not. */
export function heldSelection(): Selection | null {
  return held
}

export function isHoldingSelection(): boolean {
  return held !== null
}

/** Keeps everything that is selected right now; the next shape walked to joins it. */
export function holdSelection(): void {
  const { selection } = useUI.getState()
  held = { nodeIds: [...selection.nodeIds], edgeIds: [...selection.edgeIds] }
  watch()
  publish()
}

/** Stops adding. What is selected stays selected. */
export function releaseSelection(): void {
  if (!held) return
  held = null
  publish()
}

/** Runs a change of selection that belongs to the hold (the walk arriving at a shape), without ending it. */
export function holdingSelection(change: () => void): void {
  ours = true
  try {
    change()
  } finally {
    ours = false
  }
}

/** Tells a listener when holding starts, ends or takes in another shape (for a status line). */
export function onHoldChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
