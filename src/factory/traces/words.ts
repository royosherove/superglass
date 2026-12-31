import { nameInMarksWhole } from '../../api/labelSaid'
import { NAME } from '../../name.mjs'
import { formatCount, formatMoney, formatTokens } from '../words'
import type { FactoryGraph } from '../engine'
import type { Seconds } from '../../model/types'
import { TRACE_LIMITS } from './limits'
import type { TraceLimits } from './limits'
import type { Left, NoConnector, RecordedFacts, RecordedName, Refusal, RefusalWhy, SayOptions, StillPlaced, TraceReport } from './types'

/**
 * Every sentence that more than one seat says of a recorded run, each one function, pinned once in this folder's
 * tests (docs/traces.md). The app, the local server and the command line quote these answers and write none of
 * them again. Every moment that is said carries its zone: UTC, as the trace wrote it.
 *
 * A function that says a name of the trace takes `opts.quote`: a seat that prints for a model hands in the
 * quotes its texts use; for a person the name stands as it is. No sentence here quotes a file's text or passes
 * on a parser's message.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

const NO_INSTANT = `A recorded run, saved from ${NAME.display}: when it was recorded is not in the file`

/** What is said once and is no function of a run. */
export const WORDS = Object.freeze({
  utc: 'Times are UTC, as the trace wrote them.',
  noWaits: 'A trace says when a span began and ended, not what work waited for: no waiting is shown.',
  here: 'Read on this machine. Nothing is sent anywhere, except the names you keep with the diagram.',
  agentNotTold: 'The agent in the chat is not told what is in it.',
  keptNames: 'Kept names become part of the diagram: they are saved with it, and whoever reads the diagram reads them, the agent in the chat too.',
  madeUp: 'This run is made up: no system wrote it.',
  builtTo: `${NAME.possessive} reader was built to made-up files. If this reads wrong, the file's shape is what is needed.`,
  /** What stands where a sum of money or a count of tokens would: never "$0.00", never "none". */
  costNotKnown: 'cost not in the trace',
  tokensNotKnown: 'tokens not in the trace',
})

const two = (value: number): string => String(value).padStart(2, '0')

/** "1 span", "6 spans", "1,250 spans". */
function some(count: number, one: string, many = `${one}s`): string {
  return `${formatCount(count)} ${count === 1 ? one : many}`
}

/** A number with at most `places` decimals and no zeros trailing after them. */
function trimmed(value: number, places: number): string {
  const text = value.toFixed(places)
  return text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text
}

/**
 * How long something really took, to the tenth of a second under a minute and with both units above it: "0.8 s",
 * "42.5 s", "2 min 40 s", "1 h 5 min", "2 days 3 h". The app's `formatSpan` rounds to one unit ("43 s", "2.7 min"),
 * which is right for a typical time of a simulated run and loses what a recorded run is read for.
 */
export function sayLength(seconds: Seconds): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '–'
  if (seconds < 0.995) return `${trimmed(seconds, 2)} s`
  const tenths = Math.round(seconds * 10) / 10
  if (tenths < 60) return `${trimmed(tenths, 1)} s`
  const whole = Math.round(seconds)
  if (whole < 3600) return whole % 60 === 0 ? `${whole / 60} min` : `${Math.floor(whole / 60)} min ${whole % 60} s`
  if (whole < 86_400) {
    const minutes = Math.round(seconds / 60)
    return minutes % 60 === 0 ? `${minutes / 60} h` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
  }
  const hours = Math.round(seconds / 3600)
  const days = Math.floor(hours / 24)
  return `${some(days, 'day')}${hours % 24 === 0 ? '' : ` ${hours % 24} h`}`
}

/** The instant of the record's 0, when the facts have one that can be read. */
function instantOf(facts: Pick<RecordedFacts, 'startedAt'>): Date | null {
  if (facts.startedAt === null) return null
  const date = new Date(facts.startedAt)
  return Number.isFinite(date.getTime()) ? date : null
}

