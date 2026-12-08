import type { PutInPlan } from '../../model/putIn'
import type { ID, NodeItem } from '../../model/types'
import type { BudgetChange } from './budgets'
import { whyHas } from '../suggest/words'
import { shapeName } from '../wrap/words'

/**
 * Every word of "Put in…": the command's row in the list, the menu's head and rows, and the one message after a
 * pick. One place, so that the menu, the message and their tests say the same. The words tell it from the
 * Wrap: in a zone the shapes STAY ON THIS DRAWING; "inside" is the app's word for a diagram inside a shape and
 * is never said here.
 */

export const TITLE = 'Put in…'
export const HINT = 'A sandbox, a runtime or another zone is drawn round it: it stays on this drawing'
export const KEYWORDS = 'surround enclose sandbox runtime zone boundary wall round frame box around contain'

/** What the menu is called for a screen reader. */
export const MENU_LABEL = 'Put in a zone'
/** The row that opens the kinds that fit less well. */
export const MORE = 'More kinds of zone'

const quoted = (node: NodeItem): string => `“${shapeName(node)}”`

/** "A", "A and B", "A, B and C". */
function listed(names: readonly string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** What is selected, in a sentence: one shape by its name, several by their count. */
const selectionSaid = (shapes: readonly NodeItem[]): string => (shapes.length === 1 ? quoted(shapes[0]) : `${shapes.length} shapes`)

/** The menu's head: "Put “Agent” in…", "Put 3 shapes in…". */
export function headOf(shapes: readonly NodeItem[]): string {
  return `Put ${selectionSaid(shapes)} in…`
}

/** The row of a zone that is here: "“Sandbox”, here beside it". */
export function hereLabel(zone: NodeItem, count: number): string {
  return `${quoted(zone)}, here beside ${count === 1 ? 'it' : 'them'}`
}

/** What a pick of a zone that is here does, said under its row. */
export function hereGrows(count: number): string {
  return `The zone grows to take ${count === 1 ? 'it' : 'them'}`
}

/** Why a kind's row is greyed: the zone of that very kind the selection stands in. */
export function whyStands(zone: NodeItem, count: number): string {
  return count === 1 ? whyHas({ shape: zone, by: 'zone' }) : `They stand in ${quoted(zone)} already`
}

/** What a plan is said with: the shapes that were selected, the zone they stand in now, and every shape of the drawing by its id. */
export interface Told {
  shapes: readonly NodeItem[]
  zone: NodeItem
  nodes: Readonly<Record<ID, NodeItem>>
}

/**
 * The one message after a pick, from the plan: what was put in what, and that it stays on this drawing; then
 * every other thing the pick changed: the shapes that happen to stand in the zone too, the zones that grew to
 * hold it, the zones whose edge it crosses.
 */
export function saysPut(plan: PutInPlan, { shapes, zone, nodes }: Told): string {
  const one = shapes.length === 1
  const names = (ids: readonly ID[]): string => listed(ids.flatMap((id) => (nodes[id] ? quoted(nodes[id]) : [])))
  const caught = plan.alsoInside.length
  return [
    plan.made
      ? `Put ${selectionSaid(shapes)} in a new ${quoted(zone)}. ${one ? 'It stays' : 'They stay'} on this drawing.`
      : `Put ${selectionSaid(shapes)} in ${quoted(zone)}: the zone grew to take ${one ? 'it' : 'them'}.`,
    caught === 1 ? `${names(plan.alsoInside)} stands in it too.` : caught > 1 ? `${caught} more shapes stand in it too.` : '',
    plan.grown.length > 0 ? `${names(plan.grown.map((grown) => grown.id))} grew to hold it.` : '',
    plan.crossed.length > 0 ? `It crosses ${names(plan.crossed)}.` : '',
  ]
    .filter((sentence) => sentence !== '')
    .join(' ')
}

/**
 * What a pick changed of what a budget limits in a run, said after the message: a budget whose holder now stands
 * in a zone limits only what stands there; a budget that watches a shape it did not watch limits it from now on.
 */
export function saysBudget({ holder, onlyIn }: BudgetChange): string {
  return onlyIn === null ? `“${holder}” now limits what stands in it.` : `“${holder}” now limits only what stands in “${onlyIn}”.`
}
