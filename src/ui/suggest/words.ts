import { conceptById } from '../../model/defaults'
import type { InItsPlace, LedInto } from '../../model/goesWith'
import type { Has } from '../../model/hasAlready'
import { kindName } from '../../model/shapeWords'
import type { LinkRole, NodeItem } from '../../model/types'
import { shapeName } from '../wrap/words'

/**
 * Every word of the offers beside a new shape and of the menu "Add what goes with this shape…": the command's
 * row in the list, why it is greyed, what a greyed row of the menu says, and the message after a choice. One
 * place, so that the offers, the menu and their tests say the same.
 */

export const TITLE = 'Add what goes with this shape…'
export const HINT = 'A memory, a trigger, a worker: added and connected for you'
export const KEYWORDS = 'recommended suggest attach offers usually goes with'

/** What the menu of every row is called for a screen reader. */
export const MENU_LABEL = 'What goes with this shape'
/** The offer that opens that menu. */
export const MORE = 'More…'

/** Why the command is greyed: nothing, several shapes or a connector is selected. */
export const SELECT_ONE = 'Select one shape first'

/** Why the command is greyed for a shape the table has no row for: "Nothing usually goes with a queue". */
export function nothingGoesWith(node: NodeItem): string {
  return `Nothing usually goes with “${kindName(node)}”`
}

const quoted = (node: NodeItem): string => `“${shapeName(node)}”`

/** What the new shape of a concept is called: the concept's own label, as by every door. */
function madeName(concept: string): string {
  return conceptById(concept)?.label ?? concept
}

/** What an offer's button says to a screen reader and under a resting pointer: what a press will do. */
export function offerSays(says: string, concept: string, way: 'out' | 'in' | 'round', host: NodeItem): string {
  const made = `“${madeName(concept)}”`
  if (way === 'round') return `${says}: draw a ${made} round ${quoted(host)}`
  return way === 'in' ? `${says}: add ${made} in front of ${quoted(host)}` : `${says}: add ${made}, connected to ${quoted(host)}`
}

/** What the offer that opens a list says under a resting pointer. */
export function listSays(host: NodeItem): string {
  return `Choose what starts ${quoted(host)}`
}

/** What the list of triggers is called. */
export function listLabel(host: NodeItem): string {
  return `What starts ${quoted(host)}`
}

/** What a row of the menu adds, said beside its word: "adds “Long-term memory”". */
export function rowAdds(concept: string, way: 'out' | 'in' | 'round'): string {
  return way === 'round' ? `draws a “${madeName(concept)}” round it` : `adds “${madeName(concept)}”`
}

/** What a shape does to the one its connector leads to, as a run reads the connector. */
const DOES_TO: Record<LinkRole, string> = { call: 'calls', uses: 'uses', flow: 'hands work to', link: 'is connected to' }

/**
 * Why a row of the menu is greyed: the shape that counts as the item already, and how; or the shape that stands
 * where the item would, in the line of the work: "It hands work to “Ali” already".
 */
export function whyHas(has: Has | InItsPlace): string {
  if (has.by === 'inItsPlace') return has.way === 'in' ? `${quoted(has.shape)} ${DOES_TO[has.reads]} it already` : `It ${DOES_TO[has.reads]} ${quoted(has.shape)} already`
  if (has.by === 'joined') return `${quoted(has.shape)} is connected already`
  return has.by === 'zone' ? `It stands in ${quoted(has.shape)} already` : `${quoted(has.shape)} stands beside it, not connected`
}

/** Why a trigger of the list is greyed. */
export function whyNoTrigger(led: LedInto, host: NodeItem): string {
  return led.by === 'same' ? `${quoted(led.shape)} leads into ${quoted(host)} already` : `${quoted(led.shape)} leads into ${quoted(host)}: add what starts work there`
}


/** Said once after an item was added that the shape leads to: "Added “Long-term memory”: “Ali” calls it." */
export function addedOut(made: NodeItem, host: NodeItem, role: LinkRole): string {
  return `Added ${quoted(made)}: ${quoted(host)} ${DOES_TO[role]} it.`
}

/** Said once after a trigger was added: where nothing led into the shape before, work starts at the trigger now. */
export function addedIn(made: NodeItem, host: NodeItem, first: boolean): string {
  return first ? `Added ${quoted(made)} in front of ${quoted(host)}: work starts there now.` : `Added ${quoted(made)}: it hands work to ${quoted(host)}.`
}

/** Said once after a zone was drawn round the shape. */
export function addedRound(made: NodeItem, host: NodeItem): string {
  return `Added a ${quoted(made)} round ${quoted(host)}.`
}