/** "Recorded 21 Nov, 14:02 UTC"; of a made-up file "Made up, dated 21 Nov, 14:02 UTC". */
export function sayRecorded(facts: Pick<RecordedFacts, 'startedAt' | 'madeUp'>): string {
  const at = instantOf(facts)
  if (!at) return NO_INSTANT
  const when = `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]}, ${two(at.getUTCHours())}:${two(at.getUTCMinutes())} UTC`
  return facts.madeUp ? `Made up, dated ${when}` : `Recorded ${when}`
}

/** "Sat 21 Nov 2026, 14:02:00 UTC". */
export function sayRecordedWhole(facts: Pick<RecordedFacts, 'startedAt'>): string {
  const at = instantOf(facts)
  if (!at) return NO_INSTANT
  return `${WEEKDAYS[at.getUTCDay()]} ${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}, ${two(at.getUTCHours())}:${two(at.getUTCMinutes())}:${two(at.getUTCSeconds())} UTC`
}

/** "cost not in the trace", "tokens not in the trace", "cost and tokens not in the trace"; "" where both are known. */
export function sayNotKnown(facts: Pick<RecordedFacts, 'unknown'>): string {
  const cost = facts.unknown.includes('cost')
  const tokens = facts.unknown.includes('tokens')
  if (cost && tokens) return 'cost and tokens not in the trace'
  return cost ? WORDS.costNotKnown : tokens ? WORDS.tokensNotKnown : ''
}

/** "42.5 s, 7,040 tokens, cost not in the trace": the time it took, ONE sum of tokens (in, out and totals alone), and the money where the trace says it. */
export function sayFigures(report: Pick<TraceReport, 'recorded' | 'ended' | 'cost'>): string {
  const facts = report.recorded
  const parts = [sayLength(report.ended)]
  if (!facts.unknown.includes('tokens')) parts.push(formatTokens(facts.tokens.in + facts.tokens.out + facts.tokens.other))
  if (!facts.unknown.includes('cost')) parts.push(formatMoney(report.cost))
  const notKnown = sayNotKnown(facts)
  if (notKnown) parts.push(notKnown)
  return parts.join(', ')
}

/** "Recorded 21 Nov, 14:02 UTC: 42.5 s, 7,040 tokens, cost not in the trace". */
export function sayHeadline(report: Pick<TraceReport, 'recorded' | 'ended' | 'cost'>): string {
  return `${sayRecorded(report.recorded)}: ${sayFigures(report)}`
}

/** The file's name in a sentence: in the quotes handed in, but for "standard input", which is no name of a file. */
function fileName(facts: Pick<RecordedFacts, 'file'>, opts?: SayOptions): string {
  return opts?.quote && facts.file !== 'standard input' ? opts.quote(facts.file) : facts.file
}

/** "Recorded 21 Nov, 14:02 UTC, read from agent-3-model-2-tool.otlp.json. Nothing here is simulated." */
export function sayRecordedFrom(facts: Pick<RecordedFacts, 'startedAt' | 'madeUp' | 'file'>, opts?: SayOptions): string {
  if (!instantOf(facts)) return `${NO_INSTANT}. Nothing here is simulated.`
  return `${sayRecorded(facts)}, read from ${fileName(facts, opts)}. ${facts.madeUp ? 'No system wrote it.' : 'Nothing here is simulated.'}`
}

/** "agent-3-model-2-tool.otlp.json: 6 spans of 1 piece of work, Sat 21 Nov 2026, 14:02:00 UTC, 42.5 s." */
export function sayFile(report: Pick<TraceReport, 'recorded' | 'length'> & { left?: readonly Left[] }, opts?: SayOptions): string {
  const facts = report.recorded
  const when = instantOf(facts) ? `${sayRecordedWhole(facts)}, ` : ''
  // A run of which nothing is placed is no piece of work: where the file holds such runs, they are counted as runs.
  const runs = report.left?.some((one) => one.what === 'noWork') ?? false
  return `${fileName(facts, opts)}: ${some(facts.spans, 'span')} of ${runs ? some(facts.traces, 'run') : some(facts.traces, 'piece of work', 'pieces of work')}, ${when}${sayLength(report.length)}.`
}

