import { nameInMarks } from '../../api/labelSaid'
import type { Flow } from '../../threats/crossings'
import { listed } from '../../threats/text'

/** The words of "Show the flows that cross a boundary": its id, its title and what it says. */

export const CROSSINGS = 'threats.crossings'

export const TITLE = 'Show the flows that cross a boundary'

/** Under the greyed row, in a drawing that holds no trust boundary. */
export const ADD_A_BOUNDARY_FIRST = 'Add a trust boundary first'

/** What the sentence counts: the reading's own figures. */
export interface Crossings {
  /** Every flow of the diagram, whether it crosses a boundary or not. */
  all: number
  /** The flows that cross a boundary, by how each moves between the levels. */
  moves: Record<Flow['move'], number>
  /** The names of the two ends of each crossing flow that passes a level without stopping there. */
  skips: readonly (readonly [from: string, to: string])[]
}

/** The most flows that skip a level that the sentence names by their two ends. */
const SKIPS_NAMED = 2

/** How a crossing flow moves, as the sentence says it of one flow and of several, in the order it says them. */
const MOVES: readonly { move: Flow['move']; one: string; several: string }[] = [
  { move: 'falls', one: 'falls into more trust', several: 'fall into more trust' },
  { move: 'climbs', one: 'climbs out', several: 'climb out' },
  { move: 'stays', one: 'stays on its level', several: 'stay on their level' },
]

function crossSays(all: number, crossing: number): string {
  if (crossing === 0) return 'No flow crosses a boundary.'
  if (all === 1) return 'The only flow crosses a boundary.'
  if (crossing === all) return `All ${all} flows cross a boundary.`
  return `${crossing} of ${all} flows ${crossing === 1 ? 'crosses' : 'cross'} a boundary.`
}

/** Nothing on a drawing where no crossing flow changes its level: a flat drawing says no levels. */
function movesSay(moves: Crossings['moves'], crossing: number): string {
  if (moves.falls + moves.climbs === 0) return ''
  const said = MOVES.filter(({ move }) => moves[move] > 0)
  if (said.length === 1) return crossing === 1 ? ` It ${said[0].one}.` : ` All ${said[0].several}.`
  return ` ${said.map(({ move, one, several }) => `${moves[move]} ${moves[move] === 1 ? one : several}`).join(', ')}.`
}

/** A shape's own name inside the sentence: in the app's marks, which it cannot close. */
const shape = (name: string): string => (name.trim() ? nameInMarks(name) : 'a shape with no name')

function skipsSay(skips: Crossings['skips'], crossing: number): string {
  if (skips.length === 0) return ''
  const who = crossing === 1 ? 'It skips' : `${skips.length} ${skips.length === 1 ? 'skips' : 'skip'}`
  return ` ${who} a level: ${listed(skips.map(([from, to]) => `${shape(from)} to ${shape(to)}`), SKIPS_NAMED)}.`
}

/** How many of a drawing's flows cross a trust boundary, how many of those fall and climb, and which skip a level. */
export function crossingsSay({ all, moves, skips }: Crossings): string {
  const crossing = moves.falls + moves.climbs + moves.stays
  return crossSays(all, crossing) + movesSay(moves, crossing) + skipsSay(skips, crossing)
}
