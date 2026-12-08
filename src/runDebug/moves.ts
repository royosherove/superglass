import type { StationId } from '../model/types'
import type { Stop } from './stops'

/**
 * The four moves of a debugger over the stops of a piece of work (`stops.ts`): step over, into, out and back.
 * Each answers the stop to go to, or null where there is none. Pure, and the one place a step is decided:
 * in time and in steps alike, for every view.
 */

/** Where a run stands for stepping: the playhead (a moment in time, a step's index in steps) and the diagram on the stage. */
export interface Place {
  at: number
  scope: StationId
}

export type Move = 'over' | 'into' | 'out' | 'back'

/** True for the diagram on the stage and for every diagram it is inside of: what happens there is not hidden inside a shape of the stage. */
function isSeenFrom(scope: StationId, diagram: StationId): boolean {
  return diagram === scope || diagram === '' || scope.startsWith(`${diagram}/`)
}

/**
 * How many stops of the list the run has come to. One moment can hold a stop in each of two diagrams (the
 * arrival at a shape, then the first shape inside it), so of the stops AT the playhead the run has come to
 * those up to the last one in the diagram on the stage, and no further: the others are still to step to.
 */
function cameTo(stops: readonly Stop[], place: Place): number {
  let count = 0
  for (let i = 0; i < stops.length && stops[i].at <= place.at; i++) {
    if (stops[i].at < place.at || stops[i].scope === place.scope) count = i + 1
  }
  return count
}

/** The stops the run has come to that the stage shows: those of its diagram and of the diagrams it is inside of. */
function seenSoFar(stops: readonly Stop[], place: Place): Stop[] {
  return stops.slice(0, cameTo(stops, place)).filter((stop) => isSeenFrom(place.scope, stop.scope))
}

/** Which stops each move forward stops at, of those the run has not come to yet. */
const STOPS_AT: Record<Exclude<Move, 'back'>, (stop: Stop, scope: StationId) => boolean> = {
  // The next thing that happens, in the diagram inside a shape too.
  into: () => true,
  // What happens inside a shape of the stage runs unseen.
  over: (stop, scope) => isSeenFrom(scope, stop.scope),
  // Until the work has left the diagram on the stage.
  out: (stop, scope) => stop.scope !== scope && isSeenFrom(scope, stop.scope),
}

/**
 * One shape back, in the diagram on the stage or one above it. From a shape the work is still at: the arrival
 * before that shape; where work waited before it began, that is still one shape, so `begins` is a stop going
 * forward only. From a stop the work has left again (a call that has come back): that stop's own arrival.
 */
function back(stops: readonly Stop[], place: Place): Stop | null {
  const seen = seenSoFar(stops, place)
  const last = seen.at(-1)
  if (!last) return null
  const here = last.until > place.at ? Math.max(seen.findLastIndex((stop) => stop.what !== 'begins'), 0) : seen.length
  return seen.slice(0, here).findLast((stop) => stop.what === 'arrives') ?? null
}

/** The stop a move goes to from where the run stands; null where there is none (the first stop, the last, nothing to step out of). */
export function stopFor(move: Move, stops: readonly Stop[], place: Place): Stop | null {
  if (move === 'back') return back(stops, place)
  const stopsAt = STOPS_AT[move]
  return stops.slice(cameTo(stops, place)).find((stop) => stopsAt(stop, place.scope)) ?? null
}

/**
 * Where the work is when it has left the diagram on the stage at this very moment: the stop at the playhead in
 * a diagram above, be it the main one or the diagram of a shape between. A step has still to go there
 * (`cameTo`); the work stands there already.
 */
function leftTo(stops: readonly Stop[], place: Place): Stop | undefined {
  return stops.findLast((stop) => stop.at === place.at && stop.scope !== place.scope && isSeenFrom(place.scope, stop.scope) && stop.until > place.at)
}

/**
 * The stop the piece of work stands at, as the diagram on the stage shows it: the last one the run has come to
 * at which the work still is, in that diagram where there is one, else in a diagram above it. So work that is
 * somewhere inside a shape of the stage stands at that shape, a piece whose call has come back stands where it
 * made the call, a piece that ended inside a shape is done in each diagram, and work that has just left the
 * diagram the stage is still in stands where it went. Null before its first stop.
 */
export function standsAt(stops: readonly Stop[], place: Place): Stop | null {
  const seen = seenSoFar(stops, place)
  const stillAt = seen.filter((stop) => stop.until > place.at)
  return stillAt.findLast((stop) => stop.scope === place.scope) ?? leftTo(stops, place) ?? stillAt.at(-1) ?? seen.at(-1) ?? null
}
