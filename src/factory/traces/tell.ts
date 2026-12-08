import { isMark, marksPattern } from '../../model/formatMarks'
import type { TraceLimits } from './limits'
import { isObject, own } from './names'
import type { RefusalWhy } from './types'

/**
 * What a file is, told by what is IN it after parsing, never by its name (docs/traces.md): the whole text as one
 * JSON value; failing that, every line that is not empty as one. Nothing here quotes the file or passes on a
 * parser's message: a text that is no trace may be any file a model was pointed at.
 */

/** What the first characters of a text say it is, before anything is parsed: the door hands a diagram on unparsed. */
export type HeadKind = 'diagram' | 'run' | 'trace' | 'unknown'

/** How many characters `headKind` looks at. */
export const HEAD = 1024

/** A run's and a drawing's mark as a text says it: each between its quotation marks, so that a drawing's is not found inside a run's. */
const RUN_MARK = new RegExp(`"format"\\s*:\\s*"${marksPattern('run')}"`)
const DRAWING_MARK = new RegExp(`"format"\\s*:\\s*"${marksPattern('drawing')}"`)

export function headKind(head: string): HeadKind {
  const text = head.slice(0, HEAD)
  if (RUN_MARK.test(text)) return 'run'
  if (DRAWING_MARK.test(text)) return 'diagram'
  if (/"(?:resourceSpans|Traces)"\s*:/.test(text)) return 'trace'
  return 'unknown'
}

/** A text told as a trace this folder reads: the values that hold its spans, one for the whole or one a line. */
export interface Told {
  from: 'otlp' | 'xray'
  docs: unknown[]
  /** Lines that are not JSON: how many, and the numbers of the first of them, from 1. */
  badLines: number
  badAt: number[]
  /** Lines of metrics or logs in a file of traces. */
  notTraces: number
}

const hasList = (value: unknown, key: string): boolean => Array.isArray(own(value, key))

/** What a parsed value is: a kind this folder reads, or the refusal that names it. */
function kindOf(value: unknown): 'otlp' | 'xrayRead' | RefusalWhy {
  if (!isObject(value)) {
    // A list whose first value has `context.trace_id`: an SDK's console print, gathered into a list.
    if (Array.isArray(value) && own(own(value[0], 'context'), 'trace_id') !== undefined) return 'console'
    return 'none'
  }
  if (hasList(value, 'resourceSpans')) return 'otlp'
  const traces = own(value, 'Traces')
  if (Array.isArray(traces) && (traces.length === 0 || traces.some((trace) => hasList(trace, 'Segments')))) return 'xrayRead'
  const format = own(value, 'format')
  if (isMark('run', format)) return own(value, 'source') === 'recorded' ? 'recordedRun' : 'simulatedRun'
  if (isMark('drawing', format)) return 'diagram'
  const events = own(value, 'events')
  if (Array.isArray(events) && events.some((event) => own(event, 'message') !== undefined)) return 'cloudwatch'
  const results = own(value, 'results')
  if (Array.isArray(results) && results.some((row) => Array.isArray(row) && row.some((cell) => own(cell, 'field') !== undefined && own(cell, 'value') !== undefined))) return 'cloudwatch'
  const data = own(value, 'data')
  if (Array.isArray(data) && data.some((trace) => own(trace, 'traceID') !== undefined && hasList(trace, 'spans'))) return 'jaeger'
  if (hasList(value, 'batches')) return 'tempo'
  if (own(own(value, 'context'), 'trace_id') !== undefined) return 'console'
  if (hasList(value, 'resourceMetrics') || hasList(value, 'resourceLogs')) return 'metrics'
  return 'none'
}

/**
 * The first JSON value of a text that holds one after another (what an SDK's console exporter prints): found by
 * its brackets, with no parser of our own beyond that. Undefined where the text does not begin with one.
 */
function firstValue(text: string): unknown {
  const most = Math.min(text.length, 1024 * 1024)
  let at = 0
  while (at < most && /\s/.test(text[at])) at++
  if (text[at] !== '{' && text[at] !== '[') return undefined
  let depth = 0
  let inText = false
  for (let i = at; i < most; i++) {
    const c = text[i]
    if (inText) {
      if (c === '\\') i++
      else if (c === '"') inText = false
    } else if (c === '"') inText = true
    else if (c === '{' || c === '[') depth++
    else if (c === '}' || c === ']') {
      depth--
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(at, i + 1))
        } catch {
          return undefined
        }
      }
    }
  }
  return undefined
}

function parsed(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch {
    return { ok: false }
  }
}

/**
 * How many lines that are neither a trace nor metrics or logs are looked at while no line has held a trace: a
 * text whose first ten thousand such lines hold none is no file of traces, however long it goes on, and is
 * refused there (a person's click and any path a model names end here, at once).
 */
export const NO_TRACE_LINES = 10_000

/** JSON's own white space within a line: a space, a tab, a carriage return. */
const isGap = (code: number): boolean => code === 32 || code === 9 || code === 13

