import { create } from 'zustand'
import { canEnter, contentOf, subDiagramsOf } from '../../model/diagrams'
import { homeLoopsOf } from '../../model/homeLoop'
import type { ArchDocument, ID, SubDiagram } from '../../model/types'
import { closeDiagram, openDiagramOf } from '../../scene/diagramTransition'
import { handToTheStage } from '../../scene/readersStage'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { ViewMode } from '../../store/uiStore'
import { SENTENCES } from '../loader/viewerSentences.ts'
import { boxesThatCome, boxesThatStand, boxesThatStay } from './card/whatStands'
import { hearTheFrame } from './frameHearing'
import { INSIDE_WORDS } from './insideWords'
import { overTheBound, ROUTE_STEPS_BOUND } from './stillBound'
import { byATask, routesPastTheBound } from './stillRoutes'

/**
 * The way of a reader into the diagram inside a shape, and out of it: the one place of the still stage that
 * answers a press which goes inside. It is handed to the stage (`readerGoesInside`), and the press of a person
 * asks for it there before anything else (src/ui/linked/goInside.ts): the mark in the corner of a shape and
 * the small model over it both end here.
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
 *
 * Whether a diagram inside would be shown is one question (`insideWouldShow`). The way in asks it before its
 * move. The stage asks it before it makes the small model of a diagram inside for a pointer at rest
 * (src/scene/miniature): it is handed to the stage with the leave of the frame and with the boxes of what
 * stands over the stage, which the model keeps clear of (`readerGoesInside`), since the parts of the stage
 * import no file of the viewer. The stage says with its question whether the rest that asked still stands:
 * the work for a rest that is over stops where it next hands the thread back. A press always gets its answer,
 * and before any rest: of the rests the last alone waits, and the one that is worked on leaves its turn to a
 * press where it next hands the thread back.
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

/** How long the marks of the shapes that hold a diagram beat after the first picture, in milliseconds, and how much they grow. A stage at rest draws no picture, so there they stand still. */
export const MARKS_BEAT = 12_000
const BEAT = 1200
const SWELL = 0.35
let beatsFrom: number | undefined

/** The size of the marks now. They beat while the diagram plays: only then a picture follows that brings them back to rest. They are at rest once the reader has pressed one, and for whoever asked for less motion. */
function markSwells(): number {
  beatsFrom ??= performance.now()
  const since = performance.now() - beatsFrom
  if (presses > 0 || since > MARKS_BEAT || !useSim.getState().playing || matchMedia('(prefers-reduced-motion: reduce)').matches) return 1
  return 1 + SWELL * Math.sin((Math.PI * (since % BEAT)) / BEAT)
}

/**
 * Has the still stage answer a press that goes inside a shape, from here on.
 * `asked` is the view that the block asks: it holds inside too, so no start view of a diagram inside is taken
 * then, and the diagram is framed in the view that stands.
 */
export function readerGoesInside(asked?: ViewMode): void {
  fromStart = asked === undefined
  handToTheStage({
    goesInside: goInside,
    markSwells,
    showsInside: async (doc, nodeId, waits) => (await insideWouldShow(doc, nodeId, waits)) === 'shown',
    pointerLeaves: (left) => hearTheFrame(window, { away: left }),
    stands: () => boxesThatStand(document),
    stays: () => boxesThatStay(document),
    comes: () => boxesThatCome(document),
  })
}

/** How many presses have come, and the answer to the last of them that had its turn: the next has its turn after it. */
let presses = 0
let turn: Promise<boolean> = Promise.resolve(false)

/** The diagrams inside whose routes were found past the bound: a question more about them is answered from here. */
const pastTheBound = new WeakSet<SubDiagram>()

/** What the still stage answers of the diagram inside a shape: it would show it, the shape holds none, the diagram is one that the reader is in already, or it is past a bound. */
export type Inside = 'shown' | 'none' | 'open' | 'too large'

/** A question in the line. `waits` is the word of a rest; a question with none is a press's, or asked as a press asks. */
interface Asked {
  doc: ArchDocument
  nodeId: ID
  waits?: () => boolean
  answer: (inside: Inside) => void
  fail: (why: unknown) => void
}

/** The line: the questions of presses in the order they came, the question of the last rest, and whether one has its turn now. */
const pressed: Asked[] = []
let rested: Asked | null = null
let atWork = false

/** What a question fails with once nobody waits for its answer. It has answered nothing; the router keeps what was worked out. */
const NOBODY_WAITS = new Error('Nobody waits any more for the answer about the diagram inside the shape.')

