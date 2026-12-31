import { isCompassSide } from '../geometry/outline'
import { openLaidApart } from '../model/layersApart'
import { ownCopy } from '../model/ownCopy'
import type { ArchDocument, DiagramContent, EdgeItem, ID } from '../model/types'
import { arrangingCures, checkContent, checkWork, ROUTE_WORK, SIDE_STEP_WORK } from './check'
import { STEPS_OF_A_SEARCH_STEP } from './checkBound'
import { countCrossings } from './connectorCrossings'
import type { CureOperation } from './cures'
import { fixingSteps } from './fixOperation'
import type { LeftToFix } from './layout'
import { curesOfLayout } from './layoutCures'
import { ORDERS_WORK_AT_MOST } from './layoutOrders'
import type { Finished, OrdersAsked } from './layoutOrders'
import type { Count } from './layoutShapes'
import { chooseSides } from './reroute'

/**
 * Gives the connectors of the shapes that moved their sides again, in `content`: the connectors that were given
 * sides, those whose sides started again from automatic, and how many connectors the choosing did not look at.
 * `told` hears the work of choosing them, which ends at `sidesWorkAtMost` where one is handed (`chooseSides`).
 */
function giveSidesAgain(doc: ArchDocument, content: DiagramContent, movedIds: readonly ID[], told?: Count, sidesWorkAtMost?: number): { rerouted: ID[]; reset: ID[]; notLookedAt: number } {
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
  return { rerouted, reset, notLookedAt }
}

/** All that the check finds in an arrangement, and what of it there is still to fix. */
function leftIn(doc: ArchDocument, content: DiagramContent, diagramId: ID | null): { findings: ReturnType<typeof checkContent>; found: ReturnType<typeof checkContent> } {
  const found = checkContent(doc, content, diagramId)
  return { findings: found.filter(arrangingCures), found }
}

/**
 * What an arrangement leaves once the connectors of the shapes that moved have their sides again
 * (`giveSidesAgain`): what there is still to fix, and all that the check finds.
 */
export function arrangedLeaves(
  doc: ArchDocument,
  content: DiagramContent,
  diagramId: ID | null,
  movedIds: readonly ID[],
  told?: Count,
  sidesWorkAtMost?: number,
): { rerouted: ID[]; findings: ReturnType<typeof checkContent>; found: ReturnType<typeof checkContent>; reset: ID[]; notLookedAt: number } {
  const sides = giveSidesAgain(doc, content, movedIds, told, sidesWorkAtMost)
  return { ...sides, ...leftIn(doc, content, diagramId) }
}

/**
 * The count a layout is handed to choose between two arrangements of a following layer (`layoutDiagram`): how
 * much each leaves to fix in a diagram of `doc`. `diagramId` names the diagram in a finding, `told`
 * hears the work of each count as `arrangedLeaves` tells it, and each count is handed `sidesWorkAtMost` whole.
 */
export function leftToFixIn(doc: ArchDocument, diagramId: ID | null, told?: Count, sidesWorkAtMost?: number): LeftToFix {
  return (arranged, moved) => arrangedLeaves(doc, arranged, diagramId, moved, told, sidesWorkAtMost).findings.length
}

/** How often the connectors of a diagram of `doc` cross. Routes are remembered per object, and sides are set in place: so they are counted on a copy, as the flat view shows it. */
const crossingsIn = (doc: ArchDocument, content: DiagramContent): number =>
  countCrossings(openLaidApart(ownCopy({ ...doc, ...content, diagrams: undefined, openDiagramId: null, trail: [] })))

/** Turns the connectors of `content` as the operations of a cure say. The place of a label is left: no line changes with it. */
function turnConnectors(content: DiagramContent, operations: readonly CureOperation[]): void {
  for (const operation of operations) {
    if (operation.op !== 'updateConnector') continue
    const edge = content.edges[operation.connector]
    const { fromSide, toSide, fromOffset, toOffset, waypoints } = operation
    for (const [end, side, offset] of [[edge.source, fromSide, fromOffset], [edge.target, toSide, toOffset]] as const) {
      if (side) end.side = side
      if (side || offset === null) delete end.offset
    }
    if (waypoints) edge.waypoints = waypoints
  }
}

/** What a step of the check counts as in the unit of `checkWork`. */
const WORK_OF_A_STEP = SIDE_STEP_WORK / STEPS_OF_A_SEARCH_STEP

/** An arrangement of a diagram of `doc` with its connectors cured as at the end of the operation `layout`, in place. The cures go as far as those of a layout alone in its batch. */
function finishedIn(doc: ArchDocument, diagramId: ID | null, content: DiagramContent, moved: readonly ID[], arranged: ReadonlySet<ID>, told?: Count): Finished | null {
  told?.(checkWork(content))
  const { found, notLookedAt } = arrangedLeaves(doc, content, diagramId, moved, told, ORDERS_WORK_AT_MOST)
  if (notLookedAt > 0) return null
  const steps = fixingSteps()
  const drawn = diagramId === null ? { ...doc, ...content } : { ...doc, diagrams: { ...doc.diagrams, [diagramId]: { ...doc.diagrams?.[diagramId], ...content } } }
  const { operations, left } = curesOfLayout(drawn as ArchDocument, diagramId, found, arranged, steps)
  told?.(steps.taken * WORK_OF_A_STEP + Object.keys(content.edges).length * ROUTE_WORK)
  turnConnectors(content, operations)
  return { crossings: crossingsIn(doc, content), toFix: left.filter(({ finding }) => arrangingCures(finding)).length }
}

/**
 * What a layout is handed to try other orders in a diagram of `doc` (./layoutOrders.ts). `workAtMost` ends the
 * tries before the bound of one layout does, where a batch has less of it left, and `told` hears their work.
 * `cured`: whoever asks cures the connectors at the end, as the operation `layout` does.
 */
export function ordersIn(doc: ArchDocument, diagramId: ID | null, workAtMost = ORDERS_WORK_AT_MOST, told?: Count, cured = false): OrdersAsked {
  return {
    workAtMost: Math.min(workAtMost, ORDERS_WORK_AT_MOST),
    routeWork: ROUTE_WORK,
    told,
    crossings: (arranged, moved, count) => {
      const { notLookedAt } = giveSidesAgain(doc, arranged, moved, count, ORDERS_WORK_AT_MOST)
      // Some connectors have no sides chosen: what is drawn in the end would be another picture.
      if (notLookedAt > 0) return null
      count(Object.keys(arranged.edges).length * ROUTE_WORK)
      return crossingsIn(doc, arranged)
    },
    toFix: (arranged, count) => {
      count(checkWork(arranged))
      return leftIn(doc, arranged, diagramId).findings.length
    },
    ...(cured && { finished: (content, moved, arranged) => finishedIn(doc, diagramId, content, moved, arranged, told) }),
  }
}
