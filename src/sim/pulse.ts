import { useRun } from '../factory/runStore'
import { playbackIsAnimating, stationLook } from '../factory/stage'
import { workBeat } from '../factory/workShown'
import type { ID } from '../model/types'
import type { WorkingLook } from '../runDebug/working'
import { useDoc } from '../store/docStore'
import { flowBeat, flowWorking } from './dwell'
import { useLoopsAlone } from './loopsPlay'
import { flowEngine, flowStandsDown } from './runtime'
import { countsOnStage } from './shownAlone'
import { useSim } from './simStore'

/**
 * What the shapes read every frame to flash and bump, and what the scene asks to know whether it has to keep
 * rendering. Each of the two interfaces has its own source for both (docs/design/ai-factory-core.md, 1.5 and 5.2):
 * the data flow in Basic, the run on the stage in AI factory. Whoever calls these does not have to know which.
 * While the flows of a drawing play alone in AI factory (./loopsPlay.ts) the data flow is the source there, as
 * `flowStandsDown` says.
 */

/**
 * Node "pulse": a 0..1 intensity that jumps to 1 when something arrives at a shape and eases back to 0 over
 * about half a second.
 * - In Basic the data flow writes it: a packet arrived (a little less when the shape sends one). While some
 *   colours are shown alone (./shownAlone.ts) it is the pulse of the packets that are shown.
 * - In AI factory it is the run's: work arrived at the shape or a visit there ended (`stationLook`). The data
 *   flow stands down there, so a pulse it was still fading when Basic was left is not shown; it is kept, and
 *   fades on when Basic is back.
 */
export function nodePulse(nodeId: ID): number {
  return flowStandsDown() ? stationLook(nodeId).pulse : flowEngine.pulse(nodeId, countsOnStage())
}

/**
 * The ring a shape wears while it is working on something; nothing where it is not shown at work.
 * - In AI factory it is the run's: the engine counts work being done at the shape (`stationLook`).
 * - In Basic it is the data flow's: a dot that is shown dwells in the shape (`flowWorking`).
 */
export function nodeWorking(nodeId: ID): WorkingLook | undefined {
  return flowStandsDown() ? stationLook(nodeId).working : flowWorking(nodeId)
}

/**
 * How full the one beat of those rings is at this moment, 0 at its foot to 1 at its top. Under 1 for as long as
 * it still plays: a ring that reads less asks for the next frame.
 * - In AI factory it is the run's (`workBeat`).
 * - In Basic it is the data flow's (`flowBeat`).
 */
export function workingBeat(): number {
  return flowStandsDown() ? workBeat() : flowBeat()
}

/**
 * True while the scene must keep rendering for what moves on the diagram.
 * - In Basic, for the data flow: the simulation is playing, a packet that moves on its own (a live event, a
 *   burst sent while paused) is still on its way, or a pulse is still fading. A paused simulation with packets
 *   frozen on the connectors is not animating: nothing moves, so nothing redraws.
 * - In AI factory, for the run: it plays, a step is gliding, a pulse is fading (`playbackIsAnimating`). The data
 *   flow asks for nothing there: it is not stepped, so the packets and pulses it holds cannot change, however
 *   long the interface stays up.
 *   The loops alone ask for frames there while they play (./loopsPlay.ts).
 */
export function flowIsAnimating(): boolean {
  if (playbackIsAnimating()) return true
  return flowStandsDown() ? useLoopsAlone.getState().playing : useSim.getState().playing || flowEngine.active
}

/**
 * Whether it plays: in Basic the data flow, in AI factory the run on the stage or the loops alone. A step taken
 * while it is paused, a packet that moves on its own and a pulse that still fades are not playing.
 */
export function somethingPlays(): boolean {
  return flowStandsDown() ? useRun.getState().playing || useLoopsAlone.getState().playing : useSim.getState().playing
}

/** The speed that it plays at: in Basic the data flow's, which the diagram keeps; in AI factory the run's. */
export function speedInUse(): number {
  return flowStandsDown() ? useRun.getState().speed : useDoc.getState().doc.settings.sim.speed
}
