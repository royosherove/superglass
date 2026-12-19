import { useDoc } from '../../store/docStore'

/** What a drag of a layer's name does with what the window hears between its press and its end. */
export interface NameDragHears {
  /** The pointer of the press went on. */
  moved: (e: PointerEvent) => void
  /** Its button came up. */
  letGo: () => void
  /** The pointer was cancelled, the window lost the focus, or Escape was pressed while it is the drag's: back as it was. */
  putBack: () => void
  /** Whether Escape is the drag's now. While it is, nothing else hears the key: it puts no tool down and clears no selection. */
  escapes: () => boolean
  /** Another drawing came onto the stage: the drag lets go and writes nothing in it. */
  drawingWent: () => void
}

/**
 * Follows a press on a layer's name on the window, where the pointer can go anywhere, for the two drags that
 * begin there: the move across the plane (../layerMove/drag.ts) and the raise (./drag.ts). Only the pointer of
 * the press is heard. Returns the function that stops the following: the drag calls it at its end.
 */
export function followNameDrag(pointerId: number, hears: NameDragHears): () => void {
  const ofPress = (then: (e: PointerEvent) => void) => (e: PointerEvent) => {
    if (e.pointerId === pointerId) then(e)
  }
  const moved = ofPress(hears.moved)
  const up = ofPress(hears.letGo)
  const lost = ofPress(hears.putBack)
  const blurred = () => hears.putBack()
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !hears.escapes()) return
    e.preventDefault()
    e.stopPropagation()
    hears.putBack()
  }
  window.addEventListener('pointermove', moved, true)
  window.addEventListener('pointerup', up, true)
  window.addEventListener('pointercancel', lost, true)
  window.addEventListener('blur', blurred)
  window.addEventListener('keydown', key, true)
  // The store closes an open step itself where another drawing comes.
  const offDoc = useDoc.subscribe((state, prev) => {
    if (state.doc.id !== prev.doc.id) hears.drawingWent()
  })
  return () => {
    window.removeEventListener('pointermove', moved, true)
    window.removeEventListener('pointerup', up, true)
    window.removeEventListener('pointercancel', lost, true)
    window.removeEventListener('blur', blurred)
    window.removeEventListener('keydown', key, true)
    offDoc()
  }
}
