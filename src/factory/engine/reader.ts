import { isTour, leadStart } from '../../model/factory'
import { lightsOf } from '../../model/stepFields'
import type { FactoryRun, ID, LinkId, NodeRef, RunItem, RunSpan, RunTotals, ScenarioStep, Seconds, StationId, StationTotals, WorkKindId } from '../../model/types'
import { budgetAt, caseTimes, changesBudgets, emptyTimeSplit, finalItem, hoursAt, indexTally, officeOpenAt, recordEnd, shiftsOf, tallyRun, unitGivenBack, workersAt } from './measures'
import type { Shift, TallyIndex } from './measures'
import { grown, ListsById } from './placeLists'
import { budgetWatches } from './problems'
import { stationIdOf } from './stationId'
import type { Beat, CaseSummary, Cursor, FactoryGraph, LinkNow, MovingItem, RestingItem, RunFrame, RunReader, Station, StationNow } from './types'

/**
 * Everything that is read from the record of a run (docs/design/ai-factory-core.md, sections 3.2, 3.5 and 3.6):
 * the picture at a playhead, the beats, the stops, a case, the series, the totals. Pure: no clock, no DOM.
 *
 * WHERE AN ITEM IS. The spans of one item follow each other (a unit in use, a span with `via`, and the span of
 * a shape whose inner diagram the item is in, run beside them and are not where the item is). At a moment an
 * item is at the shape of its latest span that has begun, until it ends; so a span whose `end` is not known
 * yet (a record that is still growing) reads right.
 *
 * WHAT IS DRAWN. For `glide` seconds after a hop along a connector of the diagram in the picture, the item is
 * drawn on that connector and not at the shape; otherwise where it is. So an item is in one place in a picture.
 * What a shape is doing (`StationNow`) is always what is true of it at the moment: an item that is still drawn
 * arriving is counted where it is, and keeps its place in the line. With a beat cursor the items of the beat's
 * moves are placed by where they are in the order of things (before a move, on it, past it), not by the clock;
 * and no item has made a hop that the record has after the place the telling has come to, though the hop is
 * made in the same instant: when a beat is over, nothing the next beat tells has begun. So an item of the beat
 * has not ended while such a hop of it is still to come (shapes that take no time end a journey, by the clock,
 * in the instant the last shape that takes time lets go), and it is called what it is there (`kindBefore`). What
 * the shapes and connectors have seen (`finished`, `last`, `stirred`, `passed`) and the run's `counts` are
 * still the clock's in such a picture: they count what that instant holds.
 *
 * WHAT A SHAPE HAS SEEN. A hop into a shape is an arrival there (`stirred`), whether or not the item goes on
 * with a span at it: a wait of no time leaves none (R5), a waiting place hands work straight on (R6), the last
 * piece of a batch and the last part at a join become part of the work at once (R13). An item that hops on
 * without a span has made a visit of no length, which ended as `done` in the same instant (`finished`, `last`).
 * A unit in use is given back, and its money counted, when its own `end` says so (a caller that parks), when
 * the visit that took it ends (hops inside a shape with a diagram inside do not end that shape's visit), or
 * when the item ends: whichever comes first. What a span still under way carries so far (in light detail: what
 * the answered calls of a visit that is still open came to) counts when the record ends. measures.ts reads the
 * same things the same way, so the counts of a picture are the totals up to its moment.
 *
 * A SHAPE IS `closed` (docs/design/ai-factory-spec.md, 3.2, correction b) while its hours are 'closed' (a fault,
 * a kill switch, a person who is away) and while it is outside the office hours it keeps; it is `stopped` only
 * while its zone is over budget (R15), which is said first of a shape that is both. The record shows that a
 * budget is spent by the third budget mark of the shape that holds it (50, 80, 100%) and by a visit in its zone
 * that left as `overBudget`:
 * from that moment the zone has spent at least the budget that was in force then. So it is over budget for as
 * long as the budget in force, the scenario's changes counted (R16), is no more than that: a budget that is
 * raised again or taken away lets the zone work again, and it stops again when the record shows the larger
 * budget spent (the engine leaves three marks for a budget in all, so that is the first visit it refuses). A
 * budget watches the zone of the shape that holds it, the zones inside that zone and the diagrams inside their
 * shapes; the whole diagram when that shape stands in no zone. Never for "no workers": `workers: 0` means no
 * limit.
 *
 * SPEED. `readRun` indexes the record once and again whenever it has grown: the spans of each item as a chain,
 * the hops of each connector and the visits of each shape in order of time, the running counts, and lists of
 * the items alive at moments spread through the run. A picture then costs the items alive at its moment and a
 * few searches, never a pass over the spans; the same cursor asked twice costs nothing. Whether the record has
 * grown is told by its lengths (items, spans, marks), its `ended`, its `stopped` and its `totals` (the engine
 * replaces them when the run is done): a record changed in no other way than these is not looked at again.
 *
 * THE TOTALS UP TO A MOMENT (`totals(until)`, `station(id, until)`) are asked every frame by the overlays. The
 * first two moments asked of a record are worked out by a pass over it (`tallyRun`) and remembered; at the
 * third the record is indexed (`indexTally`), and from then on any moment is told by a few searches. A record
 * that is still growing is read by the pass, once for each of its states. Without a moment they are the
 * pass's own, to the letter: `run.totals` and `run.stations`.
 */

const MOVE = 0
const WAIT = 1
const WORK = 2
const HOLD = 3
const UNIT = 4
const HOLD_ANSWER = 5
/** Held on purpose by a waiting place (R6): a hold like any other in a picture, and no wait in a series. */
const HOLD_TIMER = 6
const BACK = 16

/** The marks a budget leaves on its way: at 50, 80 and 100% (R15). The third says its zone is spent. */
const BUDGET_MARKS = 3

/** The most items drawn at one shape (the core's 5.3). */
const MOST_AT_A_SHAPE = 12

/**
 * The shortest turn a person can see, as a share of a beat: about 60 ms of the 0.9 s a beat plays in at its usual
 * speed (the playback's own number; the reader does not know the clock).
 */
const SHORTEST_TURN = 1 / 15

/** How many moments the totals are remembered for. */
const MOMENTS_KEPT = 8

/** How many moments of a record that has not changed are worked out by a pass over it before it is indexed. */
const PASSES_BEFORE_INDEX = 2

const DOING = ['waiting', 'working', 'held'] as const

/** How many of a sorted list are at or before a moment. */
function countUpTo(times: ArrayLike<number>, time: number, length = times.length): number {
  let low = 0
  let high = length
  while (low < high) {
    const middle = (low + high) >> 1
    if (times[middle] <= time) low = middle + 1
    else high = middle
  }
  return low
}

/** How many of a sorted list are before a moment. */
function countBefore(times: ArrayLike<number>, time: number): number {
  let low = 0
  let high = times.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (times[middle] < time) low = middle + 1
    else high = middle
  }
  return low
}

/** Things that happened, kept in order of time though they are learnt out of order (a span's end is known only when it closes). */
class Happenings {
  times: number[] = []
  refs: number[] = []
  private lateTimes: number[] = []
  private lateRefs: number[] = []
  /** The first place whose running sums are out of date. */
  stale = 0

  add(time: number, ref: number): void {
    this.lateTimes.push(time)
    this.lateRefs.push(ref)
  }

  /** Puts what was added since the last time into place. */
  settle(): void {
    const late = this.lateTimes.length
    if (late === 0) return
    const order = Array.from({ length: late }, (_, i) => i).sort((a, b) => this.lateTimes[a] - this.lateTimes[b] || this.lateRefs[a] - this.lateRefs[b])
    const first = this.lateTimes[order[0]]
    const size = this.times.length
    if (size === 0 || first >= this.times[size - 1]) {
      this.stale = Math.min(this.stale, size)
      for (let o = 0; o < late; o++) {
        this.times.push(this.lateTimes[order[o]])
        this.refs.push(this.lateRefs[order[o]])
      }
    } else {
      const keep = countUpTo(this.times, first)
      const tailTimes = this.times.splice(keep)
      const tailRefs = this.refs.splice(keep)
      this.stale = Math.min(this.stale, keep)
      let a = 0
      let b = 0
      while (a < tailTimes.length || b < late) {
        const takeLate = a >= tailTimes.length || (b < late && this.lateTimes[order[b]] < tailTimes[a])
        if (takeLate) {
          this.times.push(this.lateTimes[order[b]])
          this.refs.push(this.lateRefs[order[b]])
          b++
        } else {
          this.times.push(tailTimes[a])
          this.refs.push(tailRefs[a])
          a++
        }
      }
    }
    this.lateTimes = []
    this.lateRefs = []
  }
}

/** One diagram of the document as a picture sees it. */
interface View {
  /** For every place: 0 not in this diagram, 1 in it, 2 + the place of the doorway of this diagram it is inside. */
  rel: Int32Array
  stations: number[]
  links: number[]
}

/** Where an item of a beat is while the beat plays. */
interface Placed {
  mode: 'moving' | 'rest' | 'restAt' | 'gone' | 'byTime'
  span: number
  q: number
  place: number
  /** Its next hop, which it has not made in this picture: it is called what it is before that hop. -1: it has none. */
  ahead: number
  /** A hop of it comes after the place the telling has come to: it has not ended, whatever the clock says. */
  on: boolean
}

/** The turns of a beat in the picture of one diagram (see `turnsOf`). */
interface BeatTurns {
  /** The moves that are seen moving together, turn by turn. */
  turns: number[][]
  /** Each hand-off with the calls behind it: its first turn, whether that is the hand-off's, and how many turns its calls take. */
  groups: Array<{ first: number; hand: boolean; calls: number }>
  /** For each turn: the latest moment, and the last place in the record, of its moves and of those of the turns before it. */
  time: number[]
  reach: number[]
  /** The moves in another diagram than the picture's, each with the turn it comes after. */
  riding: Array<[after: number, move: number]>
}

class Reader implements RunReader {
  private readonly run: FactoryRun
  private readonly graph: FactoryGraph
  private indexOf: (id: number) => number

  /* spans */
  private spanCount = 0
  private start = new Float64Array(0)
  private kind = new Uint8Array(0)
  private place = new Int32Array(0)
  /** The span of the same item before and after (a unit in use is beside the item's own spans, and in neither chain). */
  private prev = new Int32Array(0)
  private next = new Int32Array(0)
  /** The latest hop of the item at or before this span; for a unit in use, the place of its `uses` connector. */
  private aux = new Int32Array(0)
  private idsArePlaces = true
  private spanOfId = new Map<number, number>()

  /* items */
  private itemCount = 0
  private born = new Float64Array(0)
  private ended = new Float64Array(0)
  private firstSpan = new Int32Array(0)
  private lastSpan = new Int32Array(0)
  private hint = new Int32Array(0)
  /** When other items first became part of this one: from then on it stands for `count`. */
  private gathered = new Float64Array(0)
  /** The piece of work each item is of, and whether it is a call: read for every item of a picture, so kept here and not looked up in the record. */
  private caseId = new Float64Array(0)
  private isCall = new Uint8Array(0)
  private bornInOrder = true
  /** The place of each item by its id, kept only for a record whose ids are not places. */
  private itemOfId: Map<number, number> | null = null
  /** How many items at the head of the record have their place as their id: all of them, in a record the engine made. */
  private idsAtPlaces = 0
  private openItems: number[] = []
  private openCases: number[] = []
  /** The units each item holds, as far as the record says: not given back yet. */
  private pendingUnits = new Map<number, number[]>()
  /** When each unit that has been given back was. */
  private unitGiven = new Map<number, number>()
  /** The spans of the shapes an item is inside, outermost first: a shape with a diagram inside has one span for the whole stay. */
  private doorways = new Map<number, number[]>()
  /** The moment the record reaches: the engine writes it as the end of what is still under way. */
  private frontier = 0

  /* places: shapes and connectors of every diagram */
  private stationPlace = new Map<StationId, number>()
  private linkPlace = new Map<LinkId, number>()
  private placeId: string[] = []
  private placeIsLink: boolean[] = []
  private placeScope: string[] = []
  private placeLocal: ID[] = []
  private linkFrom: number[] = []
  private linkTo: number[] = []
  /** Shapes: when visits began (in order) and ended. Connectors: when something travelled (in order). */
  private begins: number[][] = []
  private ends: Happenings[] = []
  private overBudgetAt: number[] = []
  /** Shapes that lend units and `uses` connectors: when each unit was taken (in order) and given back. */
  private unitStarts: Array<number[] | undefined> = []
  private unitEnds: Array<Happenings | undefined> = []
  /**
   * Budgets (R15): the shapes that hold one and who watches each shape. For each budget, the moments at which
   * the record shows it spent and the budget in force at each (Infinity where the graph knows of none): in
   * order of time, a later one kept only for a larger budget.
   */
  private holderOf = new Map<number, number>()
  private holderPlace: number[] = []
  private holderSpent: Array<Array<[at: Seconds, budget: number]>> = []
  private holderSaid: number[] = []
  private watchers: Array<number[] | undefined> = []
  private placeDoor: boolean[] = []
  private shifts: Array<Shift[] | undefined> = []
  private views = new Map<string, View>()

