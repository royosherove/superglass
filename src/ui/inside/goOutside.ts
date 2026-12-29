import { keyHint, toast } from '../../commands/context'
import { getCommand } from '../../commands/registry'
import { inReadingOrder } from '../../factory/engine/readingOrder'
import { breadcrumbs } from '../../model/diagrams'
import type { ArchDocument, ID } from '../../model/types'
import { useDiagramTransition } from '../../scene/diagramTransition'
import { nearestTo } from '../../scene/inside/rimLayout'
import type { RimArrow } from '../../scene/inside/rimLayout'
import { drawnRim } from '../../scene/inside/rimSource'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { Place } from '../../visited/history'
import { itemsLeft, openWay, standingOf } from '../../visited/standing'
import { saidOf } from '../../visited/words'
import { firstPressBy } from '../neighbours/secondPress'
import { goToItems } from '../visited/go'
import { addVisit, reachNow } from '../visited/keeper'
import { contentAt, nameOf } from './ends'
import { sayLeft } from './leftSays'
import type { OutsidePress, OutsideWay } from './outsideDoor'
import { shapeThere } from './shapeThere'
import { arrivedWords, leftWords, noReturnWords, otherEnd, OUTSIDE_GONE } from './words'

/**
 * THE ONE DOOR out of a diagram inside a shape, to a shape of the diagram above that a connector leads to:
 * the rim arrow and the name on its plate, the first row of its list, the command, the small map's outside
 * tile and the line that leaves all go through here, so the going is written once.
 *
 * The open diagram closes and the person stands at the outside shape, selected alone and in view. Nothing is
 * written to the drawing and Undo gains no step. ONE "Go back" returns inside: before it leaves, the going
 * takes a place of the inside as visited (`placeToComeBackTo`), and the going itself is one place more
 * (`goToItems`). One press is one level: the going stops at the outside shape, also where that shape holds a
 * diagram of its own.
 */

/** The command whose press returns inside: its name and its chord are read from it, never typed. */
const BACK = 'visited.back'

/** True once a going has shown its message since the page was loaded: it teaches the way back once. */
let told = false

/** Before a room and in a capture nothing goes: no rim arrow is drawn there, so there is no link. */
export function nothingGoes(): boolean {
  const ui = useUI.getState()
  return ui.presenting || ui.exporting
}

function placeOf(doc: ArchDocument, nodeIds: readonly ID[], edgeIds: readonly ID[] = []): Place {
  const items = { nodeIds: [...nodeIds], edgeIds: [...edgeIds] }
  return { drawing: doc.id, way: openWay(doc), ...items, said: saidOf(doc, items) }
}

/**
 * The place of the open diagram that "Go back" returns to, taken as visited before the diagram is left: the
 * first of these that a hand can light (the visited places' own question, `standingOf`; a place on a hidden, a
 * locked or a dimmed layer would be passed over): the caller's shape; what is selected, whoever selected it
 * (a story's, an Undo's or a program's selection was never taken as a visit); the shape the end says; the
 * shape the app chooses; the shape nearest the rim arrow (of two as near, the first as read). Null where no
 * shape of the inside can be lit.
 */
function placeToComeBackTo(doc: ArchDocument, arrow: RimArrow | undefined, from: ID | undefined): Place | null {
  const reach = reachNow()
  const stands = (place: Place): boolean => standingOf(place, doc, reach) === 'there'
  const selected = itemsLeft(useUI.getState().selection, doc)
  const named = [from, arrow?.said, arrow?.chosen].map((id) => (id ? placeOf(doc, [id]) : null))
  const first = [named[0], placeOf(doc, selected.nodeIds, selected.edgeIds), named[1], named[2]].find((place) => place !== null && stands(place))
  if (first) return first
  const lit = inReadingOrder(doc).filter((node) => stands(placeOf(doc, [node.id])))
  const nearest = arrow ? nearestTo(lit, arrow.inner) : lit[0]
  return nearest ? placeOf(doc, [nearest.id]) : null
}

/**
 * Leaves the open diagram for the shape at the other end of `way`, in the diagram above. `from` is the shape
 * of the inside the caller was at (a card's shape, the selected shape of the command), `press` the pointer's
 * event where a pointer made the going (a second press at that place then does nothing for as long as a double
 * click takes), `slipped` whether that press travelled before it came up (a drag that fell short: the message
 * is then shown every time, so that nobody is thrown out without a word).
 *
 * False, with nothing done: where no diagram inside is open, where the connector or the outside shape is gone
 * (it says so), while another change of diagram runs, while presenting and in a capture.
 */
export function goOutside(way: OutsideWay, from?: ID, press?: OutsidePress, slipped = false): boolean {
  const { doc } = useDoc.getState()
  const above = doc.openDiagramId ? contentAt(doc, 'above') : null
  if (!above || nothingGoes()) return false
  const edge = above.edges[way.edgeId]
  const outside = edge && above.nodes[edge[otherEnd(way.end)].nodeId]
  if (!outside) {
    toast(OUTSIDE_GONE)
    return false
  }
  if (!useDiagramTransition.getState().steady) return false
  const ui = useUI.getState()
  const arrow = drawnRim(doc, ui.appMode === 'factory', ui.activeLayerId).find((one) => one.edgeId === way.edgeId && one.end === way.end)
  const back = placeToComeBackTo(doc, arrow, from)
  if (back) addVisit(back)
  if (!goToItems({ way: openWay(doc).slice(0, -1), nodeIds: [outside.id], edgeIds: [] })) return false
  if (press) firstPressBy(press)
  const crumbs = breadcrumbs(doc)
  const name = nameOf(shapeThere(doc, outside))
  const title = getCommand(BACK)?.title ?? ''
  sayLeft(leftWords(crumbs[crumbs.length - 1].name, name, crumbs[crumbs.length - 2].name, title, back !== null))
  if (!back) toast(noReturnWords(name, title))
  else if (!told || slipped) {
    toast(arrivedWords(name, title, keyHint(BACK)))
    told = true
  }
  return true
}
