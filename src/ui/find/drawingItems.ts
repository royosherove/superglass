import type { Found } from '../../find/find'
import { indexItems } from '../../find/items'
import type { DocumentIndex, Said } from '../../find/items'
import { rowSays } from '../../find/words'
import type { RowSays } from '../../find/words'
import { layerById } from '../../model/layers'
import type { ArchDocument, ID } from '../../model/types'
import { isNodeShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { keptFromHand } from '../connectTo/reach'
import { outOfReach } from '../connectTo/words'
import type { Barred, Obstacle } from '../connectTo/words'
import { offStage } from '../neighbours/map'
import { whereItIs } from '../phases/hold'
import { everydayWords } from '../rail/library'
import { asRead, shapeName } from '../wrap/words'

/**
 * What the window's side knows of the drawing for the finder (src/find): the items of the open diagram and of
 * the document's other drawings, gathered once a document, and what keeps a hand from each item of the open
 * diagram now. The list of commands and the dialog "Go to" both ask here, so both find the same items and say
 * the same of them.
 */

/** The library's everyday words and the order a person reads a diagram in: each from its one place. */
const SAID: Said = { words: everydayWords, order: asRead }

const kept = new WeakMap<ArchDocument, DocumentIndex>()

/**
 * The items of the open diagram and of the document's other drawings, gathered once for a document and kept
 * while it is that document: every change makes another, so what is kept is never out of date.
 */
export function itemsOf(doc: ArchDocument): DocumentIndex {
  let index = kept.get(doc)
  if (!index) {
    index = indexItems(doc, SAID)
    kept.set(doc, index)
  }
  return index
}

/** What keeps a hand from an item of the open diagram, by its id: null for one in hand. */
export type Reach = (id: ID) => Obstacle | null

/**
 * What keeps a hand from each shape of the open diagram NOW. Asked once an opening of the list or the dialog
 * and once a change of the document, never once a key: it walks every shape.
 */
export function reachOf(doc: ArchDocument): Reach {
  const keptFrom = keptFromHand(doc)
  const obstacles = new Map(Object.values(doc.nodes).map((node) => [node.id, keptFrom(node)]))
  return (id) => obstacles.get(id) ?? null
}

/**
 * True for a shape that is not showing ONLY BECAUSE THE PHASE IN HAND DOES NOT HAVE IT (the store's `shownBy` at 'phase'): it can be gone to all the same:
 * the pick selects it, and the phases' hold then moves the phase to where the shape comes in and says so. Not in front of a
 * room, where a going selects nothing; and never a shape of a hidden layer, or one that a person's "Show only" left out.
 */
export function leftOutByThePhase(kept: Obstacle | null, id: ID): boolean {
  const { shownBy, presenting } = useUI.getState()
  return kept === 'away' && shownBy === 'phase' && !presenting && !isNodeShown(id)
}

/** Whether an item cannot be gone to: it is not on the stage (a hidden layer, left out by "Show only"), but for what the phase in hand leaves out. */
export const awayBy =
  (reach: Reach) =>
  (id: ID): boolean =>
    offStage(reach(id)) && !leftOutByThePhase(reach(id), id)

/** Why a shape is out of hand, in the app's own words; null for one in hand, or one that is gone. */
export function whyOutOfHand(doc: ArchDocument, id: ID, obstacle: Obstacle | null): Barred | null {
  const node = doc.nodes[id]
  return node && obstacle !== null ? outOfReach(obstacle, shapeName(node), layerById(doc, node.layerId)?.name.trim() ?? '') : null
}

/** What the row of a found item says, with why it is out of hand where it is. */
export function saysOf(doc: ArchDocument, found: Found, reach: Reach): RowSays {
  const { id } = found.item
  // What the phase in hand leaves out is said by where it is ("Comes in with “Pilot”"): a pick of it goes there.
  return rowSays(found, leftOutByThePhase(reach(id), id) ? whereItIs(doc, id) : whyOutOfHand(doc, id, reach(id))?.row)
}
