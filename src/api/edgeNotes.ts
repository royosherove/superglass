import { searchSteps } from '../geometry/path'
import { exactRoutes } from '../geometry/routing'
import { footprintBounds } from '../model/geometry'
import type { ArchDocument, ID } from '../model/types'
import { joinsIn } from './arrowsJoined'
import { legsOf } from './check'
import type { CheckNote, Finding } from './check'
import { checkSteps, routeSteps, STEPS_OF_A_LEG_AT_A_SHAPE, STEPS_OF_A_SEARCH_STEP, STEPS_OF_TWO_CONNECTORS, STEPS_OF_TWO_LEGS } from './checkBound'
import type { CheckSteps } from './checkBound'
import { inDiagram, name, nameConnector } from './checkShared'
import { measureDrawing, TIDY_WEIGHTS } from './connectorTidy'
import { edgeRunsIn, runsAlongEdge } from './edgeRuns'
import type { EdgeRun } from './edgeRuns'
import { laidBy, waysOf } from './edgeWays'
import type { Way } from './edgeWays'
import { findingsApart } from './findingsApart'
import { STEPS_OF_THE_TRIES } from './joinNotes'

/**
 * The notes of a check (./check.ts) on connectors that run along the edge of a shape that they do not join
 * (./edgeRuns.ts). Each has the operation that leads the connector clear (./edgeWays.ts), tried on the drawing with
 * those before it: the check then finds nothing that it did not find before, no two connectors meet that did not, none
 * runs along another edge, no more of them cross and no arrowhead loses its room. Sent alone it brings nothing to find either.
 */

/** So many are said one by one: of more, the last note says how many. */
const NAMED = 5

/** The most steps of all the tries of one diagram: some tenths of a second. A connector has about fifty ways. */
const STEPS_AT_MOST = 5 * STEPS_OF_THE_TRIES

const named = ({ edge, shape }: EdgeRun): string => `${edge.id} ${shape}`

/** What is quick to count: how much of what the check finds comes of connectors through shapes, on one line and with their labels on shapes, how many of them cross, and how many arrowheads have no room. */
function quickCount(view: ArchDocument): Pick<Stands, 'faults' | 'crossings' | 'cramped'> {
  const { through, shared, label, crossings, cramped } = measureDrawing(view, { ...TIDY_WEIGHTS, round: 0 })
  return { faults: through + shared + label, crossings, cramped }
}

/** How many legs a connector is reckoned to have. */
const LEGS_OF_A_CONNECTOR = 5

/** What one try counts as before the check looks at it: a route, the edges, the crossings and the meetings. */
function stepsOfATry({ nodes, edges }: ArchDocument): number {
  const [shapes, connectors] = [Object.keys(nodes).length, Object.keys(edges).length]
  return routeSteps(shapes, connectors) + STEPS_OF_A_LEG_AT_A_SHAPE * LEGS_OF_A_CONNECTOR * shapes * connectors + connectors ** 2 * (STEPS_OF_TWO_CONNECTORS + LEGS_OF_A_CONNECTOR ** 2 * STEPS_OF_TWO_LEGS)
}

/** What of a drawing a way may not add to. */
interface Stands {
  runs: ReadonlySet<string>
  joins: ReadonlySet<string>
  faults: number
  crossings: number
  cramped: number
  findings: readonly Finding[]
}
const runsOf = (view: ArchDocument): Set<string> => new Set(edgeRunsIn(view, exactRoutes(view)).map(named))
const joinsOf = (view: ArchDocument): Set<string> => new Set(joinsIn(view, exactRoutes(view)).map(({ arrives, other, shape }) => `${arrives.id} ${other.id} ${shape}`))
const within = (now: ReadonlySet<string>, was: ReadonlySet<string>): boolean => [...now].every((one) => was.has(one))

/** What was tried for a connector that no way leads clear, beside its sides. */
interface Tried {
  bends: boolean
  moves: boolean
  /** The tries ended before every way was tried. */
  ended: boolean
}

const SENT_ABOVE = 'The operations above lead it clear.'

function waySaid(way: Way, diagram: ID | undefined): string {
  const operation = { op: 'shape' in way ? 'updateShape' : 'updateConnector', ...(diagram !== undefined && { diagram }), ...way }
  return `Send ${JSON.stringify(operation)}: it ${'shape' in way ? 'moves the shape off the line' : 'leads the connector clear'}.`
}

