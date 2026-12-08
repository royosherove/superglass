import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/**
 * What was dimmed ("Dim the others") in each diagram when it left the stage. A diagram comes back as it left:
 * inside one drawing the window itself puts the dimming back (src/store/sync.ts, which keeps that memory to
 * itself and drops it at another drawing), and the arrows put it back wherever they bring a diagram onto the
 * stage. So a place on a layer that was dimmed when its diagram left cannot be highlighted on arrival, and is
 * passed over; and a dimming of the drawing that is left never follows the arrows into another one.
 */

/** The layers in focus in a diagram when it left the stage, by its drawing's id and its own. */
const inFocusWhenLeft = new Map<string, readonly ID[]>()

const keyOf = (drawing: ID, diagram: ID | null): string => `${drawing} ${diagram ?? ''}`

function onStage(): string {
  const { doc } = useDoc.getState()
  return keyOf(doc.id, doc.openDiagramId ?? null)
}

let followed = onStage()

/** Where another diagram has come onto the stage, notes the layers that were in focus in the one that left. */
function follow(inFocusBefore: readonly ID[]): void {
  const now = onStage()
  if (now === followed) return
  inFocusWhenLeft.set(followed, inFocusBefore)
  followed = now
}

/** Whether a layer of a diagram that is not on the stage was dimmed when it left: `diagram` is null for a drawing's top diagram. */
export function wasDimmed(drawing: ID, diagram: ID | null, layerId: ID): boolean {
  const inFocus = inFocusWhenLeft.get(keyOf(drawing, diagram)) ?? []
  return inFocus.length > 0 && !inFocus.includes(layerId)
}

/** Puts the layers of the diagram on the stage in focus as they were when it left; nothing where it never left. */
export function dimAsItLeft(): void {
  const left = inFocusWhenLeft.get(onStage())
  if (!left) return
  const { layers } = useDoc.getState().doc
  const inFocus = left.filter((id) => layers.some((layer) => layer.id === id))
  const now = useUI.getState().focusLayerIds
  if (inFocus.length !== now.length || inFocus.some((id) => !now.includes(id))) useUI.getState().setFocusLayers(inFocus)
}

// The window changes what is in focus in the very turn in which a diagram comes onto the stage: whichever of the
// two stores speaks first, the layers that were in focus before that turn are the ones of the diagram that left.
useUI.subscribe((state, prev) => {
  if (state.focusLayerIds !== prev.focusLayerIds) follow(prev.focusLayerIds)
})
useDoc.subscribe(() => follow(useUI.getState().focusLayerIds))
