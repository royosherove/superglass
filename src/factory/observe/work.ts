import type { ArchDocument, FactoryRun, RunItem, RunSpan, Seconds, StationId, WorkKindId } from '../../model/types'
import { finalItem, hopTarget, isLineSpan, itemIndexer, recordEnd } from '../engine/measures'
import type { FactoryGraph, Station } from '../engine/types'
import { isStore } from '../lenses/rules'
import { crossingsOf } from '../teams/run/inRun'
import { kindName } from '../words'
import type { TraceRow } from './trace'

/**
 * The pieces of work of a run (docs/design/ai-factory-observe.md, 6.4 "The pieces of work"): one row for each
 * piece of work that entered, with what the looks and the strip of a piece of work need to know about it
 * without opening its trace. Pure: no React, no stores, no DOM.
 *
 * Everything the list of all work SAYS of a piece of work is the engine's now, `reader.cases()` (docs/design/
 * ai-factory-spec.md, 4.2, 11.3, 11.5). This file stays for what the engine does not give: what a look keeps
 * of the list (`has`) and the stretches of a piece of work's strip (`segments`). Its rows are the same pieces
 * of work in the same order as `cases()`, and the tests hold their name, number, times, fate and where they
 * ended to it on the engine's four fixtures, so that a strip is never drawn beside another row's words (the one
 * place where a name differs is said at `nameOfWork`). The order of the list is the view's (`orderCases`, 11.3's
 * three orders, on `cases()`): `workOf` gives the order of entering and no other.
 *
 * How the record is read here, as the engine reads it (src/factory/engine/measures.ts):
 *
 * - A piece of work ENDED as the item it became part of ended: a piece of work gathered into a batch is done
 *   when the batch is, where the batch is, and its bar goes on with the batch's.
 * - TIME STANDING (`waited`) is every wait and every hold but a hold for an answer (the call that is waited for
 *   stands itself, or is worked on), of every item of the piece of work, its calls included; and what is left
 *   of an item's holds for an answer once the calls it had let go of its worker for are back (it waits for one
 *   of its own workers again). It is the row's own sum. Where a piece of work's time went is the engine's to
 *   say (`CaseSummary.time`, the seven parts of `TimeSplit`), and the two agree: for work that neither ran in
 *   parts side by side nor became part of a batch, `waited` is the five standing parts of that split together
 *   (waiting for people, closed, in line, for machines, held). Parts of a split that stood at the same moment
 *   each count here and once there, so `waited` is then the larger; work gathered into a batch stands with
 *   the batch from then on there, and here only until it was gathered.
 * - A TOUCH is a visit that a person worked on, counted once: added up over all work it is `run.totals.touches`.
 * - A span that is the last one of an item that has not ended is STILL UNDER WAY and lasts to the end of the
 *   record, so a record that is still growing reads right.
 */

