import type { ArchDocument, EdgeItem, ID, NodeItem } from '../../../model/types'
import { getDoc, useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { edgeUnderFloor, nodeUnderFloor } from './floorView'
import { solidity } from './palette'
import { hasFloor, HIDES_FROM } from './solid'

/**
 * What a sheet comes to hide is let go of (the rule "what cannot be seen cannot be picked", for the one case
 * no pointer and no key is in). A click, a marquee, a connector's end and a drop stop at a floor, and the
 * keyboard's reach leaves out what a floor hides (`reachableNodes` and `reachableEdges` of commands/context.ts:
 * Tab, the arrow keys, "Select all"). This is the selection that was there BEFORE the floor: when a sheet
 * becomes a floor (or a floor is shown again, or moves in the stack) while something it now hides is selected,
 * that is let go, so that Delete cannot remove a shape nobody can see.
 *
 * Nothing else is let go. A selection is never invisible: what is selected under a
 * floor on purpose (a layer's shapes from its row's menu, a search, an agent) keeps its marks, drawn over the
 * floor, and stays selected when the camera turns. A shape is hidden by the marquee's own rule (the middle of
 * its foot is behind a floor), a connector when the place of its label is. With no floor nothing here does
 * anything.
 */

export interface Picked {
  nodeIds: readonly ID[]
  edgeIds: readonly ID[]
}

/** The two questions, as the stage answers them; a test hands in its own. */
export interface FloorEyes {
  node: (doc: ArchDocument, node: NodeItem) => boolean
  edge: (doc: ArchDocument, edge: EdgeItem) => boolean
}

const STAGE_EYES: FloorEyes = { node: nodeUnderFloor, edge: edgeUnderFloor }

/**
 * The ids among `asked` that a floor hides from the camera right now. Empty with no floor. Pure but for the
 * eyes it is handed.
 */
export function hiddenAmong(doc: ArchDocument, asked: Picked, eyes: FloorEyes = STAGE_EYES): { nodeIds: ID[]; edgeIds: ID[] } {
  if (!hasFloor(doc)) return { nodeIds: [], edgeIds: [] }
  return {
    nodeIds: asked.nodeIds.filter((id) => {
      const node = doc.nodes[id]
      return !!node && eyes.node(doc, node)
    }),
    edgeIds: asked.edgeIds.filter((id) => {
      const edge = doc.edges[id]
      return !!edge && eyes.edge(doc, edge)
    }),
  }
}

/**
 * The sheets that are floors by the document alone, bottom → top, as one word. It changes when a sheet becomes
 * a floor, stops being one, is shown or hidden, or moves in the stack; not when a layer is renamed or locked.
 */
export function floorsKey(doc: ArchDocument): string {
  if (!hasFloor(doc)) return ''
  return doc.layers
    .map((layer, index) => (layer.visible && solidity(layer.solid) >= HIDES_FROM ? `${index}:${layer.id}` : ''))
    .filter(Boolean)
    .join(' ')
}

/** Takes these out of the selection, when there are any. */
function letGo(hidden: Picked): void {
  if (hidden.nodeIds.length === 0 && hidden.edgeIds.length === 0) return
  const ui = useUI.getState()
  const nodes = new Set(hidden.nodeIds)
  const edges = new Set(hidden.edgeIds)
  ui.select({
    nodeIds: ui.selection.nodeIds.filter((id) => !nodes.has(id)),
    edgeIds: ui.selection.edgeIds.filter((id) => !edges.has(id)),
  })
}

/**
 * Follows the document for as long as the stage is up (LayerSheets mounts it in every view; in the flat view no
 * sheet is a floor, so nothing is ever let go there). Returns what stops it.
 */
export function followFloors(eyes: FloorEyes = STAGE_EYES): () => void {
  let floors = floorsKey(getDoc())
  return useDoc.subscribe((state, prev) => {
    if (state.doc.layers === prev.doc.layers && state.doc.settings === prev.doc.settings) return
    const now = floorsKey(state.doc)
    if (now === floors) return
    floors = now
    // A floor came, or the floors changed: what they hide now is let go, whatever way it was selected.
    if (now !== '') letGo(hiddenAmong(state.doc, useUI.getState().selection, eyes))
  })
}