/**
 * "Orders tool failed at 21.2 s: the tool refused order 0"; "search_orders failed 3 times at 0.02 s": a failure of
 * a recorded run, where, when (as it is said: `sayLength`) and, where the trace has words for it, in those words.
 */
export function sayFailedAt(who: string, at: string, words: string, times = 1): string {
  return `${who} failed ${times === 1 ? '' : `${formatCount(times)} times `}at ${at}${words === '' ? '' : `: ${words}`}`
}

/**
 * "6 of 6 spans are placed on 4 shapes."; "5 of 6 spans are placed on 3 shapes. 1 has no shape."; and of spans
 * that were added to the file's own (`TraceReport.added`): "… 2 added by Superglass, not read from the file."
 */
export function sayPlaced(facts: Pick<RecordedFacts, 'spans' | 'placed' | 'shapes'>, added = 0): string {
  const said = sayPlacedOf(facts)
  return added > 0 ? `${said} ${formatCount(added)} added by ${NAME.display}, not read from the file.` : said
}

function sayPlacedOf(facts: Pick<RecordedFacts, 'spans' | 'placed' | 'shapes'>): string {
  const none = facts.spans - facts.placed
  if (facts.placed === 0) return facts.spans === 1 ? 'Its 1 span has no shape.' : `None of its ${formatCount(facts.spans)} spans has a shape.`
  const placed = `${formatCount(facts.placed)} of ${some(facts.spans, 'span')} ${facts.placed === 1 ? 'is' : 'are'} placed on ${some(facts.shapes, 'shape')}.`
  return none > 0 ? `${placed} ${formatCount(none)} ${none === 1 ? 'has' : 'have'} no shape.` : placed
}

/** "Opened agent-3-model-2-tool.otlp.json. 6 of 6 spans are placed on 4 shapes." */
export function sayOpened(report: Pick<TraceReport, 'recorded' | 'added'>, opts?: SayOptions): string {
  return `Opened ${fileName(report.recorded, opts)}. ${sayPlaced(report.recorded, report.added)}`
}

/** "1 span at search_orders has no shape", with the reason where there is one: "…: 3 shapes are called Search". No full stop: it is a row of a list. */
export function sayNoShape(row: Pick<RecordedName, 'name' | 'spans' | 'why'> & { more?: number }, opts?: SayOptions): string {
  const have = row.spans === 1 ? 'has' : 'have'
  if (row.more !== undefined) return `${some(row.spans, 'span')} at ${some(row.more, 'more name')} ${have} no shape`
  const name = opts?.quote ? opts.quote(row.name) : row.name
  // A reason ends with the name it is about ("3 shapes are called Search"): in a text for a model it is quoted there too.
  const why = row.why === undefined ? '' : opts?.quote && row.why.endsWith(` ${row.name}`) ? `${row.why.slice(0, row.why.length - row.name.length)}${name}` : row.why
  return `${some(row.spans, 'span')} at ${name} ${have} no shape${why ? `: ${why}` : ''}`
}

/**
 * "The trace went from Support agent to Bedrock 3 times. No connector is drawn there."; where one that carries
 * work runs the other way: "…The connector between them is drawn the other way round."; where one is drawn that
 * carries no work (it says that one uses the other, or that they belong together): "…A connector is drawn there,
 * and it carries no work."
 */
export function sayNoConnector(pair: NoConnector, graph: Pick<FactoryGraph, 'stations'>, opts?: SayOptions): string {
  const called = (id: string): string => {
    const label = graph.stations.get(id)?.label.trim() || 'a shape with no name'
    return opts?.quote ? opts.quote(label) : label
  }
  const times = pair.times === 1 ? 'once' : `${formatCount(pair.times)} times`
  const drawn = pair.drawn === 'other-way' ? 'The connector between them is drawn the other way round.' : pair.drawn === 'no-work' ? 'A connector is drawn there, and it carries no work.' : 'No connector is drawn there.'
  return `The trace went from ${called(pair.from)} to ${called(pair.to)} ${times}. ${drawn}`
}

