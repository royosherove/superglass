import { useSim } from '../../sim/simStore'
import { whyNoLoopTravels } from '../../sim/loopsPlay'
import { flowsWouldPlay } from '../../sim/playsAlone'
import { useDoc } from '../../store/docStore'

/**
 * Play for the reader of an embedded diagram: what Play of the Basic interface plays, with what the block
 * holds. Dots travel along the connectors that carry data, along the bands of a Sankey by their amounts, and
 * small arrowheads travel round the loops (src/sim/simStore.ts). It is a way of looking: the drawing is held
 * read only, nothing of it changes, and Stop takes every dot off the stage. It never starts by itself.
 *
 * A scenario is not run. Its run is worked out by the engine of the AI factory interface, which the viewer
 * leaves out (src/embed/build/noRunEngine.ts): the engine and what draws a run would add 331,000 bytes to the
 * file. A drawing with scenarios plays the data flow of its connectors, as it does in Basic.
 *
 * Where the system of the reader asks for less motion the dots still travel, since the reader pressed Play for
 * them, without their tails, and no arrowhead travels round a loop: both as in the app.
 */

/** Whether a press of Play would set something in motion on the stage now: a dot, or an arrowhead round a loop. */
const somethingWouldPlay = (): boolean => flowsWouldPlay() || whyNoLoopTravels() === null

/** Whether the bar has the control: something would play, or plays still. */
export const playOffered = (): boolean => useSim.getState().playing || somethingWouldPlay()

/** Plays the open diagram; where it plays, stops it and leaves the drawing as it was. */
export function turnPlay(): void {
  const { playing, play, stop } = useSim.getState()
  if (playing) stop()
  else play()
}

/** What the bar and the plate beside it know of Play. */
export function usePlay(): { offered: boolean; playing: boolean } {
  // Asked anew where the reader goes into a diagram or comes out of one.
  useDoc((s) => s.doc)
  const playing = useSim((s) => s.playing)
  return { offered: playing || somethingWouldPlay(), playing }
}
