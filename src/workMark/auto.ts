import type { Color, ID } from '../model/types'
import { MARK_COLOURS } from './colours'

/**
 * AUTO, in its one place: where data starts at two or more shapes of a diagram, each starting point that a
 * person gave no mark colours what leaves it by itself, so that a person sees where a dot came from with
 * nothing to set up. Nothing of it is stored: the colours are reckoned from the starting points each time the
 * flow's graph is built (sim/topology.ts), and the row of the properties and the block above the flow's bar
 * read them from that graph.
 *
 * A starting point wishes one colour of the table by the letters of its own id and nothing else, so the same
 * file shows the same colours at every opening and to every person, and a shape that moves or gets a new name
 * keeps its colour. No two wear one colour while the table lasts: a wish that a mark by hand or an earlier
 * starting point of the document has goes to the first colour of the table that nobody wears, and once all
 * are worn to the one the fewest wear.
 */

/** The fewest starting points at which Auto colours any: a diagram with one plays in its connectors' colours. */
const FEWEST_STARTS = 2

/** Where each colour of the table stands in it, by the colour in small letters. */
const PLACE_OF: ReadonlyMap<string, number> = new Map(MARK_COLOURS.map(({ color }, place) => [color.toLowerCase(), place]))

/** The place in the table that a shape wishes, read from the letters of its id: the same on every machine. */
export function wishOf(id: ID): number {
  let sum = 0
  for (let at = 0; at < id.length; at++) sum = (sum * 31 + id.charCodeAt(at)) >>> 0
  return sum % MARK_COLOURS.length
}

/** The place of the colour that the fewest wear, the first of the table among equals. */
function fewestWorn(worn: readonly number[]): number {
  let least = 0
  for (let place = 1; place < worn.length; place++) if (worn[place] < worn[least]) least = place
  return least
}

/**
 * The colour that Auto gives what leaves each starting point, by the shape's id. `starts`: the starting points
 * of the diagram as it plays, in the order of the document. `marks`: the colours of the marks by hand of the
 * diagram, by shape. A starting point with a mark by hand counts as one and keeps its mark: it is not in the
 * answer. With fewer than two starting points the answer is empty.
 *
 * One pass over the starting points, six counters: its cost grows with their number and no faster.
 */
export function autoColours(starts: Iterable<ID>, marks: ReadonlyMap<ID, Color>): Map<ID, Color> {
  const worn = MARK_COLOURS.map(() => 0)
  for (const colour of marks.values()) {
    const place = PLACE_OF.get(colour.toLowerCase())
    if (place !== undefined) worn[place]++
  }
  const given = new Map<ID, Color>()
  let count = 0
  for (const id of starts) {
    count++
    if (marks.has(id)) continue
    const wish = wishOf(id)
    const place = worn[wish] === 0 ? wish : fewestWorn(worn)
    worn[place]++
    given.set(id, MARK_COLOURS[place].color)
  }
  return count < FEWEST_STARTS ? new Map() : given
}
