import { onCommandRan } from '../../commands/registry'
import type { ID } from '../../model/types'
import { useUI } from '../../store/uiStore'

/**
 * The shape or the connector the pointer is on, for a command that is run from the list of commands. The list
 * opens over the stage and takes the pointer, and the scene then says the pointer is on nothing: so what the
 * pointer was on as the list opened is kept until the command the list runs has run. While presenting nothing
 * can be selected, and this is how a presenter says which item: rest on it, open the list.
 */
export interface PointedAt {
  node: ID | null
  connector: ID | null
}

const NOTHING: PointedAt = { node: null, connector: null }
let underTheList = NOTHING

useUI.subscribe((ui, was) => {
  if (ui.dialog === 'palette' && was.dialog !== 'palette') underTheList = { node: ui.hoveredNodeId, connector: ui.hoveredEdgeId }
})
onCommandRan(() => {
  // The command that opens the list has run too, with the list open: what is under it is kept for the next.
  if (useUI.getState().dialog !== 'palette') underTheList = NOTHING
})

/** What the pointer is on; with the pointer on nothing, what it was on as the list of commands opened. */
export function pointedAt(): PointedAt {
  const { hoveredNodeId, hoveredEdgeId } = useUI.getState()
  return hoveredNodeId !== null || hoveredEdgeId !== null ? { node: hoveredNodeId, connector: hoveredEdgeId } : underTheList
}
