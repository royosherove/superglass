import type { ArchDocument } from '../../model/types'
import { parseRun, RunError } from '../../model/validate'
import { readFactory } from '../engine'
import type { FactoryGraph } from '../engine'
import { limitsOf } from './limits'
import { hashText, keepName, oneLine, cutTo } from './names'
import { readOtlp } from './otlp'
import { placeTrace } from './place'
import { recordOf } from './record'
import { reportOf } from './report'
import { tell, tellSaved } from './tell'
import { readXray } from './xray'
import { isRefusal } from './types'
import type { Left, ReadOptions, Refusal, TraceFile, TraceOptions, TraceReading } from './types'
import { refuse } from './words'

/**
 * Real runs brought into Observe from a file a person has (docs/traces.md): the text of a trace file goes in, a
 * run like any other comes out (`FactoryRun` with `source: 'recorded'`), with a report of everything that had no
 * place in it. Pure: no React, no store, no scene, no browser API, and nothing is ever sent anywhere. The app,
 * the local server and the command line call this.
 *
 *   readTraceFile(text, name)            the spans of a file, or why it is not read
 *   placeTrace(file, graph, opts?)       each name of the trace on a shape of the drawing, or on none
 *   recordOf(file, placing, graph, doc)  the record, and the report
 *   readTrace(text, name, doc, opts?)    the three in a row
 *   readSavedRun(text, opts?)            a recorded run that was saved from Superglass, opened again as it was written
 */

/** The longest name a scenario may have: what the record is called. */
const TITLE = 200

/** What a record is called: the file's name without its ending, as a scenario's name is written. */
function titleOf(name: string): string {
  const title = cutTo(oneLine(name.replace(/\.[A-Za-z0-9]{1,8}$/, '')), TITLE).trim()
  return title === '' ? 'A recorded run' : title
}

/**
 * Reads the text of a file. `name` is the file's base name or "standard input", never a path: it is said in
 * sentences and names the record. Never throws: what cannot be read is refused in one sentence that says what
 * the file is, and that sentence never quotes the file.
 */
export function readTraceFile(text: string, name: string, opts?: ReadOptions): TraceFile | Refusal {
  const limits = limitsOf(opts?.limits)
  try {
    const told = tell(text, limits)
    if (typeof told === 'string') return refuse(told, limits)
    const read = told.from === 'xray' ? readXray(told.docs, limits) : readOtlp(told.docs, limits)
    if (read.spans.length === 0) return refuse('noSpans', limits)
    // Only the base name is kept, whatever was handed in: a person's folder names do not go into a record
    // (a folder's name may hold a line break: everything up to the last slash goes, line breaks too).
    const base = name.replace(/^[\s\S]*[\\/]/, '')
    const left: Left[] = []
    if (told.badLines > 0) left.push({ what: 'line', count: told.badLines, at: told.badAt })
    if (told.notTraces > 0) left.push({ what: 'notTraces', count: told.notTraces })
    return {
      from: told.from,
      name: keepName(base, limits.name) || 'a file with no name',
      title: titleOf(base),
      hash: hashText(text),
      startedAt: read.startedAt,
      madeUp: read.madeUp,
      spans: read.spans,
      found: read.found,
      traces: read.traces,
      left: [...left, ...read.left],
    }
  } catch {
    // Nothing a file holds may end the program that reads it.
    return refuse('none', limits)
  }
}

/**
 * A recorded run that was saved from Superglass (`format: 'superglass-run'`, `source: 'recorded'`), opened again: the
 * record exactly as it was written, through the validator's `parseRun`, and its report made again from the facts
 * the record carries (`reportOf`). There is nothing to place: a saved run holds no spans of a trace and stands
 * on the shapes it was recorded on (`stillPlaced` says which of them a drawing still has). Never throws, and no
 * refusal quotes the file or passes on what the validator found in it: a run file that was changed by hand is
 * refused in one fixed sentence.
 */
export function readSavedRun(text: string, opts?: ReadOptions): TraceReading | Refusal {
  const limits = limitsOf(opts?.limits)
  try {
    const told = tellSaved(text, limits)
    if (typeof told === 'string') return refuse(told, limits)
    const run = parseRun(told.value)
    // The validator knows two sources: one that does not say 'recorded' here was changed between the two looks.
    if (run.source !== 'recorded') return refuse('simulatedRun', limits)
    return { run, report: reportOf(run) }
  } catch (error) {
    return refuse(error instanceof RunError && error.kind === 'newer' ? 'runNewer' : 'runUnsound', limits)
  }
}

/**
 * The three steps in a row: the file read, placed on the document's drawing, and its record made. A recorded run
 * that was saved from Superglass is opened as it was written (`readSavedRun`): there is nothing to place, and no
 * one run of it to ask for (`only`).
 */
export function readTrace(text: string, name: string, doc: ArchDocument, opts?: TraceOptions & { graph?: FactoryGraph }): TraceReading | Refusal {
  const file = readTraceFile(text, name, opts)
  if (isRefusal(file) && file.why === 'recordedRun') return opts?.only === undefined ? readSavedRun(text, opts) : refuse('noSuchTrace', limitsOf(opts?.limits))
  if (isRefusal(file)) return file
  const graph = opts?.graph ?? readFactory(doc)
  return recordOf(file, placeTrace(file, graph, opts), graph, doc, opts)
}

/**
 * False until a real file has confirmed the reading: this reader was built to made-up files, and whoever shows a
 * recorded run says so (`WORDS.builtTo`) while this is false. The lead turns it.
 */
export const CONFIRMED_BY_A_REAL_FILE = false

export { TRACE_LIMITS } from './limits'
export type { TraceLimits } from './limits'
export { madeUpTrace } from './madeUp'
// A name as it is compared (rule 2 reads a kept name so): for a seat that holds names against a fact itself.
export { foldName } from './names'
export { namesToKeep, placeTrace, stillPlaced, TRACE_NAMES_FACT } from './place'
export { recordOf, savedFacts } from './record'
export { holdsForRecorded, reportOf } from './report'
export { shapeOf } from './shape'
export { HEAD, headKind } from './tell'
export type { HeadKind } from './tell'
export { isRefusal } from './types'
export type * from './types'
export {
  refuse,
  sayBeside,
  sayElsewhere,
  sayFigures,
  sayFailedAt,
  sayFile,
  sayGone,
  sayHeadline,
  sayLeft,
  sayLength,
  sayNoConnector,
  sayNoShape,
  sayNotKept,
  sayNotKnown,
  sayOpened,
  sayOtherRuns,
  sayPlaced,
  sayRecorded,
  sayRecordedFrom,
  sayRecordedWhole,
  sayRefusal,
  sayStillPlaced,
  sayTooLarge,
  WORDS,
} from './words'
