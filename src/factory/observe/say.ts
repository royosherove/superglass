import { conceptById } from '../../model/defaults'
import { isBadOutcome } from '../../model/factory'
import type { ArchDocument, FactoryRun, RunItem, RunSpan, RunTotals, Seconds, StationId } from '../../model/types'
import { comesFrom } from '../engine/graph'
import { finalItem, hopTarget, itemIndexer, recordEnd, totalsOf } from '../engine/measures'
import { saysNo } from '../engine/problems'
import { readRun } from '../engine/reader'
import { unitWords } from '../findings/sentences'
import type { CaseSummary, FactoryGraph, Link, RunReader, Station } from '../engine/types'
import { isStore, writesStore } from '../lenses/rules'
import { WAIT_WORDS } from '../waits'
import { formatClock, formatCount, formatMoney, formatSpan, formatTokens, kindName, outcomeWords } from '../words'
import type { Trace, TraceRow } from './trace'
import { workNumber } from './work'
import type { WorkRow } from './work'

/**
 * Every sentence the Observe view says about a row, a piece of work, a run and a shape
 * (docs/design/ai-factory-observe.md, 6.4 "What sayRow says", 3.5 a and c), and what a column of the dock
 * prints. Times, sums of money, counts of tokens, outcomes and kinds are worded by src/factory/words/ and
 * nowhere here. Pure: no React, no stores, no DOM.
 *
 * In a sentence a piece of work is called what the list of all work calls it (`SayContext.workName`, which is
 * `reader.cases()`'s name: the kind it ended as and its number in the order of entering, "worked on pull request
 * 27"); work that has a label is called by its label, as it was written. One piece of work has one name in a
 * sentence, on the card and in the list.
 */

export interface SayContext {
  doc: ArchDocument
  run: FactoryRun
  graph: FactoryGraph
  /** The name of a piece of work as the list has it: "Pull request 27". */
  workName: (caseId: number) => string
  /**
   * The trace the row is of, when the caller has it at hand. Three sentences ask for it, since a row knows only the
   * rows directly under it. A stay inside a shape: with it the sentence says how many rows are under the stay
   * ("in 16 rows"); without it the sentence leaves that out. A visit under way that has made a call: with it the
   * sentence says whether the step only waits for the answer ("is at Lead agent, waiting for an answer") and, when
   * it is being worked on, for how long it has been, the waiting left out; without it the visit is said to be
   * working since its work began, as its own stretches have it. A visit that has ended and made a call: with it
   * the sentence says the time it only kept its place for an answer apart from its work ("worked on it for 31
   * min and waited 2.6 days for an answer"); without it the whole is said as worked.
   */
  trace?: Trace
}

const DASH = '–'
const EPSILON = 1e-9

/* ------------------------------------------------------------------ the record */

interface RunIndex {
  /** How long the record was when it was read: a record that has grown is read again. */
  items: number
  spans: number
  indexOf: (id: number) => number
  /** For each call, by the place of its item: the shape whose visit made it. Worked out when a sentence first asks. */
  madeAt: Array<StationId | undefined> | null
  /** For each item, by its place: the shape it was last at, or last came to. Worked out when a sentence first asks. */
  lastAt: Array<StationId | undefined> | null
}

const indexes = new WeakMap<FactoryRun, RunIndex>()

function indexOfRun(run: FactoryRun): RunIndex {
  let index = indexes.get(run)
  if (!index || index.items !== run.items.length || index.spans !== run.spans.length) {
    index = { items: run.items.length, spans: run.spans.length, indexOf: itemIndexer(run), madeAt: null, lastAt: null }
    indexes.set(run, index)
  }
  return index
}

/** The shape each call was made at: where the item that made it was when the call set out. One pass over the spans, remembered for the run. */
function madeAtOf(run: FactoryRun): Array<StationId | undefined> {
  const index = indexOfRun(run)
  if (index.madeAt !== null) return index.madeAt
  const items = run.items
  const madeAt: Array<StationId | undefined> = new Array(items.length)
  const lastAt: Array<StationId | undefined> = new Array(items.length)
  const seen = new Uint8Array(items.length)
  for (const span of run.spans) {
    if (span.via !== undefined) continue
    const k = index.indexOf(span.item)
    if (k < 0) continue
    if (!seen[k]) {
      seen[k] = 1
      const item = items[k]
      const parent = item.call && item.parent !== null ? index.indexOf(item.parent) : -1
      if (parent >= 0) madeAt[k] = lastAt[parent]
    }
    if (span.kind !== 'move') lastAt[k] = span.at
  }
  index.madeAt = madeAt
  return madeAt
}

/** The shape each item was last at: where its last span is, or where its last hop led. One pass over the spans, remembered for the run. */
function lastAtOf(run: FactoryRun, graph: FactoryGraph): Array<StationId | undefined> {
  const index = indexOfRun(run)
  if (index.lastAt !== null) return index.lastAt
  const items = run.items
  const lastAt: Array<StationId | undefined> = new Array(items.length)
  for (const span of run.spans) {
    if (span.via !== undefined) continue
    const k = index.indexOf(span.item)
    if (k < 0) continue
    if (span.kind !== 'move') lastAt[k] = span.at
    else {
      const to = hopTarget(span, items[k], graph)
      if (to !== undefined) lastAt[k] = to
    }
  }
  index.lastAt = lastAt
  return lastAt
}

function itemOf(run: FactoryRun, id: number): RunItem | undefined {
  const place = indexOfRun(run).indexOf(id)
  return place >= 0 ? run.items[place] : undefined
}

function spanOf(run: FactoryRun, id: number | undefined): RunSpan | undefined {
  if (id === undefined) return undefined
  const span = run.spans[id]
  return span !== undefined && span.id === id ? span : undefined
}

/* ------------------------------------------------------------------- the words */

function capitalized(text: string): string {
  return text.length > 0 ? text[0].toUpperCase() + text.slice(1) : text
}

/** The letters that begin with a vowel sound when they are said one by one: "an LLM gateway", "an MCP server". */
const VOWEL_LETTERS = new Set('AEFHILMNORSX')
/** Capitals that are said as a word, not letter by letter: "a RAG DB". */
const SAID_AS_WORDS = new Set(['RAG', 'RAM', 'ROM', 'SIM', 'LAN', 'NAS', 'NAT', 'SAML', 'SOAP', 'REST', 'FIFO', 'LIFO', 'LIDAR', 'NASA', 'NATO'])

