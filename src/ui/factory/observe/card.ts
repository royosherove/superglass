import type { CaseSummary, FactoryGraph, RunFrame, RunReader } from '../../../factory/engine/types'
import { HELD } from '../../../factory/observe'
import type { Trace, TraceRow, WorkRow } from '../../../factory/observe'
import { sayWorkCause, waitingAt } from '../../../factory/waits'
import { formatClock, formatCount, formatMoney, formatShare, formatSpan, formatTokens, outcomeWords } from '../../../factory/words'
import { outcomeTone } from '../../../model/factory'
import type { FactoryRun, ID, RunSpan, RunTotals, Seconds, StationId, TimeSplit } from '../../../model/types'

/**
 * What the Observe view's card on the stage says (docs/design/ai-factory-spec.md, 11.6). The card is the meter:
 * everything on it is "up to the playhead". Pure: the component (ObserveCard.tsx) gives it what the view has
 * read of the run and the moment, and prints the lines it answers with.
 *
 * What it says of a piece of work (its name, where it ended, how, when it entered and ended, what it cost) is
 * the engine's own account of it (`reader.cases()`, 4.2), so the card, the list and the trace say one thing.
 * Only the strip of its time is drawn from the stretches of its main line, as the dock draws its bar. The share
 * beside the strip is the engine's too once the work has ended (`CaseSummary.time`, where its time went).
 */

/** A stretch of the strip of a piece of work's time so far: from where to where along it, 0 to 1. */
export interface CardStretch {
  /** Worked on (solid), worked on with a call out (lighter), in line (hatched), held (dotted): as in the dock. */
  kind: 'work' | 'out' | 'wait' | 'hold'
  from: number
  to: number
}

export interface OneWorkCard {
  kind: 'one'
  case: number
  /** Line 1: its name. */
  name: string
  /** Previous, next and the cross are offered: the run has more than one piece of work. */
  steps: boolean
  /** Line 2: where it is and for how long, or how it ended. */
  where: string
  /** Line 3: time, money and tokens so far. */
  sums: string
  /** Line 4: its time so far, stretch by stretch; empty when it has had no time yet. */
  strip: CardStretch[]
  /**
   * Beside the strip: the share of its time it was worked on, by a machine or by a person ("working 4%"). Once it
   * has ended this is the engine's account of where its time went (`CaseSummary.time`: working and with people,
   * of the seven parts), which the tab prints part by part. Null when it has had no time yet, or while it is under
   * way and its trace cannot be read.
   */
  share: string | null
  /** What the share is a share of, for its tooltip: "Worked on for 41 min of its 2.7 days". Null with no share. */
  shareOf: string | null
  /** While the run is compared with another: what that run was, whole, as the card for all work says it. Else null. */
  compared: string | null
}

export interface AllWorkCard {
  kind: 'all'
  /** Line 1: "All work, Mon 14:20". */
  title: string
  /** Line 2: started, done, failed, dropped, inside. */
  counts: string
  /** Line 3: money so far. */
  money: string
  /**
   * Line 4, the first of these that there is. `compared`: the run this one is compared with, whole ("Before my
   * last change: 21 started, 18 done, 7 failed"). `look`: what the look in use has counted so far ("Memory and
   * context: 361 reads, 66 writes"). `line`: the longest line at this moment ("Longest line now: Reviewer, 9
   * waiting"). Null when the run is compared with nothing, no look counts anything and nothing waits.
   */
  last: { says: 'compared' | 'look' | 'line'; text: string } | null
}

export type CardModel = OneWorkCard | AllWorkCard

/* ------------------------------------------------------------------- the words */

function capitalized(text: string): string {
  return text.length > 0 ? text[0].toUpperCase() + text.slice(1) : text
}

/**
 * A shape's name as it is written on it, with the shape it is inside when it is inside one: "Evaluator inside
 * Coding agent". `notThere`: what to call a shape that the graph lacks though the drawing has it under another phase.
 */
