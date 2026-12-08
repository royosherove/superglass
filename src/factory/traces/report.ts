import type { FactoryRun } from '../../model/types'
import { TRACE_LIMITS } from './limits'
import type { Left, PlacedHow, PlacingRow, RecordedFacts, TraceListed, TraceReport } from './types'

/** The rules that guess (src/factory/traces/place.ts): a row placed by one says so. */
const GUESSES: ReadonlySet<string> = new Set(['service', 'aws', 'provider', 'kind'])

/**
 * What is said of a recorded run that is in hand with no trace behind it: one that was saved as a file and opened
 * again (docs/traces.md).
 *
 * A record carries its own facts (`FactoryRun.recorded`, which `recordOf` writes), and the report is made again
 * from them: when it was recorded and from which file, how much of it is placed, the table of names, the pairs
 * with no connector, what is not known, and what was cut. What the record has no field for is not there, and is
 * not made up: `said` is empty (a visit's own span name is not in a record: the shape's name stands); `left`
 * holds only what the record still counts, with no limit named (the limits it was read with are not in the
 * record): what `recorded.cut` counts, the placed spans whose names found no row in the record's table, and the
 * runs of the file of which nothing is placed (`recorded.traces` less the record's pieces of work), so that
 * `sayFile` calls the file's runs "runs" as it did when the file was read; a run of `traces` has no id (there is
 * no file to make "this piece of work alone" from), the runs are the record's pieces of work, the first 2,000 of
 * them, and each is named by its label (the first stop's name WITH the last 8 characters of the trace's id,
 * "Support agent 563fa330", where the report of a file says the first stop's name alone); a listed run's `spans`
 * are its VISITS in the record (the report of a file counts the trace's spans, placed or not, and a record does
 * not say how many each run had: 9 spans of a trace on 5 visits read 9 there and 5 here), and its `length` is
 * null where a visit of it or of one of its calls never ended, as the report of a file has it (a span with no
 * shape that never ended is in no record: such a run has its length here); the report's own `length` is the
 * record's own, so where spans with no shape ran on after the last placed one `sayFile` says a shorter time
 * than it said of the file (the file's own length is in no field of a record).
 *
 * A recorded run saved before the model carried the facts has lost them: this then answers what the record itself
 * still says, and no more. The instant of its 0 is not in the file (`startedAt: null`, and `sayRecorded` says so);
 * the table, the pairs and what was left out are empty; the tokens are one sum that cannot be split again; and
 * cost and tokens are called not known where the record has none, because nobody can tell a trace that said 0
 * from one that said nothing.
 */
export function reportOf(run: FactoryRun): TraceReport {
  // The record's spans are walked once, however many pieces of work it holds: a day's file holds thousands.
  const shapes = new Set<string>()
  const visits = new Map<number, number>()
  // The pieces of work of which something never ended: the piece itself, or a call under it.
  const open = new Set<number>()
  for (const item of run.items) if (item.ended === null) open.add(item.case)
  let placed = 0
  for (const span of run.spans) {
    if (span.kind !== 'work') continue
    placed++
    shapes.add(span.at)
    visits.set(span.case, (visits.get(span.case) ?? 0) + 1)
  }
  // The runs it holds: its pieces of work, the first of them as a file's runs are listed. All of them are counted.
  const traces: TraceListed[] = []
  let pieces = 0
  for (const item of run.items) {
    if (item.parent !== null) continue
    pieces++
    if (traces.length >= TRACE_LIMITS.traces) continue
    // How long it took, in whole microseconds, as the report of the file says it.
    const length = item.ended === null || open.has(item.id) ? null : Math.round((item.ended - item.born) * 1e6) / 1e6
    traces.push({ id: '', name: item.label ?? '', start: item.born, length, spans: visits.get(item.id) ?? 0, item: item.id })
  }
  const facts = run.source === 'recorded' ? run.recorded : undefined
  if (facts) {
    const recorded = copyOf(facts)
    return { recorded, rows: rowsOf(recorded), said: {}, left: leftOf(recorded, pieces), traces, ended: run.ended, cost: run.totals.cost, length: run.ended, added: 0 }
  }
  const unknown: RecordedFacts['unknown'] = []
  if (!(run.totals.cost > 0)) unknown.push('cost')
  if (!(run.totals.tokens > 0)) unknown.push('tokens')
  const recorded: RecordedFacts = {
    startedAt: null,
    from: 'otlp',
    file: run.scenario.name,
    traces: traces.length,
    spans: placed,
    placed,
    shapes: shapes.size,
    tokens: { in: 0, out: 0, other: run.totals.tokens },
    names: [],
    noConnector: [],
    unknown,
    cut: { spans: 0, names: 0, deep: 0 },
  }
  return { recorded, rows: [], said: {}, left: [], traces, ended: run.ended, cost: run.totals.cost, length: run.ended, added: 0 }
}

