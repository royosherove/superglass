import { insideLeftOut, MEASURES } from '../../../../factory/engine'
import type { FactoryGraph, Link, RunReader, Station } from '../../../../factory/engine'
import { servedBy, THRESHOLDS } from '../../../../factory/findings'
import type { Try as Offered, Verdict as Said } from '../../../../factory/simulate/types'
import { constraintOf, sayFurtherOn } from '../../../../factory/waits'
import type { Constraint } from '../../../../factory/waits'
import { formatAverage, formatCount, formatMeasure, formatRates, formatShare, formatSpan } from '../../../../factory/words'
import type { EdgeRef, FactoryRun, MeasureId, NodeRef, RunItem, RunSpan, RunTotals, Scenario, Seconds, StationId, StationTotals } from '../../../../model/types'
import { changedBy, inForce, isSkipped, loadFactor, stationsOf } from './whatIf'
import type { WhatIf } from './whatIf'
import { timesWords } from './words'
import { callAsksWords, TRY_FREE_ITS_PLACE } from '../../../../factory/words/callWaits'
import { TOO_LARGE_TO_RUN } from '../../../../factory/words/tooLarge'

/**
 * What the Simulate view says about a run in a sentence (docs/design/ai-factory-spec.md, 10.3 and 10.5): the
 * verdict, what a what-if changed, the shape to change, what to try next and the notes under the card's rows.
 * Pure: no React, no store. `src/factory/simulate` publishes it.
 *
 * Every sentence stands on the record and its totals alone, and each number in it is a number of the totals.
 * The rules of thumb the verdict shares with the findings are `THRESHOLDS` of src/factory/findings (a tenth
 * still open, over half still open, over half failed, 85% busy, 1% for "the same"); the few that only these
 * sentences have are named below.
 *
 * Chance belongs to the piece of work (4.4): a change at one shape changes nothing else by luck, so "Nothing
 * changes that can be measured." is said whenever no number of the card moves as far as the card can say it,
 * and no comparison carries a note about luck.
 */

/** Over this share a shape never stood still: what a kept run that fell behind there shows. */
const BUSY_ALL = 0.95
/** A lead time is the same within this share, the typical one and the slow one each; a cost that is not, is not the same (10.5). */
const SAME_LEAD = 0.05
/** A load after which done grew by less than this share of the growth in load gets nothing more done (10.5). */
const LOAD_GAIN = 0.1
/** Under this many pieces of work, other luck changes a run a good deal (10.3, part 10). */
const FEW = 100
/** The note that says so. Where a count over forty runs stands on the card or in a text, the count says it and this note gives way (the owner's feature "lucks"). */
export const FEW_NOTE = 'Few pieces of work: different chances change this a good deal.'
/** Under this many seconds a time reads "0 s". */
const NO_TIME = 0.005
/** No wait reached a minute: nothing waits (10.3). */
const MINUTE = 60
/** A run shorter than this many typical lead times is too short to tell where work would wait. */
const TOO_SHORT = 2
const DAY = 86_400
/** How many waiting places in a row a line is followed through before whoever serves it is found. */
const SERVED_DEPTH = 8

/** What a run came to: a record, a kept summary, or what is kept of a record that was let go. */
export interface RunFacts {
  totals: RunTotals
  stations: Record<StationId, StationTotals>
  /** Of a record that was let go: the shape it fell behind at (`fellBehindIn`), which only the record could say. */
  fellBehind?: StationId | null
}

/* ------------------------------------------------------------------- words */

/** "piece of work" for one, "pieces of work" otherwise. */
function pieces(n: number): string {
  return n === 1 ? 'piece of work' : 'pieces of work'
}

/** How much a count grew, as a share of what it was: 0.5 for half as much again, 1 for twice. */
function growth(now: number, was: number): number {
  return was > 0 ? now / was - 1 : now > 0 ? Infinity : 0
}

/** How a shape is named in a sentence. One inside another names the shape on the main diagram first: "Coding agent, inside: Tool call". */
export function shapeName(graph: FactoryGraph, id: StationId | null | undefined): string {
  const station = id === null || id === undefined ? undefined : graph.stations.get(id)
  if (!station) return 'a shape that is gone'
  const own = station.label || 'a shape with no name'
  let top: Station | undefined = station
  for (let depth = 0; depth < 16 && top && top.parent !== null; depth++) top = graph.stations.get(top.parent)
  return top && top !== station ? `${top.label || 'a shape with no name'}, inside: ${own}` : own
}

/**
 * A verdict as the one sentence, or the two, that the table of 10.5 writes, and that the chat and `superglass run`
 * print: "Falls behind at Reviewer: 54 a day arrive there, 12 a day leave." `say` is the headline and has no
 * full stop; `more` is what follows it, with its own. It takes the published `Verdict` and the card's own
 * (score.ts's `CardVerdict`, which has one kind more for a card with no run yet).
 */
export function verdictText(verdict: Pick<Said, 'say' | 'more'> & { kind: string }): string {
  if (!verdict.more) return `${verdict.say}.`
  // What follows a colon is the rest of the sentence; anything else is a sentence of its own.
  const colon = verdict.kind === 'fallsBehind' || verdict.kind === 'stalled' || verdict.kind === 'mostFails' || verdict.kind === 'tooShort' || verdict.kind === 'littleToSpare' || verdict.kind === 'keepsUp'
  return `${verdict.say}${colon ? ': ' : '. '}${verdict.more}`
}

/* ------------------------------------------------------ reading the record */

function isRecord(facts: RunFacts): facts is FactoryRun {
  return 'spans' in facts && 'items' in facts
}

/**
 * A piece of work as these sentences read it: when it entered, when and how it ended, and where it ended or is.
 * A `CaseSummary` of `reader.cases()` is one.
 */
interface Piece {
  born: Seconds
  /** Null while it is open. */
  ended: Seconds | null
  fate: 'done' | 'failed' | 'dropped' | 'open'
  /** '' or null when the record has no place for it. */
  at: StationId | null
}

/** The place of an item in `run.items` by its id: ids are positions in every record the engine makes. */
function indexer(run: FactoryRun): (id: number) => number {
  const items = run.items
  let dense = true
  for (let i = 0; i < items.length && dense; i++) dense = items[i].id === i
  if (dense) return (id) => (id >= 0 && id < items.length ? id : -1)
  const places = new Map<number, number>()
  items.forEach((item, i) => places.set(item.id, i))
  return (id) => places.get(id) ?? -1
}

interface Ends {
  size: number
  ended: Seconds
  indexOf: (id: number) => number
  /** For each item, the last stretch of time it spent at a shape (-1 when it has none), a unit it holds apart. */
  last: Int32Array
  /** The pieces of work, read off the record: worked out when first asked for. */
  pieces?: Piece[]
}

const ENDS = new WeakMap<FactoryRun, Ends>()

