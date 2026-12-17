import { stampedOtlp } from '../aws'
import { readFactory, readRun } from '../factory/engine'
import type { CaseSummary, FactoryGraph, RunReader } from '../factory/engine'
import { findingsOf } from '../factory/findings'
import { listRows, ownFindingsOf, traceOf, traceText, workOf } from '../factory/observe'
import {
  holdsForRecorded,
  isRefusal,
  placeTrace,
  readTraceFile,
  recordOf,
  sayHeadline,
  sayLeft,
  sayLength,
  sayNoConnector,
  sayNoShape,
  sayNotKnown,
  sayFailedAt,
  sayPlaced,
  sayRecordedFrom,
  sayRefusal,
  TRACE_LIMITS,
  TRACE_NAMES_FACT,
  WORDS,
} from '../factory/traces'
import type { Placing, RecordedFacts, Refusal, TraceFile, TraceLimits, TraceReport } from '../factory/traces'
import { formatCount, formatTokens } from '../factory/words'
import { endsIn } from '../import/endsIn'
import { flattenToRoot } from '../model/diagrams'
import type { ArchDocument, FactoryRun, StationId } from '../model/types'
import { FactoryRequestError, readRunRequest } from './factory'
import type { RunReport, RunTrace } from './factory'
import { flatName, workAsked } from './factoryText'
import { withoutUnseen } from './unseen'
import { isRecord, show } from './fields'
import { saidBare } from './labelSaid'

/**
 * A recorded run for a program (docs/traces.md): whoever works without the app's window (a script on the command
 * line, a program over the local server, a model through the MCP server) hands in the text of a trace file and
 * gets what the app's door gives: the same placing, the same list of what had no shape, and a text that is never
 * called simulated. Pure and without a browser, and nothing here sends anything anywhere: the reader
 * (src/factory/traces) reads the text in the process that calls this.
 *
 * `importRun` writes a text of its own. It never calls `describeRun` or the results' text: a verdict, a fix, a
 * bottleneck and a luck are said of a simulated run and are true of none that really happened. Every sentence
 * more than one reader says of a recorded run is the trace reader's (`say…` of src/factory/traces), each handed
 * the quotes a text for a model uses; the rows are written by Observe's `traceText`. The few sentences only this
 * file says are in `IMPORT_WORDS`, and for what failed in `failedLines`, `restOfFailed` and `noFailedWork`.
 *
 * One run's length reads one way in one answer: the rows and Observe's own finding are
 * handed the trace reader's `sayLength`, which the headline is written with ("42.5 s" in all three). So do its
 * tokens: the rows are handed the long form the headline says them in ("7,040 tokens", not the
 * dock's "7k tokens"), so that the calls of a piece of work add up to the sum above them.
 */

/** What `importRun` takes. */
export interface ImportRequest {
  /** The text of the trace file, as it is. */
  text: string
  /** The file's base name, or "standard input": never a path. Only what follows the last slash is kept. */
  name: string
  /** The answer then has the rows of that piece of work, unfolded: its number (1 is the first that began), "lead", "slowest", "failed", or "costliest" where the trace says what things cost. */
  trace?: RunTrace
}

/** What a recorded run says of itself (the trace reader's facts, as they are) and the lines of its block in the text. */
export type RecordedBlock = RecordedFacts & {
  /** What was placed, each name with no shape, each pair with no connector, each thing left out: as the text says them. */
  lines: string[]
}

/** The answer for a recorded run: a run's report with `recorded`. No verdict, comparison, kept run, bottleneck, plays or trials: absent, not empty. */
export interface RecordedReport extends RunReport {
  recorded: RecordedBlock
}

/** What `importRun` may be handed beside the request. */
export interface ImportOptions {
  /** The reader's limits, each over the usual one: so that a test of a limit runs on small numbers. */
  limits?: Partial<TraceLimits>
}

/** What a trace file is called when it came from standard input. */
export const STANDARD_INPUT = 'standard input'

/** The endings a path that comes from a language model may have. */
export const IMPORT_ENDINGS = ['.json', '.jsonl', '.ndjson'] as const