/** "a" or "an", by how the first word begins. */
function article(noun: string): 'a' | 'an' {
  const word = noun.trim().split(/\s+/)[0] ?? ''
  if (!SAID_AS_WORDS.has(word) && (/^[A-Z0-9]{2,}$/.test(word) || /^[A-Z]$/.test(word))) return VOWEL_LETTERS.has(word[0]) ? 'an' : 'a'
  if (/^(uni|use|usu|uti|eu|one\b|once\b)/i.test(word)) return 'a'
  return /^[aeiou]/i.test(word) ? 'an' : 'a'
}

function withArticle(noun: string): string {
  return `${article(noun)} ${noun}`
}

/** "once", "twice", "8 times". */
function times(count: number): string {
  return count === 1 ? 'once' : count === 2 ? 'twice' : `${formatCount(count)} times`
}

/** A count of tokens as a sentence says it: the short figure of src/factory/words, then the word: "60k tokens", "4.1M tokens", "1 token". */
function tokensWords(tokens: number): string {
  return `${formatTokens(tokens, { short: true })} ${Math.round(tokens) === 1 ? 'token' : 'tokens'}`
}

/** Money and tokens as they are listed in a sentence. What is nothing is left out. */
function spent(cost: number, tokens: number, tokensFirst = false): string[] {
  const money = cost > 0 ? formatMoney(cost) : ''
  const said = [tokens >= 0.5 ? tokensWords(tokens) : '', money && money !== '$0' ? money : '']
  if (!tokensFirst) said.reverse()
  return said.filter((part) => part !== '')
}

/**
 * Why work is held, as it follows "held": "for an answer", "after a crash". The view's one table of these
 * words: the sentences here and the side tab say them alike. The words themselves are the product's one table
 * of why work waits (`WAIT_WORDS` of `src/factory/waits`, which the hover on the stage and Story's caption read
 * too): its rows for a hold, the eight reasons the record gives one.
 */
export const HELD: Readonly<Record<NonNullable<RunSpan['reason']>, string>> = {
  answer: WAIT_WORDS.answer,
  machine: WAIT_WORDS.machine,
  hours: WAIT_WORDS.hours,
  parts: WAIT_WORDS.parts,
  batch: WAIT_WORDS.batch,
  budget: WAIT_WORDS.budget,
  crash: WAIT_WORDS.crash,
  timer: WAIT_WORDS.timer,
}

/** What is needed to name a shape: the drawing, and the run, which remembers what its shapes were called when it was made. */
type Named = Pick<SayContext, 'graph' | 'run'>

function shapeName(ctx: Named, id: StationId | null | undefined): string {
  const station = id === null || id === undefined ? undefined : ctx.graph.stations.get(id)
  if (!station) {
    // A shape the drawing has lost since: what the run says it was called then (3.1), when it says.
    const names: Record<string, string> | undefined = ctx.run.names
    const was = id === null || id === undefined || !names ? undefined : names[id]
    return (typeof was === 'string' && was.trim()) || 'a shape that is no longer in the drawing'
  }
  return station.label.trim() || conceptById(station.concept)?.name || 'a shape with no name'
}

/** A shape, with the shape it is inside when it is in a diagram inside one: "Guardrail, inside Chief of staff". */
function placeName(ctx: Named, id: StationId): string {
  const parent = ctx.graph.stations.get(id)?.parent
  return parent ? `${shapeName(ctx, id)}, inside ${shapeName(ctx, parent)}` : shapeName(ctx, id)
}

/**
 * A shape as a sentence of this folder names it, for the folder's other writers (the trace as text): its label,
 * else what it is, with the shape it is inside ("Guardrail, inside Chief of staff"); a shape the drawing has
 * lost by what the run says it was called.
 */
export function shapeWords(run: FactoryRun, graph: FactoryGraph, id: StationId): string {
  return placeName({ run, graph }, id)
}

/** The title of a row: its shape's label. */
function titleOf(row: TraceRow, ctx: SayContext): string {
  return row.title.trim() || (row.station !== null ? shapeName(ctx, row.station) : row.name.trim() || 'a step')
}

/** What a caller's list says of a piece of work it does not have (`workName` of src/factory/words). */
const NO_NAME = 'A piece of work'

/**
 * A piece of work as a sentence calls it: as the list of all work does (`ctx.workName`, which hands in the name
 * `reader.cases()` gives it, the specification's 4.2: its label, else the kind it ended as and its number), so
 * that a sentence, the card and the list call one piece of work one thing on one screen. A name the list made
 * of a kind and a number is written the way the kind is, in the middle of a sentence ("worked on pull request
 * 27"); a label is as it was written. Where the list has no name for it: the kind it was at that row, and its
 * number.
 */
function workAt(row: TraceRow, ctx: SayContext): string {
  const listed = ctx.workName(row.case).trim()
  const number = workNumber(ctx.run, row.case)
  if (listed === '' || listed === NO_NAME) {
    const kind = kindName(ctx.doc, row.kind)
    return number > 0 ? `${kind} ${number}` : kind
  }
  if (itemOf(ctx.run, row.case)?.label?.trim()) return listed
  const tail = ` ${number}`
  if (!(number > 0) || !listed.endsWith(tail)) return listed
  // The kind the list named it by, as the kind itself is written ("Pull request 27" is "pull request 27" here).
  const head = listed.slice(0, -tail.length)
  for (const kind of ctx.graph.kinds.values()) {
    const name = kind.name.trim()
    if (name.length === head.length && name.toLowerCase() === head.toLowerCase()) return `${name}${tail}`
  }
  return listed
}

/**
 * A name, and what is said of it: "Acme, March close: done after 2.1 days." A name that ends with a mark of its
 * own (a piece of work called "Where are we on the Acme close?") keeps that mark, and what is said of it begins
 * a sentence: "Where are we on the Acme close? Done at Lead agent after 11 min, $1.10."
 */
function saidOf(name: string, said: string): string {
  return /[.?!…]$/.test(name) ? `${name} ${capitalized(said)}` : `${name}: ${said}`
}

/** How a piece of work ended, in words: "done", "failed", "denied", "dropped", "still open". */
function endWord(fate: RunItem['fate'], outcome: string): string {
  if (fate === 'open') return 'still open'
  if (fate === 'done') return 'done'
  if (fate === 'dropped') return 'dropped'
  if (fate === 'failed') return isBadOutcome(outcome) ? outcomeWords(outcome) : 'failed'
  return 'ended'
}

