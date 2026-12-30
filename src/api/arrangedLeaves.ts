import { isCompassSide } from '../geometry/outline'
import type { ArchDocument, DiagramContent, EdgeItem, ID } from '../model/types'
import { arrangingCures, checkContent } from './check'
import type { LeftToFix } from './layout'
import type { Count } from './layoutShapes'
import { chooseSides } from './reroute'

/**
 * What an arrangement leaves once the connectors of the shapes that moved have their sides again: the
 * connectors that were given sides, what there is still to fix, all that the check finds, the connectors whose sides started
 * again from automatic, and how many connectors the choosing did not look at. The sides are set in `content`.
 * `told` hears the work of choosing them, which ends at `sidesWorkAtMost` where one is handed (`chooseSides`).
 */
export function arrangedLeaves(
  doc: ArchDocument,
  content: DiagramContent,
  diagramId: ID | null,
  movedIds: readonly ID[],
  told?: Count,
  sidesWorkAtMost?: number,
): { rerouted: ID[]; findings: ReturnType<typeof checkContent>; found: ReturnType<typeof checkContent>; reset: ID[]; notLookedAt: number } {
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
  let notLookedAt = 0
  const rerouted = chooseSides(doc, content, moved, told, sidesWorkAtMost, (connectors) => (notLookedAt = connectors))
  // Nothing in a file says who set a side: every connector of which a side stood and is automatic now is named.
  const reset = [...sidedEnds].filter(([, ends]) => ends.some((end) => end.side === 'auto')).map(([id]) => id)
  // What the picture cannot be trusted to show, in words: the layout places shapes, it does not route around them.
  const found = checkContent(doc, content, diagramId)
  return { rerouted, findings: found.filter(arrangingCures), found, reset, notLookedAt }
}

/**
 * The count a layout is handed to choose between two arrangements of a following layer (`layoutDiagram`): how
 * much each leaves to fix in a diagram of `doc`. `diagramId` names the diagram in a finding, `told`
 * hears the work of each count as `arrangedLeaves` tells it, and each count is handed `sidesWorkAtMost` whole.
 */
export function leftToFixIn(doc: ArchDocument, diagramId: ID | null, told?: Count, sidesWorkAtMost?: number): LeftToFix {
  return (arranged, moved) => arrangedLeaves(doc, arranged, diagramId, moved, told, sidesWorkAtMost).findings.length
}