export interface WorkRow {
  /** The id of the item that entered. */
  case: number
  /** Its number in the order of entering: 1 the first. */
  number: number
  /** Its label when it has one, else its kind (below) and its number: "Pull request 27". What the list and the looks say is `CaseSummary.name`. */
  name: string
  /**
   * The last kind the item that entered was (the kind it is now, while it is still open). For work that was
   * gathered into other work of another kind this is the kind it had, not what it ended as: a task gathered into
   * a release is a task here and a release in `CaseSummary.endedAs`, which is what the list says.
   */
  kind: WorkKindId
  /** How the item it became part of ended. `'open'`: it was still in the factory when the run stopped. */
  fate: RunItem['fate']
  /**
   * How its last visit ended: "done", "failed", "denied". `'open'` while it is still in the factory (the
   * record keeps the outcome of the last visit that ended there, which says nothing about the piece of work).
   */
  outcome: string
  /** The shape it ended at, or the one it is at while it is open: the innermost, when that is inside a shape. Null when it left no trace at any shape. */
  endedAt: StationId | null
  born: Seconds
  /** Null while it is still in the factory. */
  ended: Seconds | null
  /** From entering to its end, or to the end of the record while it is open. */
  took: Seconds
  /** Time standing, added up over everything of it that stood (see the top of this file). Where its time went, as the list says it, is `CaseSummary.time`. */
  waited: Seconds
  cost: number
  tokens: number
  /** The most laps it made at any one shape: 1 when it came nowhere twice. */
  laps: number
  /** Visits a person worked on. */
  touches: number
  /** The calls it made, those made by its calls included. */
  calls: number
  /**
   * What the looks ask of it, so that the list can be narrowed without opening every trace (7.1, "In the list
   * of all work"). `failure`: it failed, was dropped, or went round (a lap after the first). `wait`: it stood in
   * line or was held, for whatever reason. `person`: a person worked on it or was asked about it. `call`: a
   * model or a tool was called for it. `memory`: it read or wrote context or memory: it came to a store, as the
   * lens Memory and context rings them (`isStore` of src/factory/lenses/rules.ts), or a call of its carried a context read, a
   * memory write, a file or a lesson. `crossed`: it went from a shape of one team to a shape of another at least
   * once (written only where it did: a drawing with no team has none).
   */
  has: { failure: boolean; wait: boolean; person: boolean; call: boolean; memory: boolean; crossed?: boolean }
  /**
   * Its main line as the dock draws it: where the item that entered was, stretch by stretch (in line, held,
   * worked on, and worked on with a call out), a shape with a diagram inside told by what happened inside it;
   * and from the moment it became part of another item, where that one was.
   */
  segments: TraceRow['segments']
}

type Segment = TraceRow['segments'][number]

/** The kinds a call carries that make it one a look asks about (7.1). */
const PEOPLE_KINDS: ReadonlySet<WorkKindId> = new Set(['approval', 'question', 'message'])
const CALL_KINDS: ReadonlySet<WorkKindId> = new Set(['model-call', 'tool-call'])
const MEMORY_KINDS: ReadonlySet<WorkKindId> = new Set(['context', 'memory', 'file', 'lesson'])

function capitalized(text: string): string {
  return text.length > 0 ? text[0].toUpperCase() + text.slice(1) : text
}

/**
 * The name of a piece of work: its label as it was written, else its kind and its number: "Pull request 27".
 * The rule is `workName` of src/factory/words, which every view says a piece of work by; that one finds the
 * piece of work in the record each time it is asked, and `workOf` has the kind and the number in its hand for
 * every row, so the name is put together here. The tests hold it to `workName` and to the name `cases()` gives
 * on every row of the four fixtures. One place differs from both, and they are right there: work gathered into
 * other work of ANOTHER kind is named here by the kind it had ("Task 2"), and by `cases()` and by `workName` by
 * what it ended as ("Release 2"; 4.2). No example that ships has such work, and
 * nothing on screen reads this name of it: the list, the card, the tab and the looks say the engine's. The row
 * keeps the old name only because `sayWork(work: WorkRow, …)` of say.ts and two of its tests stand on `kind` and
 * `name` as they are; the row follows the list in one line (the kind of `finalItem`) together with those tests.
 */
export function nameOfWork(doc: ArchDocument, kind: WorkKindId, number: number, label?: string): string {
  const own = label?.trim()
  return own ? own : `${capitalized(kindName(doc, kind))} ${number}`
}

interface Numbers {
  /** How many items of the record have been read. */
  read: number
  roots: number
  byCase: Map<number, number>
}

const numbersOfRun = new WeakMap<FactoryRun, Numbers>()

/**
 * The number of a piece of work in the order of entering: 1 the first, 0 for a piece of work the record does
 * not have. Remembered for the run; a record that has grown since is read on from where it was.
 */
export function workNumber(run: FactoryRun, caseId: number): number {
  let numbers = numbersOfRun.get(run)
  if (!numbers || numbers.read > run.items.length) {
    numbers = { read: 0, roots: 0, byCase: new Map() }
    numbersOfRun.set(run, numbers)
  }
  const items = run.items
  for (; numbers.read < items.length; numbers.read++) {
    const item = items[numbers.read]
    if (item.parent === null) numbers.byCase.set(item.id, ++numbers.roots)
  }
  return numbers.byCase.get(caseId) ?? 0
}