/**
 * A path as it was given, on one line: cleaned as a name out of a trace is (`flatName`), and without the
 * characters that nobody sees (`withoutUnseen`: the space of no width, the word joiner and the soft hyphen among
 * them). As in a name on a disk, the two joiners stay, and a selector right behind a pictograph: words of Persian
 * and Hindi and an emoji of several parts are written with them. What a refusal of a path says, and never
 * anything of the file there.
 */
function asGiven(path: string): string {
  // A character that goes leaves no blank where it stood: the blanks on its two sides are made one after it went.
  const flat = flatName(withoutUnseen(flatName(path)))
  return flat.length > 400 ? `${flat.slice(0, 400)}…` : flat
}

/**
 * The sentences only this seat says (every other sentence of a recorded run is the trace reader's). None quotes
 * a file or passes on a parser's message.
 */
export const IMPORT_WORDS = Object.freeze({
  /** "import" with any other field of a run request but "trace", by the name that was given. */
  alone: (field: string): string => `A recorded run is read as it happened: ${show(field)} reads a simulated run. With "import" send "trace" or nothing.`,
  /** "import" that is not the text of a file and its name. */
  shape: '"import" must be an object with "text" (the text of a trace file) and "name" (the file\'s name, without its folders).',
  /** A field of "import" that is not one. */
  unknown: (field: string): string => `Unknown field ${show(field)} in "import". Fields there: "text", "name".`,
  /** The three refusals of a path that came from a language model. */
  ending: 'The file to import must end in .json, .jsonl or .ndjson.',
  noFile: (path: string): string => `There is no file at ${asGiven(path)}.`,
  folder: (path: string): string => `${asGiven(path)} is a folder, not a file.`,
  /** A file that is there and that the system does not let this process read: said so, and nothing the system said of it. */
  unreadable: (path: string): string => `${asGiven(path)} cannot be read.`,
  /** "import" of the MCP tool that is neither a path alone nor the text of a file with its name. */
  give: 'Give "import" as { "path" } (a trace file on this machine, ending in .json, .jsonl or .ndjson) or as { "text", "name" } (the text of a trace file and the file\'s name): one of the two.',
  /** What the tool and the request say of themselves. */
  tool: 'Reads a trace file of a real run and places it on the diagram. What comes back holds the names the trace uses for its agents, tools and models, and they go to your model\'s provider with it.',
  /** What a tab says of a recorded run in place of its headline, and what the chat's agent is then told: that it is there, and nothing of what is in it. */
  headline: 'A recorded run',
  onStage: "A recorded run is on the person's stage. What is in it is not shared with you: ask them to import the file if they want you to read it.",
  /**
   * What an agent is told beside "When you report a result, say that it is simulated", in the MCP server's
   * instructions and in the chat agent's: one line under that one, in both. A recorded run is never reported as
   * simulated.
   */
  report: 'A run read with "import" (run_scenario) is recorded, not simulated: it is what a real system did, read from a trace file. Report it as recorded, never as simulated.',
})

/** True for a path that ends as a trace file may (`IMPORT_ENDINGS`, by `endsIn`). */
export const hasImportEnding = (path: string): boolean => endsIn(path, IMPORT_ENDINGS)

/**
 * The name a trace file is handed to the reader by: its base name, or "standard input" for "-". Never its path: a
 * person's folder names go into no record, no saved run and no text an agent reads.
 */
export function traceFileName(source: string): string {
  if (source.trim() === '-') return STANDARD_INPUT
  // Everything up to the last slash goes, a folder whose name holds a line break too.
  return source.replace(/[\\/]+$/, '').replace(/^[\s\S]*[\\/]/, '')
}

/** The most characters of a name of a trace in a text. */
const NAME = 200

/**
 * A name of a trace as a text for a model has it: data. One line, 200 characters at the most, in the quotes the
 * texts already use for what comes out of a diagram (`quoted` of factoryText.ts and of the agent's context), and
 * no control character, mark that turns the text or mark of the tag block in it (`flatName` of factoryText.ts, which says a name kept
 * with the diagram by the same rule: each is a space). A name that looks like an instruction is still a name
 * in quotes.
 */