/** One pass over the spans, kept for as long as the record does not grow. */
function endsOf(run: FactoryRun): Ends {
  const known = ENDS.get(run)
  if (known && known.size === run.spans.length && known.ended === run.ended) return known
  const indexOf = indexer(run)
  const last = new Int32Array(run.items.length).fill(-1)
  const spans = run.spans
  for (let i = 0; i < spans.length; i++) {
    const span = spans[i]
    if (span.via !== undefined || span.kind === 'move') continue
    const k = indexOf(span.item)
    if (k >= 0) last[k] = i
  }
  const ends: Ends = { size: spans.length, ended: run.ended, indexOf, last }
  ENDS.set(run, ends)
  return ends
}

/** The item a piece of work became part of, followed to the last: merged work counts by what became of that one. */
function finalOf(run: FactoryRun, item: RunItem, indexOf: (id: number) => number): RunItem {
  let at = item
  for (let hops = 0; hops < 100_000 && at.fate === 'merged' && at.into !== null; hops++) {
    const next = run.items[indexOf(at.into)]
    if (!next || next === at) break
    at = next
  }
  return at
}

/**
 * Every piece of work of a run, in the order they entered. With a reader they are the engine's own list,
 * `reader.cases()` (15.3: the view measures nothing itself), and that is how the card, the dock and the session
 * ask (each hands over the reader of the run on the stage).
 *
 * Where no reader is at hand the same list is read off the record: the item that entered, and what became of
 * the item it ended as. That is so for the run a verdict is compared with (`was` is a record or a summary: the
 * call has no reader for it, and a reader made here would read it on a drawing that may have changed since),
 * for `notes` as the face publishes it (three arguments), and for `shapeToChange`, `thingsToTry` and
 * `keepLoadOffered` when they are called without one. verdict.test.ts holds the two lists to one answer.
 */
function piecesOf(run: FactoryRun, reader: RunReader | null): readonly Piece[] {
  if (reader) return reader.cases()
  const ends = endsOf(run)
  if (ends.pieces) return ends.pieces
  const { indexOf, last } = ends
  const out: Piece[] = []
  for (const item of run.items) {
    if (item.parent !== null) continue
    const final = finalOf(run, item, indexOf)
    const k = indexOf(final.id)
    const span = k >= 0 && last[k] >= 0 ? run.spans[last[k]] : undefined
    const fate = final.fate === 'done' || final.fate === 'failed' || final.fate === 'dropped' ? final.fate : 'open'
    out.push({ born: item.born, ended: fate === 'open' ? null : final.ended, fate, at: span ? span.at : null })
  }
  ends.pieces = out
  return out
}

/** True for time in line: a wait, or a hold for anything but the answer to the visit's own call. */
function inLine(span: RunSpan): boolean {
  return span.kind === 'wait' || (span.kind === 'hold' && span.reason !== 'answer')
}

/** How many pieces of work were in the factory at a moment. */
function insideAt(all: readonly Piece[], time: Seconds): number {
  let inside = 0
  for (const one of all) if (one.born <= time && (one.ended === null || one.ended > time)) inside++
  return inside
}

/**
 * How many are in line at each shape when the run ends: the last span of every item still open. Read off the
 * record's spans: the list of pieces of work says where a piece of work is, not whether it stands in line there.
 */
export function inLineAtEnd(run: FactoryRun): Map<StationId, number> {
  const { last } = endsOf(run)
  const lines = new Map<StationId, number>()
  run.items.forEach((item, k) => {
    if (item.ended !== null || last[k] < 0) return
    const span = run.spans[last[k]]
    if (inLine(span)) lines.set(span.at, (lines.get(span.at) ?? 0) + 1)
  })
  return lines
}

/** The shape with most work in line at the end. Null when nothing is in line. */
function longestLineAtEnd(run: FactoryRun): StationId | null {
  return most(inLineAtEnd(run))
}

/**
 * The shape where most of the open work is when the run ends, how many pieces of work are there, and why most
 * of what stands there is held. Where a piece of work is, is the list's to say (`reader.cases()` with a
 * reader): a piece of work that asks and lets go is at the shape that asked, as the findings `stopped` and
 * `stillOpen` have it, so that the card's sentences name one shape. Why it is held is read off the last span of
 * what stands there, which the list does not say.
 */
function mostOpenAtEnd(run: FactoryRun, all: readonly Piece[]): { at: StationId; cases: number; parts: boolean } | null {
  const counts = new Map<StationId, number>()
  for (const one of all) if (one.fate === 'open' && one.at) counts.set(one.at, (counts.get(one.at) ?? 0) + 1)
  const at = most(counts)
  if (at === null) return null
  const { last } = endsOf(run)
  let there = 0
  let forParts = 0
  run.items.forEach((item, k) => {
    if (item.ended !== null || last[k] < 0) return
    const span = run.spans[last[k]]
    if (span.at !== at) return
    there++
    if (span.kind === 'hold' && span.reason === 'parts') forParts++
  })
  return { at, cases: counts.get(at) ?? 0, parts: forParts * 2 > there }
}

/** The key with the largest number; the first one met wins among equals. */
function most(counts: ReadonlyMap<StationId, number>): StationId | null {
  let best: StationId | null = null
  let top = 0
  for (const [id, n] of counts) {
    if (n > top) {
      top = n
      best = id
    }
  }
  return best
}

/** Where the open piece of work that entered first is, when it entered, and whether it is the first of all. */
function oldestOpen(all: readonly Piece[]): { at: StationId | null; born: Seconds; first: boolean } | null {
  for (let i = 0; i < all.length; i++) {
    const one = all[i]
    if (one.fate === 'open') return { at: one.at || null, born: one.born, first: i === 0 }
  }
  return null
}

function takesPart(graph: FactoryGraph): boolean {
  for (const station of graph.stations.values()) if (station.role !== 'none') return true
  return false
}

/** The busiest shape with a limit, and how busy it was. */
function busiest(facts: RunFacts): { at: StationId; busy: number } | null {
  let best: { at: StationId; busy: number } | null = null
  for (const [id, row] of Object.entries(facts.stations)) {
    if (row.busy !== null && row.arrived > 0 && (best === null || row.busy > best.busy)) best = { at: id, busy: row.busy }
  }
  return best
}

/**
 * The shape work waited at for longest in total (`totals.bottleneck`), as the card's "Waits most" has it: null
 * when no wait anywhere reached a minute.
 */
export function waitsMost(facts: RunFacts): StationId | null {
  const at = facts.totals.bottleneck
  return at !== null && someWait(facts) ? at : null
}

/** True when a wait somewhere in the run reached a minute: with none, nothing waits (10.3). */
function someWait(facts: RunFacts): boolean {
  for (const row of Object.values(facts.stations)) if (row.longestWait >= MINUTE) return true
  return false
}

/**
 * Where most of the failed work of a stream ended, when the stream fails most of its work:
 * over half of what started ended failed (`THRESHOLDS.mostFails`). Dropped work is not failed work.
 * `all`: every piece of work that failed ended at that one shape. Null for a run that does not fail most of its
 * work, for a run of only what is listed (it keeps its own rows), and for a kept summary, which does not say
 * where work ended.
 */