  /* the whole run */
  private rootBorn: number[] = []
  private caseEnds = new Happenings()
  private caseSums: Int32Array = new Int32Array(0)
  private spent = new Happenings()
  private spentCost: Float64Array = new Float64Array(0)
  private spentTokens: Float64Array = new Float64Array(0)
  /** What the spans still under way carry so far: counted when the record ends, as measures.ts counts it. */
  private openCost = 0
  private openTokens = 0
  /** The spans and the items of each piece of work, in the order of the record. */
  private caseSpans = new ListsById()
  private caseItems = new ListsById()
  private stepMoves = new Map<ID, number[]>()

  /* the items alive at moments spread through the run */
  private markItem: number[] = []
  private markTime: number[] = []
  private markAlive: Int32Array[] = []
  private sinceMark = 0

  /* scratch for one picture */
  private tally = new Int32Array(0)
  private shown = new Int32Array(0)
  private shownItem = new Int32Array(0)
  private shownCount = new Uint8Array(0)
  private carrying = new Int32Array(0)

  /* what the record looked like at the last look */
  private markCount = 0
  private seenEnded = Number.NaN
  private seenStopped: FactoryRun['stopped'] | undefined = undefined
  private seenTotals: RunTotals | undefined = undefined

  /* remembered answers */
  private version = 0
  private lastFrameKey = ''
  private lastFrame: RunFrame | null = null
  private beatMemo = new Map<string, readonly Beat[]>()
  /** The turns of the beat asked for last: a beat that plays is asked for at every frame. */
  private turnsMemo: { beat: Beat; scope: string; version: number; value: BeatTurns } | null = null
  /** For each list of beats handed out: where in the record each beat ends (see `edgeOf`). */
  private beatEdges = new WeakMap<readonly Beat[], Float64Array>()
  private stopMemo = new Map<number, Float64Array>()
  /** The totals up to the last few moments asked for, the latest first: several callers ask in turn, each with its own moment. */
  private tallyMemo: Array<{ until: number | undefined; value: ReturnType<typeof tallyRun> }> = []
  private tallyVersion = -1
  /** How many moments of the record as it is now were worked out by a pass, and the index that takes over from them. */
  private tallyPasses = 0
  private tallyIndex: TallyIndex | null = null
  private tallyIndexed = false
  /** The whole run's totals the index told last, the latest first: the same moment asked again is the same answer. */
  private totalsMemo: Array<{ until: number; value: RunTotals }> = []
  private seriesMemo = new Map<string, number[]>()
  private casesMemo: readonly CaseSummary[] = []
  private casesVersion = -1

  constructor(run: FactoryRun, graph: FactoryGraph) {
    this.run = run
    this.graph = graph
    this.indexOf = () => -1
    for (const [id, station] of graph.stations) this.addPlace(id, false, station.parent ?? '', station.nodeId)
    for (const [id, link] of graph.links) {
      const from = graph.stations.get(link.from)
      const at = this.addPlace(id, true, from ? (from.parent ?? '') : scopeOfId(id), link.edgeId)
      this.linkFrom[at] = this.stationPlace.get(link.from) ?? -1
      this.linkTo[at] = this.stationPlace.get(link.to) ?? -1
    }
    // A shape holds a budget when one is drawn on it, or when a change of the scenario gives it one.
    const changed = changesBudgets(run)
    for (const [id, station] of graph.stations) {
      if (station.budget > 0 || (changed && shiftsOf(station, run).some((shift) => shift.budget !== undefined))) this.holder(this.stationPlace.get(id) as number)
    }
    this.sync()
  }

  /* ------------------------------------------------------------- indexing */

  private addPlace(id: string, isLink: boolean, scope: string, local: ID): number {
    const at = this.placeId.length
    this.placeId.push(id)
    this.placeIsLink.push(isLink)
    this.placeScope.push(scope)
    this.placeLocal.push(local)
    this.linkFrom.push(-1)
    this.linkTo.push(-1)
    this.begins.push([])
    this.ends.push(new Happenings())
    this.overBudgetAt.push(Infinity)
    this.placeDoor.push(!isLink && this.graph.stations.get(id)?.inner !== undefined)
    this.shifts.push(undefined)
    ;(isLink ? this.linkPlace : this.stationPlace).set(id, at)
    this.views.clear()
    return at
  }

  /** The place of a shape or connector a span names; one the graph does not have is added, so nothing in the record is lost. */
  private placeOf(id: string, isLink: boolean): number {
    const known = (isLink ? this.linkPlace : this.stationPlace).get(id)
    if (known !== undefined) return known
    const slash = id.lastIndexOf('/')
    return this.addPlace(id, isLink, scopeOfId(id), slash < 0 ? id : id.slice(slash + 1))
  }

  /** Takes in what the record has gained since the last look. Costs nothing when it has gained nothing. */
  private sync(): void {
    const run = this.run
    const items = run.items
    const spans = run.spans
    const marks = run.marks ?? []
    if (
      items.length === this.itemCount &&
      spans.length === this.spanCount &&
      marks.length === this.markCount &&
      Object.is(run.ended, this.seenEnded) &&
      run.stopped === this.seenStopped &&
      run.totals === this.seenTotals
    )
      return
    this.seenEnded = run.ended
    this.seenStopped = run.stopped
    this.seenTotals = run.totals
    this.frontier = recordEnd(run)
    // Something about the record is new: whatever was remembered of it may be out of date.
    let changed = true

    // Budget marks first: a visit refused for the budget is explained by the mark before it.
    for (let m = this.markCount; m < marks.length; m++) {
      const mark = marks[m]
      if (mark.kind !== 'budget' || mark.at === undefined) continue
      const at = this.stationPlace.get(mark.at)
      if (at === undefined) continue
      const h = this.holder(at)
      if (++this.holderSaid[h] >= BUDGET_MARKS) this.spentBy(h, mark.time)
    }
    this.markCount = marks.length

    if (items.length !== this.itemCount) {
      changed = true
      const from = this.itemCount
      const to = items.length
      this.born = grown(this.born, to)
      this.ended = grown(this.ended, to)
      this.gathered = grown(this.gathered, to)
      this.caseId = grown(this.caseId, to)
      this.isCall = grown(this.isCall, to)
      this.firstSpan = grown(this.firstSpan, to)
      this.lastSpan = grown(this.lastSpan, to)
      this.hint = grown(this.hint, to)
      for (let k = from; k < to; k++) {
        const item = items[k]
        if (item.id !== k && !this.itemOfId) {
          this.itemOfId = new Map()
          for (let j = 0; j < k; j++) this.itemOfId.set(items[j].id, j)
        }
        if (this.itemOfId) this.itemOfId.set(item.id, k)
        else this.idsAtPlaces = k + 1
        const born = item.born
        this.born[k] = born
        this.ended[k] = Infinity
        this.gathered[k] = Infinity
        this.caseId[k] = item.case
        this.isCall[k] = item.call ? 1 : 0
        this.firstSpan[k] = this.lastSpan[k] = this.hint[k] = -1
        if (k > 0 && born < this.born[k - 1]) this.bornInOrder = false
        this.openItems.push(k)
        this.caseItems.add(item.case, k, this.idsAtPlaces)
        if (item.parent === null) {
          this.rootBorn.push(born)
          this.openCases.push(k)
        }
        // A list of who is alive, every so often, so that a picture need not look at every item.
        const alive = this.markAlive.length > 0 ? this.markAlive[this.markAlive.length - 1].length : 0
        if (++this.sinceMark > Math.max(256, alive >> 1)) this.mark(k)
      }
      this.itemCount = to
      const places = this.itemOfId
      this.indexOf = places ? (id) => places.get(id) ?? -1 : (id) => (id >= 0 && id < to ? id : -1)
    }

    if (spans.length !== this.spanCount) {
      changed = true
      const from = this.spanCount
      const to = spans.length
      this.start = grown(this.start, to)
      this.kind = grown(this.kind, to)
      this.place = grown(this.place, to)
      this.prev = grown(this.prev, to)
      this.next = grown(this.next, to)
      this.aux = grown(this.aux, to)
      for (let i = from; i < to; i++) {
        const span = spans[i]
        // The id of a span is its place in every record the engine makes: a table is kept only for one where it is not.
        if (span.id !== i && this.idsArePlaces) {
          this.idsArePlaces = false
          for (let j = 0; j < i; j++) this.spanOfId.set(spans[j].id, j)
        }
        if (!this.idsArePlaces) this.spanOfId.set(span.id, i)
        const start = span.start
        this.start[i] = start
        this.next[i] = -1
        const k = this.indexOf(span.item)
        this.caseSpans.add(span.case, i, this.idsAtPlaces)
        if (span.via !== undefined) {
          // A unit in use: beside the item's own spans, at the shape that lends it.
          const at = this.placeOf(span.at, false)
          const via = this.placeOf(span.via, true)
          this.kind[i] = UNIT
          this.place[i] = at
          this.aux[i] = via
          this.prev[i] = -1
          this.begins[at].push(start)
          ;(this.unitStarts[at] ??= []).push(start)
          ;(this.unitStarts[via] ??= []).push(start)
          if (k < 0) this.giveBack(i, Math.max(span.end, start))
          else {
            // Held until its own end, the end of the visit that took it or the end of its item says otherwise.
            const pending = this.pendingUnits.get(k)
            if (pending) pending.push(i)
            else this.pendingUnits.set(k, [i])
          }
          continue
        }
        const moves = span.kind === 'move'
        const at = this.placeOf(span.at, moves)
        this.kind[i] = moves ? MOVE | (span.back ? BACK : 0) : span.kind === 'wait' ? WAIT : span.kind === 'work' ? WORK : span.reason === 'answer' ? HOLD_ANSWER : span.reason === 'timer' ? HOLD_TIMER : HOLD
        this.place[i] = at
        const before = k < 0 ? -1 : this.lastSpan[k]
        this.prev[i] = before
        if (k >= 0) {
          if (before >= 0) this.next[before] = i
          else this.firstSpan[k] = i
          this.lastSpan[k] = i
        }
        this.aux[i] = moves ? i : before >= 0 ? this.aux[before] : -1
        const held = k < 0 ? undefined : this.pendingUnits.get(k)
        if (held) this.releaseUnits(k, held, at, moves, start)
        if (moves) {
          this.begins[at].push(start)
          // A hop into a shape is an arrival there, whether or not a span follows at it.
          const to = this.hopTo(i, k)
          if (to >= 0) this.begins[to].push(start)
          if (span.step !== undefined) {
            const ofStep = this.stepMoves.get(span.step)
            if (ofStep) ofStep.push(i)
            else this.stepMoves.set(span.step, [i])
          }
        }
        const beforeMoves = before >= 0 && (this.kind[before] & 15) === MOVE
        // Where its last hop brought it: if it does not go on with a span there, that was a visit of no length.
        const cameTo = beforeMoves ? this.hopTo(before, k) : -1
        if (cameTo >= 0 && (moves || at !== cameTo)) this.ends[cameTo].add(this.start[before], -1)
        const sameVisit = before >= 0 && !beforeMoves && !moves && this.place[before] === at && (spans[before].lap ?? 0) === (span.lap ?? 0)
        // Out of a shape it was inside: that shape's visit ends now, with its one span.
        const doors = this.doorways.get(k)
        if (doors) {
          while (doors.length > 0 && !this.isWithin(at, this.place[doors[doors.length - 1]])) this.leaveDoorway(doors.pop() as number)
          if (doors.length === 0) this.doorways.delete(k)
        }
        if (before >= 0) {
          this.spend(before)
          if (!sameVisit && !beforeMoves) {
            if (this.kind[before] === WORK && this.placeDoor[this.place[before]] && this.isWithin(at, this.place[before])) {
              // Into the diagram inside: the visit to the shape goes on until the work comes out.
              const stack = this.doorways.get(k)
              if (stack) stack.push(before)
              else this.doorways.set(k, [before])
            } else this.endVisit(before, Math.max(spans[before].end, this.start[before]))
          }
        }
        if (!moves && !sameVisit && cameTo !== at) this.begins[at].push(start)
      }
      this.spanCount = to
    }

    // Items that have ended since: their last span has closed, and with it their visit.
    let openCost = 0
    let openTokens = 0
    if (this.openItems.length > 0) {
      const still: number[] = []
      const open = this.openItems
      for (let o = 0; o < open.length; o++) {
        const k = open[o]
        const item = items[k]
        const ended = item.ended
        if (ended === null) {
          still.push(k)
          // Its last span is still under way. What that carries so far (in light detail: what the visit's
          // answered calls came to) is counted when the record ends: only then will the span say no more.
          const last = this.lastSpan[k]
          if (last >= 0 && (this.kind[last] & 15) !== MOVE) {
            openCost += spans[last].cost ?? 0
            openTokens += spans[last].tokens ?? 0
          }
          continue
        }
        changed = true
        this.ended[k] = ended
        const doors = this.doorways.get(k)
        if (doors) {
          for (const door of doors) this.leaveDoorway(door)
          this.doorways.delete(k)
        }
        const last = this.lastSpan[k]
        if (last >= 0) {
          this.spend(last)
          // Its last visit ends with it, unless it became part of another item, which carries the visit on.
          if (item.fate !== 'merged' && item.fate !== 'open') {
            const time = Math.max(ended, this.start[last])
            if ((this.kind[last] & 15) !== MOVE) this.endVisit(last, time)
            else {
              const to = this.hopTo(last, k)
              if (to >= 0) this.ends[to].add(time, -1)
            }
          }
        }
        const held = this.pendingUnits.get(k)
        if (held) {
          for (const unit of held) this.giveBack(unit, Math.max(spans[unit].end, this.start[unit]))
          this.pendingUnits.delete(k)
        }
        if (item.fate === 'merged' && item.into !== null) {
          const into = this.indexOf(item.into)
          if (into >= 0 && ended < this.gathered[into]) this.gathered[into] = ended
        }
      }
      this.openItems = still
    }
    if (this.openCases.length > 0) {
      const still: number[] = []
      const open = this.openCases
      for (let o = 0; o < open.length; o++) {
        const k = open[o]
        const last = finalItem(run, items[k], this.indexOf)
        const fate = last.fate === 'done' ? 0 : last.fate === 'failed' ? 1 : last.fate === 'dropped' ? 2 : -1
        const ended = last.ended
        if (ended === null || fate < 0) {
          still.push(k)
          continue
        }
        changed = true
        this.caseEnds.add(ended, k * 4 + fate)
      }
      this.openCases = still
    }
    // Units whose own end says they were given back while the visit goes on: a caller that parked.
    for (const [k, held] of this.pendingUnits) {
      let kept = 0
      for (const unit of held) {
        if (unitGivenBack(spans[unit], this.frontier)) this.giveBack(unit, spans[unit].end)
        else held[kept++] = unit
      }
      if (kept === 0) this.pendingUnits.delete(k)
      else held.length = kept
      // A unit that is not given back when the record ends: under way like the visit that holds it.
      for (let u = 0; u < kept; u++) {
        openCost += spans[held[u]].cost ?? 0
        openTokens += spans[held[u]].tokens ?? 0
      }
    }
    this.openCost = openCost
    this.openTokens = openTokens
    if (changed) {
      this.version++
      this.lastFrame = null
      this.beatMemo.clear()
      this.stopMemo.clear()
      this.seriesMemo.clear()
    }
  }

