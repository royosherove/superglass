import { isCompassSide } from '../geometry/outline'
import type { ArchDocument, DiagramContent, EdgeItem, ID } from '../model/types'
import { arrangingCures, checkContent } from './check'
import type { LeftToFix } from './layout'
import type { Count } from './layoutShapes'
import { chooseSides } from './reroute'

/**
 * What an arrangement leaves once the connectors of the shapes that moved have their sides again: the
 * connectors that were given sides, what there is still to fix by hand, and the connectors whose sides started
 * again from automatic. The sides are set in `content`. `told` hears the work of choosing them (`chooseSides`).
 */
export function arrangedLeaves(
  doc: ArchDocument,
  content: DiagramContent,
  diagramId: ID | null,
  movedIds: readonly ID[],
  told?: Count,
): { rerouted: ID[]; findings: ReturnType<typeof checkContent>; reset: ID[] } {
  // The sides of a connector describe the arrangement it was drawn in, as its bend points do: where a shape
  // moved they start again from automatic, and the ones whose automatic route crosses a shape or shares a
  // line with an unrelated connector are given the sides that keep them clear.
  const moved = new Set(movedIds)
  const sidedEnds = new Map<ID, EdgeItem['source'][]>()
  for (const edge of Object.values(content.edges)) {
    if (!moved.has(edge.source.nodeId) && !moved.has(edge.target.nodeId)) continue
    const sided = [edge.source, edge.target].filter((end) => isCompassSide(end.side))
    if (sided.length > 0) sidedEnds.set(edge.id, sided)
    // A place along a side goes with the side, as in updateConnector.
    for (const end of sided) delete end.offset
    if (edge.source.side !== 'up' && edge.source.side !== 'down') edge.source.side = 'auto'
    if (edge.target.side !== 'up' && edge.target.side !== 'down') edge.target.side = 'auto'
  }
  const rerouted = chooseSides(doc, content, moved, told)
  // Nothing in a file says who set a side: every connector of which a side stood and is automatic now is named.
  const reset = [...sidedEnds].filter(([, ends]) => ends.some((end) => end.side === 'auto')).map(([id]) => id)
  // What the picture cannot be trusted to show, in words: the layout places shapes, it does not route around them.
  return { rerouted, findings: checkContent(doc, content, diagramId).filter(arrangingCures), reset }
}

/**
 * The count a layout is handed to choose between two arrangements of a following layer (`layoutDiagram`): how
 * much each leaves to fix by hand in a diagram of `doc`. `diagramId` names the diagram in a finding, and `told`
 * hears the work of each count as `arrangedLeaves` tells it.
 */
export function leftToFixIn(doc: ArchDocument, diagramId: ID | null, told?: Count): LeftToFix {
  return (arranged, moved) => arrangedLeaves(doc, arranged, diagramId, moved, told).findings.length
}