/** The facts of a record as a report's own: nothing of the run is handed out to be changed. */
function copyOf(facts: RecordedFacts): RecordedFacts {
  const copy: RecordedFacts = {
    startedAt: facts.startedAt,
    from: facts.from,
    file: facts.file,
    traces: facts.traces,
    spans: facts.spans,
    placed: facts.placed,
    shapes: facts.shapes,
    tokens: { ...facts.tokens },
    names: facts.names.map((row) => ({ ...row })),
    noConnector: facts.noConnector.map((pair) => ({ ...pair })),
    unknown: [...facts.unknown],
    cut: { ...facts.cut },
  }
  if (facts.madeUp) copy.madeUp = true
  return copy
}

/**
 * The table made again from the facts: one row a name, as it was applied. A row's key is made from what it is
 * and its name, as the table's own is for a name that was kept whole and said no shape of its own. The one row
 * with no shape, the last where names have no row of their own, stands for as many names as `cut.names` counts.
 */
function rowsOf(facts: RecordedFacts): PlacingRow[] {
  const last = facts.names.length - 1
  return facts.names.map((name, index) => {
    const rest = index === last && facts.cut.names > 0 && name.name === '' && name.shape === null && name.how === 'none'
    const row: PlacingRow = { key: rest ? '\nrest' : `${name.what}\n${name.name}`, what: name.what, name: name.name, spans: name.spans, shape: name.shape, how: name.how as PlacedHow, guess: GUESSES.has(name.how) }
    if (name.why !== undefined) row.why = name.why
    if (rest) row.more = facts.cut.names
    return row
  })
}

/**
 * What a record still counts of what was left out. No limit is named: the limits a file was read with are not in
 * its record.
 *
 *  - What the facts count as cut: spans past the limit, calls too deep to be shown, and the names that are one
 *    row with no shape (`cut.names` counts the names in that row, and no other).
 *  - 'noRow': the placed spans that are in no row of the table. A record lists 2,000 names at the most, and a
 *    name with a shape that found no room there is left out of the table, not put into the row with no shape:
 *    its spans are the record's spans less those of its rows.
 *  - 'noWork': the runs of the file of which nothing is placed: the file's runs less the record's pieces of work.
 */
function leftOf(facts: RecordedFacts, pieces: number): Left[] {
  const left: Left[] = []
  if (facts.cut.spans > 0) left.push({ what: 'limit', count: facts.cut.spans })
  if (facts.cut.deep > 0) left.push({ what: 'deep', count: facts.cut.deep })
  if (facts.cut.names > 0) left.push({ what: 'names', count: facts.cut.names })
  let listed = 0
  let listedPlaced = 0
  for (const row of facts.names) {
    listed += row.spans
    if (row.shape !== null) listedPlaced += row.spans
  }
  const noRow = Math.min(facts.spans - listed, facts.placed - listedPlaced)
  if (noRow > 0) left.push({ what: 'noRow', count: noRow })
  if (facts.traces > pieces) left.push({ what: 'noWork', count: facts.traces - pieces })
  return left
}

/** The codes of the shared findings (`src/factory/findings`) that are true of a trace. */
const TRUE_CODES: ReadonlySet<string> = new Set(['endedBadly', 'stillOpen', 'wentRound'])

/**
 * Which findings are true of a recorded run: the codes `endedBadly`, `stillOpen` and `wentRound` of the shared
 * findings, Observe's own rule `longestVisit`, and its `costliest` only where cost is in the trace. Every other
 * code and rule is false: a trace says no wait, no bottleneck and no expectation, "nothing waited" least of all.
 */
export function holdsForRecorded(code: string, facts: Pick<RecordedFacts, 'unknown'>): boolean {
  if (TRUE_CODES.has(code) || code === 'longestVisit') return true
  return code === 'costliest' && !facts.unknown.includes('cost')
}