export function quotedName(text: string): string {
  const flat = flatName(text)
  if (flat.length <= NAME) return JSON.stringify(flat)
  let head = flat.slice(0, NAME - 1)
  const last = head.charCodeAt(head.length - 1)
  if (last >= 0xd800 && last <= 0xdbff) head = head.slice(0, -1)
  return JSON.stringify(`${head.trimEnd()}…`)
}

const QUOTE = { quote: quotedName }

/**
 * A file's name that a sentence may say as it is: letters, digits, ".", "_" and "-", with a letter or a digit
 * among them and no "." at its end. A name of dots or dashes alone ("..") would read as the sentence's own
 * marks, and one that ends in a full stop ("trace.") would run into the sentence's own.
 */
const PLAIN_NAME = /^(?=.*[A-Za-z0-9])[A-Za-z0-9._-]*[A-Za-z0-9_-]$/

/**
 * A name in which no character is seen: controls, marks of format (those of direction among them), halves of a
 * pair, the code points that are no characters, and every kind of space. Everything the reader takes out of a
 * name is among these, so a name it would keep nothing of is known here before it is handed over.
 */
const NOTHING_SEEN = /^[\p{Cc}\p{Cf}\p{Cs}\p{Z}\p{Noncharacter_Code_Point}]*$/u

/**
 * A run request as it was sent, when it is `importRun`'s: one with "import". Null for every other, which is
 * `runScenario`'s. Takes the request as it came and as `readRunRequest` hands it on.
 *
 * @throws FactoryRequestError for an "import" that is not { text, name }, and for any other field beside it but
 * "trace", by the name that was given: so a field a later build adds to a run request is refused here too
 */
export function readImportRequest(input: unknown): ImportRequest | null {
  if (!isRecord(input) || input.import === undefined || input.import === null) return null
  const given = input.import
  // What was sent is never shown back: it may be the text of a file.
  if (!isRecord(given)) throw new FactoryRequestError(IMPORT_WORDS.shape)
  const unknown = Object.keys(given).find((key) => key !== 'text' && key !== 'name')
  if (unknown !== undefined) throw new FactoryRequestError(IMPORT_WORDS.unknown(unknown))
  if (typeof given.text !== 'string' || typeof given.name !== 'string' || given.name.trim() === '') throw new FactoryRequestError(IMPORT_WORDS.shape)
  for (const key of Object.keys(input)) {
    if (key === 'import' || key === 'trace' || input[key] === undefined || input[key] === null) continue
    throw new FactoryRequestError(IMPORT_WORDS.alone(key))
  }
  const request: ImportRequest = { text: given.text, name: given.name }
  // "trace" is read as a run request's is, and refused in the same words.
  const trace = readRunRequest({ trace: input.trace }).trace
  if (trace !== undefined) request.trace = trace
  return request
}

/** How many lines of a kind a text holds at the most: a text is read by a person in a terminal and by a model. */
const MOST = { work: 200, rows: 400, names: 40, pairs: 40, failed: 20, numbers: 10 } as const

/** "1 more row is", "12 more rows are". */
function more(count: number, one: string, many: string): string {
  return `${formatCount(count)} more ${count === 1 ? one : many}`
}

/** A text as its lines, without the empty ones at its ends. */
function linesOf(text: string): string[] {
  const lines = text.split('\n')
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop()
  while (lines.length > 0 && lines[0].trim() === '') lines.shift()
  return lines
}

/** Why no record was made, as a refusal of a request says it: the reader's own sentence, and for a trace of which nothing is placed its names with their counts. */
function refusalWords(refusal: Refusal): string {
  const say = sayRefusal(refusal)
  if (refusal.why !== 'nothingPlaced' || !refusal.report) return say
  const names = noShapeLines(refusal.report)
  if (names.length === 0) return say
  return `${say} ${names.join('; ')}. To place a name, write it into the fact "${TRACE_NAMES_FACT}" of the shape it belongs to (several names: a comma between them) and ask again.`
}

