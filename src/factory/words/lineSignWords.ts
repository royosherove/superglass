import { kindName, outcomeName } from './format'
import type { LineSigns } from './lineSigns'

/**
 * The words that name the signs of a connector (./lineSigns.ts) where a page says them: the title of the list
 * that names every icon on the stage, what one icon means, and everything the signs of one connector say, for
 * its card. ONE form for every outcome: after "ends as" an outcome is said by its name (`outcomeName`: "passed",
 * "changed", "gave up", a typed "escalated"), so no outcome needs a sentence of its own.
 */

/** The title of the list that says what each icon on a connector means, and the name of the line that opens it. */
export const SIGNS_TITLE = 'Signs on connectors'

/** "passed", "passed or approved", "failed, rejected or denied". */
function oneOf(names: readonly string[]): string {
  const last = names.length - 1
  return last < 1 ? names.join('') : `${names.slice(0, last).join(', ')} or ${names[last]}`
}

/** When a connector is taken that asks for one of these outcomes of the shape it leaves, that shape said as `shape`. */
function takenWhen(shape: string, outcomes: readonly string[]): string {
  return `Taken when ${shape} ends as ${oneOf(outcomes.map(outcomeName))}.`
}

/**
 * What an icon in a ring means, for the outcomes that wear that drawing: "Taken when the shape it leaves ends as
 * passed or approved."
 */
export function ringSentence(outcomes: readonly string[]): string {
  return takenWhen('the shape it leaves', outcomes)
}

/**
 * Everything the signs of ONE connector say, for its card, with the shape it leaves named and each kind of work
 * in the words of its row of "In a run": "Taken when CI pipeline ends as failed. Takes only: pull request.
 * Carries: request."; for a call that was set to write, "Writes: memory write." Nothing for signs that hold none.
 *
 * A tile stands under its kind's own name where the connector carries that kind, and under another word
 * ("writes") where a call writes it: by that the two are told apart.
 */
export function lineSentence(signs: LineSigns, from: string, kinds: Parameters<typeof kindName>[0]): string {
  const said: string[] = []
  if (signs.when) said.push(takenWhen(from, [signs.when.outcome]))
  if (signs.only) said.push(`Takes only: ${kindName(kinds, signs.only.kind)}.`)
  if (signs.carries) {
    const kind = kindName(kinds, signs.carries.kind)
    said.push(`${signs.carries.words === kind ? 'Carries' : 'Writes'}: ${kind}.`)
  }
  return said.join(' ')
}
