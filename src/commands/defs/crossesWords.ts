import { IN_A_SENTENCE } from '../../model/labelCut'
import { insideCurlyMarks, oneLine } from '../../model/line'
import { shortName } from '../../ui/phases/words'

/** The words of "Select the flows that cross this boundary": its id, its title and what it says. */

export const CROSSING = 'select.crossing'

export const TITLE = 'Select the flows that cross this boundary'

/** Under the greyed row, while the selection is not one zone alone or one boundary line alone. */
export const ONE_BOUNDARY_FIRST = 'Select one zone or one boundary line first'

/**
 * The own name of a zone or of a boundary line inside the sentence: on one line, without marks that are not
 * seen, cut where it is long, and in quotes that it cannot close, so that it never reads as words of the app.
 * One without a name is "this boundary".
 */
function named(name: string): string {
  const shown = shortName(insideCurlyMarks(oneLine(name)), IN_A_SENTENCE)
  return shown ? `“${shown}”` : 'this boundary'
}

const goIn = (count: number): string => `${count} ${count === 1 ? 'goes' : 'go'} in`
const comeOut = (count: number): string => `${count} ${count === 1 ? 'comes' : 'come'} out`

/** How many flows cross a zone, how many of them go in and how many come out, in one sentence. */
export function crossingSays(name: string, into: number, outOf: number): string {
  const [zone, all] = [named(name), into + outOf]
  if (all === 0) return `No flow crosses ${zone}.`
  if (all === 1) return `1 flow crosses ${zone}: it ${into === 1 ? 'goes in' : 'comes out'}.`
  return `${all} flows cross ${zone}: ${into === 0 ? 'all come out' : outOf === 0 ? 'all go in' : `${goIn(into)}, ${comeOut(outOf)}`}.`
}

/**
 * How many flows cross a boundary that is drawn as a line, in one sentence. A line has no inside, so the flows
 * are counted by their two ways: `oneWay` is how many begin on the side where the first of them begins.
 */
export function lineCrossingSays(name: string, oneWay: number, otherWay: number): string {
  const [line, all] = [named(name), oneWay + otherWay]
  if (all === 0) return `No flow crosses ${line}.`
  if (all === 1) return `1 flow crosses ${line}.`
  return `${all} flows cross ${line}${oneWay === 0 || otherWay === 0 ? ', all the same way' : `: ${oneWay} one way, ${otherWay} the other`}.`
}

/** What follows the sentence where some of the flows that cross could not be selected; nothing where all were. */
export function leftOutSays(crossing: number, selected: number): string {
  const left = crossing - selected
  if (left === 0) return ''
  const who = selected > 0 ? `${left} of them ${left === 1 ? 'is' : 'are'}` : crossing === 1 ? 'It is' : 'They are'
  return ` ${who} hidden, dimmed or locked, so not selected.`
}