/** A line a name with no shape, in the table's order; past the most that are listed, one line for the rest, in the reader's own words for names past a limit. */
function noShapeLines(report: Pick<TraceReport, 'rows'>): string[] {
  const none = report.rows.filter((row) => row.shape === null)
  const named = none.filter((row) => row.more === undefined).slice(0, MOST.names)
  const lines = named.map((row) => sayNoShape(row, QUOTE))
  const rest = none.filter((row) => !named.includes(row))
  if (rest.length > 0) {
    const spans = rest.reduce((sum, row) => sum + row.spans, 0)
    const more = rest.reduce((sum, row) => sum + (row.more ?? 1), 0)
    lines.push(sayNoShape({ name: '', spans, more }))
  }
  return lines
}

/**
 * The block of a recorded run: how much of the file is placed, then a line a name with no shape, a line a pair
 * with no connector, a line for each thing that was left out, and for a made-up file that no system wrote it.
 * Every line is the trace reader's.
 */
function blockLines(report: TraceReport, graph: FactoryGraph, limits: TraceLimits): { placed: string; rows: string[]; madeUp: string | null } {
  const facts = report.recorded
  const rows = noShapeLines(report)
  const pairs = facts.noConnector
  for (const pair of pairs.slice(0, MOST.pairs)) rows.push(sayNoConnector(pair, graph, QUOTE))
  if (pairs.length > MOST.pairs) rows.push(sayLeft({ what: 'pairs', count: pairs.length - MOST.pairs, limit: MOST.pairs }, limits))
  for (const left of report.left) rows.push(sayLeft(left, limits))
  return { placed: sayPlaced(facts, report.added), rows, madeUp: facts.madeUp ? WORDS.madeUp : null }
}

/**
 * What failed, as the file has it: where (the shape's name, or the trace's own name in quotes where it has no
 * shape), when, and the trace's words for it as data. In the order they failed; the first of them, and how many more.
 *
 * Spans whose lines would read alike (one name, one moment as a text says it, the same words: a tool tried again
 * at once) are ONE line that says how many, so every failed span is counted once: by a line of its own, by the
 * count in a line, or by the count of the rest.
 */
function failedLines(file: TraceFile, placing: Placing, report: Pick<TraceReport, 'rows'>, graph: FactoryGraph, run: FactoryRun): string[] {
  const fits = placing.of.length === file.spans.length && report.rows.length === placing.rows.length
  const failed: Array<{ when: number; who: string; words: string; placed: boolean }> = []
  file.spans.forEach((span, index) => {
    if (!span.failed) return
    const shape = fits ? (report.rows[placing.of[index]]?.shape ?? null) : null
    const label = shape === null ? '' : saidBare((graph.stations.get(shape)?.label ?? '').replace(/\s+/g, ' ').trim())
    const who = shape === null ? `${quotedName(span.name)}, which has no shape,` : label || 'A shape with no name'
    failed.push({ when: span.end ?? span.start, who, words: span.words ? quotedName(span.words) : '', placed: shape !== null })
  })
  failed.sort((a, b) => a.when - b.when)
  const said = new Map<string, { who: string; at: string; words: string; times: number; placed: boolean }>()
  for (const one of failed) {
    const at = sayLength(one.when)
    // One at a shape and one at a name with no shape never read alike, whatever the shape is called.
    const key = `${one.placed ? 'shape' : 'none'}\n${one.who}\n${at}\n${one.words}`
    const alike = said.get(key)
    if (alike) alike.times++
    else said.set(key, { who: one.who, at, words: one.words, times: 1, placed: one.placed })
  }
  const all = [...said.values()]
  const lines = all.slice(0, MOST.failed).map((one) => sayFailedAt(one.who, one.at, one.words, one.times))
  const rest = all.slice(MOST.failed)
  const count = rest.reduce((sum, one) => sum + one.times, 0)
  if (count > 0) {
    const none = rest.reduce((sum, one) => sum + (one.placed ? 0 : one.times), 0)
    const names = new Set(rest.filter((one) => !one.placed).map((one) => one.who)).size
    // A row of the record says "failed" for a span that has a row of its own and ended. Where as many rows say
    // it as failed spans have a shape, each of those is such a row: only then is a trace pointed to.
    const rows = run.spans.reduce((sum, span) => sum + (span.kind === 'work' && span.outcome === 'failed' ? 1 : 0), 0)
    lines.push(restOfFailed(count, none, names, rows === failed.reduce((sum, one) => sum + (one.placed ? 1 : 0), 0)))
  }
  return lines
}

