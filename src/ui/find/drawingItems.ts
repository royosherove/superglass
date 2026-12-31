import type { Found } from '../../find/find'
import { indexItems } from '../../find/items'
import type { DocumentIndex, Said } from '../../find/items'
import { rowSays } from '../../find/words'
import type { RowSays } from '../../find/words'
import { layerById } from '../../model/layers'
import { withShapesAsOf } from '../../model/phases'
import type { ArchDocument, ID } from '../../model/types'
import { isNodeShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { keptFromHand } from '../connectTo/reach'
import { outOfReach } from '../connectTo/outOfReach'
import type { Barred, Obstacle } from '../connectTo/words'
import { offStage } from '../neighbours/map'
import { whereItIs } from '../phases/hold'
import { everydayWords } from '../rail/library'
import { asRead, shapeName } from '../wrap/words'

/**
 * What the window's side knows of the drawing for the finder (src/find): the items of the open diagram and of
 * the document's other drawings, gathered once a document and a phase in hand, and what keeps a hand from each item of the open
 * diagram now. The list of commands and the dialog "Go to" both ask here, so both find the same items and say
 * the same of them.
 */

/** The library's everyday words and the order a person reads a diagram in: each from its one place. */
const SAID: Said = { words: everydayWords, order: asRead }

/** A document as a phase draws it, and what the finder gathered of it once it was asked. */
interface UnderPhase {
  drawn: ArchDocument
  items?: DocumentIndex
}

const kept = new WeakMap<ArchDocument, Map<ID | null, UnderPhase>>()

/** What is kept of a document for the phase in hand, for as long as it is that document: every change makes another, so what is kept is never out of date. */
function underPhase(doc: ArchDocument): UnderPhase {
  const phase = useUI.getState().phaseHolds?.phase ?? null
  const ofDoc = kept.get(doc) ?? new Map<ID | null, UnderPhase>()
  const known = ofDoc.get(phase)
  if (known) return known
  const made: UnderPhase = { drawn: withShapesAsOf(doc, phase) }
  kept.set(doc, ofDoc.set(phase, made))
  return made
}

/**
 * The document with the shapes of its open diagram as the phase in hand draws them; the document itself where
 * none is in hand. What the step of a told story has a shape wear is not of the finder: a name that lasts for a
 * step is not looked for. The dialogs that list these items call their shapes by this too.
 */
export const asPhaseDraws = (doc: ArchDocument): ArchDocument => underPhase(doc).drawn

/**
 * The items of the open diagram and of the document's other drawings, gathered once for a document and the phase
 * in hand. A shape is the one that the phase draws, by its name there, and is found by the name it starts with
 * too.
 */
export function itemsOf(doc: ArchDocument): DocumentIndex {
  const of = underPhase(doc)
  return (of.items ??= indexItems(doc, SAID, of.drawn))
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

/** Why a shape is out of hand, in the app's own words, by the name that the phase in hand draws; null for one in hand, or one that is gone. */
export function whyOutOfHand(doc: ArchDocument, id: ID, obstacle: Obstacle | null): Barred | null {
  const node = asPhaseDraws(doc).nodes[id]
  return node && obstacle !== null ? outOfReach(obstacle, shapeName(node), layerById(doc, node.layerId)?.name.trim() ?? '') : null
}

/** What the row of a found item says, with why it is out of hand where it is. */
export function saysOf(doc: ArchDocument, found: Found, reach: Reach): RowSays {
  const { id } = found.item
  // What the phase in hand leaves out is said by where it is ("Comes in with “Pilot”"): a pick of it goes there.
  return rowSays(found, leftOutByThePhase(reach(id), id) ? whereItIs(doc, id) : whyOutOfHand(doc, id, reach(id))?.row)
}