/** The outcomes of a fold that are not good news, with how many of each: "1 failed". */
function badOutcomes(outcomes: Record<string, number> | undefined): string[] {
  const said: string[] = []
  for (const [name, count] of Object.entries(outcomes ?? {})) {
    if (count > 0 && saysNo(name)) said.push(`${formatCount(count)} ${outcomeWords(name)}`)
  }
  return said
}

/* -------------------------------------------------------------------- the rows */

type Segment = TraceRow['segments'][number]

/** How long a row was held for one reason. */
interface Hold {
  reason: Segment['reason']
  time: Seconds
}

/**
 * What a row's time went on, in the order it went: in line; held before any work began; worked on; held once
 * the work had begun (a visit that asked and waited for the answer). Each hold with what it was for, in the
 * order they came. From its stretches, which are what the dock draws.
 */
function split(row: TraceRow): { waited: Seconds; worked: Seconds; before: Hold[]; after: Hold[] } {
  if (row.segments.length === 0) return { waited: row.waited, worked: row.worked, before: row.held > 0 ? [{ reason: undefined, time: row.held }] : [], after: [] }
  let waited = 0
  let worked = 0
  const before: Hold[] = []
  const after: Hold[] = []
  for (const segment of row.segments) {
    const length = segment.end - segment.start
    if (!(length > 0)) continue
    if (segment.kind === 'wait') waited += length
    else if (segment.kind === 'hold') {
      const holds = worked > 0 ? after : before
      const known = holds.find((hold) => hold.reason === segment.reason)
      if (known) known.time += length
      else holds.push({ reason: segment.reason, time: length })
    } else worked += length
  }
  return { waited, worked, before, after }
}

/** True for a time that reads as one: not so short that it is said as no time at all. */
function reads(time: Seconds): boolean {
  return time > 0 && formatSpan(time) !== formatSpan(0)
}

/** Holds as they follow "held": "for an answer for 2.6 days and for a machine for 10 s". */
function heldWords(holds: readonly Hold[]): string {
  return holds.map((hold) => `${hold.reason ? `${HELD[hold.reason]} ` : ''}for ${formatSpan(hold.time)}`).join(' and ')
}

/** How a visit ended at which its work became part of other work (a batch, the other parts of a split): it has no outcome of its own (`TraceRow.joined`). */
export const JOINED = 'joined the others'

/**
 * True when a visit is where its item became part of another, a batch or the other parts of a split: it did
 * not end there by itself, so the row says no outcome of its own (`visitsAt` calls such a visit "joined"). The
 * trace says so itself (`TraceRow.joined`, one rule in `traceOf`); a row that was not made there is asked of
 * the record.
 */
function joinedThere(row: TraceRow, ctx: SayContext): boolean {
  if (row.joined === true) return true
  if (row.call || row.station === null || (row.outcome !== undefined && row.spans.length > 0)) return false
  const place = indexOfRun(ctx.run).indexOf(row.item)
  const item = place >= 0 ? ctx.run.items[place] : undefined
  if (!item || item.fate !== 'merged' || item.ended === null || row.end < item.ended - EPSILON) return false
  return lastAtOf(ctx.run, ctx.graph)[place] === row.station
}

/** What a row is doing at a moment, and since when: the stretch that holds the moment, with those like it just before. */
function doingAt(row: TraceRow, time: Seconds): { kind: Segment['kind']; reason: Segment['reason']; since: Seconds } | null {
  const segments = row.segments
  let at = -1
  for (let i = 0; i < segments.length; i++) {
    if (segments[i].start <= time) at = i
    else break
  }
  if (at < 0) return null
  const working = (kind: Segment['kind']): boolean => kind === 'work' || kind === 'out'
  const now = segments[at]
  let since = now.start
  for (let i = at - 1; i >= 0; i--) {
    const before = segments[i]
    const same = working(now.kind) ? working(before.kind) : before.kind === now.kind && before.reason === now.reason
    if (!same) break
    since = before.start
  }
  return { kind: working(now.kind) ? 'work' : now.kind, reason: now.reason, since }
}

/** A row and every row under it: a visit with the calls it made, and theirs. */
function withAllUnder(row: TraceRow, trace: Trace): TraceRow[] {
  const found: TraceRow[] = []
  const todo: TraceRow[] = [row]
  // A trace is a tree; the count only keeps a record that names itself in a circle from going round for ever.
  for (let seen = 0; todo.length > 0 && seen < 100_000; seen++) {
    const under = todo.pop() as TraceRow
    found.push(under)
    for (const id of under.children) {
      const child = trace.rows.get(id)
      if (child) todo.push(child)
    }
  }
  return found
}

/**
 * Since when a visit has only waited for an answer, at a moment at which it keeps its place with a call out:
 * the last moment at which the visit or a call under it was being worked on, and not from
 * before the call went out. This is the rule of the stage card's second line ("At Lead agent, waiting for an
 * answer for 1.3 days", `whereWords` of the view's card.ts), so that the card and a row's sentence say one thing
 * with one figure. Null when the visit has no call out at that moment, when a call under it is being worked on
 * then (a model that answers, a person who has the ask in hand), and when the trace is not at hand: the visit is
 * then said to be working. A stay inside a shape and a unit in use are not work on the answer: the rows under
 * a stay say what happened inside.
 */
export function waitsForAnswerSince(row: TraceRow, trace: Trace | undefined, time: Seconds): Seconds | null {
  if (!trace) return null
  let out: Segment | undefined
  for (const segment of row.segments) if (segment.start <= time && (!out || segment.start >= out.start)) out = segment
  if (!out || out.kind !== 'out' || time > out.end) return null
  let since = out.start
  for (const under of withAllUnder(row, trace)) {
    if (under.type === 'work' || under.type === 'inside' || under.type === 'uses') continue
    for (const segment of under.segments) {
      if (segment.kind !== 'work' || segment.start > time) continue
      if (time < segment.end) return null
      if (segment.end > since) since = segment.end
    }
  }
  return since
}

/**
 * How long a visit has been worked on by a moment: every moment up to then at which the visit itself or a call
 * under it was being worked on, counted once where several were. The stretches at which the visit only kept its
 * place for an answer are not in it: after two days in a person's inbox a step has been worked on for the eight
 * minutes before and after, not for two days. This is the figure of the stage card's second line ("At Lead
 * agent, worked on for 7.4 min", `workedOnBy(trace, time, row)` of the view's card.ts).
 */
export function workedOnUpTo(row: TraceRow, trace: Trace, time: Seconds): Seconds {
  let worked = 0
  for (const [start, end] of workedStretches(row, trace)) if (time > start) worked += Math.min(end, time) - start
  return worked
}