export function shapeWords(graph: FactoryGraph, id: StationId, notThere?: ReadonlyMap<StationId, string>): string {
  const station = graph.stations.get(id)
  if (!station) return notThere?.get(id) ?? 'a shape that is no longer in the drawing'
  const own = station.label.trim() || station.concept || 'a shape with no name'
  const door = station.parent === null ? undefined : graph.stations.get(station.parent)
  const outer = door?.label.trim()
  return outer ? `${own} inside ${outer}` : own
}

/** Money and tokens as the card lists them ("$2.04, 144k tokens": tokens as the tab and the dock count them); what is nothing is left out. */
function spentWords(cost: number, tokens: number): string[] {
  const said: string[] = []
  const money = cost > 0 ? formatMoney(cost) : '$0'
  if (money !== '$0') said.push(money)
  if (tokens >= 0.5) said.push(`${formatTokens(tokens, { short: true })} ${Math.round(tokens) === 1 ? 'token' : 'tokens'}`)
  return said
}

/* ------------------------------------------------------- one piece of work in hand */

/** True for a row a piece of work itself stood at: a visit or a stay inside a shape, not a call it made and not a unit it held. */
function isStay(row: TraceRow | undefined): row is TraceRow {
  return row !== undefined && !row.call && row.station !== null && row.type !== 'uses'
}

/** The visit under a row that holds a moment: the latest one that had begun and not ended. */
function stayAt(trace: Trace, under: TraceRow, time: Seconds): TraceRow | null {
  let found: TraceRow | null = null
  for (const id of under.children) {
    const row = trace.rows.get(id)
    if (!isStay(row)) continue
    if (row.start <= time && time <= row.end && (!found || row.start >= found.start)) found = row
  }
  return found
}

/**
 * Where a piece of work is at a moment: the visit on its main line that holds the moment and, while that is a
 * stay inside a shape, the visit inside it that does, however deep. So work that stands in a line inside a
 * closed shape is said to stand in that line, as its strip draws it. `inner`: the row is inside a shape.
 */
function placeAt(trace: Trace, time: Seconds): { row: TraceRow; inner: boolean } | null {
  const root = trace.rows.get(trace.root)
  let row = root ? stayAt(trace, root, time) : null
  if (!row) return null
  let inner = false
  // A trace is a tree; the count only keeps a record that names itself in a circle from going round for ever.
  for (let depth = 0; row.type === 'inside' && depth < 64; depth++) {
    const within = stayAt(trace, row, time)
    if (!within) break
    row = within
    inner = true
  }
  return { row, inner }
}

/** The next visit on the main line that begins after a moment. */
function nextMainRow(trace: Trace, time: Seconds): TraceRow | null {
  const root = trace.rows.get(trace.root)
  if (!root) return null
  let found: TraceRow | null = null
  for (const id of root.children) {
    const row = trace.rows.get(id)
    if (!isStay(row)) continue
    if (row.start > time && (!found || row.start < found.start)) found = row
  }
  return found
}

/** How a piece of work ended, as the card begins its second line: "Done", "Failed", "Denied". */
function endedWord(work: CaseSummary): string {
  if (work.fate === 'done') return 'Done'
  if (work.fate === 'dropped') return 'Dropped'
  if (work.fate === 'failed') return outcomeTone(work.outcome) === 'bad' ? capitalized(outcomeWords(work.outcome)) : 'Failed'
  return capitalized(outcomeWords(work.outcome))
}

/** The seven places the time of a piece of work can go, as the engine names them (`TimeSplit`). */
const TIME_PARTS = ['working', 'withPeople', 'forPeople', 'closed', 'inLine', 'forMachines', 'held'] as const satisfies ReadonlyArray<keyof TimeSplit>

/** One part of where the time went, as a time that can be added up. */
function partOf(time: TimeSplit, part: keyof TimeSplit): Seconds {
  const seconds = time[part]
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0
}

