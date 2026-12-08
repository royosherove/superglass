import { runSentence } from '../../factory/build'
import type { FactoryGraph, RunFrame, RunReader, Station, StationNow } from '../../factory/engine/types'
import { shapeWords } from '../../factory/observe/say'
import { endsAs, insideWords, nextHere, NO_TIME_HERE, visitHere } from '../../factory/words/watch'
import type { RunStop } from '../../store/runDebug'
import { cardForAll, cardForWork } from '../factory/observe/card'
import { nowWords } from '../factory/observe/panel/facts'
import { costUnknown, notKnownOf } from '../factory/traces/told'

/*
 * The watch: what a run has at the shape it stands at, at a breakpoint's stop (what a debugger's watch
 * window would show of the shape a run stands at). ONE list, made by ONE
 * function from what it is handed, so that the hover at the stop's mark, the rows on the stopped shape's card and
 * the window say the same words. Each row is said by the sayer the app has for it (Observe's line "Now" and its
 * two cards, Build's sentence of a diagram inside); only what nobody said before is worded for the watch
 * (src/factory/words/watch.ts). A row with nothing to say is not there. THE FUTURE IS NEVER SAID: the record
 * knows how this visit will end, and no row reads a span that ends after the stop.
 */

/** Everything the list is made from: the stop, and the run as its makers read it. */
export interface WatchFacts {
  stop: RunStop
  reader: RunReader
  graph: FactoryGraph
  /** The picture of the stop's diagram at the stop; null where none can be read. */
  frame: RunFrame | null
  /** What the diagram inside the stopped shape is called, where the shape has one. */
  inside?: string
}

export type RowId = 'now' | 'visit' | 'spent' | 'next' | 'then' | 'run'

export interface WatchRow {
  id: RowId
  words: string
  /** The row says what is usual (a first visit): a form that is short of room leaves it out. */
  usual?: true
}

export interface WatchList {
  /** The stopped shape, as the sentence of the stop names it, and the piece of work as the list of all work calls it ('' where the run lists none). */
  head: { shape: string; work: string }
  rows: WatchRow[]
}

/** Which visit of the stop's piece of work to the stopped shape this is: the largest lap of its spans there that have begun; 0 where it has none. */
function lapHere(facts: WatchFacts): number {
  const { stop, reader } = facts
  const here = reader.caseOf(stop.case).spans.filter((span) => span.at === stop.station && span.start <= stop.time)
  return Math.max(0, ...here.map((span) => span.lap ?? 0))
}

/** What happens next at the stopped shape, as the drawing has it: the first of three forms that applies. No doer, time or outcome of a shape with a diagram inside is read: the engine uses none. */
function nextWords(station: Station, graph: FactoryGraph, inside: string | undefined): string {
  if (station.inner !== undefined) return insideWords(runSentence(station, graph, inside) ?? '')
  return station.takes > 0 ? nextHere(station) : NO_TIME_HERE
}

/** The run so far, in the words of Observe's card of all work at the stop: its line of counts, then its money. */
function runSoFar(stop: RunStop, counts: RunFrame['counts']): string {
  const all = cardForAll({ run: stop.run, time: stop.time, counts, line: null, look: null, compared: null, notKnown: costUnknown(stop.run) ? notKnownOf(stop.run) : undefined })
  return `${all.counts}. ${all.money}.`
}

/**
 * The picture a stop of a telling in steps is read from: the run at the stop's own moment. The stage's picture
 * there is of the whole step, which ends after the stop: it would say how and when the visit that has just
 * begun ends.
 */
export function frameAtStop(reader: RunReader, stop: RunStop): RunFrame {
  return reader.frameAt({ at: 'time', time: stop.time, glide: 0 }, { scope: stop.scope })
}

/** True where a picture of the stopped shape is of a later moment than the stop: something has ended there that had not at the stop. */
function saysTheFuture(now: StationNow, stop: RunStop): boolean {
  return now.last !== undefined && now.last !== null && now.last.time > stop.time
}

/** The list of a stop: the shape now, the piece of work that stopped here, what happens next here, the run so far. */
export function watchRows(facts: WatchFacts): WatchList {
  const { stop, reader, graph, frame } = facts
  const rows: WatchRow[] = []
  const now = frame?.stations.get(stop.shape)
  if (now && !saysTheFuture(now, stop)) rows.push({ id: 'now', words: nowWords(now, stop.run, stop.time) })
  const lap = lapHere(facts)
  if (lap === 1) rows.push({ id: 'visit', words: visitHere(lap), usual: true })
  else if (lap > 1) rows.push({ id: 'visit', words: visitHere(lap) })
  const cases = reader.cases()
  const work = cases.find((one) => one.case === stop.case)
  if (work) {
    // Observe's card of the piece, asked at the stop's moment: its line of sums, to the letter. No strip is shown and no place is said, so it is handed no stretches and no trace.
    const card = cardForWork({ work, segments: [], trace: null, spans: reader.caseOf(stop.case).spans, graph, run: stop.run, time: stop.time, count: cases.length, notKnown: notKnownOf(stop.run) })
    rows.push({ id: 'spent', words: card.sums })
  }
  const station = graph.stations.get(stop.station)
  // Where the work ends here nothing happens next.
  if (station && stop.does !== 'ends') {
    const next = nextWords(station, graph, facts.inside)
    if (next !== '') rows.push({ id: 'next', words: next })
    for (const way of endsAs(station, graph, (id) => shapeWords(stop.run, graph, id))) rows.push({ id: 'then', words: way })
  }
  // A telling in steps follows one piece of work: it has no run of many to count.
  if (frame && stop.beat === null && stop.run.part === 'load') rows.push({ id: 'run', words: runSoFar(stop, frame.counts) })
  return { head: { shape: shapeWords(stop.run, graph, stop.station), work: work?.name ?? '' }, rows }
}

/** The forms of the short list, the fullest first: every line; without the run so far; the shape now alone. */
export const SHORT_FORMS = ['whole', 'noRun', 'nowOnly'] as const
export type ShortForm = (typeof SHORT_FORMS)[number]

/**
 * The short form of a list, for the hover and for the head of the stopped shape's card: it picks, it words
 * nothing. At the desk four lines: the shape now; the visit with what the piece has spent; what happens next with
 * the first way on; the run so far. Before a room (`room`) three, each short enough to be read from the back:
 * the shape now; what the piece has spent (its visit before it only when that is news); what happens next.
 * `form`: a hover that finds no free place asks for a shorter one.
 */
export function shortRows(rows: readonly WatchRow[], { room, form = 'whole' }: { room: boolean; form?: ShortForm }): string[] {
  const first = (id: RowId, news = false): string => rows.find((row) => row.id === id && !(news && row.usual))?.words ?? ''
  const line = (...parts: string[]): string => parts.filter((part) => part !== '').join(' ')
  const lines = [first('now')]
  if (form !== 'nowOnly') {
    lines.push(line(first('visit', room), first('spent')), line(first('next'), room ? '' : first('then')))
    if (form === 'whole' && !room) lines.push(first('run'))
  }
  return lines.filter((words) => words !== '')
}