/** The stretches at which a visit itself or a call under it was being worked on: in order, and none of them over another. */
function workedStretches(row: TraceRow, trace: Trace): Array<[Seconds, Seconds]> {
  const stretches: Array<[Seconds, Seconds]> = []
  // The trace's own row of that name: a row of the same visit read with its calls folded another way has other rows under it.
  for (const under of withAllUnder(trace.rows.get(row.id) ?? row, trace)) {
    if (under.type === 'work' || under.type === 'inside' || under.type === 'uses') continue
    for (const segment of under.segments) if (segment.kind === 'work' && segment.end > segment.start) stretches.push([segment.start, segment.end])
  }
  stretches.sort((first, second) => first[0] - second[0])
  const apart: Array<[Seconds, Seconds]> = []
  for (const [start, end] of stretches) {
    const last = apart[apart.length - 1]
    if (last === undefined || start > last[1]) apart.push([start, end])
    else if (end > last[1]) last[1] = end
  }
  return apart
}

/**
 * How long a visit only kept its place for an answer, from its beginning to its end: the part of the stretches
 * in which it had a call out during which neither it nor a call under it was being worked on (the call stood in
 * a line, was held, or was on its way). With `workedOnUpTo` it comes to the visit's whole working time: what a
 * visit that has ended is said to have worked and to have waited is one account,
 * and the card's.
 */
function waitedForAnswer(row: TraceRow, trace: Trace): Seconds {
  const worked = workedStretches(row, trace)
  let waited = 0
  for (const segment of row.segments) {
    if (segment.kind !== 'out' || !(segment.end > segment.start)) continue
    let covered = 0
    for (const [start, end] of worked) {
      if (start >= segment.end) break
      if (end > segment.start) covered += Math.min(end, segment.end) - Math.max(start, segment.start)
    }
    waited += Math.max(0, segment.end - segment.start - covered)
  }
  return waited
}

/** True when the record ends before the row does: its last span is still under way. */
function stillOpen(row: TraceRow, ctx: SayContext): boolean {
  if (row.type === 'work') {
    const root = itemOf(ctx.run, row.case)
    return root !== undefined && finalItem(ctx.run, root, indexOfRun(ctx.run).indexOf).ended === null
  }
  const span = spanOf(ctx.run, row.spans[row.spans.length - 1])
  if (!span) return (row.type === 'visit' || row.type === 'inside') && row.outcome === undefined && row.joined !== true
  const item = itemOf(ctx.run, span.item)
  return item !== undefined && item.ended === null && span.outcome === undefined && span.end >= recordEnd(ctx.run)
}

/** Who made a call, and what it went through on its way to the row's shape: "Agent loop", through "LLM gateway". */
function callerOf(row: TraceRow, ctx: SayContext): { caller: string | null; through: string[] } {
  const { indexOf } = indexOfRun(ctx.run)
  const madeAt = madeAtOf(ctx.run)
  const items = ctx.run.items
  const chain: StationId[] = []
  for (let k = indexOf(row.item), hops = 0; k >= 0 && items[k].call && hops < 16; hops++) {
    const made = madeAt[k]
    if (made === undefined) break
    chain.push(made)
    const parent = items[k].parent
    k = parent === null ? -1 : indexOf(parent)
  }
  // The shapes the call was passed on by, from the caller down: a gateway that called on, a waiting place that handed it over.
  const through = chain.slice(0, -1).reverse()
  // The shape the call came out of: a shape inside, where the connector says one (`comesFrom` of the engine). That
  // is the caller itself, so the shape it is inside is no shape the call went through.
  const link = row.cameBy === null ? undefined : ctx.graph.links.get(row.cameBy)
  const cameFrom = link === undefined ? undefined : comesFrom(link)
  if (cameFrom !== undefined && chain.length > 0 && cameFrom !== chain[0] && cameFrom !== row.station) through.push(cameFrom)
  return { caller: chain.length > 0 ? shapeName(ctx, chain[chain.length - 1]) : null, through: through.map((id) => shapeName(ctx, id)) }
}

const CALLED = { did: 'called', does: 'is calling' }
const READ = { did: 'read', does: 'is reading' }
const WROTE = { did: 'wrote to', does: 'is writing to' }

/**
 * What a call does (2.7, 11.5): a call into a store reads it, or writes to it when the connector it came by
 * carries a memory write, a trace or a file; a call into a shape that is no store is a call, whatever it
 * carries. The rule is the lens's ("Memory and context", src/factory/lenses/rules.ts), so that a store's
 * "3 reads, 1 write" on the stage and the sentences of its rows count alike. Where the drawing has lost the
 * connector, by what the call carried.
 */
function callVerb(row: TraceRow, ctx: SayContext): { did: string; does: string } {
  const station = row.station === null ? undefined : ctx.graph.stations.get(row.station)
  if (!station || !isStore(station)) return CALLED
  const link = row.cameBy === null ? undefined : ctx.graph.links.get(row.cameBy)
  return writesStore(link ?? ({ carries: row.kind } as Link)) ? WROTE : READ
}

function sayCall(row: TraceRow, ctx: SayContext, now: Seconds | null): string {
  const { caller, through } = callerOf(row, ctx)
  const verb = callVerb(row, ctx)
  const shape = titleOf(row, ctx)
  const way = through.length > 0 ? ` through ${through.join(' and ')}` : ''
  const folded = row.type === 'fold' && row.count !== undefined ? ` ${times(row.count)}` : ''
  if (now !== null) {
    const head = caller !== null ? `${caller} ${verb.does} ${shape}${way}${folded}` : `A call to ${shape}${way} is out`
    return `${capitalized(head)}: ${formatSpan(Math.max(0, now - row.start))} so far.`
  }
  const head = caller !== null ? `${caller} ${verb.did} ${shape}${way}${folded}` : `${shape} was called${way}${folded}`
  if (row.type === 'fold') {
    let all = 0
    for (const segment of row.segments) all += Math.max(0, segment.end - segment.start)
    if (row.segments.length === 0) all = row.waited + row.held + row.worked
    const said = [all > 0 ? `${formatSpan(all)} in all` : 'at once', ...spent(row.costAll, 0), ...badOutcomes(row.outcomes)]
    return `${capitalized(head)}: ${said.join(', ')}.`
  }
  const took = Math.max(0, row.end - row.start)
  const numbers = spent(row.costAll, row.tokensAll, true)
  if (row.outcome !== undefined && saysNo(row.outcome)) {
    const after = took > 0 ? `${outcomeWords(row.outcome)} after ${formatSpan(took)}` : `${outcomeWords(row.outcome)} at once`
    return `${capitalized(head)}: ${[after, ...numbers].join(', ')}.`
  }
  return `${capitalized(head)}: ${[took > 0 ? formatSpan(took) : 'at once', ...numbers].join(', ')}.`
}

