import { barRoom, sankeyLaid, type BarStop, type SankeyLaid } from '../../../geometry/sankeyLaid'
import { pastANeighbour, reachOf } from '../../../geometry/sankeySettle'
import type { ArchDocument, ID, Vec2 } from '../../../model/types'
import { stopSays } from '../../../ui/chrome/sankeyPicked'

/**
 * THE STOPS OF A BAR UNDER A DRAG. A drag that holds one bar of a Sankey asks here, at every step, how far
 * the bar goes: no further than its room (`barRoom` of src/geometry/sankeyLaid.ts), so every place at which it
 * is seen is one at which it stays once the hand lets go.
 *
 * What stops it is said once in a drag, when it first stops there: that it keeps clear of a bar that it feeds,
 * that a band of it would be drawn thinner than its amount, that it is as far from its Sankey as a bar goes.
 * A bar that is asked over another bar keeps beside it, and that is said when the hand lets go there.
 *
 * In the lane of its column the column's own rule comes first: a bar that is put past a neighbour changes
 * places with it, so there it goes where it is asked; and over a neighbour that it has not passed it keeps to
 * its column.
 */
export interface BarStops {
  /** How far the shapes in hand go of the step that the drag asks, each from where it began. */
  step: (asked: Vec2) => Vec2
  /** The hand lets go. */
  dropped: () => void
}

/** The one bar of a Sankey among these shapes, with its Sankey as it lies; undefined where there is none, or more than one. */
function oneBar(doc: ArchDocument, ids: Iterable<ID>): { bar: ID; laid: SankeyLaid } | undefined {
  let found: { bar: ID; laid: SankeyLaid } | undefined
  for (const bar of ids) {
    const laid = sankeyLaid(doc, bar)
    if (!laid) continue
    if (found) return undefined
    found = { bar, laid }
  }
  return found
}

/**
 * The stops of the one bar of a Sankey among the shapes that a drag holds, in the drawing as the drag began;
 * null where it holds none, or several: those go where they are asked, and what cannot stay goes back when the
 * hand lets go. `say` shows a sentence.
 */
export function barStopsOf(doc: ArchDocument, ids: Iterable<ID>, say: (sentence: string) => void): BarStops | null {
  const held = oneBar(doc, ids)
  const room = held && barRoom(held.laid, held.bar)
  if (!held || !room) return null
  const { bar, laid } = held
  const { lane } = reachOf(doc.settings)
  const began = { ...doc.nodes[bar].position }
  let stands = began
  let beside: BarStop | undefined
  const said = new Set<string>()
  const sayOnce = (stop: BarStop): void => {
    const sentence = stopSays(laid, bar, stop)
    if (said.has(sentence)) return
    said.add(sentence)
    say(sentence)
  }
  return {
    step: (asked) => {
      const wanted = { x: began.x + asked.x, z: began.z + asked.z }
      beside = undefined
      const inLane = Math.abs(wanted.x - room.laid.x) <= lane
      if (inLane && pastANeighbour(laid, bar, wanted.z - laid.sankey.at.z)) {
        stands = wanted
        return asked
      }
      const given = room.at(wanted, stands, inLane)
      if (!given.stop) {
        stands = wanted
        return asked
      }
      if (given.stop.why === 'beside') beside = given.stop
      else sayOnce(given.stop)
      stands = given.place
      return { x: stands.x - began.x, z: stands.z - began.z }
    },
    dropped: () => {
      if (beside) sayOnce(beside)
    },
  }
}