/** What takes the question of a rest off its turn: a press waits. The question then waits again, and is asked anew. */
const A_PRESS_WAITS = new Error('A press has its turn before the question of a rest.')

/**
 * Hands the thread back as the routes do. The work for a rest then stops where nobody waits for it any more,
 * and leaves its turn where a press waits; the work for a press goes on.
 */
const handBackFor = (waits?: () => boolean) => async (): Promise<void> => {
  await byATask()
  if (!waits) return
  if (!waits()) throw NOBODY_WAITS
  if (pressed.length > 0) throw A_PRESS_WAITS
}

/** Answers the questions of the line one at a time until none waits: every press before the rest. */
async function answerInTurn(): Promise<void> {
  atWork = true
  for (let next = pressed.shift() ?? rested; next; next = pressed.shift() ?? rested) {
    if (next === rested) rested = null
    try {
      next.answer(await answerAbout(next))
    } catch (why) {
      // The rest that left its turn to a press waits again, unless a later rest waits by now.
      if (why === A_PRESS_WAITS && !rested) rested = next
      else next.fail(why === A_PRESS_WAITS ? NOBODY_WAITS : why)
    }
  }
  atWork = false
}

/**
 * Whether the still stage would show the diagram inside a shape of `doc`, the open diagram. It answers and
 * tells the reader nothing. One question has its turn at a time, so the routes of a diagram are never worked
 * out twice side by side: a question that comes while another is answered finds, in its turn, the route of
 * every connector that the first worked out.
 *
 * `waits` is the word of a rest: it says whether whoever asked still waits for the answer. Where it says no
 * when the question has its turn, or after a slice of the routes, the question fails and no route more is
 * worked out: asked again, it takes the steps that were left. Of such questions the last alone waits: the one
 * that waited before it fails at once. A question with no such word is a press's: it is always waited for,
 * and has its turn before every rest.
 */
export function insideWouldShow(doc: ArchDocument, nodeId: ID, waits?: () => boolean): Promise<Inside> {
  return new Promise((answer, fail) => {
    const asked = { doc, nodeId, waits, answer, fail }
    if (waits) {
      rested?.fail(NOBODY_WAITS)
      rested = asked
    } else pressed.push(asked)
    if (!atWork) void answerInTurn()
  })
}

/** The diagram that a shape of `doc` holds. An id may be any word: the drawing's own entries alone are asked. */
function heldBy(doc: ArchDocument, nodeId: ID): SubDiagram | undefined {
  const held = Object.hasOwn(doc.nodes, nodeId) ? doc.nodes[nodeId].explodesTo : undefined
  return held !== undefined && Object.hasOwn(subDiagramsOf(doc), held) ? subDiagramsOf(doc)[held] : undefined
}

/**
 * Whether a shape of `doc`, the open diagram, holds a diagram that a reader could go into: one that the drawing
 * carries and that the reader is not in and did not come through. It asks no bound and no route, so a list may
 * ask it of every row: whether the still stage would show the diagram is the answer of a press (`goInside`).
 */
export const couldGoInside = (doc: ArchDocument, nodeId: ID): boolean => heldBy(doc, nodeId) !== undefined && canEnter(doc, nodeId)

/**
 * The routes are asked of the diagram as the store will hold it once it is open, with the same shapes and
 * connectors: the stage that draws it then finds them made, and so does the small model of it.
 */
async function answerAbout({ doc, nodeId, waits }: Asked): Promise<Inside> {
  if (waits && !waits()) throw NOBODY_WAITS
  const inside = heldBy(doc, nodeId)
  if (!inside) return 'none'
  if (!couldGoInside(doc, nodeId)) return 'open'
  if (pastTheBound.has(inside) || overTheBound(inside, homeLoopsOf(inside).length)) return 'too large'
  if (!(await routesPastTheBound({ ...doc, ...contentOf(inside) }, ROUTE_STEPS_BOUND, handBackFor(waits)))) return 'shown'
  pastTheBound.add(inside)
  return 'too large'
}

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

/** The answer to a press on a shape of `doc`, the open diagram: the move, or the line that says why there is none. */
async function answerTo(doc: ArchDocument, nodeId: ID, stands: () => boolean): Promise<boolean> {
  const inside = await insideWouldShow(doc, nodeId)
  if (inside === 'none' || !stands()) return false
  if (inside === 'open') return unopenedBecause(INSIDE_WORDS.here)
  return inside === 'too large' ? unopenedBecause(SENTENCES['too long']) : openDiagramOf(nodeId, { create: false, fromStart })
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