/**
 * Work that stands in a line or is held at a shape at a moment: "Pull request 21 is in line at Reviewer: 2 h so
 * far.", "Acme, March close is held at Reviewer approves for an answer: 20 h so far." Null when it does neither
 * then. Said alike of a visit and of a stay whose work has not gone in at the doorway yet.
 */
function sayStanding(doing: ReturnType<typeof doingAt>, work: string, shape: string, now: Seconds): string | null {
  if (doing === null || (doing.kind !== 'wait' && doing.kind !== 'hold')) return null
  const soFar = `${formatSpan(Math.max(0, now - doing.since))} so far`
  if (doing.kind === 'wait') return `${capitalized(work)} is in line at ${shape}: ${soFar}.`
  return `${capitalized(work)} is held at ${shape}${doing.reason ? ` ${HELD[doing.reason]}` : ''}: ${soFar}.`
}

function sayVisit(row: TraceRow, ctx: SayContext, now: Seconds | null): string {
  const shape = titleOf(row, ctx)
  const work = workAt(row, ctx)
  // The trace says what is under the visit only when it is the visit's own: another piece of work's says nothing of it.
  const trace = ctx.trace?.rows.has(row.id) ? ctx.trace : undefined
  if (now !== null) {
    const doing = doingAt(row, now)
    if (doing === null) return `${capitalized(work)} is at ${shape}.`
    const standing = sayStanding(doing, work, shape, now)
    if (standing !== null) return standing
    const soFar = `${formatSpan(Math.max(0, now - doing.since))} so far`
    // A step that keeps its place while its call stands in a line or is held waits for an answer, as the card says it.
    const waiting = waitsForAnswerSince(row, trace, now)
    if (waiting !== null) return `${capitalized(work)} is at ${shape}, waiting for an answer: ${formatSpan(Math.max(0, now - waiting))} so far.`
    // How long it has been worked on: the time it only kept its place for an answer is not in it, as on the card.
    return `${capitalized(shape)} is working on ${work}: ${trace ? `${formatSpan(workedOnUpTo(row, trace, now))} so far` : soFar}.`
  }
  const { waited, worked: working, before, after } = split(row)
  const joined = joinedThere(row, ctx)
  const outcome = joined ? JOINED : outcomeWords(row.outcome ?? 'done')
  // A step that kept its place while its call waited says the wait apart from the work, as the card does while it
  // is under way. A wait too short to read as a time is none.
  const kept = trace ? Math.min(working, waitedForAnswer(row, trace)) : 0
  const answer = reads(kept) ? kept : 0
  const worked = working - answer
  const did = (it: string): string => {
    const parts: string[] = []
    if (reads(worked) || !(answer > 0)) parts.push(`worked on ${it} for ${formatSpan(worked)}`)
    if (answer > 0) parts.push(parts.length > 0 ? `waited ${formatSpan(answer)} for an answer` : `had ${it} and waited ${formatSpan(answer)} for an answer`)
    // What came once the work had begun: a visit that asked and was held for the answer says so after its work.
    if (after.length > 0) parts.push(`held it ${heldWords(after)}`)
    return parts.length > 2 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts.join(' and ')
  }
  if (!(waited > 0) && before.length === 0) {
    if (working > 0) return `${capitalized(shape)} ${did(work)}: ${outcome}.`
    // A visit of no length: work entering at a source, refused at a shape, coming to one that hands nothing on
    // or where it became part of other work, or passing a shape at once.
    const station = row.station === null ? undefined : ctx.graph.stations.get(row.station)
    if (station?.role === 'source') return `${capitalized(work)} entered at ${shape}.`
    const stopped = joined || (row.outcome !== undefined && isBadOutcome(row.outcome)) || (station !== undefined && station.flows.length === 0)
    return stopped ? `${capitalized(work)} came to ${shape}: ${outcome}.` : `${capitalized(work)} passed ${shape} at once: ${outcome}.`
  }
  // The order it went: in line, held, then worked on.
  const then = working > 0 ? `, then ${shape} ${did('it')}` : ''
  if (!(waited > 0)) return `${capitalized(work)} was held at ${shape} ${heldWords(before)}${then}: ${outcome}.`
  const also = before.length > 0 ? ` and was held ${heldWords(before)}` : ''
  return `${capitalized(work)} stood in line at ${shape} for ${formatSpan(waited)}${also}${then}: ${outcome}.`
}

/** How many rows are under a row, at any depth: 0 when the trace is not at hand (a row knows only those directly under it). */
function rowsUnder(row: TraceRow, trace: Trace | undefined): number {
  if (!trace) return 0
  let count = 0
  const todo = [...row.children]
  for (let id = todo.pop(); id !== undefined && count < 1_000_000; id = todo.pop()) {
    const under = trace.rows.get(id)
    if (!under) continue
    count++
    for (const child of under.children) todo.push(child)
  }
  return count
}

function sayInside(row: TraceRow, ctx: SayContext, now: Seconds | null): string {
  const shape = titleOf(row, ctx)
  const work = workAt(row, ctx)
  if (now !== null) {
    // Work that still stands in line at the doorway, or is held there, is said as at any shape: the card says so too.
    return sayStanding(doingAt(row, now), work, shape, now) ?? `${capitalized(shape)} has ${work}: ${formatSpan(Math.max(0, now - row.start))} so far.`
  }
  const took = row.end - row.start
  const inside = rowsUnder(row, ctx.trace)
  const rows = inside > 0 ? `, in ${formatCount(inside)} ${inside === 1 ? 'row' : 'rows'}` : ''
  return `${capitalized(shape)} had ${work} ${took > 0 ? `for ${formatSpan(took)}` : 'for no time'}${rows}: ${outcomeWords(row.outcome ?? 'done')}.`
}

/**
 * One of what a shape lends, as the shared finding about a machine that was held says it (10.5, `heldMachine`):
 * "a Cloud computer" of a shape called "Cloud computers" or "Cloud computer", "one of Runners (macOS)" of a name
 * that does not plainly say one or many of a thing. The words are that sentence's own (`unitWords` of
 * src/factory/findings/sentences.ts), so that a row and the finding beside it name one unit alike and the rule
 * of one and many is written once.
 */
function oneUnit(title: string): string {
  return unitWords(title)
}

