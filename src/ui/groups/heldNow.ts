import { useShallow } from 'zustand/react/shallow'
import { nodeReacts } from '../../scene/interaction/reach'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { groupHeld } from './held'
import type { GroupHeld } from './held'

/** What of a group the selection holds now. A shape can be selected where a press on the stage would reach it. */
export function groupHeldNow(): GroupHeld {
  const { doc } = useDoc.getState()
  return groupHeld(doc, useUI.getState().selection, (id) => nodeReacts(doc, doc.nodes[id]))
}

/** The same answer for a component: asked again when the drawing changes, and when what is selected or shown does. */
export function useGroupHeld(): GroupHeld {
  useDoc(useShallow(groupHeldNow))
  return useUI(useShallow(groupHeldNow))
}
