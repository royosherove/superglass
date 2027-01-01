import { exactRoutes } from '../geometry/routing'
import type { ArchDocument, ID } from '../model/types'
import { countJoins } from './arrowsJoined'
import type { CheckNote } from './check'
import { checkSteps } from './checkBound'
import type { CheckSteps } from './checkBound'
import { inDiagram, name, nameConnector } from './checkShared'
import { countCrossings } from './connectorCrossings'
import { edgeRunsIn } from './edgeRuns'
import type { EdgeRun } from './edgeRuns'
import { SIDES, STEPS_OF_THE_TRIES, turnedBy } from './joinNotes'
import type { Turn } from './joinNotes'

/**
 * The notes of a check (./check.ts) on connectors that run along the edge of a shape that they do not join
 * (./edgeRuns.ts). Each has the operation that leads the connector clear, tried on the drawing with those before it:
 * it brings no crossing, no meeting of two connectors, no other run along an edge and nothing more to fix.
 */

/** So many are said one by one: of more, the last note says how many. */
const NAMED = 5

const named = ({ edge, shape }: EdgeRun): string => `${edge.id} ${shape}`

/** What may be sent for one connector: another side for one end, then for both. */
const turnsOf = (connector: ID): Turn[] => [
  ...SIDES.map((fromSide): Turn => ({ connector, fromSide })),
  ...SIDES.map((toSide): Turn => ({ connector, toSide })),
  ...SIDES.flatMap((fromSide) => SIDES.map((toSide): Turn => ({ connector, fromSide, toSide }))),
]

/** The notes of the open diagram of `view`, as the flat view draws it. `steps` and `findingsIn` are as in `joinNotes`. */
export function edgeNotes(view: ArchDocument, diagram: ID | undefined, steps: CheckSteps, findingsIn: (tried: ArchDocument, steps: CheckSteps) => number): CheckNote[] {
  steps.take(Object.keys(view.nodes).length * Object.keys(view.edges).length)
  const runs = edgeRunsIn(view, exactRoutes(view))
  if (runs.length === 0) return []
  const tries = checkSteps(STEPS_OF_THE_TRIES)
  const found = findingsIn(view, tries)
  let now = view
  let left = new Set(runs.map(named))
  const taken: Turn[] = []

  /** The first turn that leads a connector clear: null where none does, undefined where the tries ended. */
  const cureOf = (run: EdgeRun): Turn | null | undefined => {
    const [crossings, joins] = [countCrossings(now), countJoins(now)]
    for (const turn of turnsOf(run.edge.id)) {
      const tried = turnedBy(now, turn)
      const seen = findingsIn(tried, tries)
      if (tries.spent) return undefined
      const still = new Set(edgeRunsIn(tried, exactRoutes(tried)).map(named))
      if (seen > found || still.has(named(run)) || [...still].some((one) => !left.has(one)) || countCrossings(tried) > crossings || countJoins(tried) > joins) continue
      now = tried
      left = still
      taken.push(turn)
      return turn
    }
    return null
  }
  const notes = runs.slice(0, NAMED).map((run): CheckNote => {
    // One connector may run along two shapes: the turn that led it clear of the first is said again.
    const cure = left.has(named(run)) ? cureOf(run) : taken.findLast(({ connector }) => connector === run.edge.id)
    const operation = cure && { op: 'updateConnector', ...(diagram !== undefined && { diagram }), ...cure }
    const then = operation
      ? `Send ${JSON.stringify(operation)}: it leads the connector clear.`
      : cure === null
        ? 'No other side of the connector is clear: move a shape.'
        : 'Try another "fromSide" or "toSide" for it.'
    const message = `Connector ${nameConnector(view, run.edge)} runs along the edge of ${name(view.nodes[run.shape])}, which it does not join, so it seems to come out of that shape. ${then}`
    return inDiagram({ kind: 'along-edge' as const, message, shapes: [run.shape], connectors: [run.edge.id] }, diagram)
  })
  const more = runs.slice(NAMED)
  if (more.length === 0) return notes
  const message = `${more.length} more ${more.length === 1 ? 'connector runs' : 'connectors run'} along the edge of a shape so. Send the operations above, then check again.`
  return [...notes, inDiagram({ kind: 'along-edge' as const, message, shapes: [...new Set(more.map(({ shape }) => shape))], connectors: [...new Set(more.map(({ edge }) => edge.id))] }, diagram)]
}
