import { isBadOutcome } from '../../model/factory'
import type { FactoryRun, RunItem, RunMark, RunSpan, Seconds, StationId } from '../../model/types'
import { itemIndexer, recordEnd } from '../engine/measures'
import { saysNo } from '../engine/problems'
import type { FactoryGraph } from '../engine/types'
import { outcomeWords } from '../words'
import { rowIdOf } from './trace'

/**
 * What went wrong in a run (docs/design/ai-factory-observe.md, 6.4 "Problems"): for "Next problem" and
 * "Previous problem" and for the red marks on the ruler. Pure: no React, no stores, no DOM.
 *
 * A problem is: a visit or a call that ended badly or with a warning tone (a wait that ended early is a visit
 * that ended so); a mark of the run that is a crash, a level of a budget reached, or a problem. A visit is what
 * the engine counts as one: the spans one item left at one shape on one lap, and it ended as its last span
 * that says how did.
 *
 * One thing that went wrong is one problem, at the row that shows it best:
 * - What goes wrong in the diagram inside a shape is the problem of the visit inside. The stay at the shape
 *   ended the same way because of it, and is left out; a stay that ended badly with no such visit inside it
 *   (or that the engine marked with a sentence of its own) is a problem itself.
 * - A piece of work that was gathered into a batch ended as the batch did (6.4, "The pieces of work"), so what
 *   went wrong for the batch from the moment it joined went wrong for it: its list goes on with those
 *   problems, each with the `case` and the `row` of the piece of work that carried the batch, whose trace
 *   shows the row.
 */

export interface Problem {
  /**
   * Where its row begins (a pick sends the playhead there), or the mark's own time. In the list of a piece of
   * work that joined a batch, a problem of the batch is never before the moment it joined.
   */
  time: Seconds
  /** The piece of work it happened to, whose trace has the row; -1 for a mark that names none. */
  case: number
  /** The id of the row that shows it (`rowIdOf` of trace.ts), in the trace of `case`; null for a mark that has no row. */
  row: string | null
  station: StationId | null
  tone: 'bad' | 'warn'
  /** The mark's sentence, or the outcome in words. */
  say: string
}

interface Found extends Problem {
  /** Its place among problems of the same moment: the order of the record, the marks after the visits. */
  order: number
  /** For a visit: how it ended as the record has it, and from when to when it lasted. */
  outcome?: string
  from?: Seconds
  to?: Seconds
  /** A stay at a shape with a diagram inside. */
  stay?: boolean
  /** Its sentence is the engine's own, from a mark about it. */
  marked?: boolean
}

/** What a piece of work became part of, and from where in the record that one's spans are its own too. */
interface Joined {
  case: number
  /** The moment it joined. */
  since: Seconds
  /** The place in the record of the last span the item that joined left: what the other left before that was before the joining. */
  after: number
}

/** What the problems of one piece of work are read from. */
interface Scope {
  /** From its entering to the end of the item it became part of, or of the record while that is still open. */
  born: Seconds
  ended: Seconds
  joined: Joined[]
}

const EPSILON = 1e-9

/** A change of the scenario is no problem; a crash and a level of a budget are warnings; the rest is what the engine calls a problem. */
function toneOfMark(mark: RunMark): 'bad' | 'warn' | null {
  if (mark.kind === 'crash' || mark.kind === 'budget') return 'warn'
  return mark.kind === 'problem' ? 'bad' : null
}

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

/** The last span an item left before or as it ended, a unit in use left out: its place in the record, -1 when it left none. */
function lastSpanOf(spans: readonly RunSpan[], item: RunItem, ended: Seconds): number {
  for (let i = firstFrom(spans, ended + EPSILON) - 1; i >= 0; i--) {
    if (spans[i].item === item.id && spans[i].via === undefined) return i
  }
  return -1
}

/**
 * The life of one piece of work, and what it became part of on the way: `into` is followed from the item that
 * entered, as the engine does to say how a piece of work ended. Null for an id that is no piece of work.
 */