function sayUnit(row: TraceRow, ctx: SayContext, now: Seconds | null): string {
  const via = spanOf(ctx.run, row.spans[0])?.via ?? row.cameBy ?? undefined
  // The shape that took the unit: a shape inside, where the connector says one (`comesFrom` of the engine).
  const link = via === undefined ? undefined : ctx.graph.links.get(via)
  const from = link === undefined ? undefined : comesFrom(link)
  const user = from !== undefined ? shapeName(ctx, from) : 'A visit'
  // One unit of the shape: "a Cloud computer", whether the shape is called "Cloud computer" or "Cloud computers".
  const unit = oneUnit(titleOf(row, ctx))
  if (now !== null) return `${capitalized(user)} has ${unit}: ${formatSpan(Math.max(0, now - row.start))} so far.`
  const took = row.end - row.start
  const money = spent(row.cost, 0)
  return `${capitalized(user)} had ${unit} ${took > 0 ? `for ${formatSpan(took)}` : 'for no time'}${money.length > 0 ? `: ${money[0]}` : ''}.`
}

function sayOffDrawing(row: TraceRow, ctx: SayContext, now: Seconds | null): string {
  const name = row.title.trim() || row.name.trim() || 'A step'
  const what = withArticle(kindName(ctx.doc, row.kind))
  const took = Math.max(0, (now ?? row.end) - row.start)
  return `${name}, ${what} that is not on the drawing: ${took > 0 ? formatSpan(took) : 'at once'}${now !== null ? ' so far' : ''}.`
}

/**
 * Where the row of a piece of work ends: where the item it became part of ended (6.4, "The pieces of work"), or
 * where the record does while that one is still open. For work that became part of nothing, the row's own end.
 */
function workEnd(row: TraceRow, ctx: SayContext): Seconds {
  const root = itemOf(ctx.run, row.case)
  if (!root || root.fate !== 'merged') return row.end
  const last = finalItem(ctx.run, root, indexOfRun(ctx.run).indexOf)
  return last === root ? row.end : Math.max(row.end, last.ended ?? recordEnd(ctx.run))
}

/** The piece of work's own row. It ended when and as the item it became part of did, as the list of all work has it. */
function sayWorkRow(row: TraceRow, ctx: SayContext, now: Seconds | null, end: Seconds): string {
  const name = capitalized(row.title.trim() || ctx.workName(row.case))
  if (now !== null && now < end) return `${name} is in the factory: ${formatSpan(Math.max(0, now - row.start))} so far.`
  const root = itemOf(ctx.run, row.case)
  const last = root ? finalItem(ctx.run, root, indexOfRun(ctx.run).indexOf) : undefined
  const how = last ? endWord(last.fate, last.outcome) : outcomeWords(row.outcome ?? 'done')
  const took = Math.max(0, end - row.start)
  return saidOf(name, `${[took > 0 ? `${how} after ${formatSpan(took)}` : `${how} at once`, ...spent(row.costAll, row.tokensAll)].join(', ')}.`)
}

/**
 * One sentence about a row, or about it at a moment before its end: the caption, the tooltip, the accessible
 * name. With `at`, a row that has not ended by then is said as it stands at that moment; a row that is still
 * under way where the record ends is said as it stands there.
 */
export function sayRow(row: TraceRow, ctx: SayContext, at?: Seconds): string {
  if (at !== undefined && at < row.start) {
    if (row.type === 'work') return `${capitalized(row.title.trim() || ctx.workName(row.case))} has not entered yet.`
    return `${capitalized(row.type === 'offDrawing' ? row.title.trim() || row.name.trim() || 'this step' : titleOf(row, ctx))} has not begun yet.`
  }
  const end = row.type === 'work' ? workEnd(row, ctx) : row.end
  const now = at !== undefined && at < end ? at : stillOpen(row, ctx) ? Math.min(at ?? end, end) : null
  switch (row.type) {
    case 'work':
      return sayWorkRow(row, ctx, now, end)
    case 'inside':
      return sayInside(row, ctx, now)
    case 'uses':
      return sayUnit(row, ctx, now)
    case 'offDrawing':
      return sayOffDrawing(row, ctx, now)
    case 'fold':
      return sayCall(row, ctx, now)
    default:
      return row.call ? sayCall(row, ctx, now) : sayVisit(row, ctx, now)
  }
}

/* ------------------------------------------------- a piece of work, a run, a shape */

/** The first span of a record that starts at a moment or later. The spans are in order of start. */
function firstFrom(spans: readonly RunSpan[], time: Seconds): number {
  let low = 0
  let high = spans.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (spans[middle].start < time) low = middle + 1
    else high = middle
  }
  return low
}

/** The shape a piece of work entered at: where its first span is, or where its first hop set out from. */
function enteredAt(root: RunItem, ctx: SayContext): StationId | null {
  const spans = ctx.run.spans
  for (let i = firstFrom(spans, root.born); i < spans.length && spans[i].start <= root.born; i++) {
    const span = spans[i]
    if (span.item !== root.id || span.via !== undefined) continue
    return span.kind === 'move' ? (ctx.graph.links.get(span.at)?.from ?? null) : span.at
  }
  return null
}

/** The sentence of `sayWork`, from one piece of work of the engine's list (`reader.cases()`, 4.2). */
function sayCase(c: CaseSummary, ctx: SayContext): string {
  const entered = `Entered ${formatClock(ctx.run, c.born)} as ${withArticle(kindName(ctx.doc, c.kind))}${c.source ? ` at ${placeName(ctx, c.source)}` : ''}.`
  const where = c.at ? ` at ${placeName(ctx, c.at)}${ctx.graph.stations.get(c.at)?.parent ? ',' : ''}` : ''
  const took = Math.max(0, (c.ended ?? recordEnd(ctx.run)) - c.born)
  const after = took > 0 ? ` after ${formatSpan(took)}` : ' at once'
  const became = c.endedAs !== c.kind ? `, as ${withArticle(kindName(ctx.doc, c.endedAs))}` : ''
  return `${entered} ${capitalized(endWord(c.fate, c.outcome))}${where}${after}${became}.`
}

/**
 * Where a piece of work entered and how it ended: "Entered Mon 09:00 as a request at Chat message. Done at
 * Production after 40 min, as a pull request." What it ended as is said when it is not what it entered as.
 *
 * Said of a piece of work of the engine's list (`reader.cases()`: the specification's 11.5), from what the
 * list says of it; or of a row of the view's own list (`workOf`), as it was before the engine had one.
 */
