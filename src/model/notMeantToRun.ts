import { saysWork } from './saysWork'
import type { ArchDocument } from './types'

/**
 * WHETHER A DRAWING IS QUIET about running it: its findings about a run are not listed unasked, its shapes print
 * no usual numbers and no load is worked out unasked (src/factory/picture.ts has what rests). The answer is worked
 * out from what the drawing holds (./saysWork.ts), for a drawing that was imported, opened as an example or drawn
 * by hand alike. The key `factory.picture` of an older file is looked at by the reader of files (./validate.ts) and
 * never kept: it decides nothing.
 */

/** True while nothing in the drawing says how work runs. `neverWrittenInPlace`: as `saysWorkBy` takes it. */
export function notMeantToRun(doc: ArchDocument, neverWrittenInPlace = false): boolean {
  return !saysWork(doc, neverWrittenInPlace)
}