/**
 * The failed spans a text does not list, in a sentence that is true of the run: how many, and where each is. One
 * at a name with no shape (`none` of them, at `names` names) is in no row of any piece of work, and one at a
 * shape has a row that says so only where it is a visit or a call of its own (`rowed`: every failed span at a
 * shape is one): one that became part of its visit, was too deep to be shown or never ended has none, and then
 * no trace is pointed to.
 */
function restOfFailed(count: number, none: number, names: number, rowed: boolean): string {
  const head = `${formatCount(count)} more failed: `
  const placed = count - none
  if (placed === 0) return `${head}${count === 1 ? 'at' : 'each at'} a name with no shape.`
  if (none === 0) return rowed ? `${head}the trace of a piece of work has each.` : `${head}${count === 1 ? 'at' : 'each at'} a shape of the drawing.`
  const first = `${formatCount(none)} at ${names === 1 ? 'a name' : 'names'} with no shape`
  if (rowed) return `${head}${first}, and the trace of a piece of work has the other${placed === 1 ? '' : ` ${formatCount(placed)}`}.`
  return `${head}${first}, ${formatCount(placed)} at ${placed === 1 ? 'a shape' : 'shapes'} of the drawing.`
}

/**
 * What is said where "failed" was asked for and no piece of work of a recorded run ended failed, in place of its
 * rows. A sentence that is true of THIS run: a call may have failed inside a piece of work that went on and
 * ended done, and then the pieces of work whose rows show a failure are named by their numbers. What it offers
 * is only what this trace can answer: "costliest" where the trace says what things cost.
 */
function noFailedWork(run: FactoryRun, file: TraceFile, cases: readonly CaseSummary[], facts: RecordedFacts): string {
  if (!file.spans.some((span) => span.failed)) {
    const words = facts.unknown.includes('cost') ? '"lead", "slowest"' : '"lead", "slowest", "costliest"'
    return `Nothing failed in this run, so there is no failed piece of work to trace. Ask for ${words} or ${cases.length === 1 ? 'the number 1' : `a number from 1 to ${cases.length}`}.`
  }
  const none = 'No piece of work ended failed in this run'
  // A failure a piece of work's rows show: a visit or a call of the record that ended failed. One at a name with no shape is in no row.
  const inside = new Set<number>()
  for (const span of run.spans) if (span.kind === 'work' && span.outcome === 'failed') inside.add(span.case)
  // A number to ask for is written as it is typed: no comma in it.
  const numbers = cases.filter((one) => inside.has(one.case)).map((one) => String(one.number))
  if (numbers.length === 0) return `${none}. What failed is listed under "Worth a look".`
  if (numbers.length === 1) return `${none}: number ${numbers[0]} has a failure inside it. Ask for the number ${numbers[0]}.`
  const first = numbers.slice(0, MOST.numbers)
  const listed = `numbers ${first.slice(0, -1).join(', ')} and ${first[first.length - 1]}`
  if (numbers.length <= MOST.numbers) return `${none}: ${listed} have a failure inside them. Ask for one of them by its number.`
  return `${none}: ${formatCount(numbers.length)} have a failure inside them, the first of them ${listed}. Ask for one of them by its number.`
}

/**
 * What is worth a look in a recorded run: of the shared findings and of Observe's own, those that are true of a
 * trace (`holdsForRecorded`), about the whole run and, with a piece of work asked for, about that one too; then
 * what failed. Each said once, and no fix under any: a fix is for a drawing that was simulated.
 *
 * A finding about one piece of work names it ("… went round again"), and a piece of work of a recorded run is
 * called by a name of the trace: that name is put in quotes where a sentence says it.
 */