export function sayWork(c: CaseSummary, ctx: SayContext): string
export function sayWork(work: WorkRow, ctx: SayContext): string
export function sayWork(work: CaseSummary | WorkRow, ctx: SayContext): string {
  // A piece of work of the engine's list says what it ended as; a row of the view's own list does not.
  if ('endedAs' in work) return sayCase(work, ctx)
  const root = itemOf(ctx.run, work.case)
  const first = root && root.kinds.length > 0 ? root.kinds[0][1] : work.kind
  const door = root ? enteredAt(root, ctx) : null
  const entered = `Entered ${formatClock(ctx.run, work.born)} as ${withArticle(kindName(ctx.doc, first))}${door !== null ? ` at ${placeName(ctx, door)}` : ''}.`
  const where = work.endedAt === null ? '' : ` at ${placeName(ctx, work.endedAt)}${ctx.graph.stations.get(work.endedAt)?.parent ? ',' : ''}`
  const after = work.took > 0 ? ` after ${formatSpan(work.took)}` : ' at once'
  const became = work.kind !== first ? `, as ${withArticle(kindName(ctx.doc, work.kind))}` : ''
  return `${entered} ${capitalized(endWord(work.fate, work.outcome))}${where}${after}${became}.`
}

/** The totals of a run: its own, or worked out from the record while the engine has not filled them in (a run that is still being worked out). */
function totalsNow(run: FactoryRun, graph: FactoryGraph): RunTotals {
  return run.totals.started === 0 && run.items.length > 0 ? totalsOf(run, graph) : run.totals
}

/** A reader for each run a sentence was asked of, with the drawing it was read on: `cases()` is worked out once for it. */
const readers = new WeakMap<FactoryRun, { graph: FactoryGraph; reader: RunReader }>()

/** The one piece of work of a run that has one, as the engine's list has it (4.2): the lead, else the first. */
function onlyCase(run: FactoryRun, graph: FactoryGraph): CaseSummary | undefined {
  let known = readers.get(run)
  if (!known || known.graph !== graph) {
    known = { graph, reader: readRun(run, graph) }
    readers.set(run, known)
  }
  const cases = known.reader.cases()
  return cases.find((one) => one.lead) ?? cases[0]
}

/**
 * A run of one piece of work in a sentence (11.4): "Acme, March close: done at File and notify after 2.1 days,
 * $0.72.": the name its own row has, how it ended and where, after how long, and what it cost.
 */
function sayOne(c: CaseSummary, run: FactoryRun, graph: FactoryGraph): string {
  const ctx: Named = { run, graph }
  const where = c.at ? ` at ${placeName(ctx, c.at)}${graph.stations.get(c.at)?.parent ? ',' : ''}` : ''
  const took = Math.max(0, (c.ended ?? recordEnd(run)) - c.born)
  const after = took > 0 ? ` after ${formatSpan(took)}` : ' at once'
  return saidOf(capitalized(c.name.trim() || 'A piece of work'), `${[`${endWord(c.fate, c.outcome)}${where}${after}`, ...spent(c.cost, 0)].join(', ')}.`)
}

/**
 * What a run came to (11.4): "48 pieces of work in 8 h: 18 done, 22 failed, 8 still open. $54.87, $3.05 for
 * each one done. 4.1M tokens."
 *
 * Given the drawing (the specification's form, 11.5), a run of one piece of work (the lead's run, or a load in
 * which one entered) is said as that piece of work: "Acme, March close: done at File and notify after 2.1
 * days, $0.72." A run no work entered (a tour, which sends nothing: 2.3) says so.
 *
 * Given the view's own context (the form of the first wave, kept), a run of one is "1 piece of work, done in
 * 40 min. $0.75, 60k tokens."
 */
export function sayRun(run: FactoryRun, graph: FactoryGraph): string
export function sayRun(run: FactoryRun, ctx: SayContext): string
export function sayRun(run: FactoryRun, on: FactoryGraph | SayContext): string {
  // A drawing as the engine reads it has its shapes; the view's context has the drawing in it.
  const graph = 'stations' in on ? on : on.graph
  const totals = totalsNow(run, graph)
  const lasted = recordEnd(run)
  const within = lasted > 0 ? ` in ${formatSpan(lasted)}` : ''
  if (totals.started <= 0) return `No work entered${within}.`
  if (totals.started === 1) {
    const one = 'stations' in on ? onlyCase(run, graph) : undefined
    if (one) return sayOne(one, run, graph)
    const root = run.items.find((item) => item.parent === null)
    const last = root ? finalItem(run, root, indexOfRun(run).indexOf) : undefined
    const took = root && last ? Math.max(0, (last.ended ?? lasted) - root.born) : lasted
    const how = last ? endWord(last.fate, last.outcome) : totals.done > 0 ? 'done' : totals.failed > 0 ? 'failed' : totals.dropped > 0 ? 'dropped' : 'still open'
    const when = !(took > 0) ? 'at once' : how === 'done' ? `in ${formatSpan(took)}` : `after ${formatSpan(took)}`
    const money = spent(totals.cost, totals.tokens)
    return `1 piece of work, ${how} ${when}.${money.length > 0 ? ` ${money.join(', ')}.` : ''}`
  }
  const ended = [
    totals.done > 0 ? `${formatCount(totals.done)} done` : 'none done',
    totals.failed > 0 ? `${formatCount(totals.failed)} failed` : '',
    totals.dropped > 0 ? `${formatCount(totals.dropped)} dropped` : '',
    totals.open > 0 ? `${formatCount(totals.open)} still open` : '',
  ].filter((part) => part !== '')
  const said = [`${formatCount(totals.started)} pieces of work${within}: ${ended.join(', ')}.`]
  const money = spent(totals.cost, 0)
  if (money.length > 0) {
    const each = totals.costPerDone !== null && totals.done > 0 ? spent(totals.costPerDone, 0) : []
    said.push(each.length > 0 ? `${money[0]}, ${each[0]} for each one done.` : `${money[0]}.`)
  }
  if (totals.tokens >= 0.5) said.push(`${capitalized(tokensWords(totals.tokens))}.`)
  return said.join(' ')
}

/** Who works at a shape, as it follows "worked by": one of them, or several when it has several workers. */
function doers(by: Station['by'], workers: number): string {
  if (by === 'code') return 'code'
  if (by === 'person') return workers === 1 ? 'a person' : 'people'
  return workers > 1 ? `${by}s` : withArticle(by)
}

/**
 * The concepts of the catalogue that are one product or service, called by its own name: "Slack", "GitHub",
 * "Amazon Bedrock", never "a Slack". By the concept's id (src/model/defaults.ts).
 */
