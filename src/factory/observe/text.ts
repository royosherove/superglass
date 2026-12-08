import type { FactoryRun, StationId } from '../../model/types'
import { recordEnd } from '../engine/measures'
import type { CaseSummary, FactoryGraph, RunReader } from '../engine/types'
import { findingsOf } from '../findings'
import { sayRecordedFrom } from '../traces'
import type { Constraint } from '../waits'
import { formatMoney, formatSpan, formatTokens, outcomeWords } from '../words'
import { JOINED, sayRun, shapeWords } from './say'
import { listRows, traceOf } from './trace'
import type { TraceRow } from './trace'
import type { WorkRow } from './work'

/**
 * The trace as text (docs/design/ai-factory-spec.md, 11.9; docs/design/ai-factory-observe.md, section 9): the
 * run in a sentence, what is worth a look, then one line a row, indented by its depth, in the columns of the
 * dock: name, how it ended, took, cost, tokens. For all work: one line a piece of work. Markdown that reads as
 * plain text: two short titles and two lists, the second nested as the rows are. A column that has nothing to
 * say is left out of its line, and a name is one line whatever it was typed as. "Copy the trace as text", "The
 * trace" in the export dialog and the agent read this one text. Pure: no React, no stores, no DOM.
 */

/** What the first wave's form of `traceText` is given: its sentences and its rows. It reads no run. */
export interface TraceTextInput {
  run: string
  findings: readonly string[]
  rows: readonly TraceRow[] | readonly WorkRow[]
  /**
   * For the list of all work: the name of a shape by its id. With it a piece of work's line says where it
   * ended, as the dock's Ended column does there ("failed at CI pipeline"); a row has only the shape's id.
   */
  where?: (station: StationId) => string | undefined
  /**
   * How a row says how long it took, where that is not the app's own way (`formatSpan`): the text of a recorded
   * run hands in the trace reader's, so that one run's length reads one way in one answer. Absent: as it always was.
   */
  length?: (seconds: number) => string
  /**
   * How a row says the tokens it used, with their word, where that is not the short way of the dock's column
   * ("7k tokens"): the text of a recorded run hands in the long form its headline uses ("7,040 tokens"), so that
   * one run's tokens read one way in one answer and the calls add up to the sum above them. Absent: as it always was.
   */
  tokens?: (count: number) => string
}

/** What the text of a trace may be handed beside its run. */
export interface TraceTextOptions {
  /** The bottleneck of this record, when its reader has one: `findingsOf` is handed it (T6.2). Null or absent: none. */
  constraint?: Constraint | null
}

/**
 * The trace of one piece of work as text, or with `null` the list of all work (11.5, 11.9). It reads its
 * sentences itself: the run's (`sayRun`); "Worth a look" with the findings about the run, or about that piece
 * of work alone (`findingsOf` of src/factory/findings), when there are any; then "Trace" and one line for every
 * row of the piece of work, repeated calls folded, each indented under the row it is under; or "Work" and one
 * line a piece of work of `reader.cases()`, in order of entering, with how it ended and where.
 *
 * With the bottleneck of the run (`opts.constraint`; ai-factory-toc.md, T6.2) it is
 * handed to that one call, which then makes the five findings about it: they follow the eight under "Worth a
 * look", in the same words as in the tab. Nothing is joined here, and with none handed in the text is as it was.
 * Whoever has the bottleneck of this record hands it in: the browser the runtime's (`useRun.constraint`), the
 * server the one it reads from the record.
 *
 * The first wave's form, kept: given its sentences and its rows (the rows as the dock lists them now, so what
 * is closed or left out is not in the text), it writes them and reads no run.
 */
export function traceText(run: FactoryRun, graph: FactoryGraph, reader: RunReader, caseId: number | null, opts?: TraceTextOptions): string
export function traceText(input: TraceTextInput): string
export function traceText(first: FactoryRun | TraceTextInput, graph?: FactoryGraph, reader?: RunReader, caseId?: number | null, opts?: TraceTextOptions): string {
  if (graph === undefined || reader === undefined) return written(first as TraceTextInput)
  const run = first as FactoryRun
  const constraint = opts?.constraint ?? null
  if (caseId === null || caseId === undefined) {
    const lines = reader.cases().map((one) => caseLine(one, run, graph))
    // Asked exactly as it always was while no bottleneck is handed in.
    return put(headOf(run, graph), said(constraint ? findingsOf(run, graph, reader, { constraint }) : findingsOf(run, graph, reader)), 'Work', lines)
  }
  // A piece of work the run does not have has no rows and nothing worth a look: the text is the run's sentence alone.
  if (!reader.cases().some((one) => one.case === caseId)) return put(headOf(run, graph), [], 'Trace', [])
  const lines = listRows(traceOf(run, graph, reader, caseId), () => true).map((row) => traceLine(row))
  return put(headOf(run, graph), said(findingsOf(run, graph, reader, constraint ? { caseId, constraint } : { caseId })), 'Trace', lines)
}

/**
 * The text's first line: the run in a sentence. Of a recorded run (the owner's feature "traces") it says first
 * where the record comes from, in the trace reader's words: "Recorded 21 Nov, 14:02 UTC, read from
 * agent.otlp.json. Nothing here is simulated." Of every run the engine worked out: the run's sentence, as ever.
 */
