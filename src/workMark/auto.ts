import { PALETTE } from '../model/defaults'
import type { Swatch } from '../model/defaults'
import type { Color, ID } from '../model/types'
import { MARK_COLOURS } from './colours'

/**
 * AUTO, in its one place: where data starts at two or more shapes of a diagram, each starting point that a
 * person gave no mark colours what leaves it by itself, so that a person sees where a dot came from with
 * nothing to set up. Nothing of it is stored: the colours are reckoned from the starting points each time the
 * flow's graph is built (sim/topology.ts), and the row of the properties and the block above the flow's bar
 * read them from that graph.
 *
 * The colours are a list of six for the canvas that the diagram plays on, dark or light, handed out in the
 * order of the list to the starting points in the order of the document. So the same file shows the same
 * colours at every opening and to every person, two starting points show the two colours of their list that
 * stand furthest apart, and a shape that moves or gets a new name keeps its colour. No two wear one colour
 * while the list lasts: a colour that a mark by hand of the diagram has is passed over, and so is one that
 * data wears as it comes in from the diagram above; once all are worn the next starting point takes the one
 * the fewest wear.
 */

/** The fewest starting points at which Auto colours any: a diagram with one plays in its connectors' colours. */
const FEWEST_STARTS = 2

/** A mark colour by its id: a colour that Auto shares with the marks is read from their list and typed there alone. */
const markColour = (id: string): Swatch => MARK_COLOURS.find((swatch) => swatch.id === id)!

/**
 * The colours of Auto on a light canvas, in the order they are handed out: the six mark colours and no other.
 * Brick red and green read well on Paper and on White and stand furthest apart of those that do, so a diagram
 * with two starting points shows those two. Sky blue, orange and pink are pale there and come after them; blue,
 * the neighbour of the blue that shows the selection on a light canvas, comes last.
 */
export const AUTO_ON_LIGHT: readonly Swatch[] = ['brick', 'green', 'sky', 'orange', 'pink', 'blue'].map(markColour)

/**
 * The colours of Auto on a dark canvas, in the order they are handed out. Each stands out from Blueprint,
 * Graphite and Black at 4.5 to 1 at the least, any two are told apart, also by a person who does not tell red
 * from green, and none is taken for the light ink of a connector (autoApart.test.ts holds each figure). Violet
 * and orange red stand furthest apart, so a diagram with two starting points shows those two; yellow, the
 * neighbour of the amber that shows the selection on a dark canvas, comes last.
 */
export const AUTO_ON_DARK: readonly Swatch[] = [
  { id: 'violet', name: 'Violet', color: '#9178ff' },
  { id: 'orange-red', name: 'Orange red', color: '#ff4b00' },
  { id: 'mint', name: 'Mint green', color: '#00e1a5' },
  { id: 'rose', name: 'Rose pink', color: '#c3739b' },
  markColour('sky'),
  { id: 'yellow', name: 'Yellow', color: '#f0e442' },
]

/** The colours that Auto hands out on a canvas, in their order. */
export function autoList(darkCanvas: boolean): readonly Swatch[] {
  return darkCanvas ? AUTO_ON_DARK : AUTO_ON_LIGHT
}

/**
 * The everyday name of a colour that a starting point wears as Auto's, for a person who cannot see it: a colour
 * of Auto's lists, or a swatch of the palette (the fill of a bar of a Sankey); its code where it is neither.
 */
export function autoColourName(colour: Color): string {
  return [...AUTO_ON_DARK, ...AUTO_ON_LIGHT, ...PALETTE].find((each) => each.color === colour)?.name ?? colour
}

/** The place of the colour that the fewest wear, the first of the list among equals. */
function fewestWorn(worn: readonly number[]): number {
  let least = 0
  for (let place = 1; place < worn.length; place++) if (worn[place] < worn[least]) least = place
  return least
}

/**
 * The colour that Auto gives what leaves each starting point, by the shape's id. `starts`: the starting points
 * of the diagram as it plays, in the order of the document. `marks`: the colours of the marks by hand of the
 * diagram, by shape. `list`: the colours of the diagram's canvas (`autoList`). A starting point with a mark by
 * hand counts as one and keeps its mark: it is not in the answer. `comesIn`: the colours that data from
 * outside the diagram wears, by the starting point at which it comes in: such a starting point counts as one
 * too and is not in the answer. `own`: the colour that a starting point brings itself (a bar of a Sankey: its
 * fill): it wears that one as Auto's colour, behind a mark by hand and what comes in. With fewer than two
 * starting points the answer holds those that brought a colour and no other.
 *
 * Each starting point takes the colour of the list that the fewest wear, the first among equals: while a
 * colour is worn by nobody, that is the first such. One pass over the starting points, six counters: its cost
 * grows with their number and no faster.
 */
export function autoColours(
  starts: Iterable<ID>,
  marks: ReadonlyMap<ID, Color>,
  list: readonly Swatch[],
  comesIn: ReadonlyMap<ID, ReadonlyArray<{ color: Color }>> = new Map(),
  own: ReadonlyMap<ID, Color> = new Map(),
): Map<ID, Color> {
  const placeOf = new Map(list.map(({ color }, place) => [color.toLowerCase(), place]))
  const worn = list.map(() => 0)
  const wear = (colour: Color): void => {
    const place = placeOf.get(colour.toLowerCase())
    if (place !== undefined) worn[place]++
  }
  for (const colour of marks.values()) wear(colour)
  for (const brought of comesIn.values()) for (const { color } of brought) wear(color)
  for (const [id, colour] of own) if (!marks.has(id) && !comesIn.has(id)) wear(colour)
  const theirOwn = new Map<ID, Color>()
  const given = new Map<ID, Color>()
  let count = 0
  for (const id of starts) {
    count++
    if (marks.has(id) || comesIn.has(id)) continue
    const its = own.get(id)
    if (its === undefined) {
      const place = fewestWorn(worn)
      worn[place]++
      given.set(id, list[place].color)
    } else {
      theirOwn.set(id, its)
      given.set(id, its)
    }
  }
  return count < FEWEST_STARTS ? theirOwn : given
}