/**
 * How long a piece of work has been worked on by a moment, by a machine or by a person: every moment at which
 * a visit of its own or a call it made was being worked on, counted once however many of them were at it (the
 * parts of a split, a call beside the step that made it). A step that keeps its place while its call is out is
 * not worked on for that stretch: the call's own row says what happened to it then, in a line, held or worked on.
 * A stay inside a shape and a unit in use say nothing themselves: the rows under them do.
 *
 * This is the rule by which the engine says where the time of a piece of work went (`caseTimes`: working and
 * with people), read from the stretches of its trace, so that a share can be said while the work is under way:
 * at the end of a piece of work it comes to what `CaseSummary.time` says, which the card's tests hold it to.
 */
export function workedOnBy(trace: Trace, time: Seconds, under?: TraceRow): Seconds {
  const stretches: Array<[Seconds, Seconds]> = []
  for (const row of under ? rowsUnder(trace, under) : trace.rows.values()) {
    if (row.type === 'work' || row.type === 'inside' || row.type === 'uses') continue
    for (const segment of row.segments) {
      if (segment.kind !== 'work') continue
      const end = Math.min(segment.end, time)
      if (end > segment.start) stretches.push([segment.start, end])
    }
  }
  stretches.sort((a, b) => a[0] - b[0])
  let worked = 0
  let reach = -Infinity
  for (const [start, end] of stretches) {
    if (end <= reach) continue
    worked += end - Math.max(start, reach)
    reach = end
  }
  return worked
}

/** A row and every row under it: a visit with the calls it made, and theirs. */
function rowsUnder(trace: Trace, top: TraceRow): TraceRow[] {
  const found: TraceRow[] = []
  const next = [top]
  // A trace is a tree; the count only keeps a record that names itself in a circle from going round for ever.
  for (let seen = 0; next.length > 0 && seen < 100_000; seen++) {
    const row = next.pop()
    if (!row) break
    found.push(row)
    for (const id of row.children) {
      const child = trace.rows.get(id)
      if (child) next.push(child)
    }
  }
  return found
}

/**
 * Since when a step has only waited for an answer, at a moment at which it keeps its place with a call out:
 * the last moment at which the step or a call under it was being worked on. Null when one of them is being
 * worked on at that moment (a model that answers, a person who has the ask in hand): the step is worked on.
 */
function waitingSince(trace: Trace, visit: TraceRow, time: Seconds): Seconds | null {
  let since = visit.start
  for (const row of rowsUnder(trace, visit)) {
    if (row.type === 'work' || row.type === 'inside' || row.type === 'uses') continue
    for (const segment of row.segments) {
      if (segment.kind !== 'work' || segment.start > time) continue
      if (time < segment.end) return null
      if (segment.end > since) since = segment.end
    }
  }
  return since
}

/**
 * How much work stands before a piece of work in the line at a shape, at a moment: its place in the reader's
 * picture of the diagram that shape is in, where the work that is followed is always there with its place (0:
 * it is next). Null when the piece of work does not stand in line at that shape then.
 */
export function aheadInLine(reader: RunReader, graph: FactoryGraph, caseId: number, station: StationId, time: Seconds): number | null {
  const shape = graph.stations.get(station)
  if (!shape) return null
  const frame = reader.frameAt({ at: 'time', time, glide: 0 }, { scope: shape.parent ?? '', follow: caseId })
  const mine = frame.resting.find((item) => item.followed && !item.call && item.doing === 'waiting' && item.nodeId === shape.nodeId)
  return mine ? mine.slot : null
}

/** How much work stands in a line before a piece of work, as it follows "In line at Reviewer for 2.1 days". */
function aheadWords(ahead: number | null | undefined): string {
  if (ahead === null || ahead === undefined || !Number.isFinite(ahead) || ahead < 0) return ''
  return ahead < 0.5 ? ', nothing ahead of it' : `, ${formatCount(ahead)} ahead of it`
}

