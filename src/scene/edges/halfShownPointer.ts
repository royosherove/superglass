import { useStore } from '@react-three/fiber'
import { useEffect, useSyncExternalStore } from 'react'
import type { ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import type { UIState } from '../../store/uiStore'
import { showShape } from '../../ui/neighbours/shows'
import { interaction } from '../interaction'
import type { EdgeHitHandlers } from './EdgeHit'

/**
 * The pointer on a connector of which one end is shown (src/model/halfShown.ts). Such a connector is never the
 * interaction module's hovered connector (`ui.hoveredEdgeId`): the right click, the status bar and the handles
 * read that, and none of them is for a line whose other end is not on the stage. Which one the pointer is on
 * is this file's own word. Under the pointer the connector wears the pointer's colour (EdgeMesh.tsx) and the
 * stage's cursor says that a click does something; the click shows the shape at the end that is not shown,
 * through the one door for that (src/ui/neighbours/shows.ts), which says what it did. Such a connector is
 * never selected, dragged or edited.
 */

/** The half-shown connector whose target the pointer is on, whatever else the pointer is on. */
let entered: ID | null = null
const listeners = new Set<() => void>()

function setEntered(next: ID | null): void {
  if (entered === next) return
  entered = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * True while a press at the pointer would be a half-shown connector's to take: no shape has the pointer (a
 * shape that such a line crosses keeps its click), the Select tool is in hand, and nothing is being dragged
 * or panned.
 */
function pressIsFree(ui: UIState): boolean {
  return ui.hoveredNodeId === null && ui.tool === 'select' && ui.gesture === null && !ui.panHeld
}

/** The half-shown connector the pointer is on, or null: none while a press there would not be its own. */
export function pointedHalfShown(): ID | null {
  return entered !== null && pressIsFree(useUI.getState()) ? entered : null
}

/**
 * Whether this half-shown connector is the one the pointer is on (`pointedHalfShown`), kept up as the pointer
 * and the interface move. While it is, the stage's cursor says "pointer", as it does on a layer's name tab.
 */
export function useHalfShownPointed(id: ID): boolean {
  const on = useSyncExternalStore(subscribe, () => entered === id)
  const pointed = useUI((ui) => on && pressIsFree(ui))
  const store = useStore()
  useEffect(() => {
    if (!pointed) return
    const canvas = store.getState().gl.domElement
    canvas.style.cursor = 'pointer'
    return () => {
      // An empty value hands the cursor back to whatever the stage asks for.
      canvas.style.cursor = ''
    }
  }, [pointed, store])
  return pointed
}

/**
 * What the pointer does at the target of the half-shown connector `id`. Enter and leave say which one the
 * pointer is on. A press is taken only by the one it is on, as a click and nothing more
 * (`interaction.takePress`: a drag from there does nothing), and the click shows `away`, the shape at the end
 * that is not shown. Any other press goes on to what lies behind.
 */
export function halfShownHandlers(id: ID, away: ID): EdgeHitHandlers {
  return {
    enter: () => setEntered(id),
    leave: () => {
      if (entered === id) setEntered(null)
    },
    down: (e) => {
      if (pointedHalfShown() === id) interaction.takePress(e, () => void showShape(away))
    },
  }
}