/** "Line 4."; "Lines 4, 9 and 12."; where more lines could not be read than are numbered: "Lines 4, 9, 12 and 7 more."; "" where no number is known. */
function sayLines(at: readonly number[], count: number): string {
  if (at.length === 0) return ''
  const numbers = at.map((number) => formatCount(number))
  const more = count - at.length
  if (more > 0) return `Lines ${numbers.join(', ')} and ${formatCount(more)} more.`
  if (numbers.length === 1) return `Line ${numbers[0]}.`
  return `Lines ${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}.`
}

/** One sentence for one thing that was left out, or read otherwise than it was written (a line that is not JSON: with its number after it). */
export function sayLeft(left: Left, limits: TraceLimits = TRACE_LIMITS): string {
  const n = left.count
  const one = n === 1
  // The limit that was met, where it is known: a report made again from a saved record names none.
  const limit = formatCount(left.limit ?? 0)
  const past = left.limit === undefined ? 'past the limit' : `past the limit of ${limit}`
  switch (left.what) {
    case 'line': {
      // A line that is not JSON is said by its number, never by what is in it.
      const numbers = sayLines(left.at ?? [], n)
      return `${some(n, 'line')} could not be read. The file may have been copied while it was being written.${numbers ? ` ${numbers}` : ''}`
    }
    case 'segment':
      return `${some(n, 'segment')} could not be read: ${one ? 'its document is' : 'their documents are'} not JSON.`
    case 'notTraces':
      return `${some(n, 'line')} ${one ? 'holds' : 'hold'} metrics or logs, not traces: ${one ? 'it is' : 'they are'} passed over.`
    case 'time':
      return `${some(n, 'span')} ${one ? 'has' : 'have'} a time that cannot be used: ${one ? 'it is' : 'they are'} left out.`
    case 'far':
      return `${some(n, 'span')} ${one ? 'is' : 'are'} more than ${formatCount(left.limit ?? limits.days)} days from the rest: ${one ? 'it is' : 'they are'} left out.`
    case 'noEnd':
      return `${some(n, 'span')} ${one ? 'has' : 'have'} no end: ${one ? 'it is' : 'they are'} shown as still open.`
    case 'endFirst':
      return `${some(n, 'span')} ${one ? 'ends' : 'end'} before ${one ? 'it starts' : 'they start'}: ${one ? 'it is' : 'they are'} shown with no length.`
    case 'parent': {
      const head = `${some(n, 'span')} ${one ? 'names' : 'name'} a parent that is not in this file`
      const under = left.under ?? 0
      if (under === 0) return `${head}.`
      if (under === n) return `${head}: ${one ? 'it is' : 'they are'} shown under the span that was open when ${one ? 'it' : 'each'} began.`
      return `${head}: ${formatCount(under)} of them ${under === 1 ? 'is' : 'are'} shown under the span that was open when ${under === 1 ? 'it' : 'each'} began.`
    }
    case 'under':
      return `${some(n, 'span')} ${one ? 'is' : 'are'} shown under the span that was open when ${one ? 'it' : 'each'} began: no span over ${one ? 'it' : 'them'} has a shape.`
    case 'tokensNoShape':
      return `${some(n, 'token')} ${one ? 'is' : 'are'} at spans with no shape: ${one ? 'it is' : 'they are'} not counted.`
    case 'costNoShape':
      return `${formatMoney(n)} is at spans with no shape: it is not counted.`
    case 'twice':
      return `${some(n, 'span')} ${one ? 'is' : 'are'} in the file twice: the first counts.`
    case 'ring':
      return `${some(n, 'ring')} of parents ${one ? 'was' : 'were'} cut at the span that began first.`
    case 'limit':
      return `${some(n, 'span')} ${past} ${one ? 'was' : 'were'} not read.`
    case 'attributes':
      return `${some(n, 'span')} ${one ? 'has' : 'have'} more ${left.limit === undefined ? 'attributes than are looked at' : `than ${limit} attributes`}: the rest were not looked at.`
    case 'deep':
      return `${some(n, 'call')} ${left.limit === undefined ? 'too deep to be shown' : `under more than ${formatCount(left.limit - 1)} calls`} ${one ? 'is' : 'are'} added to the call above ${one ? 'it' : 'them'}.`
    case 'names':
      return `${some(n, 'name')} ${past} ${one ? 'is' : 'are'} one row with no shape.`
    case 'noRow':
      // Of a saved record: names that have a shape and found no room in its table. How many names is not in the record: their spans are.
      return `${one ? 'The name of 1 placed span is' : `The names of ${formatCount(n)} placed spans are`} ${past} and ${one ? 'is' : 'are'} not listed.`
    case 'pairs':
      return `${some(n, 'pair')} of shapes with no connector ${past} ${one ? 'is' : 'are'} not listed.`
    case 'noWork':
      return `${some(n, 'run')} of the file ${one ? 'has' : 'have'} no span on a shape: ${one ? 'it is' : 'they are'} no piece of work here.`
  }
}