/**
 * Line 2 of the card for one piece of work: where it is at a moment and for how long ("In line at Reviewer for
 * 2.1 days, 86 ahead of it", "At Dreaming, worked on for 9 min", "Held at Mail agent for an answer, 18 h"), or
 * how it ended ("Done at Production", "Failed at CI pipeline"). How long it has been worked on at a shape is the
 * time the step and the calls it made were at work, as the share on line 4 counts it; a step that keeps its
 * place while its call stands in a line or is held is said to wait for an answer ("At Lead agent, waiting for
 * an answer for 1.3 days"), in the words of the finding about such a step. Inside a closed shape it is where it
 * is in there, named with the shape it is inside ("In line at Approval inside Deploy pipeline for 26 min"). Why it is
 * held is said in the words of the view's one table (`HELD` of the pure half), as the tab and the caption say
 * it. `aheadAt` says how much work stands before it in the line at a shape at that moment (null when it cannot
 * be told); it is asked only while the work is in line. `cause` says what it waits for at that moment, as a
 * sentence of its own (`waitCauseAt`: the one reader of what work waits for, ai-factory-toc.md T2.6); it is
 * asked only while the work stands still (in line, held, or keeping its place for an answer), and the line gains
 * it: "In line at Reviewer for 2.1 days, 86 ahead of it. Reviewer is closed until Mon 09:00."
 */
export function whereWords(
  work: CaseSummary,
  trace: Trace | null,
  graph: FactoryGraph,
  run: FactoryRun,
  time: Seconds,
  aheadAt?: (station: StationId) => number | null,
  cause?: () => string | null,
  notThere?: ReadonlyMap<StationId, string>,
): string {
  if (time < work.born) return `Enters ${formatClock(run, work.born)}`
  // The engine names no shape for work that left nothing anywhere.
  const last = work.at === '' ? null : shapeWords(graph, work.at, notThere)
  if (work.ended !== null && time >= work.ended) return last === null ? endedWord(work) : `${endedWord(work)} at ${last}`
  if (!trace) return last === null ? 'Under way' : `Under way, last at ${last}`
  const place = placeAt(trace, time)
  if (!place) {
    const next = nextMainRow(trace, time)
    return next ? `On its way to ${next.title}` : 'Between shapes'
  }
  const { row, inner } = place
  const name = inner && row.station !== null && graph.stations.has(row.station) ? shapeWords(graph, row.station) : row.title
  let now: TraceRow['segments'][number] | undefined
  for (const segment of row.segments) if (segment.start <= time && (!now || segment.start >= now.start)) now = segment
  if (now && time > now.end) now = undefined
  // What it waits for, where the reader of what work waits for says it: a sentence of its own after where it stands.
  const why = (): string => {
    const said = cause?.()?.trim()
    return said ? `. ${said}` : ''
  }
  if (now?.kind === 'wait') {
    return `In line at ${name} for ${formatSpan(time - now.start)}${aheadWords(row.station === null ? null : aheadAt?.(row.station))}${why()}`
  }
  if (now?.kind === 'hold') return `Held at ${name} ${now.reason ? `${HELD[now.reason]}, ` : 'for '}${formatSpan(time - now.start)}${why()}`
  if (now) {
    const waiting = now.kind === 'out' ? waitingSince(trace, row, time) : null
    // Not from before the call went out: a step that stood in line first has waited for the answer only since then.
    if (waiting !== null) return `At ${name}, waiting for an answer for ${formatSpan(time - Math.max(waiting, now.start))}${why()}`
    return `At ${name}, worked on for ${formatSpan(workedOnBy(trace, time, row))}`
  }
  return `${row.type === 'inside' ? 'Inside' : 'At'} ${name} for ${formatSpan(time - row.start)}`
}

