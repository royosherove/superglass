import { searchSteps } from '../geometry/path'
import { exactRoutes } from '../geometry/routing'
import type { ArchDocument, ID } from '../model/types'
import { MAIN_DIAGRAM } from './asked'
import type { CheckNote, Finding } from './check'
import type { CheckSteps } from './checkBound'
import { routeSteps, STEPS_OF_A_LEG_AT_A_SHAPE, STEPS_OF_A_SEARCH_STEP, STEPS_OF_TWO_CONNECTORS, STEPS_OF_TWO_LEGS } from './checkBound'
import { firstOf, inDiagram } from './checkShared'
import { showWhole } from './fields'
import { findingsApart } from './findingsApart'

/** What the notes of a check on connectors that meet (./joinNotes.ts) and on those along the edge of a shape (./edgeNotes.ts) have in common: each tries operations on the drawing before it says them. */

/** The tries of one check, over every diagram, take as many steps as those of so many diagrams may. */
export const DIAGRAMS_TRIED = 4

/** How many legs a connector is reckoned to have beside one for each of its bend points. */
const LEGS_BESIDE_BENDS = 5

/** What one try counts as before the check looks at it: a route, the edges, the crossings and the meetings. */
export function stepsOfATry({ nodes, edges }: ArchDocument): number {
  const [shapes, all] = [Object.keys(nodes).length, Object.values(edges)]
  const legs = all.reduce((sum, { waypoints }) => sum + LEGS_BESIDE_BENDS + (waypoints?.length ?? 0), 0)
  return routeSteps(shapes, all.length) + STEPS_OF_A_LEG_AT_A_SHAPE * shapes * legs + STEPS_OF_TWO_CONNECTORS * all.length ** 2 + STEPS_OF_TWO_LEGS * legs ** 2
}

/** The routes of a drawing that is tried, with the steps that their searches took. */
export function routesTried(tried: ArchDocument, steps: CheckSteps): ReturnType<typeof exactRoutes> {
  const before = searchSteps()
  const routes = exactRoutes(tried)
  steps.count(STEPS_OF_A_SEARCH_STEP * (searchSteps() - before))
  return routes
}

/** What the check finds in a drawing. */
export type FindingsIn = (tried: ArchDocument, steps: CheckSteps) => readonly Finding[]

/** The operations that were good, each laid on the drawing with those before it. */
export interface Laid<Way> {
  /** The drawing with all of them. */
  now: ArchDocument
  taken: Way[]
  /** What the check finds in `next`, where `way` is laid on `now`. Null where the way brings something to find, there or alone on the drawing as it was given, and where the steps ended: whoever sends one alone gets no less. */
  findingsWith(way: Way, next: ArchDocument): readonly Finding[] | null
  /** Lays one: `found` is what `findingsWith` gave. */
  take(way: Way, next: ArchDocument, found: readonly Finding[]): void
}

/** How both notes judge an operation: by the findings themselves (./findingsApart.ts), never by their number. `findings` is what the check found in `view`, and `lay` lays one way in a drawing. */
export function layOn<Way>(view: ArchDocument, findings: readonly Finding[], findingsIn: FindingsIn, lay: (view: ArchDocument, way: Way) => ArchDocument, steps: CheckSteps): Laid<Way> {
  let stands = findings
  const adds = (was: readonly Finding[], found: readonly Finding[]): boolean => steps.spent || findingsApart(was, found).more
  const laid: Laid<Way> = {
    now: view,
    taken: [],
    findingsWith(way, next) {
      const found = findingsIn(next, steps)
      if (adds(stands, found)) return null
      return laid.taken.length > 0 && adds(findings, findingsIn(lay(view, way), steps)) ? null : found
    },
    take(way, next, found) {
      laid.now = next
      laid.taken.push(way)
      stands = found
    },
  }
  return laid
}

/** An operation that was tried, as it is to be sent, and what it does (`leads`). */
export const sendSaid = (op: 'updateConnector' | 'updateShape', way: object, diagram: ID | undefined, leads: string): string => `Send ${JSON.stringify({ op, ...(diagram !== undefined && { diagram }), ...way })}: ${leads}`

/** Whether the tries of a diagram ended because the diagrams before it took those of the whole check (`triesOfAll`), and not at its own `bound`: alone it has more. */
export const endedByOthers = (tries: CheckSteps, bound: number, triesOfAll: CheckSteps): boolean => triesOfAll.spent && tries.taken <= bound

/** The end of a note whose tries ended because the diagrams before its own had taken those of the whole check. */
export const triedAlone = (diagram: ID | undefined): string => `This check has tried as many operations as it may: check ${diagram === undefined ? MAIN_DIAGRAM : showWhole(diagram)} alone to try more.`

/** So many are said one by one: of more, the last note says how many. */
export const NAMED = 5

/** So many of the others it says with their ids, where no note before it has an operation. */
const OTHERS_SAID = 8

/** One that is past those said one by one. `said`: its ids, as the sentence has them. */
export interface Rest {
  said: string
  shapes: readonly ID[]
  connectors: readonly ID[]
}

/**
 * The note on `rest`, none where there are none. `what` says of so many what they do. Where a note before it has an
 * operation (`sent`) those come first, for they change what is left; where none has, the ids say which the others are.
 */
export function restNoted(kind: 'joined-at-end' | 'along-edge', rest: readonly Rest[], what: string, sent: boolean, diagram: ID | undefined): CheckNote[] {
  if (rest.length === 0) return []
  const which = `: ${firstOf(rest.map(({ said }) => said), OTHERS_SAID)}${rest.length > OTHERS_SAID ? ' (the JSON answer has every id)' : ''}`
  const message = `${rest.length} more ${what} so${sent ? '. Send the operations above' : `${which}. See to those above`}, then check again.`
  const all = (of: 'shapes' | 'connectors'): ID[] => [...new Set(rest.flatMap((one) => one[of]))]
  return [inDiagram({ kind, message, shapes: all('shapes'), connectors: all('connectors') }, diagram)]
}
