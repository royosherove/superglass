import { startSimulation } from '../factory/engine'
import { SLICE_EVENTS } from '../factory/lucks'
import type { ArchDocument } from '../model/types'
import { asWanted, readRunRequest, runAnswering } from './factory'
import type { RunReport, RunRequest, RunWanted } from './factory'
import { inLine, placeInLine, turn } from './inTurn'
import type { Place } from './inTurn'
import type { RunWorked } from './readDown'

/**
 * `runScenario` for a process that must stay free while it works a run out (the server): every run that the
 * answer needs is worked out a slice at a time with a turn of the event loop after each, one request at a time,
 * and the whole request for no longer than `REQUEST_SECONDS` of working time (./inTurn). The answer is
 * `runScenario`'s own, byte for byte, of every request that is worked out within that time. A request waits its
 * turn in a line that holds `LINE_HOLDS` of them, and until its turn nothing of its drawing is read.
 */

export interface InSlices {
  /** Asked before each slice: true where the asker has gone away. The request is then let go, and one that waits its turn is not begun. */
  gone?: () => boolean
  /** The clock that the working time is read from, in milliseconds; the process's own when not said. */
  clock?: () => number
  /** The place in the line that the asker holds already, for a request that is more than this answer: its `gone` and its working time are then the request's. One is taken and given back here when not said. */
  place?: Place
}

/** The drawing of a run: itself, or where it is read from once the request's turn has come. */
export type DrawingAsked = ArchDocument | (() => Promise<ArchDocument>)

/**
 * One run of a request worked out in slices against the request's working time, and handed in as it was wanted:
 * a record that is wanted read down is read here, so that it is in no hand once this is done. Null where the
 * asker went away.
 */
async function workedInSlices(wanted: RunWanted, place: Place): Promise<RunWorked | null> {
  const simulation = startSimulation(wanted.graph, wanted.scenario, { ...wanted.options, workingTime: place.worked.time })
  while (!simulation.done) {
    if (place.gone()) return null
    simulation.advance(Infinity, SLICE_EVENTS)
    // After the last slice too: the record is read in one piece, and whatever else waits is answered before that.
    await place.worked.giveWay()
  }
  const worked = asWanted(wanted, simulation.run)
  // What the asker reads of a run that it has worked out again in less detail is not counted: that run has the working time that the runs before it left.
  if (wanted.down !== undefined && 'outgrown' in wanted.down && !('spans' in worked)) place.worked.resume()
  return worked
}

/**
 * The answer of `runScenario`, with its runs worked out in slices. A request that cannot be read is refused at
 * once; everything else waits its turn, and the drawing is read, and refused for what it does not hold, in that
 * turn. A run that the request's working time does not reach ends as too big at once, in the engine's sentence
 * of the time. Null where the asker went away before the answer was made: one that went while it waited is not
 * begun.
 *
 * @throws FactoryRequestError as `runScenario` does
 * @throws LineFullError at once where the line is full
 */
export async function runScenarioInSlices(drawing: DrawingAsked, asked?: RunRequest, how: InSlices = {}, now?: string): Promise<RunReport | null> {
  readRunRequest(asked)
  return workedOutInSlices(async () => runAnswering(typeof drawing === 'function' ? await drawing() : drawing, asked, now), how)
}

/**
 * What a request comes to that hands out the runs it needs (`runAnswering`, `whatWasTriedAsking`), for a process
 * that must stay free: it takes a place in the line, is begun in its turn, and every run is worked out in slices
 * against the request's one working time. Null where the asker went away.
 *
 * @throws LineFullError at once where the line is full, and where its turn has not come after `LINE_WAITS` seconds
 */
export async function workedOutInSlices<Made>(begin: () => Generator<RunWanted, Made, RunWorked> | Promise<Generator<RunWanted, Made, RunWorked>>, how: InSlices = {}): Promise<Made | null> {
  const place = how.place ?? placeInLine(how.gone, how.clock)
  try {
    return await inLine(async () => {
      // The request before this one was answered in this very turn: whatever else waits comes first.
      await turn()
      if (place.gone()) return null
      const asking = await begin()
      place.worked.resume()
      let step = asking.next()
      while (!step.done) {
        // The drawing was made ready, or a record read, in one piece: whatever else waits is answered before the next run.
        await place.worked.giveWay()
        const worked = await workedInSlices(step.value, place)
        if (worked === null) return null
        step = asking.next(worked)
      }
      return step.value
    }, place)
  } finally {
    if (place !== how.place) place.leave()
  }
}