/**
 * What a piece of work waits for at a moment, as the sentence the card's second line gains (ai-factory-toc.md,
 * T2.6 and T6.3): "Reviewer is closed until Mon 09:00.", "Its ask stands in Inbox, for Reviewer, which is closed
 * until Mon 09:00.", "All 100 machines at Cloud computers are out." It asks the one reader of what work waits
 * for (`waitingAt` of src/factory/waits, which keeps one index a record) with that piece of work followed, and
 * says it in that folder's words: the stage's hover and this card cannot differ. Null when the work does not
 * stand still then for a time worth telling, where the reader says no more than where it stands, and where the
 * record cannot be read (a card never goes down with its cause).
 */
export function waitCauseAt(reader: RunReader, graph: FactoryGraph, run: FactoryRun, caseId: number, time: Seconds): string | null {
  try {
    return sayWorkCause(caseId, waitingAt(run, graph, reader, time, { follow: caseId }), { run, graph, reader })
  } catch {
    // A cause that cannot be said is none: the card says where the work is, as it did before (the stage's own card does the same).
    return null
  }
}

/** The card for the piece of work in hand, as it stands at the playhead. */
export function cardForWork(input: {
  /** The piece of work as the engine's list of all work has it (`reader.cases()`): everything the card says of it. */
  work: CaseSummary
  /** Its main line, stretch by stretch, as the dock draws its bar (`WorkRow.segments`): the strip. */
  segments: WorkRow['segments']
  /** Its trace; null while it cannot be read. */
  trace: Trace | null
  /** Its spans, those of its calls included (`reader.caseOf`). */
  spans: readonly RunSpan[]
  graph: FactoryGraph
  run: FactoryRun
  /** The playhead, as `useRun` publishes it. */
  time: Seconds
  /** How many pieces of work the run has. */
  count: number
  /** How much work stands before it in the line at a shape at the playhead; null when it cannot be told. Asked only while it is in line. */
  aheadAt?: (station: StationId) => number | null
  /** What it waits for at the playhead (`waitCauseAt`); null when that cannot be said. Asked only while it stands still. Absent: the line says where it is, as before. */
  cause?: () => string | null
  /** The run this one is compared with (`useRun.comparing`): what it is called, and what it came to, whole. Null or absent when it is compared with none. */
  compared?: ComparedRun | null
  /**
   * Of a recorded run whose trace does not say what the work cost, or its tokens: the words for that, as the one
   * who read the trace says them ("cost not in the trace", "tokens not in the trace", "cost and tokens not in the
   * trace"). The sums say them last, where the figure would stand: never "$0" of a cost nobody recorded. Absent or
   * empty for every run the engine worked out, and for a trace that says both.
   */
  notKnown?: string
  /** What to call a shape of a recorded run that the phase in hand lacks though the drawing has it (the reading's `notThere`). */
  notThere?: ReadonlyMap<StationId, string>
}): OneWorkCard {
  const { work, segments, trace, spans, graph, run, time, count, aheadAt, cause, compared, notKnown } = input
  const over = work.ended !== null && time >= work.ended
  const upTo = work.ended === null ? time : Math.min(time, work.ended)
  const elapsed = Math.max(0, upTo - work.born)

  // Money and tokens are spent when the span they were spent in ends, as the reader counts them for all work.
  let cost = 0
  let tokens = 0
  if (over) {
    cost = work.cost
    tokens = work.tokens
  } else {
    for (const span of spans) {
      if (Math.max(span.end, span.start) > time) continue
      cost += span.cost ?? 0
      tokens += span.tokens ?? 0
    }
  }
  // What the trace of a recorded run does not say stands where its figure would: `spentWords` leaves out a sum of nothing.
  const sums = time < work.born ? 'Nothing yet' : [`${formatSpan(elapsed)}${over ? '' : ' so far'}`, ...spentWords(cost, tokens), ...(notKnown ? [notKnown] : [])].join(', ')

  const strip: CardStretch[] = []
  if (elapsed > 0) {
    for (const segment of segments) {
      const start = Math.max(segment.start, work.born)
      const end = Math.min(segment.end, upTo)
      if (!(end > start)) continue
      strip.push({ kind: segment.kind, from: (start - work.born) / elapsed, to: (end - work.born) / elapsed })
    }
  }

  // The share of its time it was worked on. Once it has ended, the engine says where its time went, and the card
  // says what the engine says: the tab beside it prints the same split part by part. While it is under way the
  // engine has no account up to this moment, and the stretches of its trace say it, by the engine's own rule.
  let worked: Seconds | null = null
  let whole: Seconds = 0
  if (over) {
    whole = TIME_PARTS.reduce((sum, part) => sum + partOf(work.time, part), 0)
    if (whole > 0) worked = partOf(work.time, 'working') + partOf(work.time, 'withPeople')
  }
  if (worked === null && trace && elapsed > 0) {
    whole = elapsed
    worked = workedOnBy(trace, upTo)
  }
  const said = worked !== null && whole > 0
  const share = said ? `working ${formatShare(Math.min(1, (worked ?? 0) / whole))}` : null
  const shareOf = said ? `Worked on for ${formatSpan(worked ?? 0)} of its ${formatSpan(whole)}${over ? '' : ' so far'}` : null

  return {
    kind: 'one',
    case: work.case,
    name: work.name,
    steps: count > 1,
    where: whereWords(work, trace, graph, run, time, aheadAt, cause, input.notThere),
    sums,
    strip,
    share,
    shareOf,
    compared: compared ? comparedWords(compared) : null,
  }
}