  /** True when a place is in the diagram inside a shape, at any depth. */
  private isWithin(at: number, door: number): boolean {
    const scope = this.placeScope[at]
    const id = this.placeId[door]
    return scope === id || scope.startsWith(`${id}/`)
  }

  private leaveDoorway(span: number): void {
    const spans = this.run.spans
    this.ends[this.place[span]].add(Math.max(spans[span].end, this.start[span]), spans[span].outcome !== undefined ? span : -1)
  }

  /** Remembers who is alive just before item `k` came to be. */
  private mark(k: number): void {
    const time = this.born[k]
    const items = this.run.items
    const alive: number[] = []
    const keep = (i: number): void => {
      const ended = items[i].ended
      if (ended === null || ended >= time) alive.push(i)
    }
    const count = this.markItem.length
    const before = count > 0 ? this.markAlive[count - 1] : []
    for (let a = 0; a < before.length; a++) keep(before[a])
    for (let i = count > 0 ? this.markItem[count - 1] : 0; i < k; i++) keep(i)
    this.markItem.push(k)
    this.markTime.push(time)
    this.markAlive.push(Int32Array.from(alive))
    this.sinceMark = 0
  }

  /** The money and tokens of a span count from the moment it closes. */
  private spend(i: number): void {
    const span = this.run.spans[i]
    if (span.cost || span.tokens) this.spent.add(Math.max(span.end, this.start[i]), i)
  }

  /** A visit has ended: at the shape of span `last`, at `time`. */
  private endVisit(last: number, time: number): void {
    const spans = this.run.spans
    const at = this.place[last]
    const lap = spans[last].lap ?? 0
    let told = -1
    for (let i = last; i >= 0 && (this.kind[i] & 15) !== MOVE && this.place[i] === at && (spans[i].lap ?? 0) === lap; i = this.prev[i]) {
      if (spans[i].outcome !== undefined) {
        told = i
        break
      }
    }
    this.ends[at].add(time, told)
    if (told >= 0 && spans[told].outcome === 'overBudget') this.refused(at, time)
  }

  /** The shape a hop brings its item to; -1 for an answer on its way back (not a visit) and for a connector the graph does not have. */
  private hopTo(i: number, k: number): number {
    if (k < 0) return -1
    if ((this.kind[i] & BACK) === 0) return this.linkTo[this.place[i]]
    return this.run.items[k].call ? -1 : this.linkFrom[this.place[i]]
  }

  /**
   * An item's own span at `at`: the units it holds go back when the span shows that the visit that took them is
   * over. A visit to a shape with a diagram inside goes on while the item is anywhere in that diagram.
   */
  private releaseUnits(k: number, held: number[], at: number, moves: boolean, time: number): void {
    const spans = this.run.spans
    let kept = 0
    for (const unit of held) {
      const owner = this.stationPlace.get(this.graph.links.get(this.placeId[this.aux[unit]])?.fromInside ?? '') ?? this.linkFrom[this.aux[unit]] // I19: the shape inside the unit's connector comes out of, where it says one
      const still = owner < 0 ? !moves : (!moves && at === owner) || (this.placeDoor[owner] && this.isWithin(at, owner))
      if (still) held[kept++] = unit
      else this.giveBack(unit, Math.min(Math.max(spans[unit].end, this.start[unit]), time))
    }
    if (kept === 0) this.pendingUnits.delete(k)
    else held.length = kept
  }

  /** A unit is given back: its visit to the shape that lends it ends, and what it cost counts from now. */
  private giveBack(unit: number, time: number): void {
    const span = this.run.spans[unit]
    const at = this.place[unit]
    const via = this.aux[unit]
    this.unitGiven.set(unit, time)
    ;(this.unitEnds[at] ??= new Happenings()).add(time, unit)
    ;(this.unitEnds[via] ??= new Happenings()).add(time, unit)
    if (span.cost || span.tokens) this.spent.add(time, unit)
    this.ends[at].add(time, span.outcome !== undefined ? unit : -1)
  }

  /** How many units of a shape are in use, or are held through a `uses` connector, at a moment. */
  private unitsAt(at: number, time: number): number {
    const taken = this.unitStarts[at]
    if (!taken) return 0
    const given = this.unitEnds[at]
    if (!given) return countUpTo(taken, time)
    given.settle()
    return countUpTo(taken, time) - countUpTo(given.times, time)
  }

  /* ---------------------------------------------------------------- budgets */

  /** The shape at `place` holds a budget: which shapes it watches (R15) is worked out once, as the run does. */
  private holder(place: number): number {
    const known = this.holderOf.get(place)
    if (known !== undefined) return known
    const h = this.holderPlace.length
    this.holderOf.set(place, h)
    this.holderPlace.push(place)
    this.holderSpent.push([])
    this.holderSaid.push(0)
    const holder = this.graph.stations.get(this.placeId[place])
    if (!holder) return h
    for (const id of this.graph.stations.keys()) {
      const at = budgetWatches(this.graph, holder, id) ? this.stationPlace.get(id) : undefined
      if (at !== undefined) (this.watchers[at] ??= []).push(h)
    }
    return h
  }

  /** The changes of the scenario at a shape, read once. */
  private shiftsAt(place: number, station: Station): Shift[] {
    return (this.shifts[place] ??= shiftsOf(station, this.run))
  }

  /** The budget a holder has at a moment, the scenario's changes counted; 0 when it has none. */
  private budgetOf(h: number, time: Seconds): number {
    const place = this.holderPlace[h]
    const station = this.graph.stations.get(this.placeId[place])
    return station ? budgetAt(station, this.shiftsAt(place, station), time) : 0
  }

  /** The record shows a budget spent at a moment: its zone has spent at least the budget in force then. */
  private spentBy(h: number, time: Seconds): void {
    const budget = this.budgetOf(h, time)
    // A record that says so of a shape the graph gives no budget: taken at its word, whatever the budget.
    const reached = budget > 0 ? budget : Infinity
    const shown = this.holderSpent[h]
    for (const [at, known] of shown) if (at <= time && known >= reached) return
    let kept = 0
    for (const one of shown) if (one[0] < time || one[1] > reached) shown[kept++] = one
    shown.length = kept
    let slot = kept
    while (slot > 0 && shown[slot - 1][0] > time) slot--
    shown.splice(slot, 0, [time, reached])
  }

  /** True when a budget is spent at a moment: the record shows as much spent by then as the budget in force is. */
  private overBudget(h: number, time: Seconds): boolean {
    const shown = this.holderSpent[h]
    if (shown.length === 0 || shown[0][0] > time) return false
    const budget = this.budgetOf(h, time)
    const needed = budget > 0 ? budget : Infinity
    for (const [at, reached] of shown) {
      if (at > time) break
      if (reached >= needed) return true
    }
    return false
  }

  /**
   * A visit at a shape left as `overBudget`: its zone is over budget at that moment. When no budget that watches
   * the shape is known to be spent already, the one budget that watches it is the one; with several, or none,
   * only the shape itself is known to be stopped, from then on.
   */
  private refused(at: number, time: number): void {
    const watching = this.watchers[at]
    if (watching) {
      for (const h of watching) if (this.overBudget(h, time)) return
      if (watching.length === 1) {
        this.spentBy(watching[0], time)
        return
      }
    }
    if (time < this.overBudgetAt[at]) this.overBudgetAt[at] = time
  }

  /** The latest of an item's own spans that has begun at a moment; -1 before its first. */
  private spanAt(k: number, time: number): number {
    let at = this.hint[k]
    if (at < 0) at = this.firstSpan[k]
    if (at < 0) return -1
    for (let after = this.next[at]; after >= 0 && this.start[after] <= time; after = this.next[at]) at = after
    while (at >= 0 && this.start[at] > time) at = this.prev[at]
    this.hint[k] = at >= 0 ? at : this.firstSpan[k]
    return at
  }

  /** Calls `visit` for every item that can be in a picture of the stretch from `from` to `to`. */
  private eachAlive(from: number, to: number, visit: (k: number) => void): void {
    if (!this.bornInOrder) {
      for (let k = 0; k < this.itemCount; k++) if (this.born[k] <= to && this.ended[k] > from) visit(k)
      return
    }
    const at = countUpTo(this.markTime, from) - 1
    let k = 0
    if (at >= 0) {
      for (const i of this.markAlive[at]) if (this.ended[i] > from) visit(i)
      k = this.markItem[at]
    }
    for (; k < this.itemCount && this.born[k] <= to; k++) if (this.ended[k] > from) visit(k)
  }

  private viewOf(scope: string): View {
    let view = this.views.get(scope)
    if (view) return view
    const count = this.placeId.length
    view = { rel: new Int32Array(count), stations: [], links: [] }
    const inside = scope === '' ? '' : `${scope}/`
    for (let at = 0; at < count; at++) {
      const of = this.placeScope[at]
      if (of === scope) {
        view.rel[at] = 1
        if (this.placeIsLink[at]) view.links.push(at)
        else if (this.graph.stations.get(this.placeId[at])?.role !== 'none') view.stations.push(at)
      } else if (of.startsWith(inside) && of !== scope) {
        const slash = of.indexOf('/', inside.length)
        const doorway = this.stationPlace.get(slash < 0 ? of : of.slice(0, slash))
        if (doorway !== undefined && this.placeScope[doorway] === scope) view.rel[at] = 2 + doorway
      }
    }
    this.views.set(scope, view)
    if (this.tally.length < count * 4) {
      this.tally = new Int32Array(count * 4)
      this.shown = new Int32Array(count * 3 * MOST_AT_A_SHAPE)
      this.shownItem = new Int32Array(count * 3 * MOST_AT_A_SHAPE)
      this.shownCount = new Uint8Array(count * 3)
      this.carrying = new Int32Array(count)
    }
    return view
  }

  private kindAt(item: RunItem, time: number): WorkKindId {
    const kinds = item.kinds
    for (let i = kinds.length - 1; i > 0; i--) if (kinds[i][0] <= time) return kinds[i][1]
    return kinds.length > 0 ? kinds[0][1] : 'task'
  }