/** The stretches of one span, as the dock draws them: a wait, a hold, work, and the part of the work during which a call was out (V7). */
function addSegments(into: Segment[], span: RunSpan, end: Seconds, outs: number[] | undefined, from: number): number {
  if (!(end > span.start)) return from
  if (span.kind !== 'work') {
    const segment: Segment = { kind: span.kind === 'hold' ? 'hold' : 'wait', start: span.start, end }
    if (span.reason !== undefined) segment.reason = span.reason
    into.push(segment)
    return from
  }
  let at = from
  let time = span.start
  if (outs !== undefined) {
    // The calls that came back before this stretch began are behind it.
    while (at < outs.length && outs[at + 1] <= span.start) at += 2
    while (at < outs.length && outs[at] < end) {
      const out = Math.max(outs[at], time)
      const back = Math.min(outs[at + 1], end)
      if (back > out) {
        if (out > time) into.push({ kind: 'work', start: time, end: out })
        into.push({ kind: 'out', start: out, end: back })
        time = back
      }
      if (outs[at + 1] > end) break
      at += 2
    }
  }
  if (end > time) into.push({ kind: 'work', start: time, end })
  return at
}

/** Every piece of work of a run, in the order they entered. One pass over the items and one over the spans. */
export function workOf(run: FactoryRun, graph: FactoryGraph, doc: ArchDocument): WorkRow[] {
  const items = run.items
  const spans = run.spans
  const count = items.length
  const indexOf = itemIndexer(run)
  const frontier = recordEnd(run)

  const rows: WorkRow[] = []
  /** The place in `rows` of the piece of work each item belongs to. */
  const rowOf = new Int32Array(count).fill(-1)
  /** The place in the record of the item that entered, for each row. */
  const rootOf: number[] = []
  /** The items whose stretches are kept: those that entered, and those that other work became part of. */
  const keeps = new Uint8Array(count)
  const segments: Array<Segment[] | undefined> = new Array(count)
  /** When each call of a main-line item went out and came back, in pairs, by the place of that item. */
  const outs: Array<number[] | undefined> = new Array(count)

  for (let k = 0; k < count; k++) {
    const item = items[k]
    if (item.parent === null) {
      rowOf[k] = rows.length
      rootOf.push(k)
      keeps[k] = 1
      segments[k] = []
      rows.push({
        case: item.id,
        number: rows.length + 1,
        name: '',
        kind: 'task',
        fate: 'open',
        outcome: 'open',
        endedAt: null,
        born: item.born,
        ended: null,
        took: 0,
        waited: 0,
        cost: 0,
        tokens: 0,
        laps: 1,
        touches: 0,
        calls: 0,
        has: { failure: false, wait: false, person: false, call: false, memory: false },
        segments: [],
      })
    } else {
      const root = indexOf(item.case)
      rowOf[k] = root >= 0 ? rowOf[root] : -1
    }
    if (item.fate === 'merged' && item.into !== null) {
      const carrier = indexOf(item.into)
      if (carrier >= 0 && !keeps[carrier] && !items[carrier].call) {
        keeps[carrier] = 1
        segments[carrier] = []
      }
    }
    if (!item.call || rowOf[k] < 0) continue
    const row = rows[rowOf[k]]
    row.calls++
    for (const [, kind] of item.kinds) {
      if (PEOPLE_KINDS.has(kind)) row.has.person = true
      else if (CALL_KINDS.has(kind)) row.has.call = true
      else if (MEMORY_KINDS.has(kind)) row.has.memory = true
    }
    const caller = item.parent === null ? -1 : indexOf(item.parent)
    if (caller >= 0 && !items[caller].call) {
      const list = outs[caller] ?? (outs[caller] = [])
      list.push(item.born, item.ended ?? frontier)
    }
  }

  /** The last span of each item, a hop included, and its last span at a shape: where it is, and whether it is still under way. */
  const lastOwn = new Int32Array(count).fill(-1)
  const lastStay = new Int32Array(count).fill(-1)
  /** The visit of each item that a person was last counted for. */
  const touchedAt: Array<StationId | undefined> = new Array(count)
  const touchedLap = new Int32Array(count)
  /** How far into its calls each main-line item's stretches have got. */
  const outAt = new Int32Array(count)
  /**
   * For time in line as the engine counts it: how long each item was held for an answer; the last work span of
   * each item at a shape of its own (a shape with a diagram inside is worked by the shapes inside it); and, for
   * each call, that span of its caller as the call set out (-2 until the call is seen).
   */
  const answerHeld = new Float64Array(count)
  const lastWork = new Int32Array(count).fill(-1)
  const callerWork = new Int32Array(count).fill(-2)
  /** The stretch a kept item last left at a shape with a diagram inside: the shape, and where that stretch begins in the item's list. */
  const doorOf = new Map<number, { id: StationId; from: number }>()

  // Spans come in runs at one shape: the shape is looked up when it changes.
  let stationId: StationId | undefined
  let station: Station | undefined
  let store = false

  for (let i = 0; i < spans.length; i++) {
    const span = spans[i]
    const k = indexOf(span.item)
    if (k < 0 || rowOf[k] < 0) continue
    const row = rows[rowOf[k]]
    if (span.cost) row.cost += span.cost
    if (span.tokens) row.tokens += span.tokens
    // A unit in use: its money is the work's; it is no visit of its own here.
    if (span.via !== undefined) continue
    lastOwn[k] = i
    if (callerWork[k] === -2 && items[k].call) {
      const caller = items[k].parent === null ? -1 : indexOf(items[k].parent as number)
      callerWork[k] = caller >= 0 ? lastWork[caller] : -1
    }
    if (span.kind === 'move') {
      if (doorOf.size > 0) doorOf.delete(k)
      // A call into a store that takes no time leaves a hop and no stay there: the work came to the store all the same.
      if (!row.has.memory) {
        const to = hopTarget(span, items[k], graph)
        const target = to === undefined ? undefined : graph.stations.get(to)
        if (target !== undefined && isStore(target)) row.has.memory = true
      }
      continue
    }
    lastStay[k] = i

    if (span.at !== stationId) {
      stationId = span.at
      station = graph.stations.get(stationId)
      store = station !== undefined && isStore(station)
    }
    const length = Math.max(0, span.end - span.start)
    const family = station?.family
    if (store) row.has.memory = true
    else if (family === 'Models' || family === 'Extensions' || family === 'Tools') row.has.call = true
    const lap = span.lap ?? 1
    if (span.kind === 'work') {
      // A shape with a diagram inside is worked by the shapes inside it.
      if (station?.inner === undefined) {
        lastWork[k] = i
        if ((span.by ?? station?.by) === 'person') {
          row.has.person = true
          if (touchedAt[k] !== span.at || touchedLap[k] !== lap) {
            touchedAt[k] = span.at
            touchedLap[k] = lap
            row.touches++
          }
        }
      }
    } else {
      if (length > 0) row.has.wait = true
      if (isLineSpan(span)) row.waited += length
      else answerHeld[k] += length
    }
    if (items[k].call) continue
    if (lap > row.laps) row.laps = lap
    if (!keeps[k]) continue
    // The main line: where the item was, stretch by stretch. A shape with a diagram inside is told by what
    // happened inside it: the stretch of its own gives way to those of the shapes inside, as in the trace.
    const own = segments[k] as Segment[]
    if (doorOf.size > 0) {
      const door = doorOf.get(k)
      if (door !== undefined) {
        doorOf.delete(k)
        if (span.at.length > door.id.length && span.at[door.id.length] === '/' && span.at.startsWith(door.id)) own.length = door.from
      }
    }
    const inside = station?.inner !== undefined
    if (inside && span.kind === 'work') doorOf.set(k, { id: span.at, from: own.length })
    const calls = inside ? undefined : outs[k]
    const next = addSegments(own, span, span.end, calls, outAt[k])
    if (calls !== undefined) outAt[k] = next
  }

  // What is still under way lasts to the end of the record, whatever its span says.
  for (let k = 0; k < count; k++) {
    if (items[k].ended !== null || lastStay[k] < 0 || lastOwn[k] !== lastStay[k] || rowOf[k] < 0) continue
    const span = spans[lastStay[k]]
    const more = frontier - Math.max(span.end, span.start)
    if (!(more > 0)) continue
    const row = rows[rowOf[k]]
    if (span.kind !== 'work') {
      row.has.wait = true
      if (isLineSpan(span)) row.waited += more
      else answerHeld[k] += more
    }
    if (!keeps[k]) continue
    const own = segments[k] as Segment[]
    const last = own[own.length - 1]
    if (last !== undefined && last.end === span.end && span.end > span.start) last.end = frontier
    else addSegments(own, { ...span, start: Math.max(span.end, span.start) }, frontier, undefined, 0)
  }

  // Held for an answer that had come already: in line for one of its own workers again, as the engine counts it
  // (`tallyRun`). A call takes its time off the hold when its caller had let go of its worker as it set out.
  let parked: Float64Array | null = null
  for (let k = 0; k < count; k++) {
    if (!(answerHeld[k] > 0)) continue
    if (parked === null) {
      parked = new Float64Array(count)
      for (let c = 0; c < count; c++) {
        const call = items[c]
        if (callerWork[c] === -2 || call.ended === null || call.parent === null) continue
        const caller = indexOf(call.parent)
        if (caller < 0) continue
        const work = callerWork[c]
        let workedUntil = 0
        if (work >= 0) workedUntil = items[caller].ended === null && lastOwn[caller] === work ? Infinity : Math.max(spans[work].end, spans[work].start)
        if (!(workedUntil > call.born)) parked[caller] += call.ended - call.born
      }
    }
    if (answerHeld[k] > parked[k] && rowOf[k] >= 0) rows[rowOf[k]].waited += answerHeld[k] - parked[k]
  }

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]
    const root = items[rootOf[r]]
    const last = finalItem(run, root, indexOf)
    const place = indexOf(last.id)
    const stay = place >= 0 ? lastStay[place] : -1
    // A hop that is the last thing it left: it came to that shape and ended there, or is there now, with no span (a wait of no time leaves none).
    const hop = place >= 0 && lastOwn[place] >= 0 && spans[lastOwn[place]].kind === 'move' ? hopTarget(spans[lastOwn[place]], last, graph) : undefined
    row.kind = root.kinds.length > 0 ? root.kinds[root.kinds.length - 1][1] : 'task'
    row.name = nameOfWork(doc, row.kind, row.number, root.label)
    row.fate = last.fate
    row.outcome = last.fate === 'open' ? 'open' : last.outcome || 'done'
    row.endedAt = hop ?? (stay >= 0 ? spans[stay].at : null)
    row.ended = last.ended
    row.took = Math.max(0, (last.ended ?? frontier) - root.born)
    row.has.failure = last.fate === 'failed' || last.fate === 'dropped' || row.laps > 1

    // Its own stretches, then those of what it became part of, from the moment it did.
    const own = segments[rootOf[r]] as Segment[]
    if (root.fate !== 'merged' || root.into === null) {
      row.segments = own
      continue
    }
    const line = own.slice()
    let at = root
    for (let hops = 0; hops < 64 && at.fate === 'merged' && at.into !== null; hops++) {
      const place = indexOf(at.into)
      const next = place >= 0 ? items[place] : undefined
      if (!next || next === at) break
      const since = at.ended ?? frontier
      for (const segment of segments[place] ?? []) {
        if (segment.end > since) line.push(segment.start >= since ? segment : { ...segment, start: since })
      }
      at = next
    }
    row.segments = line
  }
  const crossed = new Set(crossingsOf(run, graph).arrivals.map((arrival) => arrival.case))
  for (const row of rows) if (crossed.has(row.case)) row.has.crossed = true
  return rows
}
