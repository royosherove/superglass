import { saidAlone } from '../drop/words'
import { count, listed } from '../ui/wrap/words'

/** What became of one format of a run: `name` is the name of the format as the list of formats says it. */
export type FormatEnd = { name: string; became: 'exported'; filename: string } | { name: string; became: 'failed'; reason: string } | { name: string; became: 'stopped' }

/** Everything that is said at the end of a run: each a sentence, or null where there is none to say. */
export interface RunEndSaid {
  /** Said as a success: the file of one format, or how many files and their formats where every one was made. */
  exported: string | null
  /** Said where the export dialog says a failure, or as an error where it is not open. */
  failure: string | null
  /** Said after Cancel. */
  cancelled: string | null
}

const closed = (sentence: string) => (/[.!?]$/.test(sentence) ? sentence : `${sentence}.`)

/**
 * What is said at the end of a run, from what became of each of its formats in the order they were made. One
 * format says the name of its file, or its reason alone. Several say their formats, every one of them, and never
 * the name of a file: those are words of the app, whatever the drawing is named. What was exported is said once:
 * with a failure where there is one, else after Cancel.
 */
export function runEndSaid(ends: readonly FormatEnd[]): RunEndSaid {
  const exported = ends.filter((end) => end.became === 'exported')
  const failed = ends.filter((end) => end.became === 'failed')
  const cancelled = ends.some((end) => end.became === 'stopped') ? 'Export cancelled' : null
  if (ends.length === 1) {
    // "Exported", not "Saved": the top bar keeps "saved" for File > Save, the one action that makes the diagram a file of its own.
    return { exported: exported[0] ? `Exported ${saidAlone(exported[0].filename, 'a file')}` : null, failure: failed[0]?.reason ?? null, cancelled }
  }
  const formats = listed(exported.map((end) => end.name))
  if (failed.length > 0) {
    const failures = failed.map((end) => `${end.name} was not exported: ${closed(end.reason)}`)
    return { exported: null, failure: [...failures, exported.length > 0 ? `Exported: ${formats}.` : 'No file was exported.'].join(' '), cancelled }
  }
  if (cancelled) return { exported: null, failure: null, cancelled: exported.length > 0 ? `${cancelled}. Exported before that: ${formats}.` : cancelled }
  return { exported: `Exported ${count(exported.length, 'file')}: ${formats}`, failure: null, cancelled }
}