  /**
   * What an item is called in the picture of a beat at `now`, where its next hop `hop` has not been made. A hop
   * that changes what the work is writes the change at its own moment, and a hop takes no time: by the clock
   * alone the work has its new name while it still rests before that hop. The changes of an earlier moment have
   * been made; of those of the hop's own moment, the ones that the item's earlier hops of that moment made (the
   * connector carries another kind, or the shape it leaves makes one: as the drawing says and the record has
   * them). And when the clock has come to the hop, the visit at the shape it leaves is over: the work has
   * become what that shape makes ("what work becomes here"), whether it rests there or is on its way there by
   * a hop of the same instant, though the hop that writes it is still to be told. So the tile turns on the hop
   * to a shape that takes no time, and not before.
   */
  private kindBefore(k: number, hop: number, now: number): WorkKindId {
    const kinds = this.run.items[k].kinds
    if (kinds.length <= 1) return kinds.length > 0 ? kinds[0][1] : 'task'
    const time = this.start[hop]
    let at = 0
    while (at + 1 < kinds.length && kinds[at + 1][0] < time) at++
    if (at + 1 >= kinds.length || kinds[at + 1][0] > time) return kinds[at][1]
    const hops: number[] = time <= now && this.kind[hop] === MOVE ? [hop] : []
    for (let i = this.prev[hop]; i >= 0 && this.start[i] >= time; i = this.prev[i]) if (this.kind[i] === MOVE) hops.push(i)
    for (let e = hops.length - 1; e >= 0 && at + 1 < kinds.length && kinds[at + 1][0] <= time; e--) {
      const link = this.graph.links.get(this.placeId[this.place[hops[e]]])
      if (!link) continue
      const makes = this.graph.stations.get(link.from)?.makes
      const made = hops[e] === hop ? (link.carries ? '' : makes) : link.carries || makes
      if (made && made === kinds[at + 1][1]) at++
    }
    return kinds[at][1]
  }

  /** The next hop of the item of span `i`; -1 when it makes none after it. */
  private hopFrom(i: number): number {
    for (let at = this.next[i]; at >= 0; at = this.next[at]) if ((this.kind[at] & 15) === MOVE) return at
    return -1
  }

  /** The first hop of an item that comes after a place in the record; -1 when it has none. */
  private hopAfter(k: number, limit: number): number {
    let hop = -1
    for (let i = this.lastSpan[k]; i > limit; i = this.prev[i]) if ((this.kind[i] & 15) === MOVE) hop = i
    return hop
  }

  /* -------------------------------------------------------------- the picture */

  frameAt(cursor: Cursor, opts?: { scope?: StationId; follow?: number }): RunFrame {
    this.sync()
    const scope = opts?.scope ?? ''
    const follow = opts?.follow
    const key =
      cursor.at === 'time'
        ? `t|${cursor.time}|${cursor.glide}|${scope}|${follow}`
        : `b|${cursor.beat.index}|${cursor.beat.start}|${cursor.beat.moves.length}|${cursor.beat.moves[0]}|${cursor.progress}|${scope}|${follow}`
    if (this.lastFrame && key === this.lastFrameKey) return this.lastFrame
    const frame = cursor.at === 'time' ? this.picture(cursor.time, Math.max(0, cursor.glide), scope, follow, null) : this.beatPicture(cursor.beat, cursor.progress, scope, follow)
    this.lastFrameKey = key
    this.lastFrame = frame
    return frame
  }

  /**
   * The moves of a beat in the turns they take in the picture of one diagram, in the order the record has them:
   * hand-offs of different items that one step tells go together, every call move by itself. The moves of a
   * step that is told in the beat of the step before it (4.6) take their turn after the earlier ones, never with
   * them.
   *
   * A HAND-OFF KEEPS HALF OF ITS BEAT. Every hand-off with the calls that ride behind
   * it is a group, and the groups share the beat equally (calls before the first hand-off are a group of their
   * own). Where calls ride behind it, the work's own move has the first half of its group's part and the calls
   * share the second, in the order of the record; a hand-off with no calls behind it has the whole part, calls
   * with no hand-off share theirs. Where a call's turn would then be shorter than a person can see
   * (`SHORTEST_TURN`), the calls along one connector share a turn: the asks along it go out together and the
   * answers along it come back together, each such turn where the record has the first of its moves. No item
   * has two moves in one turn, and an item's moves keep their order.
   *
   * Only what can be seen takes a turn. A story that comes to a shape with a diagram inside and does not go in
   * lets the inside run by itself (4.6, T7), and what the work does in there rides in the beat of the step that
   * brought it to the shape. Those hops are in another diagram than the one in the picture: they take none of
   * the beat's time of watching (given a turn each, the one hop a person can see was over in a frame or two),
   * and are listed in `riding`, each with the turn it comes after (-1: before the first). What rides behind a
   * turn has happened once that turn is over. A beat with no move in the diagram of the picture is read as it
   * always was, every move in its turn.
   *
   * `groups` says where each group's turns are; `time` and `reach` are the latest moment and the last place in
   * the record of the moves in each turn and those before it, so that a picture never goes back in time.
   */
  private turnsOf(beat: Beat, scope: string): BeatTurns {
    const memo = this.turnsMemo
    if (memo && memo.beat === beat && memo.scope === scope && memo.version === this.version) return memo.value
    const moves: number[] = []
    let seen = false
    for (const id of beat.moves) {
      const i = this.idsArePlaces ? id : (this.spanOfId.get(id) ?? -1)
      if (i < 0 || i >= this.spanCount || (this.kind[i] & 15) !== MOVE) continue
      moves.push(i)
      if (this.placeScope[this.place[i]] === scope) seen = true
    }
    moves.sort((a, b) => a - b)
    const spans = this.run.spans
    const items = this.run.items
    // Every move in its turn, as the record has them. A hand-off begins a group, and the calls behind it are in it.
    let turns: number[][] = []
    const riding: Array<[after: number, move: number]> = []
    const groups: BeatTurns['groups'] = []
    /** The turn of each item's latest move, and a half for one that rides behind that turn: its next move comes later. */
    const latest = new Map<number, number>()
    let together = false
    for (const i of moves) {
      const k = this.indexOf(spans[i].item)
      const before = latest.get(k) ?? -1
      if (seen && this.placeScope[this.place[i]] !== scope) {
        riding.push([turns.length - 1, i])
        latest.set(k, turns.length - 0.5)
        continue
      }
      const handOff = !items[k]?.call
      const turn = turns[turns.length - 1]
      if (turn && together && handOff && before < turns.length - 1 && spans[turn[0]].step === spans[i].step && !turn.some((other) => spans[other].item === spans[i].item)) turn.push(i)
      else {
        if (handOff || groups.length === 0) groups.push({ first: turns.length, hand: handOff, calls: 0 })
        if (!handOff) groups[groups.length - 1].calls++
        turns.push([i])
      }
      latest.set(k, turns.length - 1)
      together = handOff
    }

    // Calls that would each have less of the beat than a person can see share their turns: the moves along one
    // connector in one direction go together, where the record has the first of them. Not where something
    // rides unseen behind a turn: there every move keeps the turn the record gives it.
    if (riding.length === 0 && groups.some((group) => group.calls > 0 && 1 / groups.length / (group.hand ? 2 : 1) / group.calls < SHORTEST_TURN)) {
      const shared: number[][] = []
      const turnOf = new Map<number, number>()
      const lastOf = new Map<number, number>()
      for (const group of groups) {
        const from = group.first + (group.hand ? 1 : 0)
        const first = shared.length
        if (group.hand) shared.push(turns[group.first])
        const share = group.calls > 0 && 1 / groups.length / (group.hand ? 2 : 1) / group.calls < SHORTEST_TURN
        turnOf.clear()
        for (let t = from; t < from + group.calls; t++) {
          const i = turns[t][0]
          const k = this.indexOf(spans[i].item)
          const key = this.place[i] * 2 + (this.kind[i] & BACK ? 1 : 0)
          const known = share ? turnOf.get(key) : undefined
          if (known !== undefined && known > (lastOf.get(k) ?? -1)) {
            shared[known].push(i)
            lastOf.set(k, known)
          } else {
            turnOf.set(key, shared.length)
            lastOf.set(k, shared.length)
            shared.push([i])
          }
        }
        group.first = first
        group.calls = shared.length - first - (group.hand ? 1 : 0)
      }
      turns = shared
    }

    const time: number[] = []
    const reach: number[] = []
    let late = -Infinity
    let far = -1
    for (const turn of turns) {
      for (const i of turn) {
        late = Math.max(late, this.start[i])
        far = Math.max(far, i)
      }
      time.push(late)
      reach.push(far)
    }
    const value: BeatTurns = { turns, groups, time, reach, riding }
    this.turnsMemo = { beat, scope, version: this.version, value }
    return value
  }

  /**
   * Where in the record a beat ends: the place of the last span that has happened when the beat is over. That is
   * the last of its own moves and of those told before it, and whatever follows them before the next beat's first
   * move: so what the NEXT beat tells has not begun, also when it happens in the same instant (a hop takes no
   * time; the answer is back, and the work's hop on is the next stop's). Infinity after the last beat that has a
   * move; undefined for a beat that is not one of this reader's own, which is then read by its own moves alone.
   */
  private edgeOf(beat: Beat): number | undefined {
    let list: readonly Beat[] | undefined
    for (const one of this.beatMemo.values()) if (one[beat.index] === beat) list = one
    if (!list) return undefined
    let edges = this.beatEdges.get(list)
    if (!edges) {
      edges = new Float64Array(list.length)
      const first = new Float64Array(list.length)
      let far = -1
      for (let b = 0; b < list.length; b++) {
        first[b] = Infinity
        for (const id of list[b].moves) {
          const i = this.idsArePlaces ? id : (this.spanOfId.get(id) ?? -1)
          if (i < 0) continue
          if (i < first[b]) first[b] = i
          if (i > far) far = i
        }
        edges[b] = far
      }
      let next = Infinity
      for (let b = list.length - 1; b >= 0; b--) {
        edges[b] = Math.max(edges[b], next - 1)
        if (first[b] < Infinity) next = first[b]
      }
      this.beatEdges.set(list, edges)
    }
    return edges[beat.index]
  }

