import type { ID } from '../../model/types'
import { selectionDrawn } from '../../store/canvasToolsHidden'
import { useShapeFaint, useShapeInert, useStartsStandOut } from '../../store/selectors'
import { useUI } from '../../store/uiStore'

/**
 * The editor state of one shape, read so that a shape re-renders only when its own state changes:
 * every value is a boolean about this shape, not the list it was derived from.
 */

export interface NodeFlags {
  hovered: boolean
  selected: boolean
  /** A view starts at it: it wears the outline of a selected shape in the colour of the start (../reach/startMark). In a capture too: it is what the view shows. */
  start: boolean
  /** Its layer is out of focus, or it does not stand out while other shapes do: it is drawn faint. */
  faint: boolean
  /** It is faint, or its layer is ghosted by the dive: the shape ignores the pointer and casts no shadow. */
  inert: boolean
  /** Its label is being edited inline (the editor is drawn over it, so the label itself is hidden). */
  editing: boolean
}

/** A shape nobody is pointing at, selecting or editing: what a shape that has just been removed is drawn as. */
export const IDLE_FLAGS: Omit<NodeFlags, 'faint'> = { hovered: false, selected: false, start: false, inert: true, editing: false }

/** Membership test for the selection that does not scan the whole list for every shape. */
const selectedSets = new WeakMap<readonly ID[], Set<ID>>()

function isSelected(ids: readonly ID[], id: ID): boolean {
  if (ids.length < 8) return ids.includes(id)
  let set = selectedSets.get(ids)
  if (!set) {
    set = new Set(ids)
    selectedSets.set(ids, set)
  }
  return set.has(id)
}

/**
 * Hover and selection belong to the editor, so during a capture (`exporting`) no shape is either; but for the
 * film of a recording that asked to show the tools of the canvas, in which a shape is selected where the film
 * laid it (`selectionDrawn`). That is decided inside the selectors: a capture starting or ending re-renders the
 * shapes that were hovered or selected, not every shape of the diagram.
 */
export function useNodeFlags(id: ID, layerId: ID): NodeFlags {
  const hovered = useUI((s) => !s.exporting && s.hoveredNodeId === id)
  const selected = useUI((s) => isSelected(selectionDrawn(s).nodeIds, id))
  const start = useStartsStandOut(id)
  const faint = useShapeFaint(id, layerId)
  const inert = useShapeInert(id, layerId)
  const editing = useUI((s) => s.editing?.type === 'node' && s.editing.id === id)
  return { hovered, selected, start, faint, inert, editing }
}
