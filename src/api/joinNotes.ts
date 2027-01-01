import { exactRoutes } from '../geometry/routing'
import type { ArchDocument, EdgeItem, ID } from '../model/types'
import { alongIn, joinsIn } from './arrowsJoined'
import type { Along, Join } from './arrowsJoined'
import type { CheckNote } from './check'
import { checkSteps, STEPS_OF_TWO_CONNECTORS } from './checkBound'
import type { CheckSteps } from './checkBound'
import { inDiagram, name, nameConnector } from './checkShared'
import { countCrossings } from './connectorCrossings'

/**
 * The notes of a check (./check.ts) on connectors that meet so that one is taken for the other
 * (./arrowsJoined.ts), or run along one line for a long stretch there, one to the shape and one from it. Each has the
 * operation that leads the two apart. The operation is tried on the drawing before it is said, one on top of the other,
 * so that whoever sends them all gets what the notes say; none is said that only makes the one of the other.
 */

/** So many are said one by one: of more, the last note says how many. */
const NAMED = 5

/** The most steps of all the tries of one diagram: some hundredths of a second. */
export const STEPS_OF_THE_TRIES = 12_000_000

/** The sides that are tried for an end. */
export const SIDES = ['n', 'e', 's', 'w'] as const
/** The places along its line where the words of a connector are tried, the nearest to its middle first. */
const PLACES = [0.35, 0.65, 0.25, 0.75] as const

/** What is sent for one connector: another side for an end or for both, or another place for its words. */
export interface Turn {
  connector: ID
  fromSide?: (typeof SIDES)[number]
  toSide?: (typeof SIDES)[number]
  labelAlong?: number
}

/** The drawing as `updateConnector` leaves it: a side takes the place along the old one with it. */
export function turnedBy(view: ArchDocument, { connector, fromSide, toSide, labelAlong }: Turn): ArchDocument {
  const edge = view.edges[connector]
  const next: EdgeItem = {
    ...edge,
    ...(fromSide && { source: { ...edge.source, side: fromSide, offset: undefined } }),
    ...(toSide && { target: { ...edge.target, side: toSide, offset: undefined } }),
    ...(labelAlong !== undefined && { labelAlong }),
  }
  return { ...view, edges: { ...view.edges, [connector]: next } }
}

type Met = Join | Along

/** What is noted of a drawing: the meetings, and then the pairs that go along one line and do not meet so too. */
function metIn(view: ArchDocument, took?: (pairs: number) => void): Met[] {
  const routes = exactRoutes(view)
  const joins = joinsIn(view, routes, took)
  const met = new Set(joins.map(named))
  return [...joins, ...alongIn(view, routes).filter((one) => !met.has(named(one)))]
}

const named = ({ arrives, other, shape }: Met): string => `${arrives.id} ${other.id} ${shape}`

/** What may be sent to lead two connectors apart: another side at the shape where they meet, or each at its own, for the one that arrives, then for the other, and for words in the way another place. */
function turnsFor({ way, arrives, other, shape, otherShape = shape }: Met): Turn[] {
  const ends = [{ edge: arrives, at: shape }, { edge: other, at: otherShape }]
  const sides = ends.flatMap(({ edge, at }) => SIDES.map((side): Turn => (edge.source.nodeId === at ? { connector: edge.id, fromSide: side } : { connector: edge.id, toSide: side })))
  return way === 'in-words' ? [...sides, ...PLACES.map((labelAlong): Turn => ({ connector: other.id, labelAlong }))] : sides
}

/**
 * The notes of the open diagram of `view`, as the flat view draws it. `steps` count the meetings, and `findingsIn` says
 * how much the check finds in a drawing: a cure leaves it no more.
 */
export function joinNotes(view: ArchDocument, diagram: ID | undefined, steps: CheckSteps, findingsIn: (tried: ArchDocument, steps: CheckSteps) => number): CheckNote[] {
  const joins = metIn(view, (pairs) => steps.take(STEPS_OF_TWO_CONNECTORS * pairs))
  if (joins.length === 0) return []
  const tries = checkSteps(STEPS_OF_THE_TRIES)
  let now = view
  let left = new Set(joins.map(named))
  const found = findingsIn(view, tries)
  const taken: Turn[] = []

  /** The turn that leads two apart, meets nobody else so and costs the fewest crossings: null where none does, undefined where the tries ended. */
  const cureOf = (join: Met): Turn | null | undefined => {
    let best: { turn: Turn; tried: ArchDocument; still: Set<string>; crossings: number } | null = null
    const stands = countCrossings(now)
    for (const turn of turnsFor(join)) {
      const tried = turnedBy(now, turn)
      const seen = findingsIn(tried, tries)
      if (tries.spent) break
      const still = new Set(metIn(tried).map(named))
      const crossings = countCrossings(tried)
      if (seen > found || still.has(named(join)) || [...still].some((one) => !left.has(one)) || (best && crossings >= best.crossings)) continue
      best = { turn, tried, still, crossings }
      if (crossings <= stands) break
    }
    if (!best) return tries.spent ? undefined : null
    ;({ tried: now, still: left } = best)
    taken.push(best.turn)
    return best.turn
  }
  const notes = joins.slice(0, NAMED).map((join): CheckNote => {
    const { way, arrives, other, shape, otherShape } = join
    // What led two before these apart may have done the same for them: it is said again.
    const cure = left.has(named(join)) ? cureOf(join) : taken.findLast(({ connector }) => connector === arrives.id || connector === other.id)
    const [one, two] = [nameConnector(view, arrives), nameConnector(view, other)]
    const fact =
      way === 'in-words'
        ? `Connector ${one} comes onto the line of ${two} under the words of that one, so it seems to end at them.`
        : way === 'along'
          ? `Connector ${one} comes to ${name(view.nodes[shape])} along the line on which ${two} leaves it, for ${Math.round(join.length)} units, so the two read as one.`
          : otherShape !== undefined
            ? `Connector ${one} turns off to ${name(view.nodes[shape])} on the line on which ${two} turns off to ${name(view.nodes[otherShape])}, so the two read as one connector between these shapes with a head at each end.`
            : way === 'at-one-point'
              ? `Connector ${one} arrives at ${name(view.nodes[shape])} where ${two} leaves it, so its arrowhead lies on the start of that line.`
              : `Connector ${one} arrives at ${name(view.nodes[shape])} on the side where ${two} leaves it, and further on the two run along one line, so they read as one that passes the shape by.`
    const operation = cure && { op: 'updateConnector', ...(diagram !== undefined && { diagram }), ...cure }
    const then = operation
      ? `Send ${JSON.stringify(operation)}: it leads the two apart.`
      : cure === null
        ? 'No other side of one of them is clear: move a shape.'
        : 'Try another "fromSide" or "toSide" for one of them.'
    return inDiagram({ kind: way === 'in-words' ? ('joined-in-words' as const) : ('joined-at-end' as const), message: `${fact} ${then}`, shapes: otherShape === undefined ? [shape] : [shape, otherShape], connectors: [arrives.id, other.id] }, diagram)
  })
  const more = joins.slice(NAMED)
  if (more.length === 0) return notes
  const message = `${more.length} more ${more.length === 1 ? 'pair of connectors meets' : 'pairs of connectors meet'} so. Send the operations above, then check again.`
  return [...notes, inDiagram({ kind: 'joined-at-end' as const, message, shapes: [...new Set(more.flatMap(({ shape, otherShape }) => (otherShape === undefined ? [shape] : [shape, otherShape])))], connectors: [...new Set(more.flatMap(({ arrives, other }) => [arrives.id, other.id]))] }, diagram)]
}
