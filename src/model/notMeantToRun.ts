import { saysWork } from './saysWork'
import type { ArchDocument, FactoryDoc } from './types'

/**
 * WHETHER A DRAWING IS QUIET about running it: its findings about a run are not listed unasked, its shapes print
 * no usual numbers and no load is worked out unasked (src/factory/picture.ts has what rests). The answer is worked
 * out from what the drawing holds (./saysWork.ts), for a drawing that was imported, opened as an example or drawn
 * by hand alike. The key `factory.picture` of an older file is still read and written as it stands, and decides
 * nothing.
 */

/** True while nothing in the drawing says how work runs. `neverWrittenInPlace`: as `saysWorkBy` takes it. */
export function notMeantToRun(doc: ArchDocument, neverWrittenInPlace = false): boolean {
  return !saysWork(doc, neverWrittenInPlace)
}

/** Sets the key of an older file or takes it off, in place: nothing is written where it is off. */
export function markNotMeantToRun(factory: FactoryDoc, marked: boolean): void {
  if (marked) factory.picture = true
  else delete factory.picture
}
