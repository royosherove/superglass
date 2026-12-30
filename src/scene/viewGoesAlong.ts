import type { LayersDown } from '../model/layersApart'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { downOnStage } from '../store/apartOnStage'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { bridge } from './bridge'
import { unitsPerPixelAt } from './interaction/pointer'

/**
 * The flat view of a drawing that lays its layers apart goes along with what a hand moves. A shape that is moved
 * above the head of its own layer makes that layer begin higher in the file, and the rule then lays the whole layer
 * further down the page by as much. Seen from where the camera stood, the shape would spring back and every other one
 * go away. So the view goes the same way at the same moment: the shape stays where it was put, its neighbours stay
 * beside it, and the other layers make room. A step back takes the view back the same way.
 */

/** The drawing as it was last left at rest, and how far down its layers were drawn. */
let rested: { doc: ArchDocument; down: LayersDown } | null = null

const stoodElsewhere = (before: NodeItem | undefined, now: NodeItem | undefined): boolean => !!now && (!before || before.position !== now.position || before.later !== now.later)

/** The shape that the hand moved: a selected one, else one that is new. */
function inHand(before: ArchDocument, now: ArchDocument): NodeItem | undefined {
  const moved = (id: ID): boolean => stoodElsewhere(before.nodes[id], now.nodes[id])
  const id = useUI.getState().selection.nodeIds.find(moved) ?? Object.keys(now.nodes).find((each) => !before.nodes[each])
  return id === undefined ? undefined : now.nodes[id]
}

/** Follows the drawing from now on. Answers how to stop. */
export function viewGoesAlong(): () => void {
  const rest = (doc: ArchDocument): void => {
    const down = downOnStage(doc)
    rested = down && { doc, down }
  }
  rest(useDoc.getState().doc)
  return useDoc.subscribe(({ doc, inGesture }) => {
    if (doc === rested?.doc || inGesture()) return
    const before = rested
    rest(doc)
    // Asked again and not remembered: an empty layer that takes its first shape was told how far down it goes since.
    const wasDown = before && downOnStage(before.doc)
    if (!before || !rested || !wasDown || wasDown === rested.down || before.doc.id !== doc.id || before.doc.openDiagramId !== doc.openDiagramId) return
    const shape = inHand(before.doc, doc)
    if (!shape) return
    const further = (rested.down.get(shape.layerId) ?? 0) - (wasDown.get(shape.layerId) ?? 0)
    const scale = further === 0 ? null : unitsPerPixelAt({ x: shape.position.x, y: 0, z: shape.position.z })
    if (scale && Number.isFinite(scale.z)) bridge.camera?.panBy(0, further / scale.z, { animate: false })
  })
}
