import type { Camera } from 'three'
import type { FlowingPlace } from '../../hoverFlow/flowing'
import type { FlowMesh } from './dotMesh'
import { whenItTurns } from './turns'

/*
 * Who asks the stage, which draws on demand, for the frames of the marks that show the way. Dots that run ask
 * for their own next frame. Arrowheads that stand still ask for none, so an answer of the place that shows or
 * hides them is given the one frame it needs, unless it comes while a frame is being written: that very frame
 * shows or hides them.
 */

export interface FlowFrames {
  /** Hears the place from now on: `ask` is called for each frame that an answer of it needs. Answers the function that stops it. */
  listen(ask: () => void): () => void
  /** Writes one frame: tells the place whether a step of a run moves, then the marks of its answer. Answers whether the next frame is to be asked for. */
  frame(moving: boolean, camera: Camera, height: number): boolean
  /** The stage goes: the place is told that no step moves. */
  end(): void
}

export function flowFrames(place: Pick<FlowingPlace, 'flowingNow' | 'onFlowing' | 'tellMoving'>, marks: Pick<FlowMesh, 'frame' | 'flow'>): FlowFrames {
  const tellMoving = whenItTurns(place.tellMoving)
  /** True while a frame tells the place: what the place then answers is in that frame. */
  let writing = false
  return {
    listen: (ask) =>
      place.onFlowing(() => {
        const flowing = place.flowingNow()
        // Dots are to run, arrowheads are to stand, or arrowheads that stand are to go.
        if (flowing?.travel || (!writing && (flowing !== null || marks.flow.still))) ask()
      }),
    frame(moving, camera, height) {
      writing = true
      tellMoving(moving)
      writing = false
      return marks.frame(place.flowingNow(), camera, height)
    },
    end: () => tellMoving(false),
  }
}
