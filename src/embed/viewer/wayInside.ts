import { create } from 'zustand'
import { canEnter, contentOf, subDiagramsOf } from '../../model/diagrams'
import { homeLoopsOf } from '../../model/homeLoop'
import type { ArchDocument, ID, SubDiagram } from '../../model/types'
import { clicksInsideAreAnsweredBy } from '../../scene/clickGoesInside'
import { closeDiagram, openDiagramOf } from '../../scene/diagramTransition'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { ViewMode } from '../../store/uiStore'
import { SENTENCES } from '../loader/viewerSentences.ts'
import { INSIDE_WORDS } from './insideWords'
import { overTheBound } from './stillBound'
import { routesPastTheBound } from './stillRoutes'

/**
 * The way of a reader into the diagram inside a shape, and out of it: the one place of the still stage that
 * answers a press which goes inside.
 *
 * The drawing is held read only, and the two moves change the place in it alone (`holdReadOnly`). A diagram
 * is never made: a shape that holds none, and a shape that links to a diagram which the drawing does not
 * carry, are passed by, and nothing is asked of anybody. A diagram inside is held to the bounds of the still
 * stage as the top diagram is, before the move: to its counts (./stillBound.ts), then to the search steps of
 * its routes, which are worked out in slices that hand the thread back to the page (./stillRoutes.ts). Past a
 * bound nothing moves, and the reader is told why in one line (`useWayInside`), which the plate shows
 * (./insidePlate.tsx). The routes of one diagram are asked at a time: of the presses that come meanwhile the
 * last is kept and answered when that check has ended, and the press before it then makes no move. The moves
 * are the app's own (src/scene/diagramTransition.ts).
 */

/** Why a press opened nothing, as the reader is told it. Each saying is a new one, the same line said again too. */
interface Unopened {
  line: string
}

/** What the reader is told of the last press that opened nothing, until it is taken back. */
export const useWayInside = create<{ unopened?: Unopened }>(() => ({}))

/** Takes back the line of a press that opened nothing. */
export const takeBack = (): void => useWayInside.setState({ unopened: undefined })

/** Tells the reader why their press opened nothing. Answers that the stage does not show the diagram. */
function unopenedBecause(line: string): false {
  useWayInside.setState({ unopened: { line } })
  return false
}

/**
 * Whether a diagram inside is shown from its start view, as to a person who goes inside on the canvas of the
 * app: only where the block asks no view.
 */
let fromStart = true

/**
 * Has the still stage answer a press on the mark that a shape with a diagram inside wears, from here on.
 * `asked` is the view that the block asks: it holds inside too, so no start view of a diagram inside is taken
 * then, and the diagram is framed in the view that stands.
 */
export function readerGoesInside(asked?: ViewMode): void {
  fromStart = asked === undefined
  clicksInsideAreAnsweredBy((_click, nodeId) => void goInside(nodeId))
}

/** How many presses have come, and the answer to the last of them that had its turn: the next has its turn after it. */
let presses = 0
let turn: Promise<boolean> = Promise.resolve(false)

/** The diagrams inside whose routes were found past the bound: a press more on their shape is answered from here. */
const pastTheBound = new WeakSet<SubDiagram>()

/**
 * Goes into the diagram inside a shape of the open diagram. Answers whether the stage now shows it, and never
 * throws: where the routes of the diagram cannot be worked out the reader stays and is told, as at the top
 * diagram, that it cannot be shown.
 *
 * A press has its turn when the press before it is answered, and stands only while it is the last press and
 * the reader still is where they pressed: one who pressed again, or went out while the routes were asked,
 * stays where that took them and is told nothing of the press that stands no more.
 */
export function goInside(nodeId: ID): Promise<boolean> {
  const press = ++presses
  const { doc } = useDoc.getState()
  const stands = (): boolean => press === presses && useDoc.getState().doc === doc
  takeBack()
  turn = turn.then(() => stands() && answerTo(doc, nodeId, stands)).catch(() => stands() && unopenedBecause(SENTENCES['no diagram']))
  return turn
}

/**
 * The answer to a press on a shape of `doc`, the open diagram. The routes are asked of the diagram as the
 * store will hold it once it is open, with the same shapes and connectors: the stage that draws it then finds
 * them made.
 */
async function answerTo(doc: ArchDocument, nodeId: ID, stands: () => boolean): Promise<boolean> {
  const held = doc.nodes[nodeId]?.explodesTo
  const inside = held === undefined ? undefined : subDiagramsOf(doc)[held]
  if (!inside) return false
  if (!canEnter(doc, nodeId)) return unopenedBecause(INSIDE_WORDS.here)
  if (pastTheBound.has(inside) || overTheBound(inside, homeLoopsOf(inside).length)) return unopenedBecause(SENTENCES['too long'])
  const past = await routesPastTheBound({ ...doc, ...contentOf(inside) })
  if (past) pastTheBound.add(inside)
  if (!stands()) return false
  return past ? unopenedBecause(SENTENCES['too long']) : openDiagramOf(nodeId, { create: false, fromStart })
}

/**
 * Comes out of the open diagram, one level. The app selects the shape that was left; a reader selects
 * nothing, so the selection is as it was before they went in: none. Answers false at the top diagram.
 */
export async function goOut(): Promise<boolean> {
  takeBack()
  const out = await closeDiagram()
  if (out) useUI.getState().clearSelection()
  return out
}
