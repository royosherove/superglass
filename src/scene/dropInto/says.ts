import type { MoveIntoPlan } from '../../model/moveInto'
import { warnings } from '../../factory/build/movedInside'
import { count, listed } from '../../ui/wrap/words'

/**
 * Every sentence of a shape that is held over another: what the words over the target say letting go will do,
 * and the one sentence of the status bar. Pure: names come in as a person reads them (`shapeName`), the key as
 * the keyboard in front of the person prints it.
 */

/** The words over the target: what letting go will do, and under it, smaller, a line for each thing that is true of it. */
export interface OfferWords {
  says: string
  more: string[]
}

/** "Evals", or "3 shapes" where several are in hand. */
function inHand(going: readonly string[]): string {
  return going.length === 1 ? going[0] : count(going.length, 'shape')
}

/** "Its", or "Their" where several shapes are in hand. */
function whose(going: readonly string[]): string {
  return going.length === 1 ? 'Its' : 'Their'
}

/** "Its connector", "Their 2 connectors". */
function connectorsOf(going: readonly string[], n: number): string {
  return n === 1 ? `${whose(going)} connector` : `${whose(going)} ${n} connectors`
}

/**
 * What letting go will do, read from the plan. `going`: the names of the shapes in hand. `inRun`: the interface
 * is AI factory, where a run is spoken of. Under the first line: where else the diagram shows and what a
 * connector to the target joins; then what the move warns of, in the rule's own sentences (the message after
 * the drop says the same ones in the past): a connector that is removed, what a run loses.
 */
export function offerSays(plan: MoveIntoPlan, target: string, going: readonly string[], inRun: boolean): OfferWords {
  const says = plan.makes ? `Make a diagram inside ${target} with ${inHand(going)}` : `Put in the diagram inside ${target}`
  const also: string[] = []
  if (plan.shared > 0) also.push(`This diagram is also inside ${count(plan.shared, 'other shape')}: it will show there too`)
  const joined = plan.joined.length
  if (joined > 0) also.push(`${connectorsOf(going, joined)} to ${target} ${joined === 1 ? 'joins' : 'join'} ${listed([...new Set(plan.joined.map((one) => one.name))])} inside`)
  return { says, more: [...(also.length > 0 ? [`${also.join('. ')}.`] : []), ...warnings(plan, target, inRun, 'will')] }
}

/** "it", or "them" where several shapes are in hand. */
function them(going: readonly string[]): string {
  return going.length === 1 ? 'it' : 'them'
}

/** The bar under an offer. `mod`: the key that moves freely, as it is printed ("Ctrl", "Cmd"). */
export function barOffers(going: readonly string[], target: string, mod: string): string {
  return `Let go to put ${inHand(going)} inside ${target}. Move away to keep moving ${them(going)}, hold ${mod} to lay ${them(going)} on top. Esc cancels.`
}

/** The bar where the shape under the pointer takes no shape: why, and what letting go does instead. */
export function barRefuses(refusal: string, going: readonly string[]): string {
  return `${refusal} Let go to lay ${them(going)} here.`
}

/** The bar where the shape under the pointer is too small on the screen to be aimed at. */
export function barTooSmall(going: readonly string[], target: string): string {
  return `Zoom in to put ${them(going)} inside ${target}.`
}