function mostFailsAt(run: RunFacts, reader: RunReader | null): { at: StationId | null; all: boolean } | null {
  const { totals } = run
  if (!isRecord(run) || run.scenario.load !== 'stream') return null
  if (!(totals.started > 0 && totals.failed > THRESHOLDS.mostFails * totals.started)) return null
  const where = failedPlaces(piecesOf(run, reader))
  return where.length > 0 ? { at: where[0].at, all: where.length === 1 } : { at: null, all: false }
}

/**
 * Whoever a line is for: for a line that is seen in a waiting place, the shape that serves it (`servedBy` of the
 * findings), followed on through a waiting place that stands before another; the shape itself when it is no
 * waiting place, or nothing serves it.
 */
function lineIsFor(run: RunFacts, graph: FactoryGraph, line: StationId): StationId {
  const seen = new Set<StationId>([line])
  let here = line
  for (let depth = 0; depth < SERVED_DEPTH; depth++) {
    const next = servedBy(run, graph, here)
    if (next === null || seen.has(next)) break
    if (graph.stations.get(next)?.role !== 'wait') return next
    seen.add(next)
    here = next
  }
  return line
}

/**
 * The shape to change, and the shape its line is seen at: the same one, but for a line that stands in a waiting
 * place, which is seen there and changed at whoever serves it.
 */
function toChange(run: RunFacts, graph: FactoryGraph, reader: RunReader | null): { at: StationId; line: StationId } | null {
  // A stream that fails most of its work: the shape most of it failed at, whatever waits elsewhere.
  const fails = mostFailsAt(run, reader)
  if (fails && fails.at !== null) return { at: fails.at, line: fails.at }
  const line = waitsMost(run)
  if (line === null) return null
  return { at: lineIsFor(run, graph, line), line }
}

/**
 * The shape to change (10.3): the one a click on the card's "Waits most", Shift+Y, Shift+Q and the things to try
 * go to. It is the shape work waited at for longest in total (`totals.bottleneck`) when that is no waiting
 * place; for a line that is seen in an inbox or a queue it is whoever serves it, since one more at once belongs
 * to the reviewer and not to the inbox. Null when no wait reached a minute. In a stream that fails most of its
 * work it is the shape most of that work failed at, the one the verdict names.
 *
 * Who serves a waiting place is `servedBy` of src/factory/findings (the shape its hand-off leads to, of several
 * the one that took most of the work), the reading the card's row and the finding `waitsMost` name it by. A
 * line that stands in one waiting place before another is asked again, on to the first shape that works; a
 * waiting place nothing serves is itself the answer.
 *
 * `run` may be a kept summary as well as a record: what a shape came to (`StationTotals`) says where work
 * waited. Where work failed is read from the pieces of work: `reader.cases()` with the reader, else off the
 * record (a summary has neither, and goes by where work waited).
 */
export function shapeToChange(run: RunFacts, graph: FactoryGraph, reader?: RunReader | null): StationId | null {
  return toChange(run, graph, reader ?? null)?.at ?? null
}

/**
 * The moment that stands for the middle of a run when what is open at its end is set against what was inside
 * then (10.5). A run of days is read at the same hour of the day as its end, a whole number of days back: a
 * working week ends on a Saturday at 09:00 with a night's arrivals still open, and its plain middle is a
 * Wednesday at 21:00, four hours after the people went home. Set against that, every factory with a person in
 * it would fall behind in every week, however many people it had. A night is compared with a night.
 */
export function middleOf(run: FactoryRun): Seconds {
  const middle = run.ended / 2
  const sameHour = run.ended - Math.round(middle / DAY) * DAY
  return sameHour < run.ended && sameHour >= run.ended / 4 ? sameHour : middle
}

/** Over half of what started is still open at the end: a stream that falls behind whatever was inside at its middle. */
function mostlyOpen(totals: RunTotals): boolean {
  return totals.open > totals.started * THRESHOLDS.behindOpen
}

/**
 * The shape a stream falls behind at, by the conditions of 10.5; null when it keeps up. What is open at the
 * end is over a tenth of what started and over five, and either at least one and a half times what was inside
 * at the middle of the run, or over half of what started (a working day that ends with
 * 14 of its 20 open keeps up with nothing, though 12 were inside at one o'clock).
 */
function fallsBehindAt(run: FactoryRun, reader: RunReader | null): StationId | null {
  const { totals } = run
  if (run.scenario.load !== 'stream') return null
  if (!(totals.open > totals.started * THRESHOLDS.behindShare && totals.open > THRESHOLDS.behindMin)) return null
  if (!mostlyOpen(totals) && totals.open < THRESHOLDS.behindGrowth * insideAt(piecesOf(run, reader), middleOf(run))) return null
  return longestLineAtEnd(run) ?? mostOpenAtEnd(run, piecesOf(run, reader))?.at ?? totals.bottleneck
}

/**
 * A stream whose work takes longer than the run can show: over half
 * of what started is still open, nothing stood in line anywhere for a minute, and the run is shorter than twice
 * the typical lead time of what did finish. An agent that takes seven hours, with no limit, in a working day:
 * by the letter of the row "Falls behind" such a run names a shape at which nothing stands still and no line
 * grew. It says nothing of where work would wait, so its verdict names no shape.
 *
 * The typical lead time, for the sentence. Null where one of the three does not hold; where nothing finished
 * (no lead time: the row "Nothing finished" has said so); and for a run of only what is listed, whose own row
 * says that the time was up.
 */
function tooShortFor(run: FactoryRun): Seconds | null {
  const { totals } = run
  const lead = totals.leadTime
  if (run.scenario.load !== 'stream' || lead === null) return null
  if (!mostlyOpen(totals) || someWait(run)) return null
  return run.ended < TOO_SHORT * lead.typical ? lead.typical : null
}

/** The shape a record fell behind at; null where it kept up, and where it was too short to tell (its card said so). */
export function fellBehindIn(run: FactoryRun): StationId | null {
  return tooShortFor(run) === null ? fallsBehindAt(run, null) : null
}

/**
 * Whether the run something is compared with fell behind at a shape. A summary has no record, so what was
 * inside at its middle cannot be known: it goes by the first two conditions, by the shape most work came to
 * and did not leave, and then by what a summary can say of the third: over half of what started was still
 * open, or, where that shape has a limit, it was busy nearly all its hours. A record says it itself, and so does
 * what is kept of one that was let go.
 */
function fellBehindAt(was: RunFacts, at: StationId): boolean {
  if (isRecord(was)) return fellBehindIn(was) === at
  if (was.fellBehind !== undefined) return was.fellBehind === at
  const { totals, stations } = was
  if (!(totals.open > totals.started * THRESHOLDS.behindShare && totals.open > THRESHOLDS.behindMin)) return false
  const left = new Map<StationId, number>()
  for (const [id, row] of Object.entries(stations)) left.set(id, row.arrived - row.finished)
  if (most(left) !== at) return false
  if (mostlyOpen(totals)) return true
  const busy = stations[at]?.busy ?? null
  return busy === null || busy > BUSY_ALL
}

/* ----------------------------------------------------------------- verdict */

/**
 * The verdict of a run: the first row of 10.5's first table that holds (and the two rows added to it:
 * a stream that fails most of its work, and one that is too short to tell).
 * With `was` (the run it is compared with: a record, or a kept run's totals), a run that falls behind where that
 * one did says "Still falls behind at …". The pieces of work are read from `reader.cases()`.
 */