function worthLines(run: FactoryRun, graph: FactoryGraph, reader: RunReader, doc: ArchDocument, facts: RecordedFacts, traced: number | null, failed: readonly string[]): string[] {
  const lines: string[] = []
  const add = (say: string): void => {
    const line = say.replace(/\s+/g, ' ').trim()
    if (line !== '' && !lines.includes(line)) lines.push(line)
  }
  const cases = reader.cases()
  const nameOf = new Map(cases.map((one) => [one.case, one.name.replace(/\s+/g, ' ').trim()]))
  const asData = (say: string, about: readonly number[]): string => {
    let out = say.replace(/\s+/g, ' ').trim()
    const names = new Set(about.slice(0, 200).map((id) => nameOf.get(id) ?? ''))
    for (const name of names) if (name !== '' && out.includes(name)) out = out.split(name).join(quotedName(name))
    return out
  }
  const about = (caseId: number | null): void => {
    const one = caseId !== null ? [caseId] : cases.length === 1 ? [cases[0].case] : []
    for (const finding of caseId === null ? findingsOf(run, graph, reader) : findingsOf(run, graph, reader, { caseId })) {
      if (holdsForRecorded(finding.code, facts)) add(asData(finding.say, [...one, ...(finding.cases ?? [])]))
    }
    for (const finding of ownFindingsOf(run, graph, reader, caseId === null ? { doc, length: sayLength } : { doc, caseId, length: sayLength })) if (holdsForRecorded(finding.rule, facts)) add(asData(finding.say, one))
  }
  about(null)
  if (traced !== null) about(traced)
  // What failed is said as `failedLines` counted it: no line of it is dropped for reading like another.
  for (const line of failed) lines.push(line)
  return lines
}

/**
 * Reads a trace file onto a document and says what really happened (docs/traces.md): the graph of the document as
 * `runScenario` makes it, the file read and placed by the trace reader, and a report of the type a simulated run
 * answers. Nothing is changed and nothing is sent: the text is read here, in the process that calls this.
 *
 * Its text, in this order: the headline ("Recorded 21 Nov, 14:02 UTC: 42.5 s, 7,040 tokens, cost not in the
 * trace"); "Work" and a line a piece of work, or with `trace` the rows of that piece of work UNFOLDED, in the
 * order they happened (for a run that really happened the order of an agent's loop is the point); "Worth a look"
 * with the findings that are true of a trace and what failed, no fix under any; how much was placed, with a line
 * a name that has no shape, a pair with no connector and a thing left out; and last where it was read from
 * ("Recorded 21 Nov, 14:02 UTC, read from last-night.otlp.json. Nothing here is simulated.").
 *
 * Every name of the trace in that text is data: one line, 200 characters at the most, in quotes. What was said
 * in the run (prompts, answers, a tool's arguments) is never read, so none of it is in the answer.
 *
 * @throws FactoryRequestError, in one sentence that says what is there, for a file that is no trace (by its
 * kind where the reader knows it), a text over the limit, a trace of which nothing is placed (with its names
 * and their counts), and "costliest" where the trace says no cost
 */
