import { addHomeLoopBetween, endTakenFrom } from '../../commands/defs/homeLoop'
import { ADDS_NOTHING, ENTER_ADDS, loopAlready, dialogTitle as loopDialogTitle, SEARCH as LOOP_SEARCH } from '../../commands/defs/homeLoopWords'
import { nothingCalled } from '../../find/words'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { asPhaseDraws, itemsOf, reachOf, whyOutOfHand } from '../find/drawingItems'
import { goToItem } from '../find/go'
import { openShapes } from '../chrome/leanStands'
import { offStage } from '../neighbours/map'
import { noMatch, shapeName } from '../wrap/words'
import type { HandsOn, Listing } from './choices'
import { connectTo, othersOf } from './commands'
import type { Ask } from './commands'
import { shapesOutOfReach } from './reach'
import { ADD_INSTEAD, ADD_INSTEAD_HINT, alreadyLeads, BY_NAME_DIALOG, BY_NAME_SEARCH, CONNECTS_NOTHING, dialogTitle, ENTER_ADDS_A_SHAPE, ENTER_CONNECTS, ENTER_GOES, GOES_NOWHERE, SEARCH } from './words'
import type { Barred } from './words'

/**
 * What the one dialog shows for each of the three things it is asked for: its words, what it lists and what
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
  /** The last row, in a dialog that has one: it hands what was typed to another list and chooses no shape. */
  handsOn?: HandsOver
}

/** A last row that hands what was typed to another list. */
export interface HandsOver extends HandsOn {
  /** What Enter does on the row, in a word, for the line of keys under the list. */
  enter: string
  /** Opens the other list with what was typed in its field, once the dialog has closed. */
  open: (typed: string) => void
}

/** The last row of “Go to”: the list that adds a shape opens with what was typed, and nothing is added by that. */
const ADDS_INSTEAD: HandsOver = { name: ADD_INSTEAD, hint: ADD_INSTEAD_HINT, enter: ENTER_ADDS_A_SHAPE, open: (typed) => void openShapes(typed) }

/**
 * A shape to go to: every shape of the diagram, the ones already selected too. One that is on the stage and out
 * of hand (a locked, a dimmed or a faded layer) can be gone to and says why it will not be selected; one that
 * is not on the stage cannot. Where the list that adds a shape can be opened, the last row hands the typing to it.
 */
function shapeToGoTo(doc: ArchDocument, adds: boolean): Asked {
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
  return { title: BY_NAME_DIALOG, search: BY_NAME_SEARCH, enter: ENTER_GOES, nothing: GOES_NOWHERE, none: nothingCalled, listing: { index, barred, reasons }, choose: goToItem, ...(adds ? { handsOn: ADDS_INSTEAD } : {}) }
}

/** What the shape in hand is called: as its row would call it, by the name that the phase in hand draws. */
const nameInHand = (doc: ArchDocument, { id }: NodeItem): string => shapeName(asPhaseDraws(doc).nodes[id])

/**
 * Every shape of the diagram but the one in hand. One the keyboard cannot reach cannot be chosen, nor one that
 * the ask itself bars.
 * @param whyNot why the ask bars a shape, where it does
 */
function everyOtherShape(doc: ArchDocument, from: NodeItem, whyNot: (to: NodeItem) => Barred | undefined): Listing {
  const index = { items: itemsOf(doc).items.filter((item) => item.id !== from.id) }
  const barred = shapesOutOfReach(doc, asPhaseDraws(doc))
  // What the ask says of a shape is said before its reach: within reach or not, nothing would be made to it.
  for (const { id, node } of index.items) {
    const why = whyNot(node)
    if (why) barred.set(id, why)
  }
  return { index, barred, reasons: new Map() }
}

/**
 * A shape to connect the one in hand to: every other shape of the diagram; one the keyboard cannot reach, or
 * that a connector already leads to, cannot be chosen.
 */
function shapeToConnectTo(doc: ArchDocument, from: NodeItem): Asked {
  const name = nameInHand(doc, from)
  const { joined } = othersOf(doc, from)
  return {
    title: dialogTitle(name),
    search: SEARCH,
    enter: ENTER_CONNECTS,
    nothing: CONNECTS_NOTHING,
    none: noMatch,
    listing: everyOtherShape(doc, from, (to) => (joined.has(to.id) ? alreadyLeads(name, shapeName(to)) : undefined)),
    choose: (to) => connectTo(from.id, to),
  }
}

/**
 * The shape a loop goes to from the one in hand: every other shape and zone of the diagram; one the keyboard
 * cannot reach, or one that a loop from the shape in hand already runs to, cannot be chosen.
 */
function shapeToLoopTo(doc: ArchDocument, from: NodeItem): Asked {
  const name = nameInHand(doc, from)
  const taken = endTakenFrom(doc, from.id)
  const whyNot = (to: NodeItem): Barred | undefined => (taken(to) ? loopAlready(name, shapeName(to)) : undefined)
  return {
    title: loopDialogTitle(name),
    search: LOOP_SEARCH,
    enter: ENTER_ADDS,
    nothing: ADDS_NOTHING,
    none: noMatch,
    listing: everyOtherShape(doc, from, whyNot),
    choose: (to) => addHomeLoopBetween(from.id, to),
  }
}

/**
 * What the dialog shows now for what it was opened to ask.
 * @param from the shape that was in hand when "Connect this shape to…" or "Add a loop" opened it
 * @param adds whether the list that adds a shape can be opened from here: “Go to” alone has a row for it
 * @returns null where that shape is gone (a live change took it): there is nothing left to ask
 */
export function asked(ask: Ask, doc: ArchDocument, from: NodeItem | undefined, adds: boolean): Asked | null {
  if (ask === 'shapeByName') return shapeToGoTo(doc, adds)
  if (!from) return null
  return ask === 'loopTo' ? shapeToLoopTo(doc, from) : shapeToConnectTo(doc, from)
}