export function verdict(run: FactoryRun, graph: FactoryGraph, reader: RunReader, was?: RunFacts | null): Said {
  const { totals } = run
  if (!takesPart(graph)) return { kind: 'nothingTakesPart', tone: 'plain', say: 'Nothing here takes part in a run' }

  if (run.stopped === 'stalled') {
    const stuck = mostOpenAtEnd(run, piecesOf(run, reader))
    if (stuck) {
      const waits = `${formatCount(stuck.cases)} ${pieces(stuck.cases)} ${stuck.cases === 1 ? 'waits' : 'wait'} there for ${stuck.parts ? 'parts that never come' : 'something that never comes'}.`
      return { kind: 'stalled', tone: 'bad', say: `Stops moving at ${shapeName(graph, stuck.at)}`, more: waits, at: stuck.at }
    }
    return { kind: 'stalled', tone: 'bad', say: 'Stops moving', more: `${formatCount(totals.open)} ${pieces(totals.open)} ${totals.open === 1 ? 'waits' : 'wait'} for something that never comes.` }
  }

  if (totals.started === 0) return { kind: 'nothingArrives', tone: 'plain', say: 'Nothing arrives in this scenario' }

  if (totals.done === 0) {
    const open = oldestOpen(piecesOf(run, reader))
    let more: string
    if (open && open.at !== null) {
      // The first one: after the run's length, as the table has it. A later one: after its own time in the factory.
      more = open.first
        ? `The first piece of work is still at ${shapeName(graph, open.at)} after ${formatSpan(run.ended)}.`
        : `The oldest piece of work still open is at ${shapeName(graph, open.at)} after ${formatSpan(run.ended - open.born)}.`
    } else {
      const ends = [totals.failed > 0 ? `${formatCount(totals.failed)} failed` : '', totals.dropped > 0 ? `${formatCount(totals.dropped)} ${totals.dropped === 1 ? 'was' : 'were'} dropped` : '']
      more = `${ends.filter(Boolean).join(' and ') || 'Nothing is left in the factory'}.`
    }
    const said: Said = { kind: 'nothingFinished', tone: 'bad', say: 'Nothing finished in this run', more }
    if (open && open.at !== null) said.at = open.at
    return said
  }

  if (run.scenario.load !== 'stream') {
    // Only what is listed.
    if (totals.open > 0) {
      // Some of it was still open when the run stopped: where most of it is, and how much of it is there.
      const say = `${formatCount(totals.done)} of ${formatCount(totals.started)} done ${run.stopped === 'tooBig' ? 'when the run stopped' : 'when the time was up'}`
      const stuck = mostOpenAtEnd(run, piecesOf(run, reader))
      if (!stuck) return { kind: 'timeUp', tone: 'warn', say, more: `${formatCount(totals.open)} ${totals.open === 1 ? 'was' : 'were'} still open.` }
      return { kind: 'timeUp', tone: 'warn', say, more: `${formatCount(stuck.cases)} ${stuck.cases === 1 ? 'was' : 'were'} still at ${shapeName(graph, stuck.at)}.`, at: stuck.at }
    }
    const length = formatSpan(run.ended)
    if (totals.done < totals.started) {
      const ends = [`${formatCount(totals.done)} of ${formatCount(totals.started)} done`]
      if (totals.failed > 0) ends.push(`${formatCount(totals.failed)} failed`)
      if (totals.dropped > 0) ends.push(`${formatCount(totals.dropped)} dropped`)
      return { kind: 'allDone', tone: 'warn', say: `${ends.join(', ')}, in ${length}` }
    }
    return { kind: 'allDone', tone: 'good', say: `${totals.done === 1 ? 'Done' : `All ${formatCount(totals.done)} done`} in ${length}` }
  }

  // A stream in which most of the work fails: said before anything about keeping up.
  const fails = mostFailsAt(run, reader)
  if (fails) {
    const say = 'Most of the work fails'
    const count = `${formatCount(totals.failed)} of ${formatCount(totals.started)} failed`
    if (fails.at === null) return { kind: 'mostFails', tone: 'bad', say, more: `${count}.` }
    return { kind: 'mostFails', tone: 'bad', say, more: `${count}, ${fails.all ? 'all' : 'most of them'} at ${shapeName(graph, fails.at)}.`, at: fails.at }
  }

  // A stream whose work takes longer than the run can show: said before "Falls behind",
  // and no shape is named, since nothing stood in line anywhere.
  const takes = tooShortFor(run)
  if (takes !== null) {
    return { kind: 'tooShort', tone: 'plain', say: 'Too short to tell', more: `work takes about ${formatSpan(takes)} here and the run lasts ${formatSpan(run.ended)}. Change "Runs for" under Load.` }
  }

  const behind = fallsBehindAt(run, reader)
  if (behind !== null) {
    const row = run.stations[behind]
    const still = was && fellBehindAt(was, behind) ? 'Still falls' : 'Falls'
    const say = `${still} behind at ${shapeName(graph, behind)}`
    if (!row) return { kind: 'fallsBehind', tone: 'warn', say, at: behind }
    // Two rates of one sentence, in the unit of the larger: the words module's (src/factory/words/rate.ts).
    const [arrive, leave] = formatRates(row.arrived, row.finished, run.ended)
    return { kind: 'fallsBehind', tone: 'warn', say, more: `${arrive} arrive there, ${leave} leave.`, at: behind }
  }

  const top = busiest(run)
  if (top && top.busy > THRESHOLDS.busy) {
    return { kind: 'littleToSpare', tone: 'good', say: 'Keeps up, with little to spare', more: `${shapeName(graph, top.at)} is busy ${formatShare(top.busy)} of the time.`, at: top.at }
  }
  return { kind: 'keepsUp', tone: 'good', say: 'Keeps up' }
}

/* ------------------------------------------------------------ what changed */

/** True when two numbers are further apart than a share of the larger (1% unless said). One that cannot be said differs from one that can. */
export function differs(a: number | null, b: number | null, by: number = THRESHOLDS.differs): boolean {
  if (a === null || b === null) return a !== b
  if (a === b) return false
  return Math.abs(a - b) > by * Math.max(Math.abs(a), Math.abs(b))
}

/** How many flawed pieces of work ended as done; 0 for a run kept before that was counted. */
function escapedOf(totals: RunTotals): number {
  return Number.isFinite(totals.escaped) ? totals.escaped : 0
}

/** A number of the card that is not the same in two runs, as the last row of 10.5's second table says it. */
interface Moved {
  /**
   * 1: one of the five numbers the card's rows lead with. 2: what the card shows beside them (the line and the
   * wait of the shape that waits most, the times a person was needed, the whole cost, the tokens, escaped).
   * 3: the load itself, how many started.
   */
  rank: 1 | 2 | 3
  /** How many times it grew or shrank, as a logarithm; `Infinity` from or to nothing. */
  by: number
  /** "{Measure} {n}, was {m}." */
  say: string
}

