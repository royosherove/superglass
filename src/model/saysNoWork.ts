import { saysWork } from './saysWork'
import type { ArchDocument } from './types'

/**
 * WHETHER A DRAWING IS QUIET about running it: its findings about a run are not listed unasked, its shapes print
 * no usual numbers and no load is worked out unasked (src/factory/whileQuiet.ts has what rests). A drawing says it
 * itself by its setting `explains`; of any other the answer is the opposite of `saysWork` of the file beside this
 * one: worked out from what the drawing holds, for a drawing that was imported, opened as an example or drawn by
 * hand alike. The key `factory.picture`
 * of an older file is looked at by the reader of files (./validate.ts) and never kept: it decides nothing.
 */

/** True where the drawing says that it explains and does not run. */
export const onlyExplains = (doc: Pick<ArchDocument, 'settings'>): boolean => doc.settings.explains === true

/** True while nothing in the drawing says how work runs, or the drawing says that it only explains. `neverWrittenInPlace`: as `saysWorkBy` takes it. */
export function saysNoWork(doc: ArchDocument, neverWrittenInPlace = false): boolean {
  return onlyExplains(doc) || !saysWork(doc, neverWrittenInPlace)
}