/** Whether a line begins and ends as one JSON object or list does: the only lines a parser is asked about. */
function bracketed(line: string): boolean {
  let head = 0
  while (head < line.length && isGap(line.charCodeAt(head))) head++
  const first = line.charCodeAt(head)
  // '{' with '}', or '[' with ']'.
  const closes = first === 123 ? 125 : first === 91 ? 93 : -1
  if (closes === -1) return false
  let tail = line.length - 1
  while (tail > head && isGap(line.charCodeAt(tail))) tail--
  return tail > head && line.charCodeAt(tail) === closes
}

/** A NUL character or U+FFFD among the first 200 characters: text that was not UTF-8, or no text at all. */
function looksBinary(text: string): boolean {
  const most = Math.min(text.length, 200)
  for (let i = 0; i < most; i++) {
    const code = text.charCodeAt(i)
    if (code === 0 || code === 0xfffd) return true
  }
  return false
}

/**
 * Tells a text as a run saved from Superglass that says it was recorded: its one JSON value, for the validator to
 * read. Else why it is not one: by its own name where it is another kind of file ('simulatedRun', 'diagram',
 * 'cloudwatch'…), 'notARun' for a trace. Never throws.
 */
export function tellSaved(source: string, limits: TraceLimits): { value: unknown } | RefusalWhy {
  if (source.length > limits.text) return 'tooLarge'
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source
  if (looksBinary(text)) return 'notText'
  if (text.trim() === '') return 'empty'
  const whole = parsed(text)
  if (whole.ok) {
    const kind = kindOf(whole.value)
    if (kind === 'recordedRun') return { value: whole.value }
    return kind === 'otlp' || kind === 'xrayRead' ? 'notARun' : kind
  }
  // Not one value: a run file is never lines. What the text is, is told as for any file; a trace is no run.
  const told = tell(source, limits)
  return typeof told === 'string' ? (told === 'recordedRun' ? 'none' : told) : 'notARun'
}

/** Tells a text: the values to read spans from, or why it is not read. Never throws. */
export function tell(source: string, limits: TraceLimits): Told | RefusalWhy {
  // More than the limit is refused before any of it is parsed.
  if (source.length > limits.text) return 'tooLarge'
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source
  // UTF-16 read as UTF-8 (Windows PowerShell 5) and a binary file (protobuf, zstd) show in the first characters.
  if (looksBinary(text)) return 'notText'
  if (text.trim() === '') return 'empty'

  const whole = parsed(text)
  if (whole.ok) {
    const kind = kindOf(whole.value)
    // AWS X-Ray's BatchGetTraces is one value: what the command line writes and what the console shows.
    if (kind === 'xrayRead') return { from: 'xray', docs: [whole.value], badLines: 0, badAt: [], notTraces: 0 }
    return kind === 'otlp' ? { from: 'otlp', docs: [whole.value], badLines: 0, badAt: [], notTraces: 0 } : kind
  }

  // One value a line, as the collector's file exporter writes. The kind is that of the first line that parses.
  const told: Told = { from: 'otlp', docs: [], badLines: 0, badAt: [], notTraces: 0 }
  let kind: 'otlp' | 'xrayRead' | RefusalWhy | null = null
  let number = 0
  let from = 0
  // Lines so far that are neither a trace nor metrics or logs, while no line has held a trace.
  let blind = 0
  const bad = (): void => {
    told.badLines++
    if (told.badAt.length < 10) told.badAt.push(number)
    if (told.docs.length === 0) blind++
  }
  while (from <= text.length && blind < NO_TRACE_LINES) {
    let to = text.indexOf('\n', from)
    if (to === -1) to = text.length
    const line = text.slice(from, text.charCodeAt(to - 1) === 13 ? to - 1 : to)
    from = to + 1
    number++
    if (line.trim() === '') continue
    // A line that holds a trace is one object (a list, for a print that was gathered into one): a line that
    // does not begin and end as one is not JSON of that kind, and is not handed to the parser. A text of
    // millions of short lines that are no JSON would cost one failed parse each otherwise.
    if (!bracketed(line)) {
      bad()
      continue
    }
    const value = parsed(line)
    if (!value.ok) {
      bad()
      continue
    }
    const lineKind = kindOf(value.value)
    if (kind === null) {
      kind = lineKind
      // Several of X-Ray's answers, one a line: read as they are, should a person have gathered them so.
      if (lineKind === 'xrayRead') told.from = 'xray'
    }
    if (lineKind === (told.from === 'xray' ? 'xrayRead' : 'otlp')) told.docs.push(value.value)
    else if (lineKind === 'metrics') told.notTraces++
    // A line that is JSON and no trace: counted with the lines that could not be read.
    else bad()
  }
  if (told.docs.length > 0) return told
  if (kind !== null && kind !== 'otlp' && kind !== 'xrayRead') return kind
  // Neither one value nor lines: several values one after another are what a console exporter prints.
  const first = firstValue(text)
  return first !== undefined && kindOf(first) === 'console' ? 'console' : 'none'
}
