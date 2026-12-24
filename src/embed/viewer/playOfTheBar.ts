import { useSim } from '../../sim/simStore'
import { whyNoLoopTravels } from '../../sim/loopsPlay'
import { flowsWouldPlay } from '../../sim/playsAlone'
import { prefersReducedMotion } from '../../scene/stage/sheets/pulse'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/**
 * Play for the reader of an embedded diagram: what Play of the Basic interface plays, with what the block
 * holds. Dots travel along the connectors that carry data, along the bands of a Sankey by their amounts, and
 * small arrowheads travel round the loops (src/sim/simStore.ts). It is a way of looking: the drawing is held
 * read only, nothing of it changes, and Stop takes every dot off the stage. It starts by itself only where the
 * block asks for it (`playByItself`).
 *
 * A scenario is not run. Its run is worked out by the engine of the AI factory interface, which the viewer
 * leaves out (src/embed/build/noRunEngine.ts): the engine and what draws a run would add 331,000 bytes to the
 * file. A drawing with scenarios plays the data flow of its connectors, as it does in Basic.
 *
 * Where the system of the reader asks for less motion the dots still travel, since the reader pressed Play for
 * them, without their tails, and no arrowhead travels round a loop: both as in the app.
 */

/** Whether a press of Play would set something in motion on the stage now: a dot, where the drawing lets one be alive, or an arrowhead round a loop. Nothing is seen to move where the reader took every layer off. */
function somethingWouldPlay(): boolean {
  const { layers, settings } = useDoc.getState().doc
  const { asideLayerIds } = useUI.getState()
  if (!layers.some(({ id, visible }) => visible && !asideLayerIds.includes(id))) return false
  return (settings.sim.maxPackets > 0 && flowsWouldPlay()) || whyNoLoopTravels() === null
}

/** Whether the bar has the control: something would play, or plays still. */
export const playOffered = (): boolean => useSim.getState().playing || somethingWouldPlay()

/** Told at each press of Play or Stop whether the diagram plays from then on. */
let readerTurned: ((plays: boolean) => void) | undefined
/** The reader has pressed Play or Stop since `hearPlayTurned`: what plays is theirs to say. */
let turnedByTheReader = false

/** Plays the open diagram; where it plays, stops it and leaves the drawing as it was. */
export function turnPlay(): void {
  const { playing, play, stop } = useSim.getState()
  if (playing) stop()
  else play()
  turnedByTheReader = true
  readerTurned?.(!playing)
}

/** Has `told` hear of each press of Play and Stop from here on, whether the diagram plays after it. */
export function hearPlayTurned(told: (plays: boolean) => void): void {
  readerTurned = told
  turnedByTheReader = false
}

/**
 * Plays the open diagram without a press, once, as the first picture is drawn: for a block whose `play` is auto
 * (../block/blockOptions.ts). Where the system of the reader asks for less motion nothing starts, and Play is
 * there to press. What the reader stops stays stopped: nothing starts where they pressed Play or Stop before
 * the picture came, or had stopped the diagram in the frame before this one (`stopped`). Answers whether there
 * is something to play.
 */
export function playByItself(stopped = false): boolean {
  if (!playOffered()) return false
  if (!stopped && !turnedByTheReader && !prefersReducedMotion()) useSim.getState().play()
  return true
}

/** What the bar and the plate beside it know of Play. */
export function usePlay(): { offered: boolean; playing: boolean } {
  // Asked anew where the reader goes into a diagram or comes out of one, and where they take a layer off.
  useDoc((s) => s.doc)
  useUI((ui) => ui.asideLayerIds)
  const playing = useSim((s) => s.playing)
  return { offered: playing || somethingWouldPlay(), playing }
}
