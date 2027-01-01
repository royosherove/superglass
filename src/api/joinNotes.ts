import { exactRoutes } from '../geometry/routing'
import type { ArchDocument, EdgeItem, ID } from '../model/types'
import { joinNamed, joinsIn } from './arrowsJoined'
import type { Join } from './arrowsJoined'
import type { CheckNote, Finding } from './check'
import { checkSteps, STEPS_OF_TWO_CONNECTORS } from './checkBound'
import type { CheckSteps } from './checkBound'
import { inDiagram, name, nameConnector } from './checkShared'
import { countCrossings } from './connectorCrossings'
import { endedByOthers, layOn, NAMED, restNoted, routesTried, sendSaid, stepsOfATry, triedAlone } from './connectorNotes'
import type { FindingsIn } from './connectorNotes'

/**
 * The notes of a check (./check.ts) on connectors that meet so that one is taken for the other
 * (./arrowsJoined.ts), or run along one line for a long stretch there, one to the shape and one from it. Each has the
 * operation that leads the two apart. The operation is tried on the drawing before it is said, one on top of the other,
 * so that whoever sends them all gets what the notes say; none is said that only makes the one of the other, and none
 * that brings something to find, sent with those before it or alone.
 */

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

/** The meetings of a drawing in the order in which they are noted: those that only go along one line come last. */
function metIn(view: ArchDocument, took?: (pairs: number) => void): Join[] {
  const joins = joinsIn(view, exactRoutes(view), took)
  return [...joins.filter(({ way }) => way !== 'along'), ...joins.filter(({ way }) => way === 'along')]
}

/** What may be sent to lead two connectors apart: another side at the shape where they meet, or each at its own, for the one that arrives, then for the other, and for words in the way another place. */
function turnsFor({ way, arrives, other, shape, otherShape = shape }: Join): Turn[] {
  const ends = [{ edge: arrives, at: shape }, { edge: other, at: otherShape }]
  const sides = ends.flatMap(({ edge, at }) => SIDES.map((side): Turn => (edge.source.nodeId === at ? { connector: edge.id, fromSide: side } : { connector: edge.id, toSide: side })))
  return way === 'in-words' ? [...sides, ...PLACES.map((labelAlong): Turn => ({ connector: other.id, labelAlong }))] : sides
}

const shapesOf = ({ shape, otherShape }: Join): ID[] => (otherShape === undefined ? [shape] : [shape, otherShape])

/**
 * The notes of the open diagram of `view`, as the flat view draws it. `steps` count the meetings, `findings` is
 * what the check found in it, and `findingsIn` looks at a drawing in the same way. `triesOfAll` are the steps of the
 * tries of the whole check, over every diagram.
 */
export function joinNotes(view: ArchDocument, diagram: ID | undefined, steps: CheckSteps, findings: readonly Finding[], findingsIn: FindingsIn, triesOfAll: CheckSteps): CheckNote[] {
  const joins = metIn(view, (pairs) => steps.take(STEPS_OF_TWO_CONNECTORS * pairs))
  if (joins.length === 0) return []
  const tries = checkSteps(STEPS_OF_THE_TRIES, triesOfAll)
  const laid = layOn(view, findings, findingsIn, turnedBy, tries)
  let left = new Set(joins.map(joinNamed))

  /** The turn that leads two apart, meets nobody else so and costs the fewest crossings: null where none does, undefined where the tries ended. */
  const cureOf = (join: Join): Turn | null | undefined => {
    if (!tries.count(stepsOfATry(laid.now))) return undefined
    let best: { turn: Turn; next: ArchDocument; found: readonly Finding[]; still: Set<string>; crossings: number } | null = null
    const stands = countCrossings(laid.now)
    for (const turn of turnsFor(join)) {
      const next = turnedBy(laid.now, turn)
      if (!tries.count(stepsOfATry(next))) break
      routesTried(next, tries)
      const still = new Set(metIn(next).map(joinNamed))
      const crossings = countCrossings(next)
      if (still.has(joinNamed(join)) || [...still].some((one) => !left.has(one)) || (best && crossings >= best.crossings)) continue
      const found = laid.findingsWith(turn, next)
      if (tries.spent) break
      if (!found) continue
      best = { turn, next, found, still, crossings }
      if (crossings <= stands) break
    }
    if (!best) return tries.spent ? undefined : null
    laid.take(best.turn, best.next, best.found)
    left = best.still
    return best.turn
  }
  const notes = joins.slice(0, NAMED).map((join): CheckNote => {
    const { way, arrives, other, shape, otherShape } = join
    // What led two before these apart may have done the same for them: it is said again.
    const cure = left.has(joinNamed(join)) ? cureOf(join) : laid.taken.findLast(({ connector }) => connector === arrives.id || connector === other.id)
    const [one, two] = [nameConnector(view, arrives), nameConnector(view, other)]
    const fact =
      way === 'in-words'
        ? `Connector ${one} comes onto the line of ${two} under the words of that one, so it seems to end at them.`
        : way === 'along'
          ? `Connector ${one} comes to ${name(view.nodes[shape])} along the line on which ${two} leaves it, for ${Math.round(join.length ?? 0)} units, so the two read as one.`
          : otherShape !== undefined
            ? `Connector ${one} turns off to ${name(view.nodes[shape])} on the line on which ${two} turns off to ${name(view.nodes[otherShape])}, so the two read as one connector between these shapes with a head at each end.`
            : way === 'at-one-point'
              ? `Connector ${one} arrives at ${name(view.nodes[shape])} where ${two} leaves it, so its arrowhead lies on the start of that line.`
              : `Connector ${one} arrives at ${name(view.nodes[shape])} on the side where ${two} leaves it, and further on the two run along one line, so they read as one that passes the shape by.`
    const then = cure
      ? sendSaid('updateConnector', cure, diagram, 'it leads the two apart.')
      : cure === null
        ? 'No other side of one of them is clear: move a shape.'
        : endedByOthers(tries, STEPS_OF_THE_TRIES, triesOfAll)
          ? triedAlone(diagram)
          : 'Try another "fromSide" or "toSide" for one of them.'
    return inDiagram({ kind: way === 'in-words' ? ('joined-in-words' as const) : ('joined-at-end' as const), message: `${fact} ${then}`, shapes: shapesOf(join), connectors: [arrives.id, other.id] }, diagram)
  })
  const more = joins.slice(NAMED).map((join) => ({ said: `${join.arrives.id} with ${join.other.id} at ${shapesOf(join).join(' and ')}`, shapes: shapesOf(join), connectors: [join.arrives.id, join.other.id] }))
  return [...notes, ...restNoted('joined-at-end', more, more.length === 1 ? 'pair of connectors meets' : 'pairs of connectors meet', laid.taken.length > 0, diagram)]
}
