import type { InSteps } from '../../src/extend/packs/inSteps'

/**
 * How a look that the server runs shares the server's one loop: the work comes in steps, and after a slice of
 * work the look gives the turn back, so that what else waits on the loop is answered before the look goes on.
 * A step is bounded by the bytes of one file, or by the pictures of one icon set, so the loop never stands
 * much longer than a slice.
 */

/** The milliseconds of work after which a look gives the turn back. */
export const LOOK_SLICE_MS = 20

/** What a look in slices reads the time by, and how it gives the turn back. */
export interface Turns {
  now: () => number
  turn: () => Promise<void>
}

/** The clock of this process and one turn of its loop: what has come in is read before the look goes on. */
const OF_THE_LOOP: Turns = { now: () => performance.now(), turn: () => new Promise((resolve) => setImmediate(resolve)) }

/** The work done a slice at a time: what it made, once its last step is done. */
export async function inSlices<T>(work: InSteps<T>, { now, turn }: Turns = OF_THE_LOOP): Promise<T> {
  let began = now()
  let step = work.next()
  while (!step.done) {
    if (now() - began >= LOOK_SLICE_MS) {
      await turn()
      began = now()
    }
    step = work.next()
  }
  return step.value
}