/* ------------------------------------------------------------------------ all work */

/**
 * The shape of a picture where most work stands in line at its moment (`RunFrame.stations`, by the shape's id in
 * the diagram the picture is of), and how many. Of several with as many, the first. Null when nothing waits.
 */
export function longestLine(stations: RunFrame['stations']): { nodeId: ID; waiting: number } | null {
  let longest: { nodeId: ID; waiting: number } | null = null
  for (const [nodeId, now] of stations) {
    if (now.waiting >= 0.5 && (!longest || now.waiting > longest.waiting)) longest = { nodeId, waiting: now.waiting }
  }
  return longest
}

/**
 * Where most work stands in line at a moment: in a picture and, however deep, in the diagrams inside its shapes.
 * A picture counts what is in the diagram inside a shape as work inside that shape (`StationNow.inside`), never as
 * a line at it, so the line at Approval inside a closed Deploy pipeline is in the picture of that diagram alone:
 * the reader is asked for the picture of every such diagram that has work in it. `scope` says what `picture` is
 * of ('' the main diagram, else the shape whose diagram it is), so that every shape is found in the graph.
 *
 * A shape of the picture itself is named as it is written on it; a shape inside one of them with the shape it is
 * inside ("Approval inside Deploy pipeline"), as the card for one piece of work names where it is. Of several
 * lines as long the one further out wins, then the first. Null when nothing waits anywhere.
 */
export function longestLineNow(
  reader: RunReader,
  graph: FactoryGraph,
  time: Seconds,
  picture: Pick<RunFrame, 'stations'>,
  scope: StationId,
): { station: StationId; name: string; waiting: number } | null {
  let longest: { station: StationId; waiting: number; inner: boolean } | null = null
  let pictures: Array<{ stations: RunFrame['stations']; scope: StationId }> = [{ stations: picture.stations, scope }]
  // Level by level, the picture itself first. The count only keeps a drawing that is inside itself from going round for ever.
  for (let depth = 0; pictures.length > 0 && depth < 16; depth++) {
    const inside: typeof pictures = []
    for (const one of pictures) {
      for (const [nodeId, now] of one.stations) {
        const station = one.scope === '' ? nodeId : `${one.scope}/${nodeId}`
        if (!graph.stations.has(station)) continue
        if (now.waiting >= 0.5 && (!longest || now.waiting > longest.waiting)) longest = { station, waiting: now.waiting, inner: depth > 0 }
        if (now.inside >= 0.5) inside.push({ stations: reader.frameAt({ at: 'time', time, glide: 0 }, { scope: station }).stations, scope: station })
      }
    }
    pictures = inside
  }
  if (!longest) return null
  const name = longest.inner ? shapeWords(graph, longest.station) : graph.stations.get(longest.station)?.label.trim() || 'a shape with no name'
  return { station: longest.station, name, waiting: longest.waiting }
}