function headOf(run: FactoryRun, graph: FactoryGraph): string {
  const said = sayRun(run, graph)
  return run.source === 'recorded' ? `${sayRecordedFrom(run.recorded ?? { startedAt: null, file: '' })} ${said}` : said
}

/** The sentences of findings. */
function said(findings: ReadonlyArray<{ say: string }>): string[] {
  return findings.map((finding) => finding.say)
}

/** The text of sentences and rows that were handed in. */
function written(input: TraceTextInput): string {
  const lines = input.rows.map((row) => ('type' in row ? traceLine(row, input.length, input.tokens) : workLine(row, input.where, input.length, input.tokens)))
  return put(input.run, input.findings, isTrace(input.rows) ? 'Trace' : 'Work', lines)
}

/** The parts, a blank line between them: the run, "Worth a look" with its sentences, the list under its title. A part with nothing in it is left out. */
function put(run: string, findings: readonly string[], title: 'Trace' | 'Work', lines: readonly string[]): string {
  const parts: string[] = []
  const said = oneLine(run)
  if (said) parts.push(said)
  const worth = findings.map(oneLine).filter((finding) => finding !== '')
  if (worth.length > 0) parts.push(['Worth a look', ...worth.map((finding) => `- ${finding}`)].join('\n'))
  if (lines.length > 0) parts.push([title, ...lines].join('\n'))
  return parts.length > 0 ? `${parts.join('\n\n')}\n` : ''
}

/** Words on one line: a name or a sentence typed with line breaks or tabs in it would break the list. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function isTrace(rows: readonly TraceRow[] | readonly WorkRow[]): rows is readonly TraceRow[] {
  return rows.length > 0 && 'type' in rows[0]
}

/** One line: its name, then what its columns have to say. A name that ends with a mark of its own ("…the Acme close?") is followed by no colon. */
function line(depth: number, name: string, said: string[]): string {
  const columns = said.filter((part) => part !== '')
  const after = /[.?!…]$/.test(name) ? ' ' : ': '
  return `${'  '.repeat(Math.max(0, depth))}- ${name}${columns.length > 0 ? `${after}${columns.join(', ')}` : ''}`
}

/** Money and tokens as the columns say them, the tokens with their word (or as `say` says them, where one is handed in); nothing for none. */
function spent(cost: number, tokens: number, say?: (count: number) => string): string[] {
  const money = cost > 0 ? formatMoney(cost) : ''
  const count = tokens < 0.5 ? '' : say ? say(tokens) : `${formatTokens(tokens, { short: true })} ${Math.round(tokens) === 1 ? 'token' : 'tokens'}`
  return [money === '$0' ? '' : money, count]
}

/** A row of a trace: the shape's name with what the dock's chips say (a fold, a lap, a part), how it ended, how long, what it cost with all under it. */
function traceLine(row: TraceRow, length: (seconds: number) => string = formatSpan, tokens?: (count: number) => string): string {
  let name = oneLine(row.title) || oneLine(row.name) || 'A step'
  if (row.type === 'uses') name += ' in use'
  if (row.type === 'fold' && row.count !== undefined) name += ` ×${row.count}`
  if (row.lap > 1) name += `, lap ${row.lap}`
  if (row.part) name += `, part ${row.part[0]} of ${row.part[1]}`
  // How it ended, as the trace says it (one rule in `traceOf`): its outcome; "joined the others" where its work became part of other work; nothing while it is under way.
  let ended = row.outcome !== undefined ? outcomeWords(row.outcome) : row.joined === true ? JOINED : ''
  let took = Math.max(0, row.end - row.start)
  if (row.type === 'fold') {
    // A fold stands for several calls: how each ended, and their times added up.
    ended = Object.entries(row.outcomes ?? {})
      .filter(([, count]) => count > 0)
      .map(([outcome, count]) => `${count} ${outcomeWords(outcome)}`)
      .join(', ')
    took = row.segments.reduce((total, segment) => total + Math.max(0, segment.end - segment.start), 0)
  }
  return line(row.depth, name, [ended, length(took), ...spent(row.costAll, row.tokensAll, tokens)])
}

/** A piece of work in the list of all work: how it ended, or that it is still open, and where when the shape's name was handed in. */
function workLine(work: WorkRow, where: ((station: StationId) => string | undefined) | undefined, length: (seconds: number) => string = formatSpan, tokens?: (count: number) => string): string {
  const how = work.fate === 'open' ? 'still open' : outcomeWords(work.outcome)
  const at = work.endedAt === null || where === undefined ? '' : oneLine(where(work.endedAt) ?? '')
  return line(0, oneLine(work.name) || 'A piece of work', [at ? `${how} at ${at}` : how, length(work.took), ...spent(work.cost, work.tokens, tokens)])
}

/** A piece of work of the engine's list (`reader.cases()`), in the same line: its name, how it ended and where, how long it took, what it cost. */
function caseLine(one: CaseSummary, run: FactoryRun, graph: FactoryGraph): string {
  const how = one.fate === 'open' ? 'still open' : one.outcome ? outcomeWords(one.outcome) : one.fate
  const at = one.at ? oneLine(shapeWords(run, graph, one.at)) : ''
  const took = Math.max(0, (one.ended ?? recordEnd(run)) - one.born)
  return line(0, oneLine(one.name) || 'A piece of work', [at ? `${how} at ${at}` : how, formatSpan(took), ...spent(one.cost, one.tokens)])
}