/** How far apart two numbers are, however large they are: twice and half are as far. */
function apart(a: number, b: number): number {
  return a > 0 && b > 0 ? Math.abs(Math.log(a / b)) : Infinity
}

/**
 * The numbers of the card that moved between two runs, in the card's order: every number the card shows of a
 * run that is over 1% from the other run's (`THRESHOLDS.differs`) AND reads differently in the words the card
 * writes it in. A lead time of 30 min 22 s beside one of 29 min 32 s is "30 min" twice: no pair to say, and
 * nothing a person can read off the card (the words module's "After your change" counts a measure the same
 * way). The first row of 10.5's second table and its last row both read this one list, so that one of them
 * always holds: nothing here and the same shape waiting most is "Nothing changes that can be measured.", and
 * anything here can be said.
 */
function movedOnCard(now: RunFacts, was: RunFacts, graph: FactoryGraph): Moved[] {
  const out: Moved[] = []
  const add = (rank: Moved['rank'], name: string, a: number | null, b: number | null, words: (value: number) => string): void => {
    if (a === null || b === null || !differs(a, b)) return
    const x = words(a)
    const y = words(b)
    if (x !== y) out.push({ rank, by: apart(a, b), say: `${name === '' ? '' : `${name} `}${x}, was ${y}.` })
  }
  const measure = (rank: Moved['rank'], id: MeasureId, a: number | null, b: number | null): void => add(rank, MEASURES[id].name, a, b, (value) => formatMeasure(id, value))
  const a = now.totals
  const b = was.totals

  measure(1, 'done', a.done, b.done)
  measure(1, 'leadTime', a.leadTime ? a.leadTime.typical : null, b.leadTime ? b.leadTime.typical : null)
  measure(1, 'leadTimeSlow', a.leadTime ? a.leadTime.slow : null, b.leadTime ? b.leadTime.slow : null)
  measure(1, 'peopleTime', a.peopleTime, b.peopleTime)
  measure(1, 'costPerDone', a.costPerDone, b.costPerDone)

  // The row "Waits most" when the same shape waits most in both runs (another shape has a row of its own in the table).
  const most = waitsMost(now)
  if (most !== null && most === waitsMost(was)) {
    const here = now.stations[most]
    const there = was.stations[most]
    const at = shapeName(graph, most)
    add(2, `${MEASURES.line.name} at ${at}`, here?.longestLine ?? 0, there?.longestLine ?? 0, formatCount)
    add(2, `${MEASURES.longestWait.name} at ${at}`, here?.longestWait ?? 0, there?.longestWait ?? 0, formatSpan)
  }
  // An average, as the card's row "People" says it: the words module's.
  add(2, `${MEASURES.touches.name} for each one done`, a.done > 0 ? a.touches / a.done : null, b.done > 0 ? b.touches / b.done : null, formatAverage)
  measure(2, 'cost', a.cost, b.cost)
  // "3.6M tokens, was 1.8M tokens.": the number names the measure itself, as in the words module's own sentence.
  add(2, '', a.tokens, b.tokens, (value) => formatMeasure('tokens', value))
  measure(2, 'escaped', escapedOf(a), escapedOf(b))

  // How many started, as the row "Done" writes it beside what was done: "Done 40 of 80, was 40 of 40."
  if (differs(a.started, b.started)) {
    out.push({ rank: 3, by: apart(a.started, b.started), say: `${MEASURES.done.name} ${formatCount(a.done)} of ${formatCount(a.started)}, was ${formatCount(b.done)} of ${formatCount(b.started)}.` })
  }
  return out
}

/** The shapes a what-if changes, a connector counted by the shape it leads to. */
function changedShapes(whatIf: WhatIf, graph: FactoryGraph): StationId[] {
  const changed = changedBy(whatIf, graph)
  const out = new Set<StationId>(changed.stations)
  for (const id of changed.links) {
    const link = graph.links.get(id)
    if (link) out.add(link.to)
  }
  return [...out].filter((id) => graph.stations.has(id))
}

/** Why a what-if changes nothing: the first of the two reasons of 10.5 that holds. */
function whyNothing(now: FactoryRun, graph: FactoryGraph, whatIf: WhatIf): string | null {
  const changed = new Set(changedShapes(whatIf, graph))
  if (changed.size === 0) return null
  for (const link of graph.links.values()) {
    if (link.role !== 'flow' || !changed.has(link.to)) continue
    const door = graph.stations.get(link.from)
    const row = now.stations[link.from]
    if (door && door.role === 'wait' && row && row.arrived > 0 && row.longestLine <= 1) return `Only one request at a time reaches ${shapeName(graph, link.from)}.`
  }
  const lead = now.totals.leadTime
  if (!lead) return null
  // A part of a whole: the typical time there of the pieces of work whose typical lead time the card shows.
  const spent = Math.min(typicalTimeAt(now, changed) ?? 0, lead.typical)
  // Typically no time at all there ("0 s of its 0 s", "0 s of its 2 h") is no reason to read.
  if (!(spent >= NO_TIME)) return null
  const where = changed.size === 1 ? 'the shape this what-if changes' : 'the shapes this what-if changes'
  return `A piece of work spends ${formatSpan(spent)} of its ${formatSpan(lead.typical)} at ${where}.`
}

/**
 * The typical time a piece of work that was done spent at some shapes, as the lead time is typical: the median
 * over the same pieces of work, each one's time being the stretches any part of it (a copy, a call made for it)
 * was at one of the shapes, every moment counted once and none outside its own lead time. So it is never more
 * than the typical lead time. Null when nothing was done. Read off the record's spans: neither the totals nor
 * the list of pieces of work have the time a piece of work spent at one shape.
 *
 * A unit in use is time at the shape that lends it (a computer an agent works on: the span that carries `via`).
 * It is all the time work ever has at such a shape, which no hand-off leads to, and without it a what-if that
 * changes how many computers there are would never be given its reason. The moment is the agent's too, and is
 * counted once where the what-if changes both.
 */
function typicalTimeAt(run: FactoryRun, at: ReadonlySet<StationId>): Seconds | null {
  const { indexOf } = endsOf(run)
  const items = run.items
  const born = new Float64Array(items.length)
  const ended = new Float64Array(items.length).fill(-1)
  let done = 0
  items.forEach((item, k) => {
    if (item.parent !== null) return
    const final = finalOf(run, item, indexOf)
    if (final.fate !== 'done' || final.ended === null) return
    born[k] = item.born
    ended[k] = final.ended
    done++
  })
  if (done === 0) return null
  const stretches = new Map<number, Array<[Seconds, Seconds]>>()
  for (const span of run.spans) {
    if (span.kind === 'move' || !at.has(span.at)) continue
    const root = indexOf(span.case)
    if (root < 0 || ended[root] < 0) continue
    const start = Math.max(span.start, born[root])
    const end = Math.min(span.end, ended[root])
    if (!(end > start)) continue
    const list = stretches.get(root)
    if (list) list.push([start, end])
    else stretches.set(root, [[start, end]])
  }
  // A piece of work that never came there spent no time there: it counts, as it counts in the lead time.
  const spent = new Array<number>(done).fill(0)
  let n = 0
  for (const list of stretches.values()) {
    list.sort((a, b) => a[0] - b[0])
    let until = -Infinity
    for (const [start, end] of list) {
      if (end <= until) continue
      spent[n] += end - Math.max(start, until)
      until = end
    }
    n++
  }
  spent.sort((a, b) => a - b)
  const middle = spent.length >> 1
  return spent.length % 2 === 1 ? spent[middle] : (spent[middle - 1] + spent[middle]) / 2
}

