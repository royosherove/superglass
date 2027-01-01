import type { ArchDocument, EdgeItem } from '../model/types'
import type { Finding } from './check'
import { checkSteps } from './checkBound'
import type { CheckSteps } from './checkBound'
import { endedByOthers, triedAlone } from './connectorNotes'
import { findingKey, findingsApart } from './findingsApart'
import { saidWith } from './layersOver'

/**
 * The operations that straighten the connectors which loop over themselves (`loop` of ./check.ts), tried on the
 * whole drawing before a check says them, each on top of those before it: one is said only where the loop goes and
 * nothing else comes. So whoever sends them all has as many things less to fix as there are operations.
 */

/** A connector as the operation that straightens it leaves it, and the fields that the operation sends for it. */
export interface Straightened {
  edge: EdgeItem
  fields: string
}

/** The most steps of all the tries of one check, over every diagram: less than a second. The check of 120 shapes and 200 connectors takes 30 million. */
export const STEPS_OF_THE_LOOP_TRIES = 200_000_000

const OTHER_WAY = 'Straightened it brings something else to fix. Give it other sides ("fromSide" / "toSide") or "waypoints", or move a shape.'

/** The findings whose sentence names no operation that straightens the connector. */
const unnamed = new WeakSet<Finding>()

/** Whether the sentence of a loop names no operation. */
export const namesNoOperation = (finding: Finding): boolean => unnamed.has(finding)

/** `found`, what the check finds in the open diagram of `view`, with the sentence turned of each loop whose operation brings something else to fix or was not tried. `findingsIn` looks at the connectors and shapes of a drawing, and `tries` are the steps of every try of the check: where those of the diagrams before took them, a loop says to check its diagram alone. */
export function loopCuresTried(view: ArchDocument, found: readonly Finding[], straightened: (finding: Finding) => Straightened | undefined, findingsIn: (tried: ArchDocument, steps: CheckSteps) => Finding[], tries: CheckSteps): Finding[] {
  const othersBefore = tries.taken > 0
  const own = checkSteps(STEPS_OF_THE_LOOP_TRIES, tries)
  /** What ends the sentence of a loop whose operation was not tried. */
  const untried = ({ diagram }: Finding, fields: string): string =>
    othersBefore && endedByOthers(own, STEPS_OF_THE_LOOP_TRIES, tries) ? triedAlone(diagram) : `Try it with ${fields}, then check again: the drawing is too large to try it here.`
  let now = view
  let stands: readonly Finding[] = found
  const turned = (finding: Finding, cure: string): Finding => {
    const said = saidWith(finding, cure)
    unnamed.add(said)
    return said
  }
  return found.map((finding) => {
    const by = straightened(finding)
    if (!by) return finding
    const tried = withEdge(now, by.edge)
    const then = own.spent ? [] : findingsIn(tried, own)
    if (own.spent) return turned(finding, untried(finding, by.fields))
    const { gone, more } = findingsApart(stands, then)
    if (more || !gone.some((one) => findingKey(one) === findingKey(finding))) return turned(finding, OTHER_WAY)
    now = tried
    stands = then
    return finding
  })
}

const withEdge = (doc: ArchDocument, edge: EdgeItem): ArchDocument => ({ ...doc, edges: { ...doc.edges, [edge.id]: edge } })