/** The run a run is compared with, as the card says it: what it is called, and what it came to, whole. */
export interface ComparedRun {
  name: string
  totals: Pick<RunTotals, 'started' | 'done' | 'failed'>
}

/** "Before my last change: 21 started, 18 done, 7 failed": the run this one is compared with, whole. */
function comparedWords(compared: ComparedRun): string {
  const { started, done, failed } = compared.totals
  const name = compared.name.trim() || 'The other run'
  return `${name}: ${formatCount(started)} started, ${formatCount(done)} done, ${formatCount(failed)} failed`
}

/**
 * What the card calls the run this one is compared with: the name the store gives it ("No what-if", a what-if's
 * own, "Before my last change"). One name does not hold for long: the record an edit set aside is the one before
 * the last change only until the next edit (5.4), and the store keeps it beside the run as it was given. From
 * then on the card calls it what the tab calls it, with a capital at the start of its line.
 *
 * `before` is the record the last edit set aside (`useRun.lastChange?.before`), null when there is none; `names`
 * are the tab's two names for such a record, the one it gives it and the one for an older one.
 */
export function comparedName(comparing: { what: string; name: string; run: FactoryRun | null }, before: FactoryRun | null, names: { last: string; earlier: string }): string {
  const older = comparing.what === 'run' && comparing.name === names.last && comparing.run !== before
  return older ? capitalized(names.earlier) : comparing.name
}

/** The card for all work, as the run stands at the playhead. `counts` are the frame's (`RunFrame.counts`). */
export function cardForAll(input: {
  run: FactoryRun
  time: Seconds
  counts: RunFrame['counts']
  /** Where most work stands in line at this moment (`longestLineNow`), by the name the card gives the shape; null when nothing waits. */
  line: { name: string; waiting: number } | null
  /** The look in use and the few words of what it has counted so far; null with Everything, or when it counts nothing. */
  look: { name: string; count: string } | null
  /** The run this one is compared with (`useRun.comparing`): what it is called, and what it came to, whole. Null when it is compared with none. */
  compared: ComparedRun | null
  /**
   * Of a recorded run whose trace says no cost: the words for that, as the one who read the trace says them ("cost
   * not in the trace", "cost and tokens not in the trace"). The money line says them in place of a sum: never
   * "Nothing spent so far" of a cost nobody recorded. Handed in only where the COST is not known; absent or empty
   * for every run the engine worked out, and for a trace that says what it cost.
   */
  notKnown?: string
}): AllWorkCard {
  const { run, time, counts, line, look, compared, notKnown } = input
  const said = [`${formatCount(counts.started)} started`, `${formatCount(counts.done)} done`, `${formatCount(counts.failed)} failed`]
  if (counts.dropped > 0) said.push(`${formatCount(counts.dropped)} dropped`)
  said.push(`${formatCount(counts.inside)} inside`)
  const money = formatMoney(counts.cost)

  let last: AllWorkCard['last'] = null
  if (compared) {
    last = { says: 'compared', text: comparedWords(compared) }
  } else if (look && look.count.trim() !== '') {
    last = { says: 'look', text: `${look.name}: ${look.count.trim()}` }
  } else if (line && line.waiting >= 0.5) {
    last = { says: 'line', text: `Longest line now: ${line.name}, ${formatCount(line.waiting)} waiting` }
  }

  return {
    kind: 'all',
    title: `All work, ${formatClock(run, time)}`,
    counts: said.join(', '),
    money: notKnown ? capitalized(notKnown) : money === '$0' ? 'Nothing spent so far' : `${money} so far`,
    last,
  }
}
