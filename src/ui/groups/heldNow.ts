import { useShallow } from 'zustand/react/shallow'
import type { Selection } from '../../model/types'
import { nodeReacts } from '../../scene/interaction/reach'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { groupHeld } from './held'
import type { GroupHeld } from './held'

/**
 * What of a group a selection that is handed in holds on the drawing as it stands: that of the person, or what a
 * film of a recording laid. A shape can be selected where a press on the stage would reach it.
 */
export function groupHeldOf(selection: Selection): GroupHeld {
  const { doc } = useDoc.getState()
  return groupHeld(doc, selection, (id) => nodeReacts(doc, doc.nodes[id]))
}

/** What of a group the selection of the person holds now. */
export function groupHeldNow(): GroupHeld {
  return groupHeldOf(useUI.getState().selection)
}

/** The same answer for a component: asked again when the drawing changes, and when what is selected or shown does. */
export function useGroupHeld(): GroupHeld {
  useDoc(useShallow(groupHeldNow))
  return useUI(useShallow(groupHeldNow))
}
