import type { DescribedRule, Seen } from '../../factory/advice/described'
import { listNames } from '../../factory/advice/read'
import { nameOf } from '../../factory/advice/rules'
import type { ShapeFilter } from '../../model/shapeFilter'
import { shapesSaid } from '../shapes/said'
import type { RuleContent } from './types'
import { headingOf } from './vocabulary'

/**
 * What is said of a rule in words: the sentence for the card that asks, what a rule found in a drawing, and why
 * it flags nothing there (never only "nothing"). Each sentence is made here and nowhere else. Pure.
 */

/** One sentence of what a rule adds, for the card that asks: where its rows will stand, and that it changes nothing. */
export function says(content: RuleContent): string {
  return `It adds a rule to Build's list "To fix", under "${headingOf(content.level)}". It reads your drawing and changes nothing in it.`
}

/** "1 shape", "3 shapes". */
function shapes(n: number): string {
  return n === 1 ? '1 shape' : `${n} shapes`
}

/** Shapes for a sentence: up to three by name, more in the words given for them. */
function namedOr(stations: Seen['apart'], many: string): string {
  return stations.length <= 3 ? listNames(stations.map(nameOf)) : many
}

/**
 * The shapes a way would have to reach, for a sentence. A name is said once: a shape and a shape inside another
 * often share one ("Production", and the Production inside "Deploy pipeline").
 */
function endsSaid(seen: Seen): string {
  const ends = seen.ends ?? []
  const once = ends.filter((end, place) => ends.findIndex((other) => nameOf(other) === nameOf(end)) === place)
  return namedOr(once, `any of the ${ends.length} shapes it would have to reach`)
}

/** Why no way reaches the shapes the rule names for it, where each of them takes no part in a run: "Production data takes no part in a run, so no way reaches it". */
function apartSaid(apart: Seen['apart']): string {
  const one = apart.length === 1
  return `${namedOr(apart, `the ${apart.length} shapes it would have to reach`)} ${one ? 'takes' : 'take'} no part in a run, so no way reaches ${one ? 'it' : 'them'}`
}

/** What a drawing lacks for a way to reach, named where the filter can be said in a few words: "this drawing has no Production, Deploy or Release". */
function nothingToReach(reaches: ShapeFilter | undefined): string {
  const said = reaches && shapesSaid(reaches)
  return said ? `this drawing has no ${said}` : 'this drawing has no shape'
}

/**
 * Why a rule flags nothing in a drawing, in the words a person reads on the stage: what the rule "looks at" is
 * what its "shapes" names, what a shape would have "to reach" is what "reaches" names, and what the rule "asks
 * for on the way" is what "without" names. `subject` is who flags: "It" after a sentence that named the rule,
 * else the rule's name.
 */
export function whyNothing(rule: Pick<DescribedRule, 'reaches'>, seen: Seen, subject = 'It'): string {
  const head = `${subject} flags nothing in this drawing:`
  const looked = seen.looked.length
  if (looked === 0) return `${head} no shape here is one it looks at.`
  if (seen.marked > 0) return `${head} ${seen.marked === 1 ? 'the 1 shape it would flag is' : `the ${seen.marked} shapes it would flag are`} marked as intended.`
  const looksAt = `it looks at ${shapes(looked)}`
  if (seen.apart.length > 0) return `${head} ${looksAt}, and ${apartSaid(seen.apart)}.`
  if (seen.ends?.length === 0) return `${head} ${looksAt}, and ${nothingToReach(rule.reaches)} for ${looked === 1 ? 'it' : 'them'} to reach.`
  if (seen.barred) return `${head} every way from the ${shapes(looked)} it looks at to ${endsSaid(seen)} passes a shape the rule asks for on the way.`
  return `${head} ${looksAt}, and no way leads from ${looked === 1 ? 'it' : 'any of them'} to ${endsSaid(seen)} (a way goes along hand-offs; its last step may be a call).`
}

/** What a rule that is in force found in the open drawing, as one line for a person: where its rows are, or why it has none. */
export function foundSaid(rule: DescribedRule, seen: Seen): string {
  const flagged = seen.flagged.length
  if (flagged === 0) return whyNothing(rule, seen, rule.title)
  return `${rule.title} flags ${shapes(flagged)} here: Build's list "To fix" has ${flagged === 1 ? 'it' : 'them'} under "${headingOf(rule.level)}".`
}
