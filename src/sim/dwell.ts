import { beatStands } from '../factory/workShown'
import type { ID } from '../model/types'
import { afterRing, beatAt, lastShownAtWork, restBeat, shownAtWork, workingLook } from '../runDebug/working'
import type { WorkingLook } from '../runDebug/working'
import type { ColourCounts } from './pulses'
import { flowEngine } from './runtime'
import { countsOnStage } from './shownAlone'
import { useSim } from './simStore'

/**
 * In Basic a shape is working while a dot of the data flow dwells in it, and wears the ring a shape at work
 * wears in AI factory (a shape that is processing a dot pulses; the rules are
 * src/runDebug/working.ts). This is what the flow says of it, read from the flow's
 * engine once for each step the flow takes, never once a shape.
 *
 * A dot dwells for a third of a second as a shape comes, and a dot that is delivered never dwells (the last
 * shape of a flow, where the dots go in for good). So while the flow plays a shape that held a dot is shown at
 * work until one whole beat after the dot came into it (`shownAtWork`), and keeps the faint ring for a moment
 * after that, or after a dot was delivered to it. At rest the picture says its one moment: the shapes that hold
 * a dot wear the ring, and nothing is left of the moments before.
 *
 * A flow that rests is not a flow in which nothing moves: a burst and a live event travel by themselves. Their
 * dots ring the shapes they pass through as any dot does, and each one that comes into a shape has the rings
 * beat anew.
 *
 * While some colours are shown alone (./shownAlone.ts) the dots of the colours that are shown are the only ones
 * that count here: a shape that holds or took a dot of a hidden colour wears no ring. A press on the list is
 * followed at once, also while the flow is paused, and is no dot that came in: no beat begins anew by it.
 */

/** How many dots that are shown dwell in each shape, as the engine said at the step read last, and as it said at the one before. */
let held = new Map<ID, number>()
let heldBefore = new Map<ID, number>()
/** When each shape last held a dot, in seconds of watching. */
const lastHeld = new Map<ID, number>()
/** When a dot last came into each shape that held none while the flow played, in the same seconds. */
const cameIn = new Map<ID, number>()
/** The question of what is shown that the dots were counted by last (`countsOnStage`): none while every colour is shown. */
let countsRead: ColourCounts | undefined
/** The step of the flow that was read last (`flowEngine.revision`), and the flow's clock at it. */
let stepRead = -1
let clockRead = 0
/** The flow's clock at the last step it took at rest (a dot that travels while the flow is paused): what arrived by then is no news when the flow plays on. */
let clockAtRest = Number.NEGATIVE_INFINITY
/** Seconds of watching the flow play, whatever its speed: what a ring fades by and the beat goes by. */
let watched = 0
/** The wall-clock moment the rings began their beats at rest; null while the flow plays, and until they are next asked about. */
let restedAt: number | null = null

/** Takes in what the flow says now. Costs two looks unless what is shown alone has changed or the flow has taken a step since. */
function readFlow(): void {
  const counts = countsOnStage()
  if (counts !== countsRead) readChoice(counts)
  if (flowEngine.revision !== stepRead) readStep(useSim.getState().playing)
}

/**
 * Takes in another choice of what is shown, with no step of the flow: the dots that dwell are counted anew, and
 * a shape that holds none that is shown keeps nothing of the dots it held before. No dot came in by it.
 */
function readChoice(counts: ColourCounts | undefined): void {
  countsRead = counts
  flowEngine.dwelling(held, counts)
  for (const kept of [lastHeld, cameIn]) for (const id of kept.keys()) if (!held.has(id)) kept.delete(id)
}

/** Takes in the step the flow has just taken: its clock, the watching done, which shapes hold a dot. */
function readStep(playing: boolean): void {
  stepRead = flowEngine.revision
  const clock = flowEngine.stats.time
  const { speed } = flowEngine.topology
  if (clock < clockRead) {
    // The clock went back: another run (the flow was stopped, another diagram's flow was put back). Nothing of the one before is remembered.
    lastHeld.clear()
    cameIn.clear()
    clockAtRest = Number.NEGATIVE_INFINITY
  } else if (speed > 0) watched += (clock - clockRead) / speed
  clockRead = clock
  const spare = heldBefore
  heldBefore = held
  held = flowEngine.dwelling(spare, countsRead)
  for (const id of held.keys()) {
    lastHeld.set(id, watched)
    if (playing && !heldBefore.has(id)) cameIn.set(id, watched)
  }
  // While it plays its rest is over; a step taken at rest (a dot that travels while the flow is paused) is none of the playing's.
  if (playing) restedAt = null
  else {
    clockAtRest = clock
    // A dot that comes into a shape at rest is a new thing to look at: the rings play their beats from here.
    if (dotCameIn()) restedAt = null
  }
}

/** Whether the step read last brought a dot into a shape that held none. */
function dotCameIn(): boolean {
  for (const id of held.keys()) if (!heldBefore.has(id)) return true
  return false
}

/** Seconds of watching since a dot that is shown last arrived at a shape while the flow played; for ever where none did. */
function sinceArrival(nodeId: ID): number {
  const at = flowEngine.arrivedAt(nodeId, countsRead)
  const { speed } = flowEngine.topology
  return at === undefined || at <= clockAtRest || !(speed > 0) ? Number.POSITIVE_INFINITY : (clockRead - at) / speed
}

/**
 * The ring of a shape in Basic's data flow: whole, and beating, while a dot dwells in it and, while the flow
 * plays, until one beat after that dot came into it; through the moment after, what is left of it as it fades;
 * none otherwise. No piece of work is in hand in Basic, so no ring is the wider one.
 */
export function flowWorking(nodeId: ID): WorkingLook | undefined {
  readFlow()
  const { playing } = useSim.getState()
  const began = playing ? cameIn.get(nodeId) : undefined
  const last = lastShownAtWork(lastHeld.get(nodeId), began, watched) ?? Number.NEGATIVE_INFINITY
  const after = playing ? afterRing(Math.min(watched - last, sinceArrival(nodeId))) : 0
  return workingLook({ working: shownAtWork(began, watched) ? 1 : (held.get(nodeId) ?? 0) }, after, false, false)
}

/**
 * How full the beat of those rings is, 0 at its foot to 1 at its top. While the flow plays it goes by the
 * watching done, so a film has it frame for frame. At rest it plays its beats by the wall clock, from the moment
 * the flow was first found at rest and anew from each dot that comes into a shape, and then stands at 1: under 1
 * for as long as it still plays, so a ring that reads less asks for its own next frame. It stands at 1 at once
 * wherever the beat of the run's rings stands.
 */
export function flowBeat(): number {
  if (beatStands()) return 1
  readFlow()
  if (useSim.getState().playing) return beatAt(watched)
  restedAt ??= performance.now()
  return restBeat((performance.now() - restedAt) / 1000)
}