  private beatPicture(beat: Beat, progress: number, scope: string, follow: number | undefined): RunFrame {
    const { turns, groups, time: times, reach, riding } = this.turnsOf(beat, scope)
    const edge = this.edgeOf(beat)
    // A caption with no move of its own shows the factory as the beats before it left it.
    if (turns.length === 0) return this.picture(beat.start, 0, scope, follow, null, edge ?? Infinity)
    const p = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 1))
    // The group the beat is in, and how far through it; then the turn within the group, and how far through that.
    const g = Math.min(groups.length - 1, Math.floor(p * groups.length))
    const part = groups[g]
    let within = Math.min(1, p * groups.length - g)
    let turn = part.first
    if (part.calls > 0) {
      const half = part.hand ? 0.5 : 0
      if (part.hand && within < half) within *= 2
      else {
        if (part.hand) within = Math.min(1, (within - half) * 2)
        const call = Math.min(part.calls - 1, Math.floor(within * part.calls))
        turn = part.first + (part.hand ? 1 : 0) + call
        within = Math.min(1, within * part.calls - call)
      }
    }
    const q = within
    // The beat is over: everything in it has arrived, and what rode behind its last turn has happened.
    const over = q >= 1 && turn === turns.length - 1
    let time = times[turn]
    let limit = reach[turn]
    if (over) {
      for (const [, i] of riding) {
        time = Math.max(time, this.start[i])
        limit = Math.max(limit, i)
      }
      if (edge !== undefined) limit = Math.max(limit, edge)
    }

    // Where each item of the beat is: before its moves, on one, between two, or past them. Each item's moves
    // are listed in the order they happened; one that rides behind turn t is told as turn t and a half.
    const spans = this.run.spans
    const mine = new Map<number, Array<[number, number]>>()
    const all: Array<[number, number]> = riding.map(([after, i]) => [after + 0.5, i])
    turns.forEach((moves, t) => moves.forEach((i) => all.push([t, i])))
    all.sort((a, b) => a[1] - b[1])
    for (const [t, i] of all) {
      const k = this.indexOf(spans[i].item)
      if (k < 0) continue
      const list = mine.get(k)
      if (list) list.push([t, i])
      else mine.set(k, [[t, i]])
    }
    const placed = new Map<number, Placed>()
    for (const [k, list] of mine) {
      let here = -1
      let before = -1
      let after = -1
      for (const [t, i] of list) {
        if (t === turn && !over) here = i
        else if (t < turn || (over && t <= turn + 0.5)) before = i
        else if (after < 0) after = i
      }
      const out: Placed = { mode: 'byTime', span: -1, q: 0, place: -1, ahead: -1, on: false }
      // By the clock its journey is over. It is not while a hop of it comes after the place the telling has come
      // to: the shapes that follow take no time, and their hops are a later beat's (or nobody's yet).
      const untold = this.ended[k] <= time ? this.hopAfter(k, limit) : -1
      out.on = untold >= 0
      if (here >= 0) {
        out.mode = 'moving'
        out.span = here
        out.q = q
        out.ahead = this.hopFrom(here)
      } else if (before >= 0) {
        const past = before
        const then = this.next[past]
        out.ahead = this.hopFrom(past)
        if (after < 0 && untold >= 0) {
          // It rests where it was before the first hop that is still to be told.
          const was = this.prev[untold]
          out.ahead = untold
          if ((this.kind[was] & 15) !== MOVE) {
            out.mode = 'rest'
            out.span = was
          } else {
            out.mode = 'restAt'
            out.span = was
            out.place = this.kind[was] & BACK ? this.linkFrom[this.place[was]] : this.linkTo[this.place[was]]
          }
        }
        // It has arrived, and its journey ended there: a call answered, a copy that became part of the work it joined.
        else if (after < 0 && this.ended[k] <= time) out.mode = 'gone'
        else if (then >= 0 && (this.kind[then] & 15) !== MOVE) {
          out.mode = 'rest'
          out.span = then
        } else if (then < 0 && this.ended[k] !== Infinity) out.mode = 'gone'
        else {
          out.mode = 'restAt'
          out.span = past
          out.place = this.kind[past] & BACK ? this.linkFrom[this.place[past]] : this.linkTo[this.place[past]]
        }
      } else {
        out.ahead = after
        const was = this.prev[after]
        if (was < 0) {
          // Before its first move: a piece of work that has entered is at the shape it sets out from; a call or a copy is not there yet.
          const from = this.kind[after] & BACK ? this.linkTo[this.place[after]] : this.linkFrom[this.place[after]]
          if (this.run.items[k].parent === null && this.born[k] <= time && from >= 0) {
            out.mode = 'restAt'
            out.span = after
            out.place = from
          } else out.mode = 'gone'
        } else if ((this.kind[was] & 15) === MOVE) {
          out.mode = 'restAt'
          out.span = was
          out.place = this.kind[after] & BACK ? this.linkTo[this.place[after]] : this.linkFrom[this.place[after]]
        } else if (this.start[was] <= time) {
          out.mode = 'rest'
          out.span = was
        }
      }
      placed.set(k, out)
    }
    return this.picture(time, 0, scope, follow, placed, limit)
  }

  /**
   * The picture at a moment. `limit` is given for the picture of a beat: the place in the record the telling has
   * come to. A hop after it has not been made, though it is made in the same instant (a hop takes no time, so
   * the clock alone cannot tell the answer that is back from the hop on that follows it): an item that is not
   * among the beat's own is where it was before its first such hop. Infinity: by the clock alone.
   */
  private picture(time: Seconds, glide: Seconds, scope: string, follow: number | undefined, placed: Map<number, Placed> | null, limit = Infinity): RunFrame {
    const run = this.run
    const items = run.items
    const spans = run.spans
    const view = this.viewOf(scope)
    const { rel } = view
    const { tally, shown, shownItem, shownCount, carrying, kind, place, start, aux, caseId, isCall } = this
    for (const at of view.stations) {
      tally[at * 4] = tally[at * 4 + 1] = tally[at * 4 + 2] = tally[at * 4 + 3] = 0
      shownCount[at * 3] = shownCount[at * 3 + 1] = shownCount[at * 3 + 2] = 0
    }
    for (const at of view.links) carrying[at] = 0

    const moving: MovingItem[] = []
    /** The followed work that rests somewhere: it is always among those drawn, with its true place in the line. */
    const followed: Array<{ at: number; doing: number; key: number; k: number; ahead: number }> = []
    /**
     * In the picture of a beat: what an item is called that has a hop it has not made here, though the hop is
     * made in the same instant (see `kindBefore`). Every other item: by the clock.
     */
    const told: Map<number, WorkKindId> | null = placed || limit < Infinity ? new Map() : null
    const kindOf = (k: number): WorkKindId => told?.get(k) ?? this.kindAt(items[k], time)

    /**
     * Counts an item at the shape it is at and keeps its place among those there. `drawn` false: it is on a
     * connector in this picture, still arriving, so it is counted and has its place but is not drawn at the
     * shape. What a shape is doing is what is true of it at the moment, however its work is drawn.
     */
    const rest = (k: number, at: number, doing: number, key: number, drawn: boolean): void => {
      const where = at < 0 ? 0 : rel[at]
      if (where === 0) return
      if (where > 1) {
        // Somewhere in the diagram inside a shape of this one: it shows at that shape, as being worked on.
        if (isCall[k] === 1) return
        at = where - 2
        doing = 1
        tally[at * 4 + 3]++
      }
      tally[at * 4 + doing]++
      if (drawn && follow !== undefined && caseId[k] === follow) followed.push({ at, doing, key, k, ahead: 0 })
      // Keep the twelve that have been here longest: the lowest span numbers, since spans are in order of start.
      const group = at * 3 + doing
      const base = group * MOST_AT_A_SHAPE
      let n = shownCount[group]
      if (n === MOST_AT_A_SHAPE) {
        if (key >= shown[base + n - 1]) return
        n--
      }
      let slot = n
      while (slot > 0 && shown[base + slot - 1] > key) {
        shown[base + slot] = shown[base + slot - 1]
        shownItem[base + slot] = shownItem[base + slot - 1]
        slot--
      }
      shown[base + slot] = key
      shownItem[base + slot] = drawn ? k : -1 - k
      shownCount[group] = n + 1
    }

    /** Draws an item on a connector of this diagram. False when the connector is in another diagram: the item is then drawn where it rests. */
    const move = (k: number, i: number, q: number): boolean => {
      const item = items[k]
      const at = place[i]
      if (rel[at] !== 1) return false
      const back = (kind[i] & BACK) !== 0
      const after = this.next[i]
      carrying[at]++
      const out: MovingItem = {
        item: item.id,
        case: item.case,
        kind: kindOf(k),
        edgeId: this.placeLocal[at],
        t: back ? 1 - q : q,
        back,
        call: item.call,
        count: time >= this.gathered[k] ? item.count : 1,
        lap: (after >= 0 ? spans[after].lap : undefined) ?? 1,
        followed: follow !== undefined && item.case === follow,
      }
      if (item.label !== undefined) out.label = item.label
      moving.push(out)
      return true
    }

    const visit = (k: number): void => {
      const special = placed?.get(k)
      if (special && special.mode !== 'byTime') {
        if (special.ahead >= 0) told?.set(k, this.kindBefore(k, special.ahead, time))
        if (special.mode === 'moving') {
          const onStage = move(k, special.span, special.q)
          // Counted where it is going, as on a time cursor: there by the record, still arriving on the stage.
          const then = this.next[special.span]
          if (then >= 0 && (kind[then] & 15) !== MOVE && (this.ended[k] > time || special.on)) rest(k, place[then], doingOf(kind[then]), then, !onStage)
        } else if (special.mode === 'rest') rest(k, place[special.span], doingOf(kind[special.span]), special.span, true)
        else if (special.mode === 'restAt') rest(k, special.place, 1, special.span, true)
      } else {
        let at = this.spanAt(k, time)
        if (at < 0) return
        // In the picture of a beat: a hop that comes after the place the telling has come to has not been made,
        // though it is made in the same instant. The item is where it was before the first such hop.
        let untold = -1
        for (let i = at; i > limit; i = this.prev[i]) if ((kind[i] & 15) === MOVE) untold = i
        if (untold >= 0) {
          told?.set(k, this.kindBefore(k, untold, time))
          at = this.prev[untold]
          if (at < 0) {
            // A piece of work that has entered and not set out yet is at the shape its first hop leaves; a call or a copy is not there yet.
            if (items[k].parent === null) rest(k, kind[untold] & BACK ? this.linkTo[place[untold]] : this.linkFrom[place[untold]], 1, untold, true)
            return
          }
        }
        const hop = aux[at]
        const gliding = hop >= 0 && glide > 0 && time - start[hop] < glide && move(k, hop, (time - start[hop]) / glide)
        if (untold < 0 && this.ended[k] <= time) return
        if ((kind[at] & 15) === MOVE) rest(k, kind[at] & BACK ? this.linkFrom[place[at]] : this.linkTo[place[at]], 1, at, !gliding)
        else rest(k, place[at], doingOf(kind[at]), at, !gliding)
      }
    }
    if (placed) for (const k of placed.keys()) visit(k)
    // In the picture of a beat an item that ends at this very moment may not have come to its end yet (its last
    // hop is untold): those are looked at too, from a hair before the moment.
    const from = limit < Infinity ? time - Math.max(1e-9, Math.abs(time) * 1e-12) : time - glide
    this.eachAlive(from, time, placed ? (k) => !placed.has(k) && visit(k) : visit)

    // The followed work's place among those that rest where it rests.
    if (followed.length > 0) {
      for (const one of followed) {
        const group = one.at * 3 + one.doing
        const base = group * MOST_AT_A_SHAPE
        const n = shownCount[group]
        let slot = -1
        for (let i = 0; i < n; i++) if (shownItem[base + i] === one.k) slot = i
        one.ahead = slot
      }
    }

    const resting: RestingItem[] = []
    const stations = new Map<ID, StationNow>()
    const give = [0, 0, 0]
    for (const at of view.stations) {
      const waiting = tally[at * 4]
      // Being worked on here, and the units of this shape that others hold: each is one of its workers.
      const working = tally[at * 4 + 1] + this.unitsAt(at, time)
      const held = tally[at * 4 + 2]
      // Twelve places shared fairly between the line, those being worked on and those held: none is crowded out.
      let room = MOST_AT_A_SHAPE
      let groups = [0, 1, 2].filter((g) => shownCount[at * 3 + g] > 0)
      give[0] = give[1] = give[2] = 0
      while (groups.length > 0) {
        const share = Math.floor(room / groups.length)
        const small = groups.filter((g) => shownCount[at * 3 + g] <= share)
        if (small.length === 0) {
          let spare = room - share * groups.length
          for (const g of groups) give[g] = share + (spare-- > 0 ? 1 : 0)
          break
        }
        for (const g of small) {
          give[g] = shownCount[at * 3 + g]
          room -= give[g]
        }
        groups = groups.filter((g) => !small.includes(g))
      }
      let oldest = 0
      for (let doing = 0; doing < 3; doing++) {
        const base = (at * 3 + doing) * MOST_AT_A_SHAPE
        if (doing === 0 && shownCount[at * 3] > 0) oldest = Math.max(0, time - start[shown[base]])
        for (let slot = 0; slot < give[doing]; slot++) {
          // One that is still arriving keeps its place and is drawn on its connector.
          if (shownItem[base + slot] >= 0) resting.push(this.restingItem(shownItem[base + slot], at, doing, slot, shown[base + slot], time, follow, kindOf(shownItem[base + slot])))
        }
        for (const one of followed) {
          if (one.at !== at || one.doing !== doing || (one.ahead >= 0 && one.ahead < give[doing])) continue
          // Further back than those drawn: its place is counted, not looked up.
          let ahead = one.ahead
          if (ahead < 0) {
            ahead = 0
            this.eachAlive(time, time, (k) => {
              if (k === one.k || this.ended[k] <= time) return
              const i = this.spanAt(k, time)
              if (i >= 0 && i < one.key && place[i] === at && doingOf(kind[i]) === doing && (kind[i] & 15) !== MOVE) ahead++
            })
          }
          resting.push(this.restingItem(one.k, at, doing, ahead, one.key, time, follow, kindOf(one.k)))
        }
      }

      const station = this.graph.stations.get(this.placeId[at])
      const done = this.ends[at]
      done.settle()
      const finished = countUpTo(done.times, time)
      const begun = countUpTo(this.begins[at], time)
      let stirred: number | null = begun > 0 ? this.begins[at][begun - 1] : null
      let last: StationNow['last'] = null
      if (finished > 0) {
        const told = done.refs[finished - 1]
        last = { outcome: (told >= 0 ? spans[told].outcome : undefined) ?? 'done', time: done.times[finished - 1] }
        if (stirred === null || last.time > stirred) stirred = last.time
      }
      let workers = 0
      let closed = false
      // Stopped: its zone is over budget, and nothing else (the specification's 3.2, correction b).
      let stopped = this.overBudgetAt[at] <= time
      const watching = this.watchers[at]
      if (watching && !stopped) for (const h of watching) if (this.overBudget(h, time)) stopped = true
      if (station) {
        const shifts = this.shiftsAt(at, station)
        const hours = hoursAt(station, shifts, time)
        workers = workersAt(station, shifts, time)
        // Closed: switched off for a while (a fault, a kill switch, a person who is away), or outside the hours it keeps.
        closed = hours === 'closed' || (hours === 'office' && !officeOpenAt(run, this.graph.office, time))
      }
      const state: StationNow['state'] = stopped ? 'stopped' : closed ? 'closed' : workers > 0 && working >= workers && waiting > 0 ? 'full' : waiting + working + held > 0 ? 'busy' : 'idle'
      stations.set(this.placeLocal[at], {
        waiting,
        working,
        held,
        inside: tally[at * 4 + 3],
        load: workers > 0 ? Math.min(1, working / workers) : 0,
        state,
        oldest,
        finished,
        last,
        stirred,
      })
    }

    const links = new Map<ID, LinkNow>()
    for (const at of view.links) {
      const passed = countUpTo(this.begins[at], time)
      links.set(this.placeLocal[at], { carrying: carrying[at], passed, holding: this.unitsAt(at, time), stirred: passed > 0 ? this.begins[at][passed - 1] : null })
    }
    return { time, moving, resting, stations, links, counts: this.countsAt(time) }
  }

  private restingItem(k: number, at: number, doing: number, slot: number, key: number, time: number, follow: number | undefined, kind: WorkKindId): RestingItem {
    const item = this.run.items[k]
    const span = this.run.spans[key]
    // An item shown at a doorway because it is inside it, or at the end of a hop with nothing recorded there yet, has no span at this shape.
    const own = span.kind !== 'move' && this.place[key] === at
    const out: RestingItem = {
      item: item.id,
      case: item.case,
      kind,
      nodeId: this.placeLocal[at],
      doing: DOING[doing],
      slot,
      since: this.start[key],
      call: item.call,
      count: time >= this.gathered[k] ? item.count : 1,
      lap: (span.kind !== 'move' ? span.lap : undefined) ?? 1,
      followed: follow !== undefined && item.case === follow,
    }
    if (own && doing === 2 && span.reason !== undefined) out.reason = span.reason
    return out
  }

  /** The counts of the whole run so far, by search. */
  private countsAt(time: Seconds): RunFrame['counts'] {
    const ends = this.caseEnds
    ends.settle()
    if (this.caseSums.length < (ends.times.length + 1) * 3) this.caseSums = grown(this.caseSums, (ends.times.length + 1) * 3)
    for (let i = ends.stale; i < ends.times.length; i++) {
      for (let fate = 0; fate < 3; fate++) this.caseSums[(i + 1) * 3 + fate] = this.caseSums[i * 3 + fate] + (ends.refs[i] % 4 === fate ? 1 : 0)
    }
    ends.stale = ends.times.length
    const spent = this.spent
    spent.settle()
    if (this.spentCost.length < spent.times.length + 1) {
      this.spentCost = grown(this.spentCost, spent.times.length + 1)
      this.spentTokens = grown(this.spentTokens, spent.times.length + 1)
    }
    for (let i = spent.stale; i < spent.times.length; i++) {
      const span = this.run.spans[spent.refs[i]]
      this.spentCost[i + 1] = this.spentCost[i] + (span.cost ?? 0)
      this.spentTokens[i + 1] = this.spentTokens[i] + (span.tokens ?? 0)
    }
    spent.stale = spent.times.length
    const over = countUpTo(ends.times, time)
    const paid = countUpTo(spent.times, time)
    const started = this.bornInOrder ? countUpTo(this.rootBorn, time) : this.rootBorn.reduce((n, born) => n + (born <= time ? 1 : 0), 0)
    const done = this.caseSums[over * 3]
    const failed = this.caseSums[over * 3 + 1]
    const dropped = this.caseSums[over * 3 + 2]
    // The money of a span counts when it closes; what the spans still under way carry, when the record ends.
    const atEnd = time >= this.frontier
    return {
      started,
      done,
      failed,
      dropped,
      inside: started - done - failed - dropped,
      cost: this.spentCost[paid] + (atEnd ? this.openCost : 0),
      tokens: this.spentTokens[paid] + (atEnd ? this.openTokens : 0),
    }
  }

  /* ------------------------------------------------------------------ beats */

  beats(opts?: { case?: number; calls?: 'each' | 'grouped' }): readonly Beat[] {
    this.sync()
    const told = (this.run.scenario.steps?.length ?? 0) > 0 && opts?.case === undefined
    const calls = opts?.calls ?? 'grouped'
    const key = told ? 'told' : `${opts?.case ?? 'first'}|${calls}`
    let beats = this.beatMemo.get(key)
    if (!beats) {
      beats = told ? this.toldBeats() : this.caseBeats(opts?.case ?? this.firstCase(), calls)
      this.beatMemo.set(key, beats)
    }
    return beats
  }

  private firstCase(): number {
    for (const item of this.run.items) if (item.parent === null) return item.case
    return -1
  }

  /** What a shape is called: as the run has it (`FactoryRun.names`: a run can be read on a drawing that has changed), then as the graph has it. */
  private label(at: number): string {
    if (at < 0) return 'the next shape'
    const id = this.placeId[at]
    const station = this.graph.stations.get(id)
    return this.run.names?.[id]?.trim() || station?.label.trim() || station?.concept || this.placeLocal[at]
  }

  /** A beat from its moves: what to light, which diagram to show, when it begins. */
  private makeBeat(index: number, moves: number[], floor: Seconds, words: { title: string; say: string; step?: ID; steps?: ID[]; at?: NodeRef; scope?: string }): Beat {
    const spans = this.run.spans
    const scope = moves.length > 0 ? this.placeScope[this.place[moves[0]]] : (words.scope ?? '')
    const nodes = new Set<ID>()
    const edges = new Set<ID>()
    for (const i of moves) {
      const at = this.place[i]
      if (this.placeScope[at] !== scope) continue
      edges.add(this.placeLocal[at])
      for (const end of [this.linkFrom[at], this.linkTo[at]]) if (end >= 0) nodes.add(this.placeLocal[end])
    }
    if (words.at) nodes.add(words.at.node)
    const beat: Beat = {
      index,
      // The steps told in it: its own, then those with no caption that are told with it (4.6). None for a beat no story tells.
      steps: words.steps ?? (words.step === undefined ? [] : [words.step]),
      title: words.title,
      say: words.say,
      start: moves.length > 0 ? Math.max(floor, this.start[moves[0]]) : floor,
      end: 0,
      scope,
      nodes: [...nodes],
      edges: [...edges],
      moves: moves.map((i) => spans[i].id),
    }
    if (words.step !== undefined) beat.step = words.step
    return beat
  }

  /**
   * Lights what steps name under `lights` in the diagram of the beat that tells them, beside what the work
   * touches there: each thing once, and only what the graph holds in that diagram. A lit connector does not
   * light its two ends.
   */
  private lightBeat(beat: Beat, steps: readonly ScenarioStep[]): void {
    if (!steps.some((step) => Array.isArray(step.lights) && step.lights.length > 0)) return
    const diagram = this.diagramOf(beat.scope)
    if (diagram === undefined) return
    const named = lightsOf(steps, diagram)
    const nodes = named.nodes.filter((id) => !beat.nodes.includes(id) && this.graph.stations.has(stationIdOf(id, beat.scope)))
    const links = named.edges.flatMap((id) => (beat.edges.includes(id) ? [] : (this.graph.links.get(stationIdOf(id, beat.scope)) ?? [])))
    if (nodes.length === 0 && links.length === 0) return
    const ends = links.flatMap((link): [ID, ID][] => {
      const [from, to] = [this.graph.stations.get(link.from), this.graph.stations.get(link.to)]
      return from && to ? [[from.nodeId, to.nodeId]] : []
    })
    const edges = links.map((link) => link.edgeId)
    beat.nodes = [...beat.nodes, ...nodes]
    beat.edges = [...beat.edges, ...edges]
    beat.lights = { nodes, edges, ends }
  }

  /** The id of the diagram that a beat names by its scope: null the main one; undefined where that diagram holds no shape. */
  private diagramOf(scope: StationId): ID | null | undefined {
    if (scope === '') return null
    for (const station of this.graph.stations.values()) if (station.parent === scope) return station.diagram
    return undefined
  }

  /** Each beat lasts until the next begins; the last one to the end of the run. */
  private closeBeats(beats: Beat[]): readonly Beat[] {
    const end = recordEnd(this.run)
    for (let i = 0; i < beats.length; i++) beats[i].end = i + 1 < beats.length ? beats[i + 1].start : Math.max(end, beats[i].start)
    return beats
  }

  /**
   * The beats of a told scenario, in the order they are told: one for each step, except that a step that has
   * hops and no caption (`say` empty after trimming) is told in the beat of the step before it (the
   * specification's 4.6, "folded steps"). Its moves join that beat after the earlier ones, and `steps` lists
   * both; `step`, the title and the caption stay the first step's. So a path of seventeen connectors can be told
   * in twelve stops, and every hop is in exactly one beat.
   *
   * What never folds: the first step (there is no beat before it); a caption with no hops (it is a stop of its
   * own, whatever it says); and a step whose hops are in another diagram than the beat's, since a beat shows one
   * diagram: it begins a beat of its own, with no words.
   */
  private toldBeats(): readonly Beat[] {
    /** What is told in one beat: the steps, their moves in the order of the steps, and the words of the first. */
    const told: Array<{ steps: ScenarioStep[]; moves: number[]; scope: string }> = []
    let scope = ''
    for (const step of this.run.scenario.steps) {
      const moves = this.stepMoves.get(step.id) ?? []
      const last = told[told.length - 1]
      const silent = (step.hops?.length ?? 0) > 0 && (step.say ?? '').trim() === ''
      if (last && silent && (moves.length === 0 || this.placeScope[this.place[moves[0]]] === last.scope)) {
        last.steps.push(step)
        for (const i of moves) last.moves.push(i)
        continue
      }
      // The diagram of the beat: that of its first move; of what a caption points at; else the one before.
      let stepScope = scope
      if (moves.length > 0) stepScope = this.placeScope[this.place[moves[0]]]
      else if (step.at) {
        for (const station of this.graph.stations.values()) {
          if (station.nodeId === step.at.node && (station.diagram ?? undefined) === step.at.diagram) {
            stepScope = station.parent ?? ''
            break
          }
        }
      }
      told.push({ steps: [step], moves: [...moves], scope: stepScope })
      scope = stepScope
    }
    const beats: Beat[] = []
    let floor = 0
    for (const one of told) {
      const step = one.steps[0]
      const beat = this.makeBeat(beats.length, one.moves, floor, {
        title: step.title?.trim() || firstWords(step.say ?? ''),
        say: step.say ?? '',
        step: step.id,
        steps: one.steps.map((each) => each.id),
        // What a caption points at is lit with it, also when a step with no words of its own moves in its beat.
        at: (this.stepMoves.get(step.id)?.length ?? 0) === 0 ? step.at : undefined,
        scope: one.scope,
      })
      this.lightBeat(beat, one.steps)
      beats.push(beat)
      floor = beat.start
      // A caption that follows shows the factory as this beat left it.
      for (const i of one.moves) if (this.start[i] > floor) floor = this.start[i]
    }
    return this.closeBeats(beats)
  }

  /** One beat for each hop of a piece of work; its calls in the beat of the hop that led to them, or each in a beat of its own. */
  private caseBeats(caseId: number, calls: 'each' | 'grouped'): readonly Beat[] {
    const items = this.run.items
    const spans = this.run.spans
    const groups: Array<{ moves: number[]; handOff: boolean; from: number }> = []
    /** The beat an item's next move belongs in. */
    const current = new Map<number, number>()
    const worker = (k: number): number => {
      for (let hops = 0; hops < 64 && items[k].call && items[k].parent !== null; hops++) {
        const parent = this.indexOf(items[k].parent as number)
        if (parent < 0) break
        k = parent
      }
      return k
    }
    for (let i = this.caseSpans.first(caseId); i >= 0; i = this.caseSpans.next(i)) {
      if ((this.kind[i] & 15) !== MOVE) continue
      const k = this.indexOf(spans[i].item)
      if (k < 0) continue
      const back = (this.kind[i] & BACK) !== 0
      const from = back ? this.linkTo[this.place[i]] : this.linkFrom[this.place[i]]
      const last = groups[groups.length - 1]
      if (!items[k].call) {
        // A split: the work and its copies leave one shape at one moment, and are one beat.
        const split = last && last.handOff && last.from === from && this.start[last.moves[0]] === this.start[i] && !last.moves.some((m) => spans[m].item === spans[i].item)
        if (split) last.moves.push(i)
        else groups.push({ moves: [i], handOff: true, from })
        current.set(k, groups.length - 1)
        continue
      }
      const owner = worker(k)
      let at: number | undefined
      if (back) at = current.get(k) ?? current.get(owner)
      else if (calls === 'grouped') at = current.get(owner)
      if (at === undefined) {
        groups.push({ moves: [], handOff: false, from })
        at = groups.length - 1
        // Whoever asked is now waiting on this beat: their answers come back in it.
        for (let up = k, hops = 0; hops < 64; hops++) {
          current.set(up, at)
          const parent = items[up].parent
          if (!items[up].call || parent === null) break
          up = this.indexOf(parent)
          if (up < 0) break
        }
      }
      groups[at].moves.push(i)
      current.set(k, at)
    }
    const beats: Beat[] = []
    let floor = 0
    for (const group of groups) {
      const first = group.moves[0]
      const k = this.indexOf(spans[first].item)
      const kind = this.graph.kinds.get(this.kindAt(items[k], this.start[first]))?.name ?? 'work'
      const from = this.label(group.from)
      const back = (this.kind[first] & BACK) !== 0
      const to = group.moves.filter((i) => !items[this.indexOf(spans[i].item)].call || !group.handOff).map((i) => this.label(this.kind[i] & BACK ? this.linkFrom[this.place[i]] : this.linkTo[this.place[i]]))
      const words = group.handOff
        ? group.moves.length > 1 && to.length > 1
          ? { title: `To ${listOf(to)}`, say: `The ${kind} goes on from ${from} to ${listOf(to)}, a copy to each.` }
          : { title: `To ${to[0]}`, say: `The ${kind} goes from ${from} to ${to[0]}.` }
        : back
          ? { title: `An answer for ${to[0]}`, say: `The answer goes back to ${to[0]}.` }
          : { title: `${from} asks ${to[0]}`, say: `${from} asks ${to[0]}: a ${kind}.` }
      const beat = this.makeBeat(beats.length, group.moves, floor, words)
      beats.push(beat)
      floor = beat.start
    }
    return this.closeBeats(beats)
  }

  beatAt(time: Seconds, opts?: { case?: number }): number {
    const beats = this.beats(opts)
    let low = 0
    let high = beats.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (beats[middle].start <= time) low = middle + 1
      else high = middle
    }
    return low - 1
  }

  /* ------------------------------------------------------------------ stops */

  /** The moments worth stopping at, in order: every hop, every outcome, every mark; of the whole run or of one piece of work. */
  private stops(caseId: number | undefined): Float64Array {
    const key = caseId ?? -1
    let stops = this.stopMemo.get(key)
    if (stops) return stops
    const spans = this.run.spans
    const times: number[] = []
    const take = (i: number): void => {
      if ((this.kind[i] & 15) === MOVE) times.push(this.start[i])
      else if (spans[i].outcome !== undefined) times.push(Math.max(spans[i].end, this.start[i]))
    }
    if (caseId === undefined) for (let i = 0; i < this.spanCount; i++) take(i)
    else for (let i = this.caseSpans.first(caseId); i >= 0; i = this.caseSpans.next(i)) take(i)
    for (const mark of this.run.marks ?? []) {
      if (caseId === undefined || mark.item === undefined) times.push(mark.time)
      else if (this.run.items[this.indexOf(mark.item)]?.case === caseId) times.push(mark.time)
    }
    const sorted = Float64Array.from(times).sort()
    let kept = 0
    for (let i = 0; i < sorted.length; i++) if (i === 0 || sorted[i] !== sorted[kept - 1]) sorted[kept++] = sorted[i]
    stops = sorted.subarray(0, kept)
    this.stopMemo.set(key, stops)
    return stops
  }

  nextStop(time: Seconds, direction: 1 | -1, caseId?: number): Seconds | null {
    this.sync()
    const stops = this.stops(caseId)
    if (direction === 1) {
      const at = countUpTo(stops, time)
      return at < stops.length ? stops[at] : null
    }
    const at = countBefore(stops, time) - 1
    return at >= 0 ? stops[at] : null
  }

  /* ------------------------------------------------------- a case, a place */

  /**
   * Every piece of work, in order of entering (docs/design/ai-factory-spec.md, 4.2): read in one pass over the
   * spans for the record as it stands, remembered, and read again when the record has grown.
   *
   * - `number`: its place in the order of entering, from 1. `name`: what the scenario's start calls it (a
   *   start's `label` names the first piece of work of that start and no other, 3.1), else the label its own
   *   item carries, else the kind it ended as, with a capital, and its number: "Pull request 27".
   * - `lead`: see `leadOf`. One piece of work in a run, none in a tour.
   * - `source`: the shape of its first span. `at`: where it ended, or where it is. `fate`, `ended`, `outcome`,
   *   `endedAs` and `flawed` are those of the item it became part of in the end (`finalItem`): work that was
   *   merged counts by what became of the piece of work it joined.
   * - `time`: where its time went, from `caseTimes` of measures.ts, which `RunTotals.time` is the average of
   *   (one code path); all 0 for a piece of work that is not in its map.
   * - `cost`, `tokens`: the sums of its items, its calls and copies included.
   * - `touches`, `laps`: the visits a person worked at, and the arrivals at a shape it had been to before,
   *   counted as `RunTotals.touches` and `RunTotals.laps` count them, so that the rows add up to the totals.
   */
  cases(): readonly CaseSummary[] {
    this.sync()
    if (this.casesVersion === this.version) return this.casesMemo
    const run = this.run
    const items = run.items
    const roots: number[] = []
    let inOrder = true
    for (let k = 0; k < this.itemCount; k++) {
      if (items[k].parent !== null) continue
      if (roots.length > 0 && this.born[k] < this.born[roots[roots.length - 1]]) inOrder = false
      roots.push(k)
    }
    // A record the engine made lists its work as it entered; one that does not is put in that order.
    if (!inOrder) roots.sort((a, b) => this.born[a] - this.born[b] || a - b)
    /** The shape an item's first or last span is at; for a span along a connector, where it starts or where it leads. */
    const placeAt = (k: number, last: boolean): number => {
      const i = k < 0 ? -1 : last ? this.lastSpan[k] : this.firstSpan[k]
      if (i < 0) return -1
      const at = this.place[i]
      if (!this.placeIsLink[at]) return at
      return last ? this.hopTo(i, k) : (this.kind[i] & BACK) === 0 ? this.linkFrom[at] : this.linkTo[at]
    }
    const sources = roots.map((k) => placeAt(k, false))
    const { lead, named } = this.leadOf(roots, sources)
    const { touches, laps } = this.visitCounts()
    const times = caseTimes(run, this.graph)
    /** What comes before the number in the name of work that ended as a kind: the kind's name with a capital, made once a kind. */
    const calledBy = new Map<WorkKindId, string>()
    const called = (endedAs: WorkKindId): string => {
      let before = calledBy.get(endedAs)
      if (before === undefined) {
        const said = this.graph.kinds.get(endedAs)?.name ?? endedAs
        calledBy.set(endedAs, (before = `${said.charAt(0).toUpperCase()}${said.slice(1)} `))
      }
      return before
    }
    const out: CaseSummary[] = []
    for (let r = 0; r < roots.length; r++) {
      const k = roots[r]
      const item = items[k]
      const end = finalItem(run, item, this.indexOf)
      const kind = item.kinds[0]?.[1] ?? 'task'
      const endedAs = end.kinds[end.kinds.length - 1]?.[1] ?? kind
      const number = r + 1
      const fate = end.fate === 'done' || end.fate === 'failed' || end.fate === 'dropped' ? end.fate : 'open'
      const source = sources[r] < 0 ? '' : this.placeId[sources[r]]
      const at = placeAt(this.indexOf(end.id), true)
      let cost = 0
      let tokens = 0
      for (let j = this.caseItems.first(item.case); j >= 0; j = this.caseItems.next(j)) {
        cost += items[j].cost
        tokens += items[j].tokens
      }
      out.push({
        case: item.case,
        number,
        name: named.get(k) || item.label?.trim() || `${called(endedAs)}${number}`,
        lead: k === lead,
        kind,
        endedAs,
        source,
        born: this.born[k],
        ended: fate === 'open' ? null : end.ended,
        fate,
        at: at < 0 ? source : this.placeId[at],
        outcome: end.outcome,
        time: times.get(item.case) ?? emptyTimeSplit(),
        cost,
        tokens,
        touches: touches[k],
        laps: laps[k],
        flawed: end.flawed === true,
      })
    }
    this.casesMemo = out
    this.casesVersion = this.version
    return out
  }

  /**
   * Which piece of work is the scenario's lead (2.3, 4.2), and which pieces of work a start names: by the place
   * in `run.items` of the item that entered.
   *
   * The lead is the first piece of work the scenario sends: one of `starts[0]`, or with nothing listed one piece
   * of work at 0, at the shape the first step leaves (a told scenario) or else at the first entry. The record
   * has no field for it: the engine makes the lead before anything else that arrives at
   * its shape at its moment, so it is the first piece of work in the record that entered there then. A tour has
   * none. The same rule finds the first piece of work of every start that has a `label`.
   *
   * `run.scenario` lists what a person sent while watching among its starts, after the scenario's own, and
   * `FactoryRun.sent` says how many of them those are; a record without it says that none was sent
   * ("Absent: none"), so every start it lists is the scenario's own. A start's label names the first
   * piece of work of that start and no other (3.1): not the others of its `count`, and not work a story sends
   * from the same shape at the same moment (T5).
   *
   * A record with no piece of work at the lead's shape at its moment (one worked out before the lead was in every
   * run; a start that names a shape that takes no part) has the first piece of work that entered as its lead,
   * once the record has reached that moment: "one piece of work in a run".
   */
  private leadOf(roots: readonly number[], sources: readonly number[]): { lead: number; named: Map<number, string> } {
    const run = this.run
    const scenario = run.scenario
    const items = run.items
    const named = new Map<number, string>()
    if (roots.length === 0) return { lead: -1, named }
    const starts = scenario.starts ?? []
    const placeOfRef = (ref: NodeRef | undefined): number => {
      if (!ref) return -1
      const diagram = ref.diagram ?? null
      const main = this.graph.stations.get(ref.node)
      if (main && main.nodeId === ref.node && main.diagram === diagram) return this.stationPlace.get(main.id) ?? -1
      for (const station of this.graph.stations.values()) if (station.nodeId === ref.node && station.diagram === diagram) return this.stationPlace.get(station.id) ?? -1
      return -1
    }
    // Where each start enters and when, and where the one piece of work of a scenario that lists nothing does.
    const startPlace = starts.map((start) => placeOfRef(start?.at))
    const startWhen = starts.map((start) => Math.max(0, start?.when ?? 0))
    const first = openingOf(this.graph, scenario.steps ?? []) ?? this.graph.entries[0]
    const usual = first === undefined ? -1 : (this.stationPlace.get(first) ?? -1)
    // The pieces of work that entered at those shapes at those moments, in the order the record has them.
    const wanted = new Map<number, Map<number, number[]>>()
    const want = (place: number, when: number): number[] | undefined => {
      if (place < 0) return undefined
      let moments = wanted.get(place)
      if (!moments) wanted.set(place, (moments = new Map()))
      let list = moments.get(when)
      if (!list) moments.set(when, (list = []))
      return list
    }
    const atUsual = want(usual, 0)
    starts.forEach((_, j) => want(startPlace[j], startWhen[j]))
    for (let r = 0; r < roots.length; r++) wanted.get(sources[r])?.get(items[roots[r]].born)?.push(roots[r])

    // The starts a person sent while watching are the last ones listed: the record says how many, and none when it says nothing.
    const byHand = typeof run.sent === 'number' && run.sent >= 0 ? Math.min(starts.length, Math.floor(run.sent)) : 0
    const tour = isTour(byHand === 0 ? scenario : { ...scenario, starts: starts.slice(0, starts.length - byHand) })
    // Did the scenario list nothing itself? Then its one piece of work was made at the first entry at 0, before the
    // work a person sent and before work a story sends from that shape (T5).
    const alone = starts.length === byHand

    // The first piece of work of each start that has a label; the one piece of work of the scenario comes before them.
    const taken = new Map<number[], number>()
    if (alone && !tour && atUsual) taken.set(atUsual, 1)
    starts.forEach((start, j) => {
      const list = wanted.get(startPlace[j])?.get(startWhen[j])
      if (!list) return
      const offset = taken.get(list) ?? 0
      taken.set(list, offset + Math.max(1, Math.floor(start?.count ?? 1)))
      const label = start?.label?.trim()
      if (label && offset < list.length) named.set(list[offset], label)
    })

    if (tour) return { lead: -1, named }
    const listed = alone ? null : leadStart(scenario)
    const there = listed ? wanted.get(startPlace[0])?.get(startWhen[0]) : atUsual
    if (there && there.length > 0) return { lead: there[0], named }
    return { lead: this.frontier >= (listed ? startWhen[0] : 0) ? roots[0] : -1, named }
  }

  /**
   * For each piece of work, by the place of the item that entered: how often a person was needed (`touches`)
   * and how often it came to a shape it had been to before (`laps`), in one pass over the spans. Counted as
   * `tallyRun` of measures.ts counts `RunTotals.touches` and `RunTotals.laps`, visit by visit: a visit is the
   * spans of one item at one shape with one lap; it is a touch when a person works in it (not at a shape with a
   * diagram inside, where the work is done inside); it is a lap when its spans say a lap beyond the first, or,
   * for a visit that left no span, when the same work, or the work it is a copy of, has come to that shape before.
   */
  private visitCounts(): { touches: Int32Array; laps: Int32Array } {
    const run = this.run
    const items = run.items
    const spans = run.spans
    const count = this.itemCount
    const total = this.spanCount
    const { kind, place, next } = this
    const touches = new Int32Array(count)
    const laps = new Int32Array(count)
    // The shapes some work came to and left no span at: only there must it be kept who has been.
    const passOf = new Int32Array(this.placeId.length).fill(-1)
    let passes = 0
    const ownerOf = new Int32Array(total)
    for (let i = 0; i < total; i++) {
      const k = (kind[i] & 15) === UNIT ? -1 : this.indexOf(spans[i].item)
      ownerOf[i] = k
      if (k < 0 || (kind[i] & 15) !== MOVE) continue
      const to = this.hopTo(i, k)
      if (to < 0 || passOf[to] >= 0) continue
      const then = next[i]
      if (!(then >= 0 && (kind[then] & 15) !== MOVE && place[then] === to)) passOf[to] = passes++
    }
    const words = (passes + 31) >> 5
    const been = new Int32Array(count * words)
    const begun = new Uint8Array(words > 0 ? count : 0)
    const visitPlace = new Int32Array(count).fill(-1)
    const visitLap = new Int32Array(count)
    const touched = new Uint8Array(count)
    for (let i = 0; i < total; i++) {
      const k = ownerOf[i]
      if (k < 0) continue
      const span = spans[i]
      const root = this.indexOf(span.case)
      if (words > 0 && begun[k] === 0) {
        begun[k] = 1
        // A copy made at a split goes on with the laps of the work it is a copy of.
        const whole = items[k].call || items[k].parent === null ? -1 : this.indexOf(items[k].parent as number)
        if (whole >= 0) for (let w = 0; w < words; w++) been[k * words + w] = been[whole * words + w]
      }
      const at = place[i]
      if ((kind[i] & 15) === MOVE) {
        visitPlace[k] = -1
        const to = this.hopTo(i, k)
        const pass = to < 0 ? -1 : passOf[to]
        if (pass < 0) continue
        const word = k * words + (pass >> 5)
        const bit = 1 << (pass & 31)
        const then = next[i]
        const stayed = then >= 0 && (kind[then] & 15) !== MOVE && place[then] === to
        if (!stayed && (been[word] & bit) !== 0 && root >= 0) laps[root]++
        been[word] |= bit
        continue
      }
      const lap = span.lap ?? 0
      if (visitPlace[k] !== at || visitLap[k] !== lap) {
        visitPlace[k] = at
        visitLap[k] = lap
        touched[k] = 0
        if (lap > 1 && root >= 0) laps[root]++
        if (passOf[at] >= 0) been[k * words + (passOf[at] >> 5)] |= 1 << (passOf[at] & 31)
      }
      if ((kind[i] & 15) !== WORK) continue
      if (this.placeDoor[at]) {
        // A shape with a diagram inside: its one span covers the journey inside, and its visit ends with it.
        visitPlace[k] = -1
        continue
      }
      if (touched[k] === 0 && (span.by ?? this.graph.stations.get(this.placeId[at])?.by) === 'person') {
        touched[k] = 1
        if (root >= 0) touches[root]++
      }
    }
    return { touches, laps }
  }

  caseOf(caseId: number): { items: readonly RunItem[]; spans: readonly RunSpan[] } {
    this.sync()
    const items = this.run.items
    const spans = this.run.spans
    return { items: this.caseItems.of(caseId).map((k) => items[k]), spans: this.caseSpans.of(caseId).map((i) => spans[i]) }
  }

  /**
   * The items at a shape (in line, being worked on, held) or on a connector at a moment. A hop takes no
   * scenario time, so on a connector these are the items that travel it at exactly that moment, which is where
   * `nextStop` lands; not those a picture still draws gliding along it.
   */
  itemsAt(where: StationId | LinkId, time: Seconds): readonly RunItem[] {
    this.sync()
    const items = this.run.items
    const out: RunItem[] = []
    const station = this.stationPlace.get(where)
    const link = this.linkPlace.get(where)
    if (station !== undefined) {
      // Those that rest at the shape at that moment: in line, being worked on, held.
      this.eachAlive(time, time, (k) => {
        if (this.ended[k] <= time) return
        const i = this.spanAt(k, time)
        if (i >= 0 && (this.kind[i] & 15) !== MOVE && this.place[i] === station) out.push(items[k])
      })
    }
    if (link !== undefined) {
      // A hop takes no time: those on a connector at a moment are those that travel it at that very moment.
      const spans = this.run.spans
      const moves = this.begins[link]
      const first = countBefore(moves, time)
      const last = countUpTo(moves, time)
      if (last > first) {
        for (let i = countBefore(this.start.subarray(0, this.spanCount), time); i < this.spanCount && this.start[i] === time; i++) {
          if ((this.kind[i] & 15) === MOVE && this.place[i] === link) {
            const k = this.indexOf(spans[i].item)
            if (k >= 0 && !out.includes(items[k])) out.push(items[k])
          }
        }
      }
    }
    return out.sort((a, b) => a.id - b.id)
  }

  /* ----------------------------------------------------------------- series */

  series(measure: 'waiting' | 'working' | 'finished' | 'cost' | 'inside', at: StationId | null, slices: number): number[] {
    this.sync()
    const count = Number.isFinite(slices) ? Math.max(0, Math.floor(slices)) : 0
    const key = `${measure}|${at ?? ''}|${at === null}|${count}`
    const known = this.seriesMemo.get(key)
    if (known) return known.slice()
    const out = new Array<number>(count).fill(0)
    const end = recordEnd(this.run)
    const where = at === null ? -1 : (this.stationPlace.get(at) ?? -2)
    if (count === 0 || !(end > 0) || where === -2) return out
    const width = end / count
    const slice = (time: number): number => Math.min(count - 1, Math.max(0, Math.floor(time / width)))
    const spans = this.run.spans

    if (measure === 'finished') {
      if (where >= 0) {
        const done = this.ends[where]
        done.settle()
        for (const time of done.times) out[slice(time)]++
      } else {
        this.caseEnds.settle()
        this.caseEnds.times.forEach((time, i) => {
          if (this.caseEnds.refs[i] % 4 === 0) out[slice(time)]++
        })
      }
    } else if (measure === 'cost') {
      this.spent.settle()
      this.spent.times.forEach((time, i) => {
        const span = spans[this.spent.refs[i]]
        if (where < 0 || this.place[this.spent.refs[i]] === where) out[slice(time)] += span.cost ?? 0
      })
    } else {
      // How many there were on average in each slice: the time spent, shared out over the slices it fell in.
      // The slices a stretch covers from end to end are counted in whole numbers, and what it has of its first
      // and last slice is never taken as less than nothing: so no slice comes out below zero, and one in which
      // nothing waited is exactly 0.
      const whole = new Int32Array(count + 1)
      const stretch = (from: number, to: number): void => {
        const a = Math.max(0, from)
        const b = Math.min(end, to)
        if (!(b > a)) return
        const first = slice(a)
        const last = slice(b)
        if (first === last) {
          out[first] += b - a
          return
        }
        out[first] += Math.max(0, (first + 1) * width - a)
        out[last] += Math.max(0, b - last * width)
        whole[first + 1]++
        whole[last]--
      }
      if (measure === 'inside' && where < 0) {
        // Pieces of work in the factory: from entering to their end.
        const items = this.run.items
        for (let k = 0; k < this.itemCount; k++) {
          if (items[k].parent !== null) continue
          const last = finalItem(this.run, items[k], this.indexOf)
          stretch(items[k].born, last.ended ?? end)
        }
      } else {
        for (let i = 0; i < this.spanCount; i++) {
          const code = this.kind[i] & 15
          if (code === MOVE || (where >= 0 && this.place[i] !== where)) continue
          // Waiting: in line, or held for anything but an answer; not what a waiting place holds on purpose (R6: a timer).
          if (measure === 'waiting' ? code !== WAIT && code !== HOLD : measure === 'working' ? code !== WORK && code !== UNIT : false) continue
          if (code === UNIT) {
            // In use until it was given back; to the end of the record while it is still held.
            stretch(this.start[i], this.unitGiven.get(i) ?? end)
            continue
          }
          const k = this.indexOf(spans[i].item)
          const underWay = k >= 0 && this.ended[k] === Infinity && this.lastSpan[k] === i
          stretch(this.start[i], underWay ? end : Math.max(spans[i].end, this.start[i]))
        }
      }
      let running = 0
      for (let i = 0; i < count; i++) {
        running += whole[i]
        out[i] = out[i] / width + running
      }
    }
    this.seriesMemo.set(key, out)
    return out.slice()
  }

  /* ----------------------------------------------------------------- totals */

  /** Forgets what was worked out of a record that has changed since. */
  private freshTotals(): void {
    this.sync()
    if (this.tallyVersion === this.version) return
    this.tallyVersion = this.version
    this.tallyMemo.length = 0
    this.tallyPasses = 0
    this.tallyIndex = null
    this.tallyIndexed = false
    this.totalsMemo.length = 0
  }

  /** The totals up to a moment by one pass over the record, remembered for the last few moments. */
  private tallyAt(until: Seconds | undefined): ReturnType<typeof tallyRun> {
    this.freshTotals()
    const memo = this.tallyMemo
    for (let i = 0; i < memo.length; i++) {
      if (!Object.is(memo[i].until, until)) continue
      const found = memo[i]
      if (i > 0) {
        memo.splice(i, 1)
        memo.unshift(found)
      }
      return found.value
    }
    const value = tallyRun(this.run, this.graph, until)
    if (until !== undefined) this.tallyPasses++
    memo.unshift({ until, value })
    if (memo.length > MOMENTS_KEPT) memo.length = MOMENTS_KEPT
    return value
  }

  /**
   * The index that tells a shape's totals up to any moment by search. It is made when a record that has not
   * changed is asked about at a third moment: a record that is still growing is read by the pass alone, which
   * each of its states needs once anyway. Null until then, for a moment that is remembered, and for a record
   * that cannot be indexed.
   */
  private indexFor(until: Seconds): TallyIndex | null {
    this.freshTotals()
    if (this.tallyIndexed) return this.tallyIndex
    if (this.tallyPasses < PASSES_BEFORE_INDEX) return null
    for (const known of this.tallyMemo) if (Object.is(known.until, until)) return null
    this.tallyIndex = indexTally(this.run, this.graph)
    this.tallyIndexed = true
    return this.tallyIndex
  }

  /**
   * The totals up to a moment (the whole run when absent). With a moment they are told by search once the
   * record is indexed, as `station` is; a record whose time cannot be told that way is read by the pass.
   */
  totals(until?: Seconds): RunTotals {
    if (until !== undefined && until < Infinity) {
      const index = this.indexFor(until)
      if (index) {
        const memo = this.totalsMemo
        for (let i = 0; i < memo.length; i++) {
          if (memo[i].until !== until) continue
          const found = memo[i]
          if (i > 0) {
            memo.splice(i, 1)
            memo.unshift(found)
          }
          return found.value
        }
        const value = index.totals(until)
        if (value) {
          memo.unshift({ until, value })
          if (memo.length > MOMENTS_KEPT) memo.length = MOMENTS_KEPT
          return value
        }
      }
    }
    return this.tallyAt(until).totals
  }

  /**
   * One shape's totals up to a moment (the whole run when absent). Asked with a moment every frame, so it is
   * answered by search once the record is indexed (see `indexFor`): the counts are those of `stationsOf` to the
   * letter, the sums to the last places of rounding.
   */
  station(id: StationId, until?: Seconds): StationTotals {
    // Not for the whole run, nor for a moment that is no number: those are the pass's, to the letter.
    if (until !== undefined && until < Infinity) {
      const index = this.indexFor(until)
      if (index) return index.station(id, until) ?? noTotals()
    }
    return this.tallyAt(until).stations[id] ?? noTotals()
  }
}

