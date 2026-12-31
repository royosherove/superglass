import { nameInMarksWhole } from '../../api/labelSaid'
import { conceptById, runsLike } from '../../model/defaults'
import type { InItsPlace, LedInto } from '../../model/goesWith'
import type { Has } from '../../model/hasAlready'
import { kindName } from '../../model/shapeWords'
import type { LinkRole, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { shapeOnStage } from '../../store/shapeOnStage'
import { shapeName } from '../wrap/words'

/**
 * Every word of the offers beside a new shape and of the menu "Add what goes with this shape…": the command's
 * row in the list, why it is greyed, what a greyed row of the menu says, and the message after a choice. One
 * place, so that the offers, the menu and their tests say the same. A shape is called what the stage calls it now.
 */

export const TITLE = 'Add what goes with this shape…'
export const HINT = 'A memory, a trigger, a worker: added and connected for you'
export const KEYWORDS = 'recommended suggest attach offers usually goes with'

/** The switch of the offers beside a new shape, as the list of commands names it. */
export const SWITCH_TITLE = 'Offer what goes with an added shape'
export const SWITCH_HINT = 'Beside a shape you just added, in Build of AI factory'
export const SWITCH_KEYWORDS = 'offers do not offer stop offering turn off on hide recommended suggestions beside checkbox'
/** The last row of the list that the offer "More…" opens: it turns the offers off. */
export const STOP_OFFERING = 'Do not offer these again'

/** Said once when the offers are turned on: where they stand. */
export const OFFERS_ON_SAID = 'Offers are on: what goes with a new shape is offered beside it, in Build of AI factory.'

/**
 * Said once when the offers are turned off: the list is still there, and which command brings the offers back.
 * @param listKey the key of the list as the app prints it in a sentence on this machine, or nothing where it has none
 */
export function offersOffSaid(listKey: string): string {
  return `Nothing is offered beside a new shape any more. “${TITLE}”${listKey} still opens the list; the command “${SWITCH_TITLE}” brings the offers back.`
}

/** What the menu of every row is called for a screen reader. */
export const MENU_LABEL = 'What goes with this shape'
/** The offer that opens that menu. */
export const MORE = 'More…'

/** Why the command is greyed: nothing, several shapes or a connector is selected. */
export const SELECT_ONE = 'Select one shape first'

/** Why the command is greyed for a shape the table has no row for: "Nothing usually goes with a queue". */
export function nothingGoesWith(node: NodeItem): string {
  return `Nothing usually goes with ${nameInMarksWhole(kindName(node))}`
}

/** A shape of the open diagram as a sentence names it: in marks, by the name that the stage draws. */
export const quoted = (node: NodeItem): string => nameInMarksWhole(shapeName(shapeOnStage(useDoc.getState().doc, node)))

/** What the new shape of a concept is called: the concept's own label, as by every door. */
function madeName(concept: string): string {
  return conceptById(concept)?.label ?? concept
}

/** What a shape does to the one its connector leads to, as a run reads the connector. */
const DOES_TO: Record<LinkRole, string> = { call: 'calls', uses: 'uses', flow: 'hands work to', link: 'is connected to' }

/**
 * What an offer's button says to a screen reader and under a resting pointer: what a press will do. An item
 * that leads into the shape stands in front of it where it hands its work in; one that a run reads another way
 * is said by what it does to the shape.
 * @param reads what a run reads the new connector as, as the row says it
 */
export function offerSays(says: string, concept: string, way: 'out' | 'in' | 'round', reads: LinkRole | null, host: NodeItem): string {
  const made = nameInMarksWhole(madeName(concept))
  if (way === 'round') return `${says}: draw a ${made} round ${quoted(host)}`
  if (way === 'out') return `${says}: add ${made}, connected to ${quoted(host)}`
  return reads === null || reads === 'flow' ? `${says}: add ${made} in front of ${quoted(host)}` : `${says}: add ${made}, which ${DOES_TO[reads]} ${quoted(host)}`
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
  return way === 'round' ? `draws a ${nameInMarksWhole(madeName(concept))} round it` : `adds ${nameInMarksWhole(madeName(concept))}`
}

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

/**
 * Said once after an item was added that leads into the shape: what the item does to the shape, as a run reads
 * the connector; or, for an item that starts work where nothing handed work into the shape before, that work
 * starts at the item now.
 */
export function addedIn(made: NodeItem, host: NodeItem, role: LinkRole, startsWork: boolean): string {
  return startsWork ? `Added ${quoted(made)} in front of ${quoted(host)}: work starts there now.` : `Added ${quoted(made)}: it ${DOES_TO[role]} ${quoted(host)}.`
}

/**
 * What is still to draw at a new shape that decides, by the way it was joined: Build names the same at the
 * shape until it is drawn. A guardrail denies some of the work and an evaluator fails some.
 */
const STILL_TO_DRAW: Record<string, Partial<Record<'out' | 'in', string>>> = {
  guardrail: {
    in: 'what starts work at the guardrail, and where denied work goes',
    out: 'where the guardrail hands work on, and where denied work goes',
  },
  evaluator: { out: 'where failed work goes' },
}

/** The sentence that ends the message after a shape that decides was added; null after every other shape. */
export function stillToDraw(made: NodeItem, way: 'out' | 'in'): string | null {
  const like = made.concept === undefined ? undefined : runsLike(made.concept)
  const left = like !== undefined && Object.hasOwn(STILL_TO_DRAW, like) ? STILL_TO_DRAW[like][way] : undefined
  return left === undefined ? null : `Still to draw: ${left}.`
}

/** Said once after a zone was drawn round the shape. */
export function addedRound(made: NodeItem, host: NodeItem): string {
  return `Added a ${quoted(made)} round ${quoted(host)}.`
}