/** A limit of text as it is said: "64 MB of text", or in characters where it is no whole number of megabytes. */
function sayText(characters: number): string {
  const megabytes = characters / (1024 * 1024)
  return Number.isInteger(megabytes) && megabytes >= 1 ? `${formatCount(megabytes)} MB of text` : `${some(characters, 'character')} of text`
}

const REFUSALS: Record<RefusalWhy, (limits: TraceLimits) => string> = {
  tooLarge: (limits) => `This file is larger than ${NAME.display} reads as a recorded run: ${sayText(limits.text)} at the most.`,
  notText: () => 'This file is not UTF-8 text.',
  empty: () => 'This file is empty.',
  // No longer said by this folder: AWS X-Ray's BatchGetTraces is read (xray.ts). The name stays for whoever maps the refusals.
  xray: () => `This is AWS X-Ray's BatchGetTraces. ${NAME.display} does not read it yet.`,
  cloudwatch: () =>
    `This looks like a CloudWatch Logs export. ${NAME.display} does not read it yet: the shape of its spans has to be confirmed with a real file. What is read today is AWS X-Ray's BatchGetTraces: aws xray batch-get-traces --trace-ids <id> > last-night.json`,
  simulatedRun: () => `This is a simulated run saved from ${NAME.display}. Opening one again is not built yet: play its scenario instead.`,
  // What `readTraceFile` says of a saved recorded run: it holds no spans to place. It is opened by `readSavedRun`
  // (and by `readTrace`, which takes that way by itself); a door that has not taken that way says this.
  recordedRun: () => `This is a recorded run saved from ${NAME.display}. Opening one again is not built yet.`,
  // Said by `readSavedRun` alone. Neither quotes the file nor passes on what the validator found in it.
  runUnsound: () => `This is a recorded run saved from ${NAME.display}, and it cannot be opened: it is not as ${NAME.display} wrote it.`,
  runNewer: () => `This recorded run was saved by a newer version of ${NAME.display}: update ${NAME.display} to open it.`,
  notARun: () => `This is not a recorded run saved from ${NAME.display}.`,
  diagram: () => `This is ${NAME.withArticle} diagram: open it with Open diagram.`,
  jaeger: () => "This looks like Jaeger's download, which is not OTLP.",
  tempo: () => "This looks like Grafana Tempo's answer, which is not OTLP.",
  console: () => 'This looks like an OpenTelemetry console print, which is not OTLP.',
  metrics: () => 'This file holds OpenTelemetry metrics or logs, which are not traces.',
  none: () => `This is none of the files ${NAME.display} reads as a recorded run: OpenTelemetry traces as JSON (OTLP), or AWS X-Ray's BatchGetTraces.`,
  noSpans: () => 'This file holds no span that can be read.',
  nothingPlaced: () => 'No span of this file is placed on a shape of the drawing.',
  noSuchTrace: () => 'This file holds no run with that id.',
}