/** "9 flawed pieces of work", "1 flawed piece of work". */
function flawed(n: number): string {
  return `${formatCount(n)} flawed ${pieces(n)}`
}

/**
 * "Nothing more gets done: 108, was 108.": the first half of the fourth row of 10.5's second table, by itself
 * (ai-factory-toc.md, T9.5), so that the Bottleneck view says of a thing to try that only moves the line what
 * this card says of a load, and never writes it again. A little more is not nothing more: "Hardly more gets
 * done: 161, was 159."
 */
export function nothingMoreWords(done: number, was: number): string {
  return `${done > was ? 'Hardly' : 'Nothing'} more gets done: ${formatCount(done)}, was ${formatCount(was)}.`
}

/**
 * The second sentence of the verdict when a what-if is on the stage: what the change did, by the first row of
 * 10.5's second table that holds. With a what-if one row always holds, the first or the last, so a sentence
 * always follows the verdict. Null when there is nothing to say: nothing arrived (the verdict has said so), or
 * two runs with no what-if between them come to the same. What an edit of the same what-if did is 5.4's to
 * say ("After your change: …"), not this sentence's.
 *
 * The first row and the last read one list (`movedOnCard`): "Nothing changes that can be measured." when no
 * number of the card is over 1% from what it was and reads differently, and the same shape waits most; else,
 * when no row between holds, the number of that list that changed most. The five numbers the card's rows lead
 * with (done, the two lead times, people's time, cost for each one done) are said before what the card shows
 * beside them, so that one flawed piece of work more, or a whole cost that follows what was done, never stands
 * in for the lead time; how many started is said last, since that is what a what-if sends and not what comes
 * of it.
 */
export function whatChanged(now: FactoryRun, was: RunFacts, graph: FactoryGraph, context: { scenario: Scenario; whatIf: WhatIf | null }): string | null {
  const { scenario, whatIf } = context
  const totals = now.totals
  // Nothing arrived: the verdict has said all there is ("Now nothing waits." would only say it again).
  if (totals.started === 0) return null

  const most = waitsMost(now)
  const mostWas = waitsMost(was)
  const moved = movedOnCard(now, was, graph)

  // No measure of the card differs by more than 1%, as far as the card can say it.
  if (most === mostWas && moved.length === 0) {
    if (!whatIf) return null
    const why = whyNothing(now, graph, whatIf)
    return why ? `Nothing changes that can be measured. ${why}` : 'Nothing changes that can be measured.'
  }

  // A shape worked by a person is skipped. Said only when nobody works at all any more and no person is reached,
  // so that it is true beside the row "People": a person who takes no time still sees the work.
  const escaped = escapedOf(totals)
  const escapedWas = escapedOf(was.totals)
  if (whatIf && totals.peopleTime === 0 && totals.touches === 0 && whatIf.changes.some((change) => isSkipped(change.set) && stationsOf(graph, change.target).some((station) => station.by === 'person'))) {
    return escaped > 0 || escapedWas > 0 ? `No person sees the work any more: ${flawed(escaped)} escaped, was ${formatCount(escapedWas)}.` : 'No person sees the work any more.'
  }

  // Escaped differs by more than one.
  if (Math.abs(escaped - escapedWas) > 1) return `${flawed(escaped)} escaped, was ${formatCount(escapedWas)}.`

  if (whatIf && (loadFactor(whatIf, scenario, graph) ?? 0) > 1) {
    // "Done grew by less than a tenth of the growth in load", each as a share of what it was: twice the work
    // must get under a tenth more done. However far the load is pushed past that, a tenth more done is more
    // done: the sentence never stands against its own two numbers ("Nothing more gets done: 416, was 72").
    const load = growth(totals.started, was.totals.started)
    if (load > 0 && growth(totals.done, was.totals.done) < LOAD_GAIN * Math.min(load, 1)) {
      // A little more is not nothing more: "Hardly more gets done: 161, was 159."
      const head = nothingMoreWords(totals.done, was.totals.done)
      if (most === null) return head
      return `${head} What is extra waits at ${shapeName(graph, most)}: ${formatCount(now.stations[most]?.longestLine ?? 0)} in line, was ${formatCount(was.stations[most]?.longestLine ?? 0)}.`
    }
  }

  const lead = totals.leadTime
  const leadWas = was.totals.leadTime
  const each = totals.costPerDone
  const eachWas = was.totals.costPerDone
  // The lead time is the same when the typical times AND the slow ones are within 5% of each other:
  // "Same lead time" never stands over a row that reads "4.7 h slow, was 7.1 h slow".
  const sameLead = lead && leadWas && !differs(lead.typical, leadWas.typical, SAME_LEAD) && !differs(lead.slow, leadWas.slow, SAME_LEAD)
  if (sameLead && each !== null && eachWas !== null && eachWas > 0 && differs(each, eachWas, SAME_LEAD)) {
    const ratio = each / eachWas
    const cost = Math.abs(ratio - 0.5) <= 0.05 ? 'half the cost' : Math.abs(ratio - 2) <= 0.2 ? 'twice the cost' : `${Math.round(ratio * 100)}% of the cost`
    const head = `Same lead time, ${cost}.`
    if (most === null || most === mostWas) return head
    return `${head} The work now waits in ${shapeName(graph, most)}: ${formatCount(now.stations[most]?.longestLine ?? 0)} in line.`
  }

  if (most !== mostWas) return most === null ? 'Now nothing waits.' : `Now ${shapeName(graph, most)} waits most.`

  // Otherwise the measure of the card that changed most: of the numbers the rows lead with when one of them
  // moved, else of what stands beside them; of two that changed alike, the one the card shows first. The same
  // shape waits most here, so the list holds something: the first row would have held otherwise.
  let best: Moved | null = null
  for (const one of moved) if (best === null || one.rank < best.rank || (one.rank === best.rank && one.by > best.by)) best = one
  return best ? best.say : null
}

/**
 * What pushing the load to `factor` times came to. Pushing the load is left for later (15.4) and stays, as it
 * works; the sentence no longer names a key for the next push (Shift+7 makes a scenario now).
 */
export function pushSentence(now: FactoryRun, graph: FactoryGraph, factor: number, reader: RunReader): string {
  const said = verdict(now, graph, reader)
  if (said.kind === 'fallsBehind') return `${verdictText(said)} It is the first shape to fill up.`
  if (said.kind !== 'keepsUp' && said.kind !== 'littleToSpare') return verdictText(said)
  const top = busiest(now)
  const head = `${timesWords(factor)} the work is absorbed`
  return top ? `${head}: the busiest shape is ${shapeName(graph, top.at)}, busy ${formatShare(top.busy)} of the time.` : `${head}.`
}