export function importRun(document: ArchDocument, asked: ImportRequest, opts: ImportOptions = {}): RecordedReport {
  // Read here too, so that whoever calls this with a request as it was sent is refused in the same words.
  const request = readImportRequest({ import: { text: asked?.text, name: asked?.name }, trace: asked?.trace })
  if (request === null) throw new FactoryRequestError(IMPORT_WORDS.shape)
  const limits: TraceLimits = opts.limits ? { ...TRACE_LIMITS, ...opts.limits } : TRACE_LIMITS
  const doc = flattenToRoot(document)
  const graph = readFactory(doc)
  // A name of which nothing is seen (slashes alone, control characters, spaces) names no file: the reader is
  // handed none, and has its own words for that ("a file with no name").
  const named = traceFileName(request.name)
  const nameless = NOTHING_SEEN.test(named)
  // The reader's three steps in a row (what its `readTrace` does), with the file and the placing kept in hand:
  // a span that failed at a name with no shape is in the file and not in the record.
  const file = readTraceFile(stampedOtlp(request.text, doc), nameless ? '' : named, { limits })
  if (isRefusal(file)) throw new FactoryRequestError(refusalWords(file))
  const placing = placeTrace(file, graph, { limits })
  const reading = recordOf(file, placing, graph, doc, { limits })
  if (isRefusal(reading)) throw new FactoryRequestError(refusalWords(reading))
  const { run, report } = reading
  const facts = report.recorded
  if (request.trace === 'costliest' && facts.unknown.includes('cost')) {
    throw new FactoryRequestError(`"trace": "costliest" has no answer for this run: ${sayNotKnown(facts)}. Ask for "lead", "slowest", "failed" or the number of a piece of work.`)
  }
  const reader = readRun(run, graph)
  const cases = reader.cases()
  const headline = sayHeadline(report)
  const where = (station: StationId): string | undefined => graph.stations.get(station)?.label

  // "Work" and a line a piece of work; or the rows of the one asked for, unfolded, as Observe writes rows.
  let listed: string[]
  let traced: number | null = null
  if (request.trace === undefined) {
    const work = workOf(run, graph, doc)
    listed = linesOf(traceText({ run: '', findings: [], rows: work.slice(0, MOST.work).map((row) => ({ ...row, name: quotedName(row.name) })), where, length: sayLength, tokens: formatTokens }))
    if (work.length > MOST.work) listed.push(`- ${more(work.length - MOST.work, 'piece of work is', 'pieces of work are')} not listed: ask for one by its number ("trace": ${MOST.work + 1}).`)
  } else {
    const found = workAsked(run, reader, request.trace)
    // A word or a number that names no piece of work is said, not refused. For "failed" the sentence is this
    // file's: the one of a simulated run says that nothing failed, and offers "costliest" whatever the trace says.
    if ('none' in found) listed = [request.trace === 'failed' && cases.length > 0 ? noFailedWork(run, file, cases, facts) : found.none]
    else {
      traced = found.work.case
      const rows = listRows(traceOf(run, graph, reader, traced, { fold: false }), () => true)
      // The piece of work is called by a name of the trace: the shapes under it by what the drawing calls them.
      listed = linesOf(traceText({ run: '', findings: [], rows: rows.slice(0, MOST.rows).map((row) => (row.type === 'work' ? { ...row, title: quotedName(row.title) } : row)), length: sayLength, tokens: formatTokens }))
      if (rows.length > MOST.rows) listed.push(`- ${more(rows.length - MOST.rows, 'row is', 'rows are')} not listed.`)
    }
  }
  const worth = linesOf(traceText({ run: '', findings: worthLines(run, graph, reader, doc, facts, traced, failedLines(file, placing, report, graph, run)), rows: [] }))
  const block = blockLines(report, graph, limits)
  // The file's name stands as it is where it is plain, as a person reads it, and so do the reader's words for a
  // file with no name, which are no name; any other is data in quotes.
  const last = sayRecordedFrom(facts, nameless || PLAIN_NAME.test(facts.file) ? undefined : QUOTE)

  const blocks: string[][] = [[headline]]
  if (listed.length > 0) blocks.push(listed)
  if (worth.length > 0) blocks.push(worth)
  blocks.push([block.placed, ...block.rows.map((row) => `- ${row}`), ...(block.madeUp === null ? [] : [block.madeUp])])
  blocks.push([last])

  const stations: RunReport['stations'] = {}
  for (const [id, row] of Object.entries(run.stations)) stations[id] = { ...row, label: graph.stations.get(id)?.label ?? id }
  return {
    scenario: { id: run.scenario.id, name: run.scenario.name, builtIn: false },
    part: 'load',
    whatIf: null,
    seed: 0,
    asDrawn: false,
    stopped: run.stopped,
    ended: run.ended,
    basis: run.basis,
    headline,
    totals: run.totals,
    stations,
    checks: [],
    problems: [],
    cases: cases.slice(0, 200).map((one) => one.number),
    recorded: { ...facts, lines: [block.placed, ...block.rows, ...(block.madeUp === null ? [] : [block.madeUp])] },
    text: `${blocks.map((lines) => lines.join('\n')).join('\n\n')}\n`,
  }
}