function noTotals(): StationTotals {
  return { arrived: 0, finished: 0, outcomes: {}, waited: 0, longestWait: 0, longestLine: 0, worked: 0, busy: null, cost: 0, tokens: 0, waitedClosed: 0, held: 0, caught: 0 }
}

function doingOf(kind: number): number {
  const code = kind & 15
  return code === WAIT ? 0 : code === WORK ? 1 : 2
}

/** The diagram a shape or connector is in, from its id alone: everything before the last '/'. */
function scopeOfId(id: string): string {
  const slash = id.lastIndexOf('/')
  return slash < 0 ? '' : id.slice(0, slash)
}

/**
 * The shape the first hop of a told scenario starts at, as the engine's story has it (`opening` in told.ts):
 * where the lead enters when the scenario lists nothing. Undefined for a scenario that tells no hop.
 */
function openingOf(graph: FactoryGraph, steps: readonly ScenarioStep[]): StationId | undefined {
  for (const step of steps) {
    for (const hop of step?.hops ?? []) {
      for (const link of graph.links.values()) {
        if (link.edgeId !== hop.edge || link.diagram !== (hop.diagram ?? null)) continue
        if (link.role !== 'flow' && link.role !== 'call') continue
        return hop.back && link.role === 'flow' ? link.to : link.from
      }
    }
  }
  return undefined
}

function firstWords(text: string): string {
  const words = text.trim().split(/\s+/)
  return words.length <= 6 ? words.join(' ') : `${words.slice(0, 6).join(' ')}…`
}

function listOf(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** Everything that is read from the record of a run: the picture at a playhead, the beats, the series, a case. */
export function readRun(run: FactoryRun, graph: FactoryGraph): RunReader {
  return new Reader(run, graph)
}