/* ----------------------------------------------------------- things to try */

function nodeRef(station: Station): NodeRef {
  return station.diagram === null ? { node: station.nodeId } : { node: station.nodeId, diagram: station.diagram }
}

function edgeRef(link: Link): EdgeRef {
  return link.diagram === null ? { edge: link.edgeId } : { edge: link.edgeId, diagram: link.diagram }
}

/** What a thing to try is judged with: the scenario in hand and the what-if on the stage, whose numbers are in force. */
type TryContext = { scenario: Scenario; whatIf: WhatIf | null }

/**
 * The three rows of 10.5's third table, each by itself (ai-factory-toc.md, T5.2 and T9.5): the rules of
 * `thingsToTry`, which the Bottleneck view's playbook offers as three of its own and never writes again. `at` is
 * the shape to change and `line` the shape its line is seen at (the same one, but for a line that stands in a
 * waiting place); each answers what it makes, or null where it does not fit. Whose line it is, and where what
 * gets done is set, is `thingsToTry`'s to say above the first button, not a rule's.
 *
 * One more at once: the shape has a limit and is busy over 85% (`THRESHOLDS.busy`: "over", never "at or over").
 * One more, on top of the number in force.
 *
 * `bottleneck` (optional): what `constraintOf` named. At the bottleneck itself the rule
 * also fits whenever its kind is "too few at once", whatever the totals' share: the rule that names the
 * bottleneck counts busy from the moment work first reached the shape, so in a short run a shape
 * that never stood still once work came is too few at once and still under 85% of the whole run. Everywhere
 * else, and asked without it, the totals' 85% is the rule.
 */
export function tryOneMore(at: StationId, _line: StationId, run: FactoryRun, graph: FactoryGraph, context: TryContext, bottleneck?: Pick<Constraint, 'at' | 'kind'> | null): Offered | null {
  const station = graph.stations.get(at)
  const row = run.stations[at]
  if (!station || !row || row.busy === null) return null
  const tooFew = bottleneck !== undefined && bottleneck !== null && bottleneck.at === at && bottleneck.kind === 'tooFew'
  if (!tooFew && !(row.busy > THRESHOLDS.busy)) return null
  const target = nodeRef(station)
  const now = inForce(graph, context.scenario, context.whatIf, target, 'workers')?.value
  const workers = typeof now === 'number' ? now : station.workers
  return workers > 0 ? { id: 'oneMore', label: 'Try: one more at once', changes: [{ target, set: { workers: workers + 1 } }] } : null
}

/** Works all hours: the shape is worked by a person, not at all hours, and over half of the waiting where its line is seen fell outside its hours. */
export function tryAllHours(at: StationId, line: StationId, run: FactoryRun, graph: FactoryGraph, context: TryContext): Offered | null {
  const station = graph.stations.get(at)
  const seen = run.stations[line]
  if (!station || !seen) return null
  const target = nodeRef(station)
  const by = inForce(graph, context.scenario, context.whatIf, target, 'by')?.value ?? station.by
  const hours = inForce(graph, context.scenario, context.whatIf, target, 'hours')?.value ?? station.hours
  if (!(by === 'person' && hours !== 'always' && seen.waited > 0 && seen.waitedClosed > seen.waited / 2)) return null
  return { id: 'allHours', label: 'Try: works all hours', changes: [{ target, set: { hours: 'always' } }] }
}

/**
 * Let go while it waits: the shape makes a call that ends at a waiting place or at a shape worked by a person,
 * and the call keeps its place. The first such call, and what it asks above the button.
 */
export function tryLetGo(at: StationId, _line: StationId, _run: FactoryRun, graph: FactoryGraph, context: TryContext): Offered | null {
  const station = graph.stations.get(at)
  if (!station) return null
  for (const id of station.calls) {
    const link = graph.links.get(id)
    const asked = link ? graph.stations.get(link.to) : undefined
    if (!link || !asked || !(asked.role === 'wait' || asked.by === 'person')) continue
    const call = edgeRef(link)
    const now = inForce(graph, context.scenario, context.whatIf, call, 'parks')?.value
    if (typeof now === 'boolean' ? now : link.parks) continue
    return { id: 'letGo', label: TRY_FREE_ITS_PLACE, above: `It ${callAsksWords(false)} ${shapeName(graph, asked.id)}.`, changes: [{ target: call, set: { parks: true } }] }
  }
  return null
}

/** The verdicts of a run in which a bottleneck limits what gets done (ai-factory-toc.md, T4.1, row 5): it falls behind, its time was up, or nothing finished. */
const LIMITED: ReadonlySet<string> = new Set<Said['kind']>(['fallsBehind', 'timeUp', 'nothingFinished'])

/**
 * The bottleneck the things to try go to, where one limits what gets done (ai-factory-toc.md, T4.4):
 * the verdict is made, and the one rule that names the bottleneck is asked (`constraintOf` of
 * src/factory/waits). Null in every other run: one that keeps up, one in which most of the work fails, one that
 * stalled, and one of which no bottleneck is named. `line` is where the bottleneck's own line is seen: the
 * waiting place it serves, when the rule says its line is seen there; else the shape itself.
 */
function bottleneckToTry(run: FactoryRun, graph: FactoryGraph, reader: RunReader): { constraint: Constraint; at: StationId; line: StationId } | null {
  const said = verdict(run, graph, reader)
  if (!LIMITED.has(said.kind)) return null
  const constraint = constraintOf(run, graph, reader, said)
  const at = constraint.at
  if (constraint.none !== null || constraint.limits !== 'done' || at === null || !graph.stations.has(at) || !run.stations[at]) return null
  const seen = constraint.seenAt
  const line = seen !== null && seen !== at && graph.stations.get(seen)?.role === 'wait' && lineIsFor(run, graph, seen) === at ? seen : at
  return { constraint, at, line }
}

/**
 * At most two things to try, each of which makes a what-if (10.3, 10.5's third table).
 *
 * **Where a bottleneck limits what gets done** (ai-factory-toc.md, T4.4): asked with the
 * record's reader, of a run that falls behind, the three rules are offered for the bottleneck, in the playbook's
 * order (works all hours, let go while it waits, one more at once), and the first two that fit are shown. When
 * the bottleneck is another shape than the one the row "Waits most" names, the first says so above its button:
 * "What gets done is set at Reviewers." (`sayFurtherOn`, the one writer of that sentence).
 *
 * **In every other case, exactly as built**: asked without a reader, of a run that keeps up, of one in which
 * most of the work fails. From the shape to change (10.3), by the rows of the table in their order (one more at
 * once, works all hours, let go while it waits). When the shape to change is not the one the line is seen at (an
 * inbox, and the reviewer who serves it), the first of them says so above its button: "Reviewer takes what
 * waits in Inbox."
 */
