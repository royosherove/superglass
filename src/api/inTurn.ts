import type { WorkingTime } from '../factory/engine'

/**
 * What a process works out for a request a slice at a time: one such piece of work at a time, whoever asked for
 * it, a turn of the event loop between two slices, a bound on how many requests wait for it, and one amount of
 * working time for everything a request works out.
 */

/**
 * How many seconds of working time one request has, for all of it: the run, the run it is set beside, each trial
 * and each luck, and the reading of their records. Past it a run that is not done ends as too big and says so.
 * The heaviest run of a shipped example takes a tenth of a second, and a record at the engine's limits about
 * this long.
 */
export const REQUEST_SECONDS = 10

/** Why a run, a comparison, a trial or a count that the working time of its request did not reach is not there. */
export const OUT_OF_TIME = `It takes more than ${REQUEST_SECONDS} seconds to work out here`

/** The working time of one request: counted while it works, not while it gives way to others or waits its turn. */
export interface WorkMeter {
  /** What a run of the request is handed: the seconds the request has, and those it has spent. */
  time: WorkingTime
  /** The request works from here on. */
  resume: () => void
  /** Counts the work since it resumed, lets whatever else waits be answered, and resumes. */
  giveWay: () => Promise<void>
}

/** A meter that has counted nothing yet, on `clock` (milliseconds), which reads `since` now. */
function workMeter(clock: () => number, since: number): WorkMeter {
  let spent = 0
  return {
    time: { most: REQUEST_SECONDS, spent: () => spent / 1000 },
    resume: () => void (since = clock()),
    giveWay: async () => {
      spent += clock() - since
      tellLate()
      await turn()
      since = clock()
    },
  }
}

/**
 * How many requests the line holds, the one that is being worked out among them. What waits holds its request
 * alone, whatever the size of its drawing, and is begun within seconds as a rule.
 */
export const LINE_HOLDS = 16

/**
 * How many seconds a request waits for its turn at the most: one that has waited longer is told to ask again and
 * is not begun, so that no asker waits behind heavy requests until its own patience ends. A shorter line would not
 * do that: its last place still waits for every request before it, and it would refuse light requests, which are
 * answered in a tenth of a second each.
 */
export const LINE_WAITS = 60

/** What one more request is told, at once, while the line is full. */
export const LINE_FULL = `Too many runs are asked at once: ${LINE_HOLDS} are being worked out or wait their turn. Ask again in a few seconds.`

/** What a request is told whose turn has not come after `LINE_WAITS` seconds. */
export const LINE_WAITED = `Too many runs are asked at once: this one waited ${LINE_WAITS} seconds for its turn and was not begun. Ask again in a few seconds.`

/** Thrown to whoever asks for a place while the line is full, and to one whose turn did not come in time: both are to ask again. */
export class LineFullError extends Error {
  constructor(say: string = LINE_FULL) {
    super(say)
    this.name = 'LineFullError'
  }
}

/** A request's place in the line, from the moment it asks until it is answered, with the working time it has. */
export interface Place {
  /** True once its asker has gone away: nothing more is worked out for it, and its place goes to the next that asks. */
  gone: () => boolean
  /** Gives the place back. */
  leave: () => void
  /** The seconds since the place was taken. */
  waited: () => number
  worked: WorkMeter
}

const places = new Set<Place>()

/**
 * A place in the line for one request, held until `leave`. Where the line is full the places of askers that
 * went away are given back first. `clock` is what its working time is read from, in milliseconds; the process's
 * own when not said.
 *
 * @throws LineFullError where every place is held by an asker that is still there
 */
export function placeInLine(gone: () => boolean = () => false, clock: () => number = () => performance.now()): Place {
  if (places.size >= LINE_HOLDS) for (const held of places) if (held.gone()) places.delete(held)
  if (places.size >= LINE_HOLDS) throw new LineFullError()
  const taken = clock()
  const place: Place = { gone, leave: () => void places.delete(place), waited: () => (clock() - taken) / 1000, worked: workMeter(clock, taken) }
  places.add(place)
  return place
}

/** The next waits for the one before it. */
let line: Promise<unknown> = Promise.resolve()

/** The requests that wait their turn with a place, each with how it is told that it has waited too long. */
const waiting = new Map<Place, () => void>()

/** Tells every request that has waited for its turn longer than `LINE_WAITS` seconds to ask again. Asked whenever the request at work gives way. */
function tellLate(): void {
  for (const [place, tell] of waiting) {
    if (place.waited() <= LINE_WAITS) continue
    waiting.delete(place)
    tell()
  }
}

/**
 * Does `work` once everything asked before it is done, whether that ended well or not. With its `place`, a
 * request waits `LINE_WAITS` seconds at the most: once it has waited longer it is told so and `work` is not begun.
 *
 * @throws LineFullError (`LINE_WAITED`) where its turn did not come in time
 */
export function inLine<Made>(work: () => Promise<Made>, place?: Place): Promise<Made> {
  const mine = line.then(() => {
    if (place) {
      waiting.delete(place)
      if (place.waited() > LINE_WAITS) throw new LineFullError(LINE_WAITED)
    }
    return work()
  })
  line = mine.catch(() => undefined)
  if (!place) return mine
  // Told while it still waits, by whoever is at work: its asker need not wait for a turn that begins nothing.
  const late = new Promise<never>((_, refuse) => waiting.set(place, () => refuse(new LineFullError(LINE_WAITED))))
  return Promise.race([mine, late])
}

/**
 * A turn of the event loop: whatever else waits (another request of the server) is answered before the next
 * slice of a run. Node's own turn where there is one, else a timer.
 */
export function turn(): Promise<void> {
  const immediate = (globalThis as { setImmediate?: (callback: () => void) => unknown }).setImmediate
  return new Promise((resolve) => {
    if (typeof immediate === 'function') immediate(() => resolve())
    else setTimeout(resolve, 0)
  })
}