function noneSaid({ bends, moves, ended }: Tried, shape: string): string {
  const room = `move ${shape} or a shape beside it with updateShape "position", then check again.`
  if (ended) return `Nothing tried so far leads it clear, and the drawing is too large to try every way: ${room}`
  const ways = ['No other side', ...(bends ? ['no bend points'] : []), ...(moves ? ['no short move of the shape'] : [])]
  const all = ways.length > 1 ? `${ways.slice(0, -1).join(', ')} and ${ways[ways.length - 1]} lead` : `${ways[0]} leads`
  return `${all} it clear without a new fault. Leave it, or make room: ${room}`
}

/**
 * The notes of the open diagram of `view`, as the flat view draws it. `steps` are as in `joinNotes`, `findings` what
 * the check found in it, and `findingsIn` looks at a drawing in the same way.
 */
export function edgeNotes(view: ArchDocument, diagram: ID | undefined, steps: CheckSteps, findings: readonly Finding[], findingsIn: (tried: ArchDocument, steps: CheckSteps) => Finding[]): CheckNote[] {
  steps.take(Object.keys(view.nodes).length * Object.keys(view.edges).length)
  const runs = edgeRunsIn(view, exactRoutes(view))
  if (runs.length === 0) return []
  const tries = checkSteps(STEPS_AT_MOST)
  let now = view
  let stands: Stands = { runs: new Set(runs.map(named)), joins: joinsOf(view), ...quickCount(view), findings }
  const taken: Way[] = []

  /** What stands in the drawing that a way leaves, or null where it adds something: what costs least is asked first. */
  const standsAfter = (run: EdgeRun, tried: ArchDocument): Stands | null => {
    const searched = searchSteps()
    if (!tries.count(stepsOfATry(tried))) return null
    const own = exactRoutes(tried).get(run.edge.id)
    if (own && runsAlongEdge(legsOf(own.points), footprintBounds(tried.nodes[run.shape]))) return null
    const left = runsOf(tried)
    tries.count(STEPS_OF_A_SEARCH_STEP * (searchSteps() - searched))
    if (!within(left, stands.runs)) return null
    const quick = quickCount(tried)
    if (quick.faults > stands.faults || quick.crossings > stands.crossings || quick.cramped > stands.cramped) return null
    const joins = joinsOf(tried)
    if (!within(joins, stands.joins)) return null
    const found = findingsIn(tried, tries)
    return tries.spent || findingsApart(stands.findings, found).more ? null : { runs: left, joins, ...quick, findings: found }
  }
  /** Whether a way brings something to find in the drawing as it was given, with none of the others sent: whoever sends it alone gets no less. */
  const addsAlone = (way: Way): boolean => taken.length > 0 && findingsApart(findings, findingsIn(laidBy(view, way), tries)).more
  /** The first way that leads a connector clear, or what was tried without one. */
  const cureOf = (run: EdgeRun): Way | Tried => {
    const tried: Tried = { bends: false, moves: false, ended: false }
    for (const way of waysOf(now, run)) {
      const next = laidBy(now, way)
      const after = standsAfter(run, next)
      const good = after !== null && !addsAlone(way)
      if (tries.spent) return { ...tried, ended: true }
      if (good) {
        now = next
        stands = after
        taken.push(way)
        return way
      }
      if ('shape' in way) tried.moves = true
      else if (way.waypoints) tried.bends = true
    }
    return tried
  }
  const notes = runs.slice(0, NAMED).map((run): CheckNote => {
    // One connector may run along two shapes, and two along one shape: the way that led this one clear with another is said again.
    const cure = stands.runs.has(named(run)) ? cureOf(run) : taken.findLast((way) => ('shape' in way ? way.shape === run.shape : way.connector === run.edge.id))
    const shape = name(view.nodes[run.shape])
    const then = !cure ? SENT_ABOVE : 'ended' in cure ? noneSaid(cure, shape) : waySaid(cure, diagram)
    const message = `Connector ${nameConnector(view, run.edge)} runs along the edge of ${shape}, which it does not join, so it seems to come out of that shape. ${then}`
    return inDiagram({ kind: 'along-edge' as const, message, shapes: [run.shape], connectors: [run.edge.id] }, diagram)
  })
  const more = runs.slice(NAMED)
  if (more.length === 0) return notes
  const next = taken.length > 0 ? 'Send the operations above' : 'See to those above'
  const message = `${more.length} more ${more.length === 1 ? 'connector runs' : 'connectors run'} along the edge of a shape so. ${next}, then check again.`
  return [...notes, inDiagram({ kind: 'along-edge' as const, message, shapes: [...new Set(more.map(({ shape }) => shape))], connectors: [...new Set(more.map(({ edge }) => edge.id))] }, diagram)]
}