export function thingsToTry(run: FactoryRun, graph: FactoryGraph, context: TryContext, reader?: RunReader | null): Offered[] {
  const tries: Offered[] = []
  const further = reader ? bottleneckToTry(run, graph, reader) : null
  if (further) {
    const { constraint, at, line } = further
    for (const one of [tryAllHours(at, line, run, graph, context), tryLetGo(at, line, run, graph, context), tryOneMore(at, line, run, graph, context, constraint)]) {
      if (one) tries.push(one)
    }
    const first = tries[0]
    if (first) {
      // The shape the row "Waits most" names is whoever its line is for; with nothing waiting it names none.
      const most = waitsMost(run)
      const named = most === null ? null : lineIsFor(run, graph, most)
      const whose = at !== named ? sayFurtherOn(constraint, graph) : at !== line ? `${shapeName(graph, at)} takes what waits in ${shapeName(graph, line)}.` : ''
      // Letting go has a line of its own, which names no shape ("It keeps its place …"): it follows the one that does.
      if (whose !== '') first.above = first.above ? `${whose} ${first.above}` : whose
    }
    return tries.slice(0, 2)
  }

  const change = toChange(run, graph, reader ?? null)
  if (!change) return []
  const { at, line } = change
  if (!graph.stations.has(at) || !run.stations[at]) return []
  /** One more at once and all hours change the shape to change: where that is not where the line is seen, the first says whose line it is. */
  for (const rule of [tryOneMore, tryAllHours]) {
    const one = rule(at, line, run, graph, context)
    if (!one) continue
    if (at !== line && tries.length === 0) one.above = `${shapeName(graph, at)} takes what waits in ${shapeName(graph, line)}.`
    tries.push(one)
  }
  if (tries.length < 2) {
    const letGo = tryLetGo(at, line, run, graph, context)
    if (letGo) tries.push(letGo)
  }
  return tries.slice(0, 2)
}

/**
 * Whether the card offers "Keep this load and try fixes": the what-if on the stage sends more work, and the run
 * falls behind under it. It makes no what-if, so it is no `Try` (Shift+Z runs the first of those): the card
 * offers it beside them (kept from the first wave). With `reader` the pieces of work are
 * read from `reader.cases()`. A run that is too short to tell does not fall behind:
 * there is nothing yet to fix under that load.
 */
export function keepLoadOffered(run: FactoryRun, graph: FactoryGraph, context: { scenario: Scenario; whatIf: WhatIf | null }, reader?: RunReader | null): boolean {
  const { scenario, whatIf } = context
  return whatIf !== null && (loadFactor(whatIf, scenario, graph) ?? 0) > 1 && tooShortFor(run) === null && fallsBehindAt(run, reader ?? null) !== null
}

/* ------------------------------------------------------------------- notes */

/**
 * The size the run stopped at, when it outgrew a limit: the engine's mark says which. A circle that takes no
 * time is no size: the note says it in the mark's own words ("a piece of work goes round in a circle without
 * taking any time"), since "a limit" would not tell a person what to look for in the drawing.
 */
function limitWords(run: FactoryRun): string {
  const mark = [...run.marks].reverse().find((one) => one.kind === 'problem' && one.say.startsWith('This run is too big'))?.say ?? ''
  const day = `on day ${formatCount(Math.floor(run.ended / DAY) + 1)}`
  const circle = /: ([^.:]+ in a circle without taking any time)\./.exec(mark)?.[1]
  if (circle) return `Stopped ${day}: ${circle}.`
  const slow = /: (it takes more than [^.:]+ to work out here)\./.exec(mark)?.[1]
  if (slow) return `Stopped ${day}: ${slow}.`
  const size = /more than ([\d,]+)/.exec(mark)?.[1]
  // Where work piles up is said with the count, in the mark's own words ("most of them waiting at Review (118,204)").
  const piled = /under way at once, (.+ of them waiting at .+ \([\d,]+\))\. It stopped here\./.exec(mark)?.[1]
  if (mark.includes('under way at once') && size) return `Stopped at its limit of ${size} pieces of work and calls under way at once, ${day}${piled ? `: ${piled}` : ''}.`
  if (mark.includes('stretches of time')) return `Stopped at its limit of ${size ?? formatCount(run.spans.length)} spans, ${day}.`
  if (mark.includes('pieces of work and calls')) return `Stopped at its limit of ${size ?? formatCount(run.items.length)} pieces of work and calls, ${day}.`
  if (mark.includes('moments') && size) return `Stopped at its limit of ${size} moments, ${day}.`
  if (mark.includes('days at most')) return `Stopped at its limit of ${formatSpan(run.ended)}.`
  // Where work was held is said with the count, in the mark's own words ("most of them at Batch (61,204)").
  const held = /pieces of work held [^,.]+, (.+ of them at .+ \([\d,]+\))\. It stopped here\./.exec(mark)?.[1]
  if (mark.includes('pieces of work held') && size) return `Stopped at its limit of ${size} pieces of work held, ${day}${held ? `: ${held}` : ''}.`
  return `Stopped at a limit, ${day}.`
}

/**
 * The notes under the card's rows (10.3, part 10): the first two of the five that apply, in the table's order.
 * The one about a limit is the last of the five, and a run that stopped at one nearly always has two notes
 * before it: so it always has the second place when it applies, or it would never be said. The one about light
 * detail is said when the record says so (`run.detail`).
 *
 * Comparing two runs adds no note (chance belongs to the piece of work, 4.4): `_comparing` is part of the call
 * and is not read. With a reader the pieces of work are read from `reader.cases()`.
 */
export function notes(run: FactoryRun, graph: FactoryGraph, _comparing: boolean, reader?: RunReader | null): string[] {
  const { totals } = run
  if (!takesPart(graph)) return []
  const out: string[] = []
  const behind = fallsBehindAt(run, reader ?? null) !== null
  if (run.scenario.load === 'stream' && totals.open > 0) {
    const oldest = oldestOpen(piecesOf(run, reader ?? null))
    const age = oldest ? formatSpan(run.ended - oldest.born) : null
    out.push(age === null ? `${formatCount(totals.open)} still open at the end.` : totals.open === 1 ? `1 still open at the end, for ${age}.` : `${formatCount(totals.open)} still open at the end, the oldest for ${age}.`)
  }
  if (behind && totals.done > 0) out.push(`Lead time counts only the ${formatCount(totals.done)} that finished.`)
  if (totals.started > 1 && totals.started < FEW) out.push(FEW_NOTE)
  if (run.detail === 'light') out.push('Worked out without each call, so models and tools never run short here.')
  // A run that stopped at a limit is not the run that was asked for; of a drawing too large to run nothing was run.
  if (run.stopped === 'tooBig') return insideLeftOut(graph) ? [TOO_LARGE_TO_RUN] : [...out.slice(0, 1), limitWords(run)]
  return out.slice(0, 2)
}

/* ------------------------------------------------------------------ failed */

/** Where pieces of work ended failed, most first; equal counts in the order they entered. */
function failedPlaces(all: readonly Piece[]): Array<{ at: StationId; count: number }> {
  const counts = new Map<StationId, number>()
  for (const one of all) {
    if (one.fate !== 'failed' || !one.at) continue
    counts.set(one.at, (counts.get(one.at) ?? 0) + 1)
  }
  return [...counts].map(([at, n]) => ({ at, count: n })).sort((a, b) => b.count - a.count)
}
