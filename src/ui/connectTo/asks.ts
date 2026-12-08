import { nothingCalled } from '../../find/words'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { itemsOf, reachOf, whyOutOfHand } from '../find/drawingItems'
import { goToItem } from '../find/go'
import { offStage } from '../neighbours/map'
import { noMatch, shapeName } from '../wrap/words'
import type { Listing } from './choices'
import { connectTo, othersOf } from './commands'
import type { Ask } from './commands'
import { shapesOutOfReach } from './reach'
import { alreadyLeads, BY_NAME_DIALOG, BY_NAME_SEARCH, CONNECTS_NOTHING, dialogTitle, ENTER_CONNECTS, ENTER_GOES, GOES_NOWHERE, SEARCH } from './words'
import type { Barred } from './words'

/**
 * What the one dialog shows for each of the two things it is asked for: its words, what it lists and what
 * choosing a row does. The dialog's body (./ConnectToBody.tsx) draws whichever it is handed and knows neither.
 */
export interface Asked {
  title: string
  /** What the search field and the list are called. */
  search: string
  /** What Enter does, in a word, for the line of keys under the list. */
  enter: string
  /** What Enter does where the very name typed is of a shape that cannot be chosen (`ChoiceList.taken`). */
  nothing: string
  /** What the dialog says where what was typed finds no shape. */
  none: (typed: string) => string
  /**
   * Every shape that could be meant, so that a shape that exists is never said not to: the ones that cannot
   * be chosen are listed too, greyed, each saying why.
   */
  listing: Listing
  /** What choosing a row's shape does, once the dialog has closed. */
  choose: (id: ID) => void
}

/**
 * A shape to go to: every shape of the diagram, the ones already selected too. One that is on the stage and out
 * of hand (a locked, a dimmed or a faded layer) can be gone to and says why it will not be selected; one that
 * is not on the stage cannot.
 */
function shapeToGoTo(doc: ArchDocument): Asked {
  const index = itemsOf(doc)
  const reach = reachOf(doc)
  const barred = new Map<ID, Barred>()
  const reasons = new Map<ID, string>()
  for (const { id } of index.items) {
    const kept = reach(id)
    const why = whyOutOfHand(doc, id, kept)
    if (!why) continue
    reasons.set(id, why.row)
    if (offStage(kept)) barred.set(id, why)
  }
  return { title: BY_NAME_DIALOG, search: BY_NAME_SEARCH, enter: ENTER_GOES, nothing: GOES_NOWHERE, none: nothingCalled, listing: { index, barred, reasons }, choose: goToItem }
}

/**
 * A shape to connect the one in hand to: every other shape of the diagram; one the keyboard cannot reach, or
 * that a connector already leads to, cannot be chosen.
 */
function shapeToConnectTo(doc: ArchDocument, from: NodeItem): Asked {
  const name = shapeName(from)
  const index = { items: itemsOf(doc).items.filter((item) => item.id !== from.id) }
  const { joined } = othersOf(doc, from)
  const barred = shapesOutOfReach(doc)
  // Said before anything else of a shape: within reach or not, a second connector to it would not be drawn.
  for (const { id, node } of index.items) if (joined.has(id)) barred.set(id, alreadyLeads(name, shapeName(node)))
  return {
    title: dialogTitle(name),
    search: SEARCH,
    enter: ENTER_CONNECTS,
    nothing: CONNECTS_NOTHING,
    none: noMatch,
    listing: { index, barred, reasons: new Map() },
    choose: (to) => connectTo(from.id, to),
  }
}

/**
 * What the dialog shows now for what it was opened to ask.
 * @param from the shape that was in hand when "Connect this shape to…" opened it
 * @returns null where that shape is gone (a live change took it): there is nothing left to ask
 */
export function asked(ask: Ask, doc: ArchDocument, from: NodeItem | undefined): Asked | null {
  if (ask === 'shapeByName') return shapeToGoTo(doc)
  return from ? shapeToConnectTo(doc, from) : null
}