function scopeOf(run: FactoryRun, caseId: number, indexOf: (id: number) => number): Scope | null {
  const place = indexOf(caseId)
  const root = place >= 0 ? run.items[place] : undefined
  if (!root || root.case !== caseId) return null
  const frontier = recordEnd(run)
  const joined: Joined[] = []
  let at = root
  for (let hops = 0; hops < 100_000 && at.fate === 'merged' && at.into !== null; hops++) {
    const next = run.items[indexOf(at.into)]
    if (!next || next === at) break
    // Parts of one piece of work that join again are that piece of work's own all along.
    if (next.case !== caseId && !joined.some((one) => one.case === next.case)) {
      const since = at.ended ?? frontier
      joined.push({ case: next.case, since, after: lastSpanOf(run.spans, at, since) })
    }
    at = next
  }
  return { born: root.born, ended: at.ended ?? frontier, joined }
}

/**
 * The problems of one piece of work, or of all work when `caseId` is absent, in order of time. With a piece of
 * work: its own; those of what it became part of, from the moment it did; and the marks that name no piece of
 * work and fell while it was in the factory.
 */
export function problemsOf(run: FactoryRun, graph: FactoryGraph, caseId?: number): Problem[] {
  const items = run.items
  const spans = run.spans
  const indexOf = itemIndexer(run)
  let found: Found[] = []
  const one = caseId === undefined ? null : scopeOf(run, caseId, indexOf)
  if (caseId !== undefined && one === null) return []

  // The marks that are problems, and, for those that name an item, where to look for the visit they fell in.
  const marks: Array<{ mark: RunMark; tone: 'bad' | 'warn'; case: number; station: StationId | null; row: string | null; merged: boolean }> = []
  const marksOf = new Map<number, number[]>()
  for (const mark of run.marks) {
    const tone = toneOfMark(mark)
    if (tone === null) continue
    const place = mark.item === undefined ? -1 : indexOf(mark.item)
    const ofCase = place >= 0 ? items[place].case : -1
    if (one !== null) {
      if (ofCase === -1) {
        // A mark that names no piece of work: only while this one was in the factory.
        if (mark.time < one.born || mark.time > one.ended) continue
      } else if (ofCase !== caseId) {
        const part = one.joined.find((other) => other.case === ofCase)
        if (!part || mark.time < part.since) continue
      }
    }
    const station = mark.at !== undefined && !graph.links.has(mark.at) ? mark.at : null
    if (place >= 0) {
      const list = marksOf.get(place)
      if (list) list.push(marks.length)
      else marksOf.set(place, [marks.length])
    }
    marks.push({ mark, tone, case: ofCase, station, row: null, merged: false })
  }

  // The visit each item is in the middle of: its shape and lap, its first span and first work span, its last
  // span, and the last of its spans that says how it ended.
  const count = items.length
  const at: Array<StationId | undefined> = new Array(count)
  const lap = new Int32Array(count)
  const first = new Int32Array(count).fill(-1)
  const firstWork = new Int32Array(count).fill(-1)
  const last = new Int32Array(count).fill(-1)
  const said = new Int32Array(count).fill(-1)

  const endVisit = (k: number): void => {
    if (first[k] < 0) return
    const firstSpan = spans[first[k]]
    const lastSpan = spans[last[k]]
    const how = said[k] >= 0 ? spans[said[k]] : undefined
    const outcome = how?.outcome
    const named = marksOf.get(k)
    let own: Found | null = null
    /**
     * The row that shows the visit, and where it begins. The row is that of the span that says how the visit
     * ended (its last span when none does): a wait in front of a shape with a diagram inside may be a row of
     * its own, and then the row begins where the work does.
     */
    let shown: { id: string | null; start: Seconds } | null = null
    const rowOfVisit = (): { id: string | null; start: Seconds } => {
      if (shown === null) {
        const index = said[k] >= 0 ? said[k] : last[k]
        const id = rowIdOf(spans[index], graph)
        const fromFirst = index === first[k] || firstWork[k] < 0 || rowIdOf(firstSpan, graph) === id
        shown = { id, start: fromFirst ? firstSpan.start : spans[firstWork[k]].start }
      }
      return shown
    }
    if (how !== undefined && outcome !== undefined) {
      // A wait that says how it ended ended early, whatever the word.
      if (saysNo(outcome) || how.kind === 'wait') {
        const row = rowOfVisit()
        own = {
          time: row.start,
          case: how.case,
          row: row.id,
          station: how.at,
          tone: isBadOutcome(outcome) ? 'bad' : 'warn',
          say: outcomeWords(outcome),
          order: first[k],
          outcome,
          from: firstSpan.start,
          to: Math.max(lastSpan.end, lastSpan.start),
          stay: graph.stations.get(how.at)?.inner !== undefined,
        }
        found.push(own)
      }
    }
    if (named !== undefined) {
      const end = Math.max(lastSpan.end, lastSpan.start)
      for (const index of named) {
        const entry = marks[index]
        if (entry.row !== null || entry.merged) continue
        if (entry.station !== null && entry.station !== at[k]) continue
        if (entry.mark.time < firstSpan.start || entry.mark.time > end) continue
        // What the engine says about a visit that ended badly is that visit's sentence: one problem, not two.
        if (own !== null && entry.mark.kind === 'problem') {
          own.say = entry.mark.say
          own.marked = true
          entry.merged = true
        } else entry.row = rowOfVisit().id
      }
    }
    first[k] = -1
    firstWork[k] = -1
    last[k] = -1
    said[k] = -1
    at[k] = undefined
  }

  // One piece of work: nothing of it is in the record before it entered, and what it joined is its own from then on.
  const from = one === null ? 0 : firstFrom(spans, one.born)
  for (let i = from; i < spans.length; i++) {
    const span = spans[i]
    if (one !== null && span.case !== caseId) {
      let own = false
      for (const part of one.joined) {
        if (part.case !== span.case) continue
        own = span.start >= part.since && i > part.after
        break
      }
      if (!own) continue
    }
    // A unit in use is a row under the visit that holds it: it does not end badly by itself.
    if (span.via !== undefined) continue
    const k = indexOf(span.item)
    if (k < 0) continue
    if (span.kind === 'move') {
      endVisit(k)
      continue
    }
    const spanLap = span.lap ?? 1
    if (first[k] >= 0 && (at[k] !== span.at || lap[k] !== spanLap)) endVisit(k)
    if (first[k] < 0) {
      first[k] = i
      at[k] = span.at
      lap[k] = spanLap
    }
    last[k] = i
    if (span.kind === 'work' && firstWork[k] < 0) firstWork[k] = i
    if (span.outcome !== undefined) said[k] = i
  }
  for (let k = 0; k < count; k++) endVisit(k)

  // What went wrong inside a shape is said by the visit inside: the stay that ended the same way is left out.
  if (found.some((problem) => problem.stay === true)) {
    const byCase = new Map<number, Found[]>()
    for (const problem of found) {
      const list = byCase.get(problem.case)
      if (list) list.push(problem)
      else byCase.set(problem.case, [problem])
    }
    found = found.filter((problem) => {
      if (problem.stay !== true || problem.marked === true || problem.station === null) return true
      const inside = `${problem.station}/`
      const { outcome, from: began = 0, to: ended = 0 } = problem
      return !(byCase.get(problem.case) as Found[]).some(
        (other) => other !== problem && other.outcome === outcome && other.station !== null && other.station.startsWith(inside) && (other.from ?? 0) >= began - EPSILON && (other.to ?? 0) <= ended + EPSILON,
      )
    })
  }

  marks.forEach((entry, index) => {
    if (entry.merged) return
    found.push({ time: entry.mark.time, case: entry.case, row: entry.row, station: entry.station, tone: entry.tone, say: entry.mark.say, order: spans.length + index })
  })
  found.sort((a, b) => a.time - b.time || a.order - b.order)
  return found.map(({ time, case: ofCase, row, station, tone, say }) => ({ time, case: ofCase, row, station, tone, say }))
}