const NAMED: ReadonlySet<string> = new Set([
  'slack', 'teams', 'discord', 'telegram', 'whatsapp',
  'kiro-ide', 'kiro-cli', 'kiro-mobile', 'kiro-crew', 'kiro-vscode', 'kiro-acp', 'claude-code', 'claude-desktop', 'chatgpt-desktop', 'codex-cli', 'gemini-cli', 'cursor', 'vscode-copilot', 'windsurf', 'opencode',
  'strands-harness', 'strands-harness-sdk', 'strands-decider', 'strands-stash', 'strands-shell', 'strands-evals', 'strands-box',
  'bedrock', 'openrouter',
  'github', 'gitlab', 'azure-devops', 'github-actions', 'gitlab-ci', 'jenkins', 'azure-pipelines', 'codepipeline',
  'github-issues', 'notion', 'e2b', 'claude-platform', 'octopus-deploy', 'datadog',
  'cloudflare-workers', 'cloudflare-pages', 'cloudflare-r2', 'cloudflare-d1', 'cloudflare-kv', 'cloudflare-durable-objects', 'cloudflare-queues', 'cloudflare-dns', 'cloudflare-cdn', 'cloudflare-load-balancing', 'cloudflare-waf', 'cloudflare-tunnel',
  'cloudflare-containers', 'cloudflare-agents', 'cloudflare-vectorize', 'cloudflare-hyperdrive', 'cloudflare-images', 'cloudflare-stream', 'cloudflare-access', 'cloudflare-gateway', 'cloudflare-ddos-protection', 'cloudflare-argo-smart-routing', 'cloudflare-wan', 'cloudflare-network-interconnect',
  'azure-app-service', 'azure-functions', 'azure-kubernetes-service', 'azure-container-apps', 'azure-blob-storage', 'azure-sql-database', 'azure-cosmos-db', 'azure-service-bus', 'azure-front-door', 'azure-load-balancer', 'azure-api-management', 'azure-key-vault',
  'gcp-cloud-run', 'gcp-cloud-run-functions', 'gcp-kubernetes-engine', 'gcp-compute-engine', 'gcp-cloud-storage', 'gcp-cloud-sql', 'gcp-firestore', 'gcp-bigquery', 'gcp-pubsub', 'gcp-cloud-load-balancing', 'gcp-cloud-cdn', 'gcp-cloud-dns',
  'openclaw', 'nemoclaw', 'nanoclaw', 'hermes-agent', 'instinct', 'claude-duet', 'grok-bot', 'meta-muse', 'openai-dots',
])
/** The concepts that are something done, or something there is no one of: "Reflection", "Long-term memory", "Production", never "a Production". */
const UNCOUNTED: ReadonlySet<string> = new Set([
  'planning', 'reflection', 'dreaming', 'memory-consolidation', 'context-compaction', 'spawn-sub-agents', 'post-message', 'ask-person',
  'email', 'voice', 'llm-inference', 'short-term-memory', 'long-term-memory', 'file-context', 'aws-context',
  'source-control', 'lint', 'monitoring', 'staging', 'production', 'storage', 'steering',
])

/**
 * A concept's name as a thing: "A CI pipeline", "An LLM gateway", "A DeepSeek harness". No article for a product
 * called by its own name ("Slack"; every service of AWS's own list, which runs like a concept of the catalogue:
 * "Amazon Nova"), for what is done or uncounted ("Planning", "Production") and for a name that is many things
 * ("Unit tests"). The catalogue's own concepts that AWS shelves too keep what they are: "A SageMaker endpoint".
 */
function asThing(name: string, concept: string | undefined): string {
  if (concept !== undefined && (NAMED.has(concept) || UNCOUNTED.has(concept) || conceptById(concept)?.aws?.like !== undefined)) return name
  // Many things, or a doing: a last word in -s that is not one thing in -ss, -us or -is ("harness", "bus", "analysis"), or in -ing.
  if (/ing$/.test(name) || (/s$/.test(name) && !/(ss|us|is)$/.test(name))) return name
  return capitalized(withArticle(name))
}

/** A time between two arrivals as it follows "every": "every 30 min", and for one of a unit "every hour", "every day". */
const EVERY_ONE: Record<string, string> = { '1 s': 'second', '1 min': 'minute', '1 h': 'hour', '1 day': 'day' }

function everyWords(seconds: Seconds): string {
  const span = formatSpan(seconds)
  return `every ${EVERY_ONE[span] ?? span}`
}

/**
 * What a shape is, in one line, from its concept and its run properties: "A CI pipeline, worked by code, 4 at
 * once". No full stop: it is a line under a title.
 */
export function sayShape(station: Station, ctx: SayContext): string {
  const concept = conceptById(station.concept)
  const said = [asThing(concept?.name ?? 'shape', concept?.id)]
  if (station.role === 'none') return `${said[0]}, which takes no part in a run`
  if (station.role === 'source') {
    said.push('where work starts')
    if (station.every > 0) said.push(`${withArticle(kindName(ctx.doc, station.makes || 'task'))} ${everyWords(station.every)}`)
  } else if (station.role === 'wait') {
    said.push('where work waits for what comes next')
    if (station.holds > 0) said.push(`${station.holds} at most`)
  } else {
    said.push(station.inner !== undefined ? 'with a diagram inside' : `worked by ${doers(station.by, station.workers)}`)
    said.push(station.workers > 0 ? `${station.workers} at once` : 'any number at once')
  }
  if (station.hours === 'office') said.push('in office hours')
  else if (station.hours === 'closed') said.push('closed')
  return said.join(', ')
}

/** What a column of the dock prints. Nothing is a dash, never "$0.00". */
export const cells: {
  took(seconds: Seconds | null): string
  cost(dollars: number): string
  tokens(tokens: number): string
} = {
  /** A time: "9 min". A dash for a time there is none of (null); a time of no length is "0 s". */
  took(seconds) {
    return seconds === null || !Number.isFinite(seconds) ? DASH : formatSpan(Math.max(0, seconds))
  },
  /** A sum of money: "$2.04". A dash when nothing was spent. */
  cost(dollars) {
    if (!Number.isFinite(dollars) || !(dollars > 0)) return DASH
    const said = formatMoney(dollars)
    return said === '$0' ? DASH : said
  },
  /** A count of tokens without the word, as short as src/factory/words says it: "850", "144k", "4.1M". A dash for none. */
  tokens(tokens) {
    if (!Number.isFinite(tokens) || !(tokens >= 0.5)) return DASH
    return formatTokens(tokens, { short: true })
  },
}