/** A refusal, with its sentence. */
export function refuse(why: RefusalWhy, limits: TraceLimits = TRACE_LIMITS, report?: TraceReport): Refusal {
  const refusal: Refusal = { refused: true, why, say: REFUSALS[why](limits) }
  if (report) refusal.report = report
  return refusal
}

/**
 * "This file is larger than Superglass reads as a recorded run: 64 MB of text at the most.": for a door that asks a
 * file's SIZE before it reads its text (the app's, and a tool that is pointed at a path).
 */
export function sayTooLarge(limits: TraceLimits = TRACE_LIMITS): string {
  return REFUSALS.tooLarge(limits)
}

/** The sentence of a refusal: what the file is and why it is not read. It never quotes the file. */
export function sayRefusal(refusal: Refusal): string {
  return refusal.say
}

/** "send_reply is gone: its 1 span has no shape now." */
export function sayGone(name: string, spans: number, opts?: SayOptions): string {
  return `${opts?.quote ? opts.quote(name) : name} is gone: its ${some(spans, 'span')} ${spans === 1 ? 'has' : 'have'} no shape now.`
}

/** "2 of its shapes are no longer in the drawing."; "" where every shape is still there. */
export function sayStillPlaced(found: Pick<StillPlaced, 'gone'>): string {
  const gone = found.gone.length
  return gone === 0 ? '' : `${formatCount(gone)} of its shapes ${gone === 1 ? 'is' : 'are'} no longer in the drawing.`
}

/**
 * "2 names cannot be kept with the diagram: the next trace asks for them again."; "" for none.
 *
 * `stays`: how many of them the next trace does NOT ask for, because another shape goes on keeping them
 * (`NamesToKeep.notKept[].stays`): "1 name cannot be kept with the diagram: the next trace puts it back where the
 * diagram keeps it."; of three names of which one stays: "3 names cannot be kept with the diagram: the next
 * trace asks for 2 of them again and puts 1 back where the diagram keeps it."
 */
export function sayNotKept(count: number, stays = 0): string {
  if (count <= 0) return ''
  const back = stays > 0 ? Math.min(Math.floor(stays), count) : 0
  const asks = count - back
  const them = (of: number): string => (of === 1 ? 'it' : 'them')
  const head = `${some(count, 'name')} cannot be kept with the diagram: the next trace`
  if (back === 0) return `${head} asks for ${them(count)} again.`
  if (asks === 0) return `${head} puts ${them(count)} back where the diagram keeps ${them(count)}.`
  return `${head} asks for ${formatCount(asks)} of them again and puts ${formatCount(back)} back where the diagram keeps ${them(back)}.`
}

/** "This file holds 11 other runs."; "" for none. */
export function sayOtherRuns(count: number): string {
  return count <= 0 ? '' : `This file holds ${some(count, 'other run')}.`
}

/** "It took 42.5 s. “A working day”, simulated, takes 2 min 40 s." */
export function sayBeside(seconds: Seconds, scenario: string, simulated: Seconds): string {
  return `It took ${sayLength(seconds)}. ${nameInMarksWhole(scenario)}, simulated, takes ${sayLength(simulated)}.`
}

/**
 * What a view that is not Observe says while a recorded run waits: "Simulate shows the scenario “A working day”,
 * simulated. The recorded run waits in Observe (Shift+4)." Build shows no run by itself: the second sentence alone.
 */
export function sayElsewhere(where: { view: string; scenario: string; chord: string }): string {
  const waits = `The recorded run waits in Observe (${where.chord}).`
  return where.view.trim().toLowerCase() === 'build' ? waits : `${where.view} shows the scenario ${nameInMarksWhole(where.scenario)}, simulated. ${waits}`
}
