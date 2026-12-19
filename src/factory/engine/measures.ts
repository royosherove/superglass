import { outcomeTone } from '../../model/factory'
import type {
  Doer,
  FactoryRun,
  MeasureId,
  NodeFactory,
  NodeRef,
  RunItem,
  RunSpan,
  RunSummary,
  RunTotals,
  ScenarioChange,
  Seconds,
  StationId,
  StationTotals,
  TimeSplit,
} from '../../model/types'
import { comesFrom, goesTo, usesOf } from './problems'
import type { FactoryGraph, MeasureInfo, RunReader, Station } from './types'

/**
 * What a run came to, worked out from its record alone (docs/design/ai-factory-core.md, sections 2.2 and 3.2):
 * the totals of the whole factory and of every shape, up to any moment, where the time of each piece of work
 * went, the measures a scenario can expect something of, and what is kept of a run. Pure: the same record and
 * the same graph give the same numbers, and nothing is remembered from one call for another to lean on (the
 * splits of `caseTimes` are kept for as long as the record is as it was: the same numbers, sooner).
 *
 * How the record is read here, and in reader.ts, which shares the helpers at the top of this file:
 *
 * - A VISIT is a run of spans of one item at one shape with the same lap (wait, hold, work, in any order). It
 *   ends when the item's next span begins (a move, another shape, another lap) or when the item itself ends,
 *   unless it ended by becoming part of another item: a merged item's visit is carried on by the one it joined.
 *   Its outcome is that of its last span that has one, and `done` when none has.
 * - A VISIT OF NO LENGTH leaves no span (R5: a wait of no time; R6: a waiting place that hands the work straight
 *   on; R13: the last piece of a batch, the last part at a join). The hop tells it: a move whose item does not
 *   go on with a span at the shape the connector leads to has come to that shape and left it in the same
 *   instant, as `done`. One that ended there by becoming part of another item came and did not finish. Such a
 *   visit has no lap in the record: it is rework (`RunTotals.laps`) when the same work, or the work it is a copy
 *   of, has come to that shape before (R12: "each arrival of the same work at the same shape is a lap").
 * - A UNIT IN USE (a work span with `via`, at the shape that lends it) is a visit to that shape of its own. It
 *   is given back when its own `end` says so (a caller that parks lets go of it while its visit goes on), when
 *   the visit that took it ends, or when the item ends: whichever is first. Hops inside a shape with a diagram
 *   inside do not end that shape's visit.
 * - Money and tokens are counted when the span that carries them ends; what a span still under way carries so
 *   far, when the record ends.
 * - A span is STILL UNDER WAY when it is the last one of an item that has not ended: it lasts to the end of
 *   the record whatever its `end` says, so a record that is still growing reads right. A unit in use and the
 *   span of a shape the item is inside are under way while the engine keeps their `end` at the moment the
 *   record reaches.
 */

export const MEASURES: Record<MeasureId, MeasureInfo> = {
  done: { id: 'done', name: 'Done', unit: 'count', better: 'more' },
  failed: { id: 'failed', name: 'Failed', unit: 'count', better: 'less' },
  dropped: { id: 'dropped', name: 'Dropped', unit: 'count', better: 'less' },
  open: { id: 'open', name: 'Still open', unit: 'count', better: 'less' },
  leadTime: { id: 'leadTime', name: 'Lead time', unit: 'time', better: 'less' },
  leadTimeSlow: { id: 'leadTimeSlow', name: 'Lead time of the slow ones', unit: 'time', better: 'less' },
  waiting: { id: 'waiting', name: 'Time waiting', unit: 'time', better: 'less' },
  line: { id: 'line', name: 'Longest line', unit: 'count', better: 'less' },
  busy: { id: 'busy', name: 'How busy', unit: 'share', better: 'less' },
  cost: { id: 'cost', name: 'Cost', unit: 'money', better: 'less' },
  costPerDone: { id: 'costPerDone', name: 'Cost for each one done', unit: 'money', better: 'less' },
  tokens: { id: 'tokens', name: 'Tokens', unit: 'tokens', better: 'less' },
  peopleTime: { id: 'peopleTime', name: "People's time", unit: 'time', better: 'less' },
  touches: { id: 'touches', name: 'Times a person was needed', unit: 'count', better: 'less' },
  laps: { id: 'laps', name: 'Rework', unit: 'count', better: 'less' },
  longestWait: { id: 'longestWait', name: 'Longest wait', unit: 'time', better: 'less' },
  doneShare: { id: 'doneShare', name: 'Share that was done', unit: 'share', better: 'more' },
  escaped: { id: 'escaped', name: 'Escaped', unit: 'count', better: 'less' },
}

const DAY = 86_400
const WEEK = 7 * DAY

/* ---------------------------------------------------------- reading a record */

/** The place of an item in `run.items` by its id (-1 for an id the record does not have). Ids are positions in every record the engine makes. */
export function itemIndexer(run: FactoryRun): (id: number) => number {
  const items = run.items
  let dense = true
  for (let i = 0; i < items.length; i++) {
    if (items[i].id !== i) {
      dense = false
      break
    }
  }
  if (dense) return (id) => (id >= 0 && id < items.length ? id : -1)
  const places = new Map<number, number>()
  for (let i = 0; i < items.length; i++) places.set(items[i].id, i)
  return (id) => places.get(id) ?? -1
}

/** The item a piece of work became part of, followed to the last: a merged item counts by what became of that one. */
export function finalItem(run: FactoryRun, item: RunItem, indexOf: (id: number) => number): RunItem {
  let at = item
  for (let hops = 0; hops < 100_000 && at.fate === 'merged' && at.into !== null; hops++) {
    const next = run.items[indexOf(at.into)]
    if (!next || next === at) break
    at = next
  }
  return at
}

/** The moment a record reaches: its `ended`, or the latest thing in it while it is still growing. */
export function recordEnd(run: FactoryRun): Seconds {
  let end = Number.isFinite(run.ended) ? run.ended : 0
  const spans = run.spans
  // In order of start, so the last span is the latest start; ends are looked at only near the tail of a growing record.
  for (let i = spans.length - 1, seen = 0; i >= 0 && seen < 64; i--, seen++) {
    const span = spans[i]
    if (span.start > end) end = span.start
    if (Number.isFinite(span.end) && span.end > end) end = span.end
  }
  return end
}

/**
 * True for a kind of span in which work stands still without being worked on: a wait, or a hold for anything
 * but the answer to the visit's own call. (Observe's own sums ask this. The totals of a shape tell these apart:
 * a line is `standsInLine`, a hold on purpose `heldOnPurpose`, further down.)
 */
export function isLineSpan(span: RunSpan): boolean {
  return span.kind === 'wait' || (span.kind === 'hold' && span.reason !== 'answer')
}

/**
 * The shape a hop brings its item to: the end of the connector, or its start for work a story sends against the
 * arrow. An answer on its way back arrives nowhere (it is not a visit), and neither does a hop along a
 * connector the graph does not have.
 */
export function hopTarget(span: RunSpan, item: RunItem, graph: FactoryGraph): StationId | undefined {
  const link = graph.links.get(span.at)
  if (!link) return undefined
  if (!span.back) return link.to
  return item.call ? undefined : link.from
}

/**
 * True when an item's own span shows that the visit that took a unit still goes on: the span is at the shape
 * that took it (the start of the unit's `uses` connector), or anywhere in the diagram inside that shape, where
 * the work hops on without giving back what the shape uses (I1, R7). With a connector the graph does not have,
 * any hop ends it.
 */
export function unitStillHeld(unit: RunSpan, span: RunSpan, graph: FactoryGraph): boolean {
  // I19: the shape that took the unit is the one its connector comes out of: the shape inside, where the connector says one.
  const link = unit.via === undefined ? undefined : graph.links.get(unit.via)
  const owner = link === undefined ? undefined : comesFrom(link)
  if (owner === undefined) return span.kind !== 'move'
  if (span.kind !== 'move' && span.at === owner) return true
  return graph.stations.get(owner)?.inner !== undefined && span.at.startsWith(`${owner}/`)
}

/**
 * I15: true when a hop led to a shape along a connector that says a shape inside it goes in at, and the shape has
 * no number of laps of its own. Such an arrival is a lap of the shape inside, counted there: it is no rework of
 * the shape outside, whose stay keeps its true lap in the record.
 */
function passesInto(hop: RunSpan, at: StationId, graph: FactoryGraph): boolean {
  const link = graph.links.get(hop.at)
  if (link === undefined) return false
  if ((hop.back ? link.fromInside : link.toInside) === undefined || (hop.back ? link.from : link.to) !== at) return false
  return (graph.stations.get(at)?.laps ?? 0) === 0
}

/** True when a unit's own `end` says it was given back: it is written, and behind the moment the record reaches. */
export function unitGivenBack(unit: RunSpan, frontier: Seconds): boolean {
  return unit.end >= unit.start && unit.end < frontier
}

/* ------------------------------------------------- hours and scenario changes */

/** What a scenario changes about how many work at a shape, when, who, on what budget, and how many it gathers into one, for as long as each change is in force. */
export interface Shift {
  from: Seconds
  until: Seconds
  workers?: number
  hours?: NodeFactory['hours']
  budget?: number
  /** Who works there: an agent's shape worked by people for the run, a reviewer who is an agent. */
  by?: Doer
  /** How many pieces of work it gathers and passes on as one (R13). */
  gathers?: number
}

function isNodeRef(target: object): target is NodeRef {
  return 'node' in target
}

/**
 * The changes a run was made with, in the order they count (a later one wins): the scenario's own, then those
 * of the what-if it was asked with, each of which holds for the whole run (R16). None for a run of the factory
 * as it is drawn.
 *
 * A change made while watching stands in the record's scenario after the scenario's own, and nothing in the
 * record tells the two apart (`sent` counts the work that was sent, nothing counts the changes). So it is read
 * here before the what-if's, where the engine counted it after them: on top of a what-if, a change made while
 * watching that sets the very thing the what-if sets, of the same shape, reads as the what-if has it for as
 * long as both hold. Every other run reads as the engine counted.
 */
function changesOf(run: FactoryRun): readonly ScenarioChange[] {
  if (run.asDrawn) return []
  const own = run.scenario.changes ?? []
  const asked = run.whatIf
  const tried = asked ? (run.scenario.whatIfs ?? []).find((one) => one.id === asked.id) : undefined
  if (!tried || tried.changes.length === 0) return own
  return [...own, ...tried.changes.map((change) => ({ target: change.target, set: change.set }))]
}

/** The changes of a run that set `workers`, `hours`, `budget`, `by` or `gathers` of a shape, in the order they count (a later one wins). */
export function shiftsOf(station: Station, run: FactoryRun): Shift[] {
  const shifts: Shift[] = []
  for (const change of changesOf(run)) {
    const target = change.target
    const hit = isNodeRef(target)
      ? target.node === station.nodeId && (target.diagram ?? null) === station.diagram
      : 'concept' in target && station.concept !== undefined && target.concept === station.concept
    if (!hit) continue
    const set = change.set as Partial<NodeFactory>
    if (set.workers === undefined && set.hours === undefined && set.budget === undefined && set.by === undefined && set.gathers === undefined) continue
    shifts.push({ from: change.from ?? 0, until: change.until ?? Infinity, workers: set.workers, hours: set.hours, budget: set.budget, by: set.by, gathers: set.gathers })
  }
  return shifts
}

/** True when a change of the run's scenario sets the budget of some shape: such a shape holds a budget though none is drawn on it (R15, R16). */
export function changesBudgets(run: FactoryRun): boolean {
  for (const change of changesOf(run)) if ((change.set as Partial<NodeFactory>).budget !== undefined) return true
  return false
}

/** How many work at a shape at a moment of the run, the scenario's changes counted. 0 = no limit. */
export function workersAt(station: Station, shifts: readonly Shift[], time: Seconds): number {
  let workers = station.workers
  for (const shift of shifts) if (shift.workers !== undefined && time >= shift.from && time < shift.until) workers = shift.workers
  return workers
}

/** The hours a shape keeps at a moment of the run, the scenario's changes counted. */
export function hoursAt(station: Station, shifts: readonly Shift[], time: Seconds): NodeFactory['hours'] {
  let hours = station.hours
  for (const shift of shifts) if (shift.hours !== undefined && time >= shift.from && time < shift.until) hours = shift.hours
  return hours
}

/** Who works at a shape at a moment of the run, the scenario's changes counted. */
export function doerAt(station: Station, shifts: readonly Shift[], time: Seconds): Doer {
  let by = station.by
  for (const shift of shifts) if (shift.by !== undefined && time >= shift.from && time < shift.until) by = shift.by
  return by
}

/** The budget a shape holds at a moment of the run, the scenario's changes counted (R16: each for as long as it is in force). 0 = none. */
export function budgetAt(station: Station, shifts: readonly Shift[], time: Seconds): number {
  let budget = station.budget
  for (const shift of shifts) if (shift.budget !== undefined && time >= shift.from && time < shift.until) budget = shift.budget
  return budget
}

/**
 * How many pieces of work a shape gathers and passes on as one at a moment of the run, the scenario's changes
 * counted, as the engine counts them when it fills a batch (R13, R16). Under 2: each goes on by itself.
 */
export function gathersAt(station: Station, shifts: readonly Shift[], time: Seconds): number {
  let gathers = station.gathers
  for (const shift of shifts) if (shift.gathers !== undefined && time >= shift.from && time < shift.until) gathers = shift.gathers
  return gathers
}

/**
 * Seconds since the Monday midnight before the run began, at the run's start. A clock that names no day or no
 * hour is read as the engine reads it when it works the run out (`startOfWeek` in simulate.ts): a Monday, 09:00.
 */
function weekOffset(run: Pick<FactoryRun, 'scenario'>): Seconds {
  const clock = run.scenario.clock
  return ((clock?.day ?? 0) * 24 + (clock?.hour ?? 9)) * 3600
}

/** True when a shape that keeps office hours is open at a moment of the run. */
export function officeOpenAt(run: FactoryRun, office: FactoryGraph['office'], time: Seconds): boolean {
  const inWeek = (((weekOffset(run) + time) % WEEK) + WEEK) % WEEK
  const day = Math.floor(inWeek / DAY)
  const hour = (inWeek % DAY) / 3600
  return (office.weekends || day < 5) && hour >= office.from && hour < office.to
}

/** The longest a file may hold (`FACTORY_LIMITS.seconds`, core 11, row 12), and a week to spare: up to here office hours are added up day by day. */
const DAY_BY_DAY = 373

/** How many seconds of office hours lie between two moments of the run. */
export function officeSeconds(run: Pick<FactoryRun, 'scenario'>, office: FactoryGraph['office'], from: Seconds, to: Seconds): Seconds {
  if (!(to > from) || !(office.to > office.from)) return 0
  const offset = weekOffset(run)
  const a = offset + from
  const b = offset + to
  if (!Number.isFinite(b - a)) return Infinity
  let open = 0
  let day = Math.floor(a / DAY)
  /** Adds the days up to a moment, one by one. */
  const days = (stop: number): void => {
    for (; day * DAY < stop; day++) {
      const weekday = ((day % 7) + 7) % 7
      if (!office.weekends && weekday >= 5) continue
      const opens = Math.max(a, day * DAY + office.from * 3600)
      const closes = Math.min(b, day * DAY + office.to * 3600)
      if (closes > opens) open += closes - opens
    }
  }
  if (b - a > DAY_BY_DAY * DAY) {
    // Longer than any file may hold (a run with its limits raised, a record made by hand): the whole weeks in
    // the middle are worked out in one step, so the cost does not grow with the time the record covers.
    days((day + 8) * DAY)
    const weeks = Math.floor((b / DAY - day) / 7) - 1
    if (weeks > 0) {
      open += weeks * (office.weekends ? 7 : 5) * (office.to - office.from) * 3600
      day += weeks * 7
    }
  }
  days(b)
  return open
}

/**
 * How long a shape was open between two moments of the run between which no change of its hours begins or ends:
 * all of it while it is always open, the office's hours while it keeps them, and none of it while it is switched
 * off ('closed': a fault, a kill switch). The one reading of it: how busy a shape was and how long it was open
 * are both made of this.
 */
function openBetween(station: Station, shifts: readonly Shift[], run: FactoryRun, graph: FactoryGraph, a: Seconds, b: Seconds): Seconds {
  // Read in the middle: what is in force at a moment of the stretch itself, not at an end where a change turns.
  const hours = hoursAt(station, shifts, (a + b) / 2)
  return hours === 'closed' ? 0 : hours === 'office' ? officeSeconds(run, graph.office, a, b) : b - a
}

/**
 * The work a shape could have done from the start of the run to a moment: its workers times the time it was
 * open, in worker-seconds. Null when it had no limit all along: as it is drawn, or by a change that held for
 * all of that time (3.2, correction b: `workers: 0` is "no limit" everywhere; R16).
 */
function capacityOf(station: Station, run: FactoryRun, graph: FactoryGraph, to: Seconds): number | null {
  const shifts = shiftsOf(station, run)
  if (!(to > 0)) return workersAt(station, shifts, 0) > 0 ? 0 : null
  const cuts = [0, to]
  for (const shift of shifts) {
    if (shift.workers === undefined && shift.hours === undefined) continue
    if (shift.from > 0 && shift.from < to) cuts.push(shift.from)
    if (shift.until > 0 && shift.until < to) cuts.push(shift.until)
  }
  cuts.sort((x, y) => x - y)
  let limited = false
  let capacity = 0
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i]
    const b = cuts[i + 1]
    if (!(b > a)) continue
    const middle = (a + b) / 2
    const workers = workersAt(station, shifts, middle)
    if (workers <= 0) continue
    limited = true
    // Switched off ('closed'): it could do nothing for as long as that held.
    const open = openBetween(station, shifts, run, graph, a, b)
    if (open > 0) capacity += workers * open
  }
  return limited ? capacity : null
}

/** How busy a shape was up to a moment: the time worked over what it could have done. Null for a shape with no limit. */
function busyOf(station: Station, run: FactoryRun, graph: FactoryGraph, worked: Seconds, to: Seconds): number | null {
  const capacity = capacityOf(station, run, graph, to)
  return capacity === null ? null : capacity > 0 ? Math.min(1, worked / capacity) : 0
}

/* ----------------------------------------------------------- where the time went */

/**
 * The seven places the time of a piece of work can go, in the order in which they count when the work is in
 * several at once (docs/design/ai-factory-simulate.md, 11.7): with people, working, for machines, for people,
 * closed, in line, held. A lane of a split that is being worked on outweighs one that stands in line.
 */
const WITH_PEOPLE = 0
const WORKING = 1
const FOR_MACHINES = 2
const FOR_PEOPLE = 3
const CLOSED = 4
const IN_LINE = 5
const HELD = 6
const PARTS = 7
/** The names of the seven, as `TimeSplit` has them. */
const TIME_PARTS = ['working', 'withPeople', 'forPeople', 'closed', 'inLine', 'forMachines', 'held'] as const satisfies ReadonlyArray<keyof TimeSplit>

/** Whose hours a line keeps, and who works it off: the shape itself, or at a waiting place the shapes that serve it. */
interface Hours {
  /** Each of them with the changes of the run that set its hours (`shifts`) and who works there (`doers`). */
  doors: ReadonlyArray<{ station: Station; shifts: readonly Shift[]; doers: readonly Shift[] }>
  /**
   * People work there, or serve the waiting place: a wait inside their hours is a wait for people. As the run
   * has it (R16): with the changes of the scenario and of the what-if that set who works there. True of the
   * whole run when `turns` is null. (Whether they are there is asked apart only where `apart` says so: anywhere
   * else the line cannot move while they are away, and that part of a wait is closed.)
   */
  people: boolean
  /** The moments of the run at which a change of who works there begins or ends, in order. Null: none does. */
  turns: readonly Seconds[] | null
  /** None of them ever closes (always open, and no change of hours): nothing of a wait there is outside hours. */
  open: boolean
  /**
   * Several shapes serve the waiting place, they do not all keep the same hours, and one that people work at
   * can be outside its hours: the people can be away while the line still moves. A wait there is for people
   * only while one of them is inside their hours (3.1: "a person who was there"), and in line for the others
   * the rest of the time: it is cut where the hours of each open and close, and `people` is not read.
   */
  apart: boolean
}

const NOBODY: Hours = { doors: [], people: false, turns: null, open: true, apart: false }

/** True when people work at a line, or serve the waiting place, at a moment of the run: whether they are inside their hours then is not asked. */
function peopleAt(hours: Hours, time: Seconds): boolean {
  for (const door of hours.doors) if (doerAt(door.station, door.doers, time) === 'person') return true
  return false
}

/** Reads the hours of the lines of a run: whose they are, and which stretches of a wait fall outside them. */
interface HoursReader {
  of(id: StationId): Hours
  /**
   * The stretches between two moments in which the line could not move: the shape, or every shape that serves
   * the waiting place, was outside its hours or closed. In order; a wait is cut where the hours open and close.
   */
  closed(hours: Hours, from: Seconds, to: Seconds, each: (from: Seconds, to: Seconds) => void): void
  /**
   * The time between two moments in which the line could move, in order, by whether people work it off: one
   * stretch, unless a change of who works there begins or ends in between, where a wait is cut. Where the
   * people can be away while the line moves (`Hours.apart`) it is also cut where their hours open and close:
   * people work it off only while one of them is inside their hours.
   */
  people(hours: Hours, from: Seconds, to: Seconds, each: (from: Seconds, to: Seconds, people: boolean) => void): void
}

function readHours(run: FactoryRun, graph: FactoryGraph): HoursReader {
  const known = new Map<StationId, Hours>()
  const office = graph.office
  const offset = weekOffset(run)
  type Door = Hours['doors'][number]
  /** True when one of the shapes whose hours a line keeps is inside its hours at a moment of the run. */
  const openAt = (door: Door, time: Seconds): boolean => {
    const kept = hoursAt(door.station, door.shifts, time)
    return kept === 'always' || (kept === 'office' && officeOpenAt(run, office, time))
  }
  /** The two moments, and every moment between them at which the hours of a line can open or close: not in order. */
  const hourCuts = (hours: Hours, from: Seconds, to: Seconds): Seconds[] => {
    const cuts = [from, to]
    let keepsOffice = false
    for (const door of hours.doors) {
      if (door.station.hours === 'office') keepsOffice = true
      for (const shift of door.shifts) {
        if (shift.hours === 'office') keepsOffice = true
        if (shift.from > from && shift.from < to) cuts.push(shift.from)
        if (shift.until > from && shift.until < to) cuts.push(shift.until)
      }
    }
    if (keepsOffice && office.to > office.from) {
      // Day by day, for as long as a file may hold: a longer wait is read as one stretch from there on.
      const last = Math.min(to, from + (DAY_BY_DAY + 7) * DAY)
      for (let day = Math.floor((offset + from) / DAY); day * DAY - offset < last; day++) {
        const opens = day * DAY + office.from * 3600 - offset
        const closes = day * DAY + office.to * 3600 - offset
        if (opens > from && opens < to) cuts.push(opens)
        if (closes > from && closes < to) cuts.push(closes)
      }
    }
    return cuts
  }
  return {
    of(id) {
      let hours = known.get(id)
      if (hours) return hours
      const station = graph.stations.get(id)
      if (!station) hours = NOBODY
      else {
        // A waiting place keeps work until whoever serves it can take it (R6): its line keeps their hours.
        let stations: Station[] = [station]
        if (station.role === 'wait') {
          const serving: Station[] = []
          for (const flow of station.flows) {
            const to = graph.links.get(flow)?.to
            const served = to === undefined ? undefined : graph.stations.get(to)
            if (served && !serving.includes(served)) serving.push(served)
          }
          if (serving.length > 0) stations = serving
        }
        const turns: Seconds[] = []
        const doors = stations.map((one) => {
          const shifts = shiftsOf(one, run)
          const doers = shifts.filter((shift) => shift.by !== undefined)
          for (const shift of doers) {
            if (shift.from > 0) turns.push(shift.from)
            if (shift.until > 0 && shift.until < Infinity) turns.push(shift.until)
          }
          return { station: one, shifts: shifts.filter((shift) => shift.hours !== undefined), doers }
        })
        // One that people work at, at some moment of the run, and that can be outside its hours.
        const peopleAway = (door: Door): boolean =>
          (door.station.by === 'person' || door.doers.some((shift) => shift.by === 'person')) && (door.station.hours !== 'always' || door.shifts.length > 0)
        hours = {
          doors,
          people: false,
          turns: turns.length > 0 ? turns.sort((x, y) => x - y) : null,
          open: doors.every((door) => door.station.hours === 'always' && door.shifts.length === 0),
          // With one door, or with the same hours at every door, whoever is there when the line can move is all of them.
          apart: doors.length > 1 && doors.some(peopleAway) && !doors.every((door) => door.shifts.length === 0 && door.station.hours === doors[0].station.hours),
        }
        // Who works there from the start of the run: all there is to say when no change of it begins or ends later.
        hours.people = peopleAt(hours, 0)
      }
      known.set(id, hours)
      return hours
    },
    people(hours, from, to, each) {
      if (!(to > from)) return
      const turns = hours.turns
      if (hours.apart) {
        // Between every two moments at which the answer can change: is one that people work at inside its hours?
        const cuts = hourCuts(hours, from, to)
        if (turns !== null) for (const turn of turns) if (turn > from && turn < to) cuts.push(turn)
        if (cuts.length > 2) cuts.sort((x, y) => x - y)
        let since = from
        let was: boolean | null = null
        for (let i = 0; i + 1 < cuts.length; i++) {
          const a = cuts[i]
          const b = cuts[i + 1]
          if (!(b > a)) continue
          const middle = a + (b - a) / 2
          let now = false
          for (const door of hours.doors) {
            if (doerAt(door.station, door.doers, middle) === 'person' && openAt(door, middle)) {
              now = true
              break
            }
          }
          if (was !== null && now !== was) {
            each(since, a, was)
            since = a
          }
          was = now
        }
        if (was !== null) each(since, to, was)
        return
      }
      if (turns === null) return each(from, to, hours.people)
      let since = from
      let was: boolean | null = null
      let a = from
      for (let i = 0; a < to; i++) {
        const b = i < turns.length && turns[i] < to ? turns[i] : to
        if (!(b > a)) continue // a turn before the stretch begins
        const now = peopleAt(hours, a + (b - a) / 2)
        if (was !== null && now !== was) {
          each(since, a, was)
          since = a
        }
        was = now
        a = b
      }
      if (was !== null) each(since, to, was)
    },
    closed(hours, from, to, each) {
      if (hours.open || !(to > from)) return
      const cuts = hourCuts(hours, from, to)
      if (cuts.length > 2) cuts.sort((x, y) => x - y)
      let since = NaN
      for (let i = 0; i + 1 < cuts.length; i++) {
        const a = cuts[i]
        const b = cuts[i + 1]
        if (!(b > a)) continue
        const middle = a + (b - a) / 2
        let shut = true
        for (const door of hours.doors) {
          if (openAt(door, middle)) {
            shut = false
            break
          }
        }
        if (shut) {
          if (Number.isNaN(since)) since = a
        } else if (!Number.isNaN(since)) {
          each(since, a)
          since = NaN
        }
      }
      if (!Number.isNaN(since)) each(since, to)
    },
  }
}

/** The splits of a record as they were last worked out, for as long as the record is as it was then. */
const splitsOfRun = new WeakMap<FactoryRun, { graph: FactoryGraph; spans: number; items: number; frontier: Seconds; byCase: ReadonlyMap<number, TimeSplit> }>()

/**
 * Where the time of every piece of work went, by `RunItem.case`: the seven parts of `TimeSplit`
 * (docs/design/ai-factory-spec.md, 3.1), from the moment the work entered to the moment it ended, or to the end
 * of the record while it is open. `RunTotals.time` is the average of these over the pieces of work that were
 * done, and `cases()` of the reader takes each piece of work's `time` from here: one code path.
 *
 * Every moment of a piece of work goes to exactly one part. Each span of each of its items, its calls included,
 * says what that item was doing:
 * - a work span by a person: with people; by anything else: working. Not the span of a shape with a diagram
 *   inside (what happens inside says where the time goes), not a unit in use, and not the stretch of a caller's
 *   work span during which a call of its visit is out: the call's own spans speak for that.
 * - a hold for a machine: for machines.
 * - a wait at a shape people work at, or in a waiting place people serve, inside their hours: for people.
 *   Who works there is what the run has (R16): a change of the scenario or of its what-if that sets `by`
 *   counts for as long as it is in force, and a wait is cut where one begins or ends. Where people and
 *   others serve one waiting place and keep other hours, it is for people only while one of the people is
 *   inside their hours ("a person who was there"): while they are away and another serves, it is in line.
 * - a wait while the shape, or every shape that serves the waiting place, is outside its hours or closed, and
 *   a hold for hours: closed. A wait is cut where the hours open and close.
 * - any other wait, and what is left of a hold for an answer once the answer is in (the caller waits for one
 *   of its own workers again, R9): in line. With `detail: 'light'` a call leaves no item, so the record cannot
 *   say when the answer came or who gave it: the whole hold is in line, a caller that keeps its worker counts
 *   as working for as long as its call is out, and with people is only what people did on the line itself.
 * - a hold by a timer, for the rest of a batch, for parts still to come, for the budget or after a crash: held.
 * Where several items of one piece of work are doing different things at once (the lanes of a split), the
 * moment goes to the first of these in the order: with people, working, for machines, for people, closed, in
 * line, held. So the seven parts add up to the time the work was in the factory.
 *
 * Work that became part of another piece of work (a batch) is, from that moment on, where that one is: its
 * time until then is its own, and after it the time of the piece of work it joined.
 */
export function caseTimes(run: FactoryRun, graph: FactoryGraph): ReadonlyMap<number, TimeSplit> {
  const frontier = recordEnd(run)
  const memo = splitsOfRun.get(run)
  if (memo && memo.graph === graph && memo.spans === run.spans.length && memo.items === run.items.length && memo.frontier === frontier) return memo.byCase
  const byCase = splitCases(run, graph, frontier)
  splitsOfRun.set(run, { graph, spans: run.spans.length, items: run.items.length, frontier, byCase })
  return byCase
}

function splitCases(run: FactoryRun, graph: FactoryGraph, frontier: Seconds): Map<number, TimeSplit> {
  const items = run.items
  const spans = run.spans
  const count = items.length
  const indexOf = itemIndexer(run)
  const hours = readHours(run, graph)

  // The spans of each piece of work that say where its time went, in the order of the record; and each item's
  // last span of its own, which is still under way while the item has not ended.
  const lastOwn = new Int32Array(count).fill(-1)
  const rootOf = new Int32Array(spans.length).fill(-1)
  const first = new Int32Array(count + 1)
  for (let i = 0; i < spans.length; i++) {
    const span = spans[i]
    if (span.via !== undefined) continue
    const k = indexOf(span.item)
    if (k < 0) continue
    lastOwn[k] = i
    if (span.kind === 'move') continue
    const root = indexOf(span.case)
    if (root < 0) continue
    rootOf[i] = root
    first[root + 1]++
  }
  for (let k = 0; k < count; k++) first[k + 1] += first[k]
  const order = new Int32Array(first[count])
  const filled = first.slice(0, count)
  for (let i = 0; i < spans.length; i++) if (rootOf[i] >= 0) order[filled[rootOf[i]]++] = i

  // The calls each item made, in the order it made them.
  const firstCall = new Int32Array(count + 1)
  const callerOf = new Int32Array(count).fill(-1)
  for (let k = 0; k < count; k++) {
    const item = items[k]
    if (!item.call || item.parent === null) continue
    const caller = indexOf(item.parent)
    if (caller < 0) continue
    callerOf[k] = caller
    firstCall[caller + 1]++
  }
  for (let k = 0; k < count; k++) firstCall[k + 1] += firstCall[k]
  const calls = new Int32Array(firstCall[count])
  const placed = firstCall.slice(0, count)
  for (let k = 0; k < count; k++) if (callerOf[k] >= 0) calls[placed[callerOf[k]]++] = k

  // The stretches of the piece of work in hand, kept in order of start: when, and which of the seven parts.
  let room = 64
  let from = new Float64Array(room)
  let to = new Float64Array(room)
  let part = new Uint8Array(room)
  let n = 0
  const put = (a: Seconds, b: Seconds, which: number): void => {
    if (!(b > a)) return
    if (n === room) {
      room *= 2
      const grow = <T extends Float64Array | Uint8Array>(old: T, wider: T): T => {
        wider.set(old)
        return wider
      }
      from = grow(from, new Float64Array(room))
      to = grow(to, new Float64Array(room))
      part = grow(part, new Uint8Array(room))
    }
    let at = n++
    for (; at > 0 && from[at - 1] > a; at--) {
      from[at] = from[at - 1]
      to[at] = to[at - 1]
      part[at] = part[at - 1]
    }
    from[at] = a
    to[at] = b
    part[at] = which
  }
  /** A stretch of an item's own span, less the time a call of that visit was out: the call's own spans speak for that. */
  const less = (k: number, a: Seconds, b: Seconds, which: number): void => {
    const end = firstCall[k + 1]
    let low = firstCall[k]
    if (low === end) return put(a, b, which)
    // The first call made at or after the stretch begins, or the one before it when that is still out then.
    let high = end
    while (low < high) {
      const middle = (low + high) >> 1
      if (items[calls[middle]].born < a) low = middle + 1
      else high = middle
    }
    if (low > firstCall[k] && (items[calls[low - 1]].ended ?? Infinity) > a) low--
    let at = a
    for (; low < end && at < b; low++) {
      const call = items[calls[low]]
      if (call.born >= b) break
      const back = call.ended ?? Infinity
      if (!(back > call.born)) continue
      put(at, Math.min(call.born, b), which)
      if (back > at) at = back
    }
    put(at, b, which)
  }
  // The wait being laid out: whose hours its line keeps, and how far it is laid out.
  let keeps = NOBODY
  let laid = 0
  /** A stretch of it inside those hours: for people where people work the line off then (the run's changes counted, and their own hours where others serve the waiting place beside them), else in line. */
  const inHours = (a: Seconds, b: Seconds): void => {
    if (keeps.turns === null && !keeps.apart) put(a, b, keeps.people ? FOR_PEOPLE : IN_LINE)
    else hours.people(keeps, a, b, (x, y, people) => put(x, y, people ? FOR_PEOPLE : IN_LINE))
  }
  /** A stretch of it outside them, and what lay before it. */
  const outside = (a: Seconds, b: Seconds): void => {
    inHours(laid, a)
    put(a, b, CLOSED)
    laid = b
  }
  /** Lays out the stretches of one piece of work. */
  const layOut = (root: number): void => {
    n = 0
    for (let j = first[root]; j < first[root + 1]; j++) {
      const i = order[j]
      const span = spans[i]
      const k = indexOf(span.item)
      const a = span.start
      const b = items[k].ended === null && lastOwn[k] === i ? frontier : Math.max(span.end, a)
      if (!(b > a)) continue
      if (span.kind === 'work') {
        const station = graph.stations.get(span.at)
        if (station?.inner !== undefined) continue
        less(k, a, b, (span.by ?? station?.by) === 'person' ? WITH_PEOPLE : WORKING)
      } else if (span.kind === 'hold') {
        if (span.reason === 'answer') less(k, a, b, IN_LINE)
        else put(a, b, span.reason === 'machine' ? FOR_MACHINES : span.reason === 'hours' ? CLOSED : HELD)
      } else {
        keeps = hours.of(span.at)
        laid = a
        hours.closed(keeps, a, b, outside)
        inHours(laid, b)
      }
    }
  }
  // How far the stretches laid out reach when only the first so many parts are counted, and what they cover.
  const reach = new Float64Array(PARTS)
  const cover = new Float64Array(PARTS)
  const out = new Float64Array(PARTS)
  /** Adds where the time between two moments went: each moment to the first part, in the order, that has a stretch over it. */
  const add = (since: Seconds, until: Seconds): void => {
    reach.fill(-Infinity)
    cover.fill(0)
    for (let j = 0; j < n; j++) {
      const a = from[j] > since ? from[j] : since
      const b = to[j] < until ? to[j] : until
      if (!(b > a)) continue
      for (let level = part[j]; level < PARTS; level++) {
        const reached = reach[level]
        if (b > reached) {
          cover[level] += b - (a > reached ? a : reached)
          reach[level] = b
        }
      }
    }
    out[0] += cover[0]
    for (let level = 1; level < PARTS; level++) if (cover[level] > cover[level - 1]) out[level] += cover[level] - cover[level - 1]
  }

  const byCase = new Map<number, TimeSplit>()
  for (let k = 0; k < count; k++) {
    const item = items[k]
    if (item.parent !== null) continue
    out.fill(0)
    // Its own time; and from the moment it became part of another piece of work, that one's.
    let at = item
    let root = k
    let since = item.born
    for (let hops = 0; hops < 100_000 && at.fate === 'merged' && at.into !== null; hops++) {
      const next = items[indexOf(at.into)]
      if (!next || next === at) break
      const joined = indexOf(next.case)
      if (joined >= 0 && joined !== root) {
        const moment = at.ended ?? frontier
        layOut(root)
        add(since, moment)
        root = joined
        since = moment
      }
      at = next
    }
    layOut(root)
    add(since, at.ended ?? frontier)
    byCase.set(item.case, { working: out[WORKING], withPeople: out[WITH_PEOPLE], forPeople: out[FOR_PEOPLE], closed: out[CLOSED], inLine: out[IN_LINE], forMachines: out[FOR_MACHINES], held: out[HELD] })
  }
  return byCase
}

/* --------------------------------------------------------------------- totals */

/** What the pass notes down for a shape when it is asked to: the moments and the stretches its totals are made of. */
interface RowLog {
  /** From when the shape is in the totals: always for one that takes part, else from its first span or arrival. */
  since: Seconds
  arrivals: number[]
  ends: number[]
  outcomes: string[]
  lineFrom: number[]
  lineTo: number[]
  /** The stretches of its line that fell outside hours (not in order of start: a long wait has several). */
  closedFrom: number[]
  closedTo: number[]
  /** The stretches work was held here on purpose. */
  heldFrom: number[]
  heldTo: number[]
  workFrom: number[]
  workTo: number[]
  paidAt: number[]
  cost: number[]
  tokens: number[]
}

/** What the pass notes down of the whole run when it is asked to. */
interface WholeLog {
  /** The work people did: when each stretch began and ended. */
  peopleFrom: number[]
  peopleTo: number[]
  /** When a person was first needed in a visit, and when a visit after the first began. */
  touchAt: number[]
  lapAt: number[]
  paidAt: number[]
  cost: number[]
  tokens: number[]
}

interface Row {
  totals: StationTotals
  station: Station | undefined
  /** Its number among the shapes work comes to without leaving a span; -1 for the others. */
  pass: number
  log: RowLog | null
  /** When each stretch in line here began and ended, for the longest the line got. */
  lineStarts: number[]
  lineEnds: number[]
}

function newRow(station: Station | undefined, pass: number, since: Seconds | null): Row {
  const log: RowLog | null =
    since === null
      ? null
      : { since, arrivals: [], ends: [], outcomes: [], lineFrom: [], lineTo: [], closedFrom: [], closedTo: [], heldFrom: [], heldTo: [], workFrom: [], workTo: [], paidAt: [], cost: [], tokens: [] }
  return { totals: emptyStationTotals(), station, pass, log, lineStarts: [], lineEnds: [] }
}

/**
 * The seven places the time of a piece of work can go (`TimeSplit`, docs/design/ai-factory-spec.md, 3.1), all 0.
 * `caseTimes` says how a record fills them. A kept run of before the seven is read by `readTotals` in
 * src/model/validate.ts (its `onMachines` as `working`, its `onPeople` as `withPeople`, the rest 0).
 */
export function emptyTimeSplit(): TimeSplit {
  return { working: 0, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 }
}

function emptyStationTotals(): StationTotals {
  return { arrived: 0, finished: 0, outcomes: {}, waited: 0, longestWait: 0, longestLine: 0, worked: 0, busy: null, cost: 0, tokens: 0, waitedClosed: 0, held: 0, caught: 0 }
}

/** The flawed work the engine says was caught at a shape (it counts catches as it makes them: the record's spans do not say). */
function caughtAt(run: FactoryRun, id: StationId): number {
  const stations: Record<StationId, StationTotals> | undefined = run.stations
  const caught = stations && Object.hasOwn(stations, id) ? stations[id].caught : 0
  return typeof caught === 'number' && caught > 0 ? caught : 0
}

/** True for a kind of span that is a line at a shape: a wait; a hold for a machine, seen at the machine; a hold for opening hours. */
function standsInLine(span: RunSpan): boolean {
  return span.kind === 'wait' || (span.kind === 'hold' && (span.reason === 'machine' || span.reason === 'hours'))
}

/** True for a hold on purpose that a shape's totals count as such: by a timer, for the rest of a batch, for parts still to come. */
function heldOnPurpose(span: RunSpan): boolean {
  return span.kind === 'hold' && (span.reason === 'timer' || span.reason === 'batch' || span.reason === 'parts')
}

/** The most that were in line at once. `starts` is in order; a place freed at the same instant is not counted twice. */
function mostAtOnce(starts: readonly number[], ends: number[]): number {
  const sorted = Float64Array.from(ends).sort()
  let most = 0
  let now = 0
  let e = 0
  for (let i = 0; i < starts.length; i++) {
    while (e < sorted.length && sorted[e] <= starts[i]) {
      now--
      e++
    }
    now++
    if (now > most) most = now
  }
  return most
}

/** The value that the share `p` of a sorted list is below: 0.95 "19 in 20 took less". */
function shareBelow(sorted: ArrayLike<number>, p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]
}

/** The median of a sorted list ("half took less"): the middle value, or half-way between the two middle ones. */
function median(sorted: ArrayLike<number>): number {
  const middle = sorted.length >> 1
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/** How a hop ended, as the item's next span tells: it stayed (a visit with spans), went straight on, or the hop is its last span. */
const HOP_STAYED = 1
const HOP_PASSED = 2
const HOP_LAST = 3

/**
 * What a run came to up to a moment (the whole run when `until` is absent), for the factory and for every shape
 * that takes part, in one pass over the record. `totalsOf` and `stationsOf` are its two halves.
 *
 * Read as follows (by rule, and by what the record itself can say):
 * - `arrived` at a shape: every hop into it, every visit that began there without one (work entering at a
 *   source or at the entry of a diagram inside), and every unit of it taken. `finished` and `outcomes`: the
 *   visits that ended, a visit of no length included (see the top of this file), a unit given back included.
 * - `leadTime.typical` is the median; `slow` the value 19 in 20 are below.
 * - `time` is where the time of the work that was done went, as an average for one piece of work: the average of
 *   `caseTimes` over the pieces of work done by the moment asked about. Its seven parts add up to the average
 *   time such a piece of work was in the factory. `escaped`: the pieces of work done by then that were flawed.
 * - `waited`, `longestWait`, `longestLine` count lines: waits at the shape; a hold for a machine, counted at the
 *   shape that LENDS the unit and not at the shape that visits (R7: the line for a machine is seen at the
 *   machines); and a hold for opening hours. `waitedClosed`: the part of `waited` that fell outside the hours
 *   of the shape or, at a waiting place, of every shape that serves it. `held`: the time work was held there by
 *   a timer, for the rest of a batch or for parts still to come. A hold for an answer, for the budget or after
 *   a crash is in none of them. `bottleneck`: the shape with the most `waited`, the first in the graph's order
 *   among equals. `caught` is the engine's own count for the whole run, at any moment asked about.
 * - `busy`: time worked over workers times the time the shape was open (office hours, the scenario's changes
 *   to workers and hours for as long as each is in force; none while its hours are 'closed'). Null for a shape
 *   that had no limit all the time asked about: drawn with none, or given none by a change for all of it.
 */
export function tallyRun(run: FactoryRun, graph: FactoryGraph, until?: Seconds): { totals: RunTotals; stations: Record<StationId, StationTotals> } {
  const { totals, stations } = pass(run, graph, until, false)
  return { totals, stations }
}

/**
 * R7, the engine's one reading of which shape lends the unit a hold for a machine waits for: the shape of the
 * item's next unit in use, which begins where the hold ends; and for a hold still open, the next of what the
 * visiting shape uses, counted from the units it has taken since its last span of another kind. `see` is told
 * every span of the record in its order (`k`: the place of its item among the items); `lender` then knows the
 * lending shape of each hold for a machine, by the hold's place among the spans.
 */
function lending(graph: FactoryGraph, count: number): { lender: Map<number, StationId>; see: (i: number, span: RunSpan, k: number) => void } {
  const lender = new Map<number, StationId>()
  const heldFor = new Int32Array(count).fill(-1)
  const unitsTaken = new Int32Array(count)
  const see = (i: number, span: RunSpan, k: number): void => {
    if (span.via !== undefined) {
      if (heldFor[k] >= 0) {
        lender.set(heldFor[k], span.at)
        heldFor[k] = -1
      }
      unitsTaken[k]++
      return
    }
    if (span.kind === 'hold' && span.reason === 'machine') {
      heldFor[k] = i
      // I19: what the shape at the hold uses as a run reads it (its own that do not come out of a shape inside it,
      // then the outer ones that come out of it), and the lender the connector says (the shape inside its end, where it says one).
      const station = graph.stations.get(span.at)
      const uses = station === undefined ? undefined : usesOf(graph, station)
      const link = uses !== undefined && uses.length > 0 ? graph.links.get(uses[Math.min(unitsTaken[k], uses.length - 1)]) : undefined
      const next = link === undefined ? undefined : goesTo(link)
      if (next !== undefined) lender.set(i, next)
    } else {
      heldFor[k] = -1
      unitsTaken[k] = 0
    }
  }
  return { lender, see }
}

/**
 * Which shape lends the machine a hold waits for, as the totals count it (R7: the line for a machine is seen at
 * the machine). Asked with the place of a span among `run.spans`, it answers the lending shape for a hold for a
 * machine, and undefined for every other span and for a hold at a shape that uses nothing the drawing knows.
 * It reads the record as it is when asked: a record that has grown since is asked again.
 */
export function lenderOf(run: FactoryRun, graph: FactoryGraph): (span: number) => StationId | undefined {
  const spans = run.spans
  const indexOf = itemIndexer(run)
  const { lender, see } = lending(graph, run.items.length)
  for (let i = 0; i < spans.length; i++) {
    const k = indexOf(spans[i].item)
    if (k >= 0) see(i, spans[i], k)
  }
  return (span) => lender.get(span)
}

/** The changes of a run that set the hours of a shape, in the order they count: all that says when it is open beside the drawing and the office. */
function hourShiftsOf(station: Station, run: FactoryRun): Shift[] {
  return shiftsOf(station, run).filter((shift) => shift.hours !== undefined)
}

/** True when a shape takes work at a moment of the run: always open then, or keeping office hours while the office is open. */
function takesWorkAt(station: Station, shifts: readonly Shift[], run: FactoryRun, office: FactoryGraph['office'], time: Seconds): boolean {
  const hours = hoursAt(station, shifts, time)
  return hours === 'always' || (hours === 'office' && officeOpenAt(run, office, time))
}

/**
 * The next moment after one at which the office opens, as the engine wakes a shape that keeps office hours
 * (`nextOpening` in simulate.ts: the same days, the same sum). Null for an office that never opens.
 */
function officeOpensAfter(run: FactoryRun, office: FactoryGraph['office'], time: Seconds): Seconds | null {
  if (!(office.to > office.from)) return null
  const offset = weekOffset(run)
  const from = offset + time
  const midnight = Math.floor(from / DAY) * DAY
  for (let k = 0; k <= 8; k++) {
    const opens = midnight + k * DAY + office.from * 3600
    const day = Math.floor((((opens % WEEK) + WEEK) % WEEK) / DAY)
    if (opens > from && (office.weekends || day < 5)) return opens - offset
  }
  return null
}

/**
 * When a shape that is closed at a moment of the run opens next: by the office's hours, its own and the changes
 * in force, also past `run.ended` (the hours of a week are known beyond the record, and a change with no end
 * holds beyond it: work still in line when a run ends on a Saturday is told "until Mon 09:00"). Null: it is
 * open at that moment, or no hour says when it opens (closed as drawn or by a change that does not end; an
 * office that never opens).
 *
 * A shape is closed while its hours are 'closed', and outside the office's hours while it keeps them
 * (`hoursAt`, `officeOpenAt`: the two readings every answer here is made of). It opens at the first moment
 * after that at which they say otherwise: where a change of its hours begins or ends, or where the office
 * opens. How many work there, and whether a place is free then, is not asked.
 */
export function opensAt(station: Station, run: FactoryRun, graph: FactoryGraph, time: Seconds): Seconds | null {
  if (!Number.isFinite(time)) return null
  const office = graph.office
  const shifts = hourShiftsOf(station, run)
  if (takesWorkAt(station, shifts, run, office, time)) return null
  // The moments after this one at which the hours it keeps can change, in order; between two of them they are one.
  const turns: Seconds[] = []
  for (const shift of shifts) {
    if (shift.from > time && Number.isFinite(shift.from)) turns.push(shift.from)
    if (shift.until > time && Number.isFinite(shift.until)) turns.push(shift.until)
  }
  turns.sort((x, y) => x - y)
  let from = time
  for (let i = 0; i <= turns.length; i++) {
    const to = i < turns.length ? turns[i] : Infinity
    if (!(to > from)) continue
    const hours = hoursAt(station, shifts, from)
    if (hours === 'always') return from
    if (hours === 'office') {
      if (officeOpenAt(run, office, from)) return from
      const opens = officeOpensAfter(run, office, from)
      if (opens !== null && opens < to) return opens
    }
    from = to
  }
  return null
}

/**
 * How long a shape was open from the start of the run to a moment: by the office's hours, its own and the changes
 * in force, each for as long as it holds (`openBetween`, which `busy` is made of too). How many work there is not
 * asked: an hour it was open is one hour, with one at work or with six. Past `run.ended` it goes on by the same
 * hours.
 */
export function openSeconds(station: Station, run: FactoryRun, graph: FactoryGraph, to: Seconds): Seconds {
  if (!(to > 0)) return 0
  const shifts = hourShiftsOf(station, run)
  const cuts = [0, to]
  for (const shift of shifts) {
    if (shift.from > 0 && shift.from < to) cuts.push(shift.from)
    if (shift.until > 0 && shift.until < to) cuts.push(shift.until)
  }
  cuts.sort((x, y) => x - y)
  let open = 0
  for (let i = 0; i + 1 < cuts.length; i++) if (cuts[i + 1] > cuts[i]) open += openBetween(station, shifts, run, graph, cuts[i], cuts[i + 1])
  return open
}

/**
 * What the run spent on work that was not finished: the cost of every piece of work that is still open where the
 * record ends, its calls and its copies included, as `cases()` of the reader has it (the one reading of what a
 * piece of work cost, and of what became of it: work that was merged counts by the piece of work it joined).
 * Work that was done, that failed or that was dropped has ended, and what it cost is not in this sum. With what
 * the ended work cost it adds up to `totals.cost`; a unit still in use and a visit still under way have cost
 * nothing yet in either.
 */
export function openCost(_run: FactoryRun, _graph: FactoryGraph, reader: RunReader): number {
  let cost = 0
  for (const one of reader.cases()) if (one.fate === 'open') cost += one.cost
  return cost
}

/**
 * The one pass over the record that `tallyRun` is. `logging`: it also notes down, for every shape, the moments
 * and stretches its totals are made of (`indexTally` tells the totals up to any moment from them), and whether
 * the record is one whose totals up to a moment can be told that way (`exact`).
 */
function pass(
  run: FactoryRun,
  graph: FactoryGraph,
  until: Seconds | undefined,
  logging: boolean,
): { totals: RunTotals; stations: Record<StationId, StationTotals>; rows: Map<StationId, Row>; whole: WholeLog | null; exact: boolean } {
  const limit = until === undefined || Number.isNaN(until) ? Infinity : until
  const items = run.items
  const spans = run.spans
  const count = items.length
  const indexOf = itemIndexer(run)
  const frontier = recordEnd(run)
  const stop = Math.min(limit, frontier)

  // A first look at each item's spans in order: which is its last (what tells a span that is still under way
  // from one that ended), where each hop led, and which units went back because the visit that took them ended.
  const lastOwn = new Int32Array(count).fill(-1)
  /** For each hop: how it ended (the low two bits) and the shape it led to (the rest: its place in `targets`, plus one). */
  const hops = new Int32Array(spans.length)
  const targets: StationId[] = []
  const targetOf = new Map<StationId, number>()
  /** The shapes (by their place in `targets`) some work came to and left no span at. */
  const spanless: boolean[] = []
  const holdsUnits = new Uint8Array(count)
  const unitsHeld = new Map<number, number[]>()
  const givenBack = new Map<number, Seconds>()
  // R7: the line for a machine is seen at the machine. A hold for a unit is counted at the shape that lends it
  // (`lending`, the one reading of it, which `lenderOf` hands on).
  const { lender, see: lends } = lending(graph, count)
  for (let i = 0; i < spans.length; i++) {
    const span = spans[i]
    const k = indexOf(span.item)
    if (k < 0) continue
    lends(i, span, k)
    if (span.via !== undefined) {
      const held = unitsHeld.get(k)
      if (held) held.push(i)
      else unitsHeld.set(k, [i])
      holdsUnits[k] = 1
      continue
    }
    const before = lastOwn[k]
    if (before >= 0 && hops[before] !== 0) {
      const to = (hops[before] >> 2) - 1
      const stayed = span.kind !== 'move' && span.at === targets[to]
      hops[before] += stayed ? HOP_STAYED - HOP_LAST : HOP_PASSED - HOP_LAST
      if (!stayed) spanless[to] = true
    }
    if (holdsUnits[k] === 1) {
      const held = unitsHeld.get(k) as number[]
      let kept = 0
      for (const unit of held) {
        if (unitStillHeld(spans[unit], span, graph)) held[kept++] = unit
        else givenBack.set(unit, span.start)
      }
      held.length = kept
      if (kept === 0) {
        unitsHeld.delete(k)
        holdsUnits[k] = 0
      }
    }
    if (span.kind === 'move') {
      // Until its item's next span says otherwise, a hop is the last thing the item did.
      const to = hopTarget(span, items[k], graph)
      if (to !== undefined) {
        let at = targetOf.get(to)
        if (at === undefined) {
          at = targets.length
          targets.push(to)
          targetOf.set(to, at)
        }
        hops[i] = ((at + 1) << 2) | HOP_LAST
      }
    }
    lastOwn[k] = i
  }

  // Laps (R12: each arrival of the same work at the same shape is a lap). A visit with spans says its lap. One
  // of no length says nothing, so for the shapes that have such visits it is kept which work has been there:
  // a bit for each of those shapes, for each item.
  for (let k = 0; k < count; k++) {
    const last = lastOwn[k]
    if (last >= 0 && (hops[last] & 3) === HOP_LAST) spanless[(hops[last] >> 2) - 1] = true
  }
  const passOf = new Map<StationId, number>()
  for (let to = 0; to < targets.length; to++) if (spanless[to]) passOf.set(targets[to], passOf.size)
  const words = (passOf.size + 31) >> 5
  const been = new Int32Array(count * words)
  const begun = new Uint8Array(words > 0 ? count : 0)

  const rows = new Map<StationId, Row>()
  for (const [id, station] of graph.stations) {
    if (station.role !== 'none') rows.set(id, newRow(station, passOf.get(id) ?? -1, logging ? -Infinity : null))
  }
  /** The start of the span in hand: a shape that takes no part by the graph is in the totals from its first span or arrival. */
  let now = -Infinity
  const rowOf = (id: StationId): Row => {
    let row = rows.get(id)
    if (!row) {
      row = newRow(graph.stations.get(id), passOf.get(id) ?? -1, logging ? now : null)
      rows.set(id, row)
    }
    return row
  }
  /** False for a record whose totals up to a moment cannot be told from what is noted down (see `indexTally`). */
  let exact = true
  const finish = (row: Row, outcome: string, time: Seconds): void => {
    row.totals.finished++
    row.totals.outcomes[outcome] = (row.totals.outcomes[outcome] ?? 0) + 1
    if (row.log) {
      row.log.ends.push(time)
      row.log.outcomes.push(outcome)
    }
  }

  // The visit each item is in the middle of, and the shape its last hop brought it to.
  const visitAt: Array<Row | null> = new Array(count).fill(null)
  const cameTo: Array<Row | null> = new Array(count).fill(null)
  /** The last hop of each item, by its place among the spans (I15: a visit asks which connector brought the work). */
  const lastHop = new Int32Array(count).fill(-1)
  const visitLap = new Int32Array(count)
  const visitOutcome: Array<string | undefined> = new Array(count)
  const visitTouched = new Uint8Array(count)
  /** When noting down: when each visit began, and the latest end of a span of it that tells its outcome. */
  const visitFrom = new Float64Array(logging ? count : 0)
  const visitTold = new Float64Array(logging ? count : 0)
  const endVisit = (k: number, time: Seconds): void => {
    const row = visitAt[k]
    if (!row) return
    // An outcome that is known only after the visit is over: between the two moments the totals read otherwise.
    if (logging && visitTold[k] > time) exact = false
    finish(row, visitOutcome[k] ?? 'done', time)
    visitAt[k] = null
  }

  const hours = readHours(run, graph)
  let cost = 0
  let tokens = 0
  let peopleTime = 0
  let touches = 0
  let laps = 0
  const whole: WholeLog | null = logging ? { peopleFrom: [], peopleTo: [], touchAt: [], lapAt: [], paidAt: [], cost: [], tokens: [] } : null

  for (let i = 0; i < spans.length; i++) {
    const span = spans[i]
    if (span.start > limit) break // in order of start: nothing after this has happened yet
    // A record that is not in order of start is cut short by the line above at some moments and not at others.
    if (span.start < now) exact = false
    now = span.start
    const k = indexOf(span.item)
    if (k < 0) continue
    const item = items[k]
    // Still under way: the last span of an item that has not ended, a unit it has not given back, the span of a
    // shape it is still inside. While a record grows the engine writes the moment it has reached as their end.
    let underWay: boolean
    let realEnd: number
    if (span.via !== undefined) {
      const back = givenBack.get(i)
      underWay = item.ended === null && back === undefined && !unitGivenBack(span, frontier)
      realEnd = underWay ? Infinity : Math.min(Math.max(span.end, span.start), back ?? Infinity)
    } else {
      underWay =
        item.ended === null &&
        ((lastOwn[k] === i && span.kind !== 'move') || (span.end >= frontier && span.kind === 'work' && graph.stations.get(span.at)?.inner !== undefined))
      realEnd = underWay ? Infinity : Math.max(span.end, span.start)
    }
    const over = !underWay && realEnd <= limit
    const reached = Math.min(realEnd, stop)
    const length = Math.max(0, reached - span.start)
    if (words > 0 && begun[k] === 0 && span.via === undefined) {
      begun[k] = 1
      // A copy made at a split goes on with the laps of the work it is a copy of (core 11, row 14).
      const whole = item.call || item.parent === null ? -1 : indexOf(item.parent)
      if (whole >= 0) for (let w = 0; w < words; w++) been[k * words + w] = been[whole * words + w]
    }

    if (span.kind === 'move' && span.via === undefined) {
      lastHop[k] = i
      endVisit(k, span.start)
      if (hops[i] !== 0) {
        // It has come to the shape the connector leads to; with no span there, the visit is over in the same instant.
        const how = hops[i] & 3
        const row = rowOf(targets[(hops[i] >> 2) - 1])
        row.totals.arrived++
        row.log?.arrivals.push(span.start)
        if (row.pass >= 0) {
          // No span tells the lap of a visit of no length: it is rework when the same work has come here before.
          const word = k * words + (row.pass >> 5)
          const bit = 1 << (row.pass & 31)
          if (how !== HOP_STAYED && (been[word] & bit) !== 0) {
            laps++
            whole?.lapAt.push(span.start)
          }
          been[word] |= bit
        }
        cameTo[k] = how === HOP_STAYED ? row : null
        if (how === HOP_PASSED) finish(row, 'done', span.start)
        else if (how === HOP_LAST && item.ended !== null && item.ended <= limit && item.fate !== 'merged' && item.fate !== 'open') finish(row, 'done', Math.max(item.ended, span.start))
      }
      continue
    }
    const row = rowOf(span.at)
    const log = row.log
    // Money and tokens count when the span that carries them ends. What a span still under way carries so far
    // (with `detail: 'light'`: what the calls already answered of a visit that is still open came to) counts
    // when the record ends: only then is it known that the span will say no more.
    if ((span.cost || span.tokens) && (over || (underWay && frontier <= limit))) {
      const paid = over ? realEnd : frontier
      if (span.cost) {
        row.totals.cost += span.cost
        cost += span.cost
      }
      if (span.tokens) {
        row.totals.tokens += span.tokens
        tokens += span.tokens
      }
      if (log && whole) {
        log.paidAt.push(paid)
        log.cost.push(span.cost || 0)
        log.tokens.push(span.tokens || 0)
        whole.paidAt.push(paid)
        whole.cost.push(span.cost || 0)
        whole.tokens.push(span.tokens || 0)
      }
    }
    if (span.via !== undefined) {
      // A unit in use: a visit of its own to the shape that lends it.
      row.totals.arrived++
      row.totals.worked += length
      if (log) {
        log.arrivals.push(span.start)
        log.workFrom.push(span.start)
        log.workTo.push(realEnd)
      }
      if (over) finish(row, span.outcome ?? 'done', realEnd)
      continue
    }
    const lap = span.lap ?? 0
    if (visitAt[k] !== row || visitLap[k] !== lap) {
      endVisit(k, span.start)
      visitAt[k] = row
      visitLap[k] = lap
      visitOutcome[k] = undefined
      visitTouched[k] = 0
      if (logging) {
        visitFrom[k] = span.start
        visitTold[k] = -Infinity
      }
      // The hop that brought it here has counted its coming already.
      if (cameTo[k] !== row) {
        row.totals.arrived++
        log?.arrivals.push(span.start)
      }
      if (lap > 1 && !(lastHop[k] >= 0 && passesInto(spans[lastHop[k]], span.at, graph))) {
        laps++
        whole?.lapAt.push(span.start)
      }
      if (row.pass >= 0) been[k * words + (row.pass >> 5)] |= 1 << (row.pass & 31)
    }
    cameTo[k] = null
    if (span.outcome !== undefined && over) {
      visitOutcome[k] = span.outcome
      if (logging && realEnd > visitTold[k]) visitTold[k] = realEnd
    }
    if (span.kind === 'work') {
      row.totals.worked += length
      if (log) {
        log.workFrom.push(span.start)
        log.workTo.push(realEnd)
      }
      if (row.station?.inner) {
        // A shape with a diagram inside: its one span covers the whole journey inside, where the time is counted,
        // and its visit ends when that span does, not at the first span inside.
        if (over) {
          if (logging && visitTold[k] > realEnd) exact = false
          finish(row, visitOutcome[k] ?? 'done', realEnd)
        }
        visitAt[k] = null
        continue
      }
      const person = (span.by ?? row.station?.by) === 'person'
      if (person) {
        peopleTime += length
        if (whole) {
          whole.peopleFrom.push(span.start)
          whole.peopleTo.push(realEnd)
        }
        if (!visitTouched[k]) {
          visitTouched[k] = 1
          touches++
          whole?.touchAt.push(span.start)
        }
      }
    } else if (standsInLine(span)) {
      // A line: here, or for a machine at the shape that lends it (the visiting shape when the record does not say which).
      const lent = span.reason === 'machine' ? lender.get(i) : undefined
      const line = lent === undefined ? row : rowOf(lent)
      const noted = line.log
      line.totals.waited += length
      if (noted) {
        noted.lineFrom.push(span.start)
        noted.lineTo.push(realEnd)
      }
      if (length > line.totals.longestWait) line.totals.longestWait = length
      if (length > 0) {
        line.lineStarts.push(span.start)
        if (over) line.lineEnds.push(realEnd)
        // The part of it that fell outside hours: all of a hold for opening hours, else what the hours say.
        const shut = (from: Seconds, to: Seconds): void => {
          line.totals.waitedClosed += to - from
          if (noted) {
            noted.closedFrom.push(from)
            noted.closedTo.push(underWay && to >= reached ? Infinity : to)
          }
        }
        if (span.reason === 'hours') shut(span.start, reached)
        else hours.closed(hours.of(lent ?? span.at), span.start, reached, shut)
      }
    } else if (heldOnPurpose(span)) {
      row.totals.held += length
      if (log) {
        log.heldFrom.push(span.start)
        log.heldTo.push(realEnd)
      }
    }
  }
  // The visits that ended with their item, and not by becoming part of another.
  for (let k = 0; k < count; k++) {
    if (!visitAt[k]) continue
    const item = items[k]
    if (item.ended !== null && item.ended <= limit && item.fate !== 'merged' && item.fate !== 'open') endVisit(k, logging ? Math.max(item.ended, visitFrom[k]) : item.ended)
  }

  const totals: RunTotals = {
    started: 0,
    done: 0,
    failed: 0,
    dropped: 0,
    open: 0,
    leadTime: null,
    time: emptyTimeSplit(),
    escaped: 0,
    cost,
    tokens,
    costPerDone: null,
    peopleTime,
    touches,
    laps,
    bottleneck: null,
  }
  const leads: number[] = []
  // Where the time went: the splits of the pieces of work done by now, added up, then their average.
  const times = caseTimes(run, graph)
  const time = totals.time
  for (let k = 0; k < count; k++) {
    const item = items[k]
    if (item.parent !== null || item.born > limit) continue
    totals.started++
    const last = finalItem(run, item, indexOf)
    if (last.ended === null || last.ended > limit) continue
    if (last.fate === 'done') {
      totals.done++
      leads.push(last.ended - item.born)
      if (last.flawed === true) totals.escaped++
      const split = times.get(item.case)
      if (split) for (const part of TIME_PARTS) time[part] += split[part]
    } else if (last.fate === 'failed') totals.failed++
    else if (last.fate === 'dropped') totals.dropped++
  }
  totals.open = totals.started - totals.done - totals.failed - totals.dropped
  if (leads.length > 0) {
    leads.sort((x, y) => x - y)
    totals.leadTime = { typical: median(leads), slow: shareBelow(leads, 0.95) }
  }
  if (totals.done > 0) {
    totals.costPerDone = cost / totals.done
    for (const part of TIME_PARTS) time[part] /= totals.done
  }

  const stations: Record<StationId, StationTotals> = {}
  let longest = 0
  for (const [id, row] of rows) {
    const out = row.totals
    out.longestLine = mostAtOnce(row.lineStarts, row.lineEnds)
    out.caught = caughtAt(run, id)
    if (row.station) out.busy = busyOf(row.station, run, graph, out.worked, stop)
    stations[id] = out
    if (out.waited > longest) {
      longest = out.waited
      totals.bottleneck = id
    }
  }
  return { totals, stations, rows, whole, exact }
}

/** What a run came to up to a moment (the whole run when `until` is absent). `simulate` fills `run.totals` with it. */
export function totalsOf(run: FactoryRun, graph: FactoryGraph, until?: Seconds): RunTotals {
  return tallyRun(run, graph, until).totals
}

/** What a run came to at every shape that took part. `simulate` fills `run.stations` with it. */
export function stationsOf(run: FactoryRun, graph: FactoryGraph, until?: Seconds): Record<StationId, StationTotals> {
  return tallyRun(run, graph, until).stations
}

/* ------------------------------------------------------- totals up to any moment */

/** How many of a list in order are at or before a moment. */
function upTo(times: ArrayLike<number>, time: number): number {
  let low = 0
  let high = times.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (times[middle] <= time) low = middle + 1
    else high = middle
  }
  return low
}

/** How many of a list in order are before a moment. */
function before(times: ArrayLike<number>, time: number): number {
  let low = 0
  let high = times.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (times[middle] < time) low = middle + 1
    else high = middle
  }
  return low
}

/**
 * The stretches of one kind at one shape (in line, or being worked on), so that what they add up to by any
 * moment is found by search. A stretch that is still going counts up to the moment asked about.
 */
class Stretches {
  /** When each began, in order; and their sum so far, kept in two parts so that the difference of two sums is exact to the last place. */
  private readonly starts: Float64Array
  private readonly startSum: Float64Array
  private readonly startRest: Float64Array
  /** In order of end, for those whose end is known: the ends, the lengths added up, the starts added up, the longest so far. */
  private readonly ends: Float64Array
  private readonly lengthSum: Float64Array
  private readonly endedSum: Float64Array
  private readonly endedRest: Float64Array
  private readonly longest: Float64Array
  /** In order of end, those still going last: the earliest start from each place on. */
  private readonly earliest: Float64Array
  /** For a line: when each stretch of some length began, and the most there were at once so far. */
  private readonly lineStarts: Float64Array
  private readonly most: Int32Array

  constructor(from: readonly number[], to: readonly number[]) {
    const count = from.length
    this.starts = Float64Array.from(from)
    this.startSum = new Float64Array(count + 1)
    this.startRest = new Float64Array(count + 1)
    addUp(this.starts, this.startSum, this.startRest)
    const order = new Int32Array(count)
    // Where work is taken in the order it came, the stretches end in the order they began: no sorting then.
    let inOrder = true
    for (let i = 0; i < count; i++) {
      order[i] = i
      if (i > 0 && to[i] < to[i - 1]) inOrder = false
    }
    if (!inOrder) order.sort((a, b) => (to[a] < to[b] ? -1 : to[a] > to[b] ? 1 : a - b))
    let ended = 0
    while (ended < count && to[order[ended]] < Infinity) ended++
    this.ends = new Float64Array(ended)
    this.lengthSum = new Float64Array(ended + 1)
    this.longest = new Float64Array(ended + 1)
    const endedStarts = new Float64Array(ended)
    for (let j = 0; j < ended; j++) {
      const i = order[j]
      const length = to[i] - from[i]
      this.ends[j] = to[i]
      endedStarts[j] = from[i]
      this.lengthSum[j + 1] = this.lengthSum[j] + length
      this.longest[j + 1] = length > this.longest[j] ? length : this.longest[j]
    }
    this.endedSum = new Float64Array(ended + 1)
    this.endedRest = new Float64Array(ended + 1)
    addUp(endedStarts, this.endedSum, this.endedRest)
    this.earliest = new Float64Array(count + 1)
    this.earliest[count] = Infinity
    for (let j = count - 1; j >= 0; j--) this.earliest[j] = Math.min(this.earliest[j + 1], from[order[j]])
    // The line: the stretches of some length, as `mostAtOnce` counts them.
    const lineStarts: number[] = []
    const lineEnds: number[] = []
    for (let i = 0; i < count; i++) {
      if (!(to[i] > from[i])) continue
      lineStarts.push(from[i])
      if (to[i] < Infinity) lineEnds.push(to[i])
    }
    const sorted = Float64Array.from(lineEnds).sort()
    this.lineStarts = Float64Array.from(lineStarts)
    this.most = new Int32Array(lineStarts.length)
    let most = 0
    let here = 0
    let e = 0
    for (let i = 0; i < lineStarts.length; i++) {
      while (e < sorted.length && sorted[e] <= lineStarts[i]) {
        here--
        e++
      }
      here++
      if (here > most) most = here
      this.most[i] = most
    }
  }

  /** The time of the stretches that began by `until`, each counted up to `stop` at most. */
  total(until: Seconds, stop: Seconds): number {
    const began = upTo(this.starts, until)
    if (began === 0) return 0
    const over = upTo(this.ends, stop)
    const going = began - over
    if (going <= 0) return this.lengthSum[over]
    const theirStarts = this.startSum[began] - this.endedSum[over] + (this.startRest[began] - this.endedRest[over])
    return this.lengthSum[over] + Math.max(0, stop * going - theirStarts)
  }

  /** The longest of them, the one that has been going longest counted up to `stop`. */
  longestBy(until: Seconds, stop: Seconds): number {
    const over = upTo(this.ends, stop)
    let longest = this.longest[over]
    const first = this.earliest[over]
    if (first <= until && stop - first > longest) longest = stop - first
    return longest
  }

  /** The most that were going at once before `stop`. */
  mostBy(stop: Seconds): number {
    const began = before(this.lineStarts, stop)
    return began > 0 ? this.most[began - 1] : 0
  }
}

/** Adds a list up as it goes: `sum[i]` and `rest[i]` together are the sum of the first `i`, with nothing lost to rounding. */
function addUp(values: Float64Array, sum: Float64Array, rest: Float64Array): void {
  let total = 0
  let lost = 0
  for (let i = 0; i < values.length; i++) {
    const value = values[i]
    const next = total + value
    // What the addition above rounded away (the larger of the two first, so that the difference is exact).
    lost += Math.abs(total) >= Math.abs(value) ? total - next + value : value - next + total
    total = next
    sum[i + 1] = total
    rest[i + 1] = lost
  }
}

/** One shape's totals, ready to be told up to any moment. */
interface RowIndex {
  since: Seconds
  station: Station | undefined
  arrivals: Float64Array
  ends: Float64Array
  /** When visits ended in each way, in the order the ways first came up. */
  byOutcome: Array<[outcome: string, times: Float64Array]>
  line: Stretches
  /** The stretches of the line that fell outside hours, and the stretches work was held here on purpose. */
  closed: Stretches
  held: Stretches
  work: Stretches
  paidAt: Float64Array
  costSum: Float64Array
  tokenSum: Float64Array
}

/** Stretches in order of start: a long wait leaves several, noted down after those of the waits that began meanwhile. */
function inOrderOfStart(from: readonly number[], to: readonly number[]): [from: number[], to: number[]] {
  let sorted = true
  for (let i = 1; i < from.length && sorted; i++) if (from[i] < from[i - 1]) sorted = false
  if (sorted) return [from as number[], to as number[]]
  const order = from.map((_, i) => i).sort((a, b) => from[a] - from[b] || a - b)
  return [order.map((i) => from[i]), order.map((i) => to[i])]
}

/** The totals of a run and of its shapes up to any moment, by search. */
export interface TallyIndex {
  /** One shape's totals up to a moment; undefined for a shape that had no part in the run by then. */
  station(id: StationId, until: Seconds): StationTotals | undefined
  /**
   * The totals of the whole run up to a moment. Undefined when the index cannot say them and only the pass can.
   * (It can for every record it indexes: the time of a piece of work is counted from entering to its end, so a
   * copy that outlives the work it was split from changes nothing once that work is done.)
   */
  totals(until: Seconds): RunTotals | undefined
}

/**
 * Reads the record once, so that `stationsOf(run, graph, until)[id]` can afterwards be told for any shape and any
 * moment by a few searches and no pass over the record (the reader is asked for it every frame). The numbers are
 * those of the one pass: the counts to the letter, the sums to the last places of rounding (they are added up
 * in another order).
 *
 * Null for a record that cannot be read this way: one whose spans are not in order of start, or in which a
 * visit's outcome is known only after the visit has ended. `tallyRun` reads those as it reads every record.
 * The index is of the record as it is now: one that has grown since is to be indexed again.
 */
export function indexTally(run: FactoryRun, graph: FactoryGraph): TallyIndex | null {
  const { rows, whole, exact } = pass(run, graph, undefined, true)
  if (!exact || !whole) return null
  const frontier = recordEnd(run)
  const items = run.items
  const indexOf = itemIndexer(run)

  // The pieces of work: when each entered, and how and when it ended (a merged one by the item it is part of).
  const entered: number[] = []
  const endings: Array<{ at: Seconds; fate: number; k: number; lead: Seconds; flawed: boolean }> = []
  for (let k = 0; k < items.length; k++) {
    const item = items[k]
    if (item.parent !== null) continue
    entered.push(item.born)
    const last = finalItem(run, item, indexOf)
    const fate = last.fate === 'done' ? 0 : last.fate === 'failed' ? 1 : last.fate === 'dropped' ? 2 : -1
    if (last.ended === null || fate < 0) continue
    endings.push({ at: last.ended, fate, k, lead: last.ended - item.born, flawed: last.flawed === true })
  }
  entered.sort((a, b) => a - b)
  endings.sort((a, b) => a.at - b.at || a.k - b.k)
  const endedAt: Float64Array[] = [0, 1, 2].map((fate) => Float64Array.from(endings.filter((one) => one.fate === fate).map((one) => one.at)))
  const done = endings.filter((one) => one.fate === 0)
  const leads = Float64Array.from(done.map((one) => one.lead))
  const escapedAt = Float64Array.from(done.filter((one) => one.flawed).map((one) => one.at))
  // Where the time went, added up over the pieces of work in the order they were done: one list for each part.
  const times = caseTimes(run, graph)
  const timeSum = TIME_PARTS.map(() => new Float64Array(done.length + 1))
  done.forEach((one, j) => {
    const split = times.get(items[one.k].case)
    TIME_PARTS.forEach((part, p) => {
      timeSum[p][j + 1] = timeSum[p][j] + (split ? split[part] : 0)
    })
  })
  const paid = new Int32Array(whole.paidAt.length)
  for (let i = 0; i < paid.length; i++) paid[i] = i
  paid.sort((a, b) => whole.paidAt[a] - whole.paidAt[b] || a - b)
  const paidAt = Float64Array.from(paid, (i) => whole.paidAt[i])
  const costSum = new Float64Array(paid.length + 1)
  const tokenSum = new Float64Array(paid.length + 1)
  for (let j = 0; j < paid.length; j++) {
    costSum[j + 1] = costSum[j] + whole.cost[paid[j]]
    tokenSum[j + 1] = tokenSum[j] + whole.tokens[paid[j]]
  }
  const people = new Stretches(whole.peopleFrom, whole.peopleTo)
  const touchAt = Float64Array.from(whole.touchAt)
  const lapAt = Float64Array.from(whole.lapAt)
  const rowIds = [...rows.keys()]
  /** The lead times of the first so many that were done, worked out again only when one more is done. */
  let leadOf = -1
  let leadTime: RunTotals['leadTime'] = null
  const indexed = new Map<StationId, RowIndex>()
  const indexOfRow = (id: StationId): RowIndex | undefined => {
    let index = indexed.get(id)
    if (index) return index
    const row = rows.get(id)
    const log = row?.log
    if (!row || !log) return undefined
    const names: string[] = []
    const times = new Map<string, number[]>()
    for (let i = 0; i < log.ends.length; i++) {
      const list = times.get(log.outcomes[i])
      if (list) list.push(log.ends[i])
      else {
        names.push(log.outcomes[i])
        times.set(log.outcomes[i], [log.ends[i]])
      }
    }
    const paid = new Int32Array(log.paidAt.length)
    for (let i = 0; i < paid.length; i++) paid[i] = i
    paid.sort((a, b) => log.paidAt[a] - log.paidAt[b] || a - b)
    const costSum = new Float64Array(paid.length + 1)
    const tokenSum = new Float64Array(paid.length + 1)
    for (let j = 0; j < paid.length; j++) {
      costSum[j + 1] = costSum[j] + log.cost[paid[j]]
      tokenSum[j + 1] = tokenSum[j] + log.tokens[paid[j]]
    }
    index = {
      since: log.since,
      station: row.station,
      arrivals: Float64Array.from(log.arrivals),
      ends: Float64Array.from(log.ends).sort(),
      byOutcome: names.map((name) => [name, Float64Array.from(times.get(name) as number[]).sort()]),
      line: new Stretches(log.lineFrom, log.lineTo),
      closed: new Stretches(...inOrderOfStart(log.closedFrom, log.closedTo)),
      held: new Stretches(log.heldFrom, log.heldTo),
      work: new Stretches(log.workFrom, log.workTo),
      paidAt: Float64Array.from(paid, (i) => log.paidAt[i]),
      costSum,
      tokenSum,
    }
    indexed.set(id, index)
    // What was noted down is in the index now.
    row.log = null
    return index
  }
  return {
    totals(until: Seconds): RunTotals | undefined {
      const stop = Math.min(until, frontier)
      const finished = upTo(endedAt[0], until)
      if (finished !== leadOf) {
        leadOf = finished
        const sorted = leads.slice(0, finished).sort()
        leadTime = finished > 0 ? { typical: median(sorted), slow: shareBelow(sorted, 0.95) } : null
      }
      const spent = upTo(paidAt, until)
      const totals: RunTotals = {
        started: upTo(entered, until),
        done: finished,
        failed: upTo(endedAt[1], until),
        dropped: upTo(endedAt[2], until),
        open: 0,
        leadTime: leadTime ? { ...leadTime } : null,
        time: emptyTimeSplit(),
        escaped: upTo(escapedAt, until),
        cost: costSum[spent],
        tokens: tokenSum[spent],
        costPerDone: null,
        peopleTime: people.total(until, stop),
        touches: upTo(touchAt, until),
        laps: upTo(lapAt, until),
        bottleneck: null,
      }
      totals.open = totals.started - totals.done - totals.failed - totals.dropped
      if (totals.done > 0) {
        totals.costPerDone = totals.cost / totals.done
        TIME_PARTS.forEach((part, p) => {
          totals.time[part] = timeSum[p][finished] / finished
        })
      }
      let longest = 0
      for (const id of rowIds) {
        const row = indexOfRow(id)
        if (!row || !(row.since <= until)) continue
        const waited = row.line.total(until, stop)
        if (waited > longest) {
          longest = waited
          totals.bottleneck = id
        }
      }
      return totals
    },
    station(id: StationId, until: Seconds): StationTotals | undefined {
      const row = indexOfRow(id)
      if (!row || !(row.since <= until)) return undefined
      const stop = Math.min(until, frontier)
      const totals = emptyStationTotals()
      totals.arrived = upTo(row.arrivals, until)
      totals.finished = upTo(row.ends, until)
      for (const [outcome, times] of row.byOutcome) {
        const ended = upTo(times, until)
        if (ended > 0) totals.outcomes[outcome] = ended
      }
      totals.waited = row.line.total(until, stop)
      totals.longestWait = row.line.longestBy(until, stop)
      totals.longestLine = row.line.mostBy(stop)
      totals.waitedClosed = row.closed.total(until, stop)
      totals.held = row.held.total(until, stop)
      totals.caught = caughtAt(run, id)
      totals.worked = row.work.total(until, stop)
      const paid = upTo(row.paidAt, until)
      totals.cost = row.costSum[paid]
      totals.tokens = row.tokenSum[paid]
      if (row.station) totals.busy = busyOf(row.station, run, graph, totals.worked, stop)
      return totals
    },
  }
}

/* ------------------------------------------------------------------- measures */

/** A measure of the whole run, from its totals. Null when the totals cannot say: nothing was done, or it is a measure of one shape. */
export function totalMeasure(totals: RunTotals, id: MeasureId): number | null {
  switch (id) {
    case 'done':
      return totals.done
    case 'failed':
      return totals.failed
    case 'dropped':
      return totals.dropped
    case 'open':
      return totals.open
    case 'leadTime':
      return totals.leadTime ? totals.leadTime.typical : null
    case 'leadTimeSlow':
      return totals.leadTime ? totals.leadTime.slow : null
    case 'waiting':
      // All the time that is waiting for someone or something: for people, for opening hours, in line, for a machine.
      return totals.done > 0 ? totals.time.forPeople + totals.time.closed + totals.time.inLine + totals.time.forMachines : null
    case 'doneShare':
      return totals.started > 0 ? totals.done / totals.started : null
    case 'escaped':
      return totals.escaped
    case 'cost':
      return totals.cost
    case 'costPerDone':
      return totals.costPerDone
    case 'tokens':
      return totals.tokens
    case 'peopleTime':
      return totals.peopleTime
    case 'touches':
      return totals.touches
    case 'laps':
      return totals.laps
    default:
      return null // the longest line, the longest wait and how busy belong to the shapes: `measure` asks them
  }
}

/** A measure at one shape, from its totals. Null for what one shape cannot say (a lead time, people's time). */
export function stationMeasure(row: StationTotals, id: MeasureId): number | null {
  switch (id) {
    case 'done':
      return row.finished
    case 'failed': {
      let bad = 0
      for (const [name, n] of Object.entries(row.outcomes)) if (outcomeTone(name) === 'bad') bad += n
      return bad
    }
    case 'dropped':
      return (row.outcomes.dropped ?? 0) + (row.outcomes.skipped ?? 0)
    case 'waiting':
    case 'longestWait':
      return row.longestWait
    case 'doneShare': {
      // Of what came here, the share that left as done: not badly, and not dropped or skipped.
      if (!(row.arrived > 0)) return null
      let lost = (row.outcomes.dropped ?? 0) + (row.outcomes.skipped ?? 0)
      for (const [name, n] of Object.entries(row.outcomes)) if (outcomeTone(name) === 'bad') lost += n
      return Math.max(0, row.finished - lost) / row.arrived
    }
    case 'line':
      return row.longestLine
    case 'busy':
      return row.busy
    case 'cost':
      return row.cost
    case 'costPerDone':
      return row.finished > 0 ? row.cost / row.finished : null
    case 'tokens':
      return row.tokens
    default:
      return null
  }
}

/**
 * One measure of a run: of the whole run, or at one shape. Null when it cannot be said.
 *
 * Of the whole run: `waiting` is the time an average piece of work that was done spent waiting: for people,
 * for opening hours, in line and for machines (null when none was done); `longestWait` is the longest single
 * wait at any shape; `doneShare` is what was done over what started (null when nothing started); `escaped`
 * the flawed pieces of work that ended as done. `line` and `busy` are null, they belong to a shape.
 *
 * At a shape, where its `StationTotals` speak: `longestWait`, and `waiting` as it always was, are the longest
 * anything waited there (the sentence in `ScenarioCheck.say`: "nobody waits for review longer than a day"),
 * `line` the longest its line got, `done` the visits that ended there, `failed` those that ended badly,
 * `dropped` those that ended as dropped or skipped, `doneShare` the share of what came there that left as
 * done, `costPerDone` its cost over its visits (null with none). `escaped` at a shape is read from the record:
 * the flawed pieces of work whose journey ended there as done. Where such a journey ends on a hop (the last
 * shape left no span) only the graph says where the connector leads: `checkRun(run, graph)` has it, and this
 * function, which has the record alone, then answers null rather than a count that leaves some out (as it
 * does when it is given what is kept of a run, which has no record at all).
 * `leadTime`, `leadTimeSlow`, `peopleTime`, `touches`, `laps` and `open` are null at a shape.
 */
export function measure(run: FactoryRun, id: MeasureId, at?: StationId): number | null {
  return measureOn(run, id, at, undefined)
}

function measureOn(run: FactoryRun, id: MeasureId, at: StationId | undefined, graph: FactoryGraph | undefined): number | null {
  if (at === undefined) {
    if (id !== 'longestWait') return totalMeasure(run.totals, id)
    let longest: number | null = null
    for (const row of Object.values(run.stations)) if (longest === null || row.longestWait > longest) longest = row.longestWait
    return longest
  }
  const row = Object.hasOwn(run.stations, at) ? run.stations[at] : undefined
  if (!row) return null
  return id === 'escaped' ? escapedAt(run, at, graph) : stationMeasure(row, id)
}

/**
 * The flawed pieces of work whose journey ended as done at a shape. Where a journey ends on a hop (the last
 * shape left no span) the graph says where the connector leads; without one the record cannot say, and the
 * answer is null.
 */
function escapedAt(run: FactoryRun, at: StationId, graph: FactoryGraph | undefined): number | null {
  // What is kept of a run has its totals and no record: it cannot say where a journey ended.
  if (!Array.isArray(run.items) || !Array.isArray(run.spans)) return null
  const indexOf = itemIndexer(run)
  /** How many pieces of work ended, flawed and done, as each item (several when they were gathered into one). */
  const ended = new Map<number, number>()
  for (const item of run.items) {
    if (item.parent !== null) continue
    const last = finalItem(run, item, indexOf)
    if (last.fate !== 'done' || last.ended === null || last.flawed !== true) continue
    const k = indexOf(last.id)
    ended.set(k, (ended.get(k) ?? 0) + 1)
  }
  if (ended.size === 0) return 0
  const lastSpan = new Map<number, RunSpan>()
  for (const span of run.spans) {
    if (span.via !== undefined) continue
    const k = indexOf(span.item)
    if (ended.has(k)) lastSpan.set(k, span)
  }
  let escaped = 0
  for (const [k, span] of lastSpan) {
    if (span.kind === 'move' && !graph) return null
    const where = span.kind !== 'move' ? span.at : hopTarget(span, run.items[k], graph as FactoryGraph)
    if (where === at) escaped += ended.get(k) ?? 0
  }
  return escaped
}

/**
 * The shapes of the record a check points at. With the graph: the shape of that diagram (`NodeRef`: ids are
 * unique within one diagram only), every copy of it when several shapes open the same diagram. Without one a
 * record cannot say which diagram a shape is in: a shape of an inner diagram is then found by its id alone.
 */
function stationsOfRef(run: FactoryRun, at: NodeRef, graph: FactoryGraph | undefined): StationId[] {
  if (graph) {
    const ids: StationId[] = []
    const diagram = at.diagram ?? null
    for (const [id, station] of graph.stations) if (station.nodeId === at.node && station.diagram === diagram && Object.hasOwn(run.stations, id)) ids.push(id)
    if (ids.length > 0 || at.diagram !== undefined) return ids
  }
  if (at.diagram === undefined) return Object.hasOwn(run.stations, at.node) ? [at.node] : []
  const ending = `/${at.node}`
  return Object.keys(run.stations).filter((id) => id.endsWith(ending))
}

/**
 * The scenario's expectations against what the run came to. `simulate` fills `run.checks` with it.
 *
 * An expectation at a shape is answered by the shape of the diagram it names. That needs the graph: pass it
 * (`simulate` does). Without one a record cannot say which diagram a shape is in: a shape of an inner diagram
 * is then found by its id alone, in whichever diagram it is, for every run alike (nothing is remembered from
 * the run's totals). Several copies of one inner shape (several doorways into one diagram): the copy that does
 * worst by the check speaks for all (4.7).
 *
 * A run that ended too big says how far the working out got, not what the run comes to: nothing is checked on
 * it, and each expectation stands with no figure, neither met nor not met.
 */
export function checkRun(run: FactoryRun, graph?: FactoryGraph): FactoryRun['checks'] {
  const known = graph
  if (run.stopped === 'tooBig') return (run.scenario.expects ?? []).map((check) => ({ check, value: null, passed: null }))
  return (run.scenario.expects ?? []).map((check) => {
    let value: number | null
    if (!check.at) value = measureOn(run, check.measure, undefined, known)
    else {
      value = null
      for (const id of stationsOfRef(run, check.at, known)) {
        const one = measureOn(run, check.measure, id, known)
        if (one === null) continue
        if (value === null || (check.is === 'under' ? one > value : one < value)) value = one
      }
    }
    const passed = value === null ? null : check.is === 'under' ? value < check.value : value > check.value
    return { check, value, passed }
  })
}

/**
 * Two runs side by side, measure by measure. `better`: true when `a` is the better of the two, false when `b`
 * is, null when it cannot be said (one of them has no number, or they are equal).
 */
export function compareTotals(a: RunTotals, b: RunTotals): Array<{ measure: MeasureId; a: number | null; b: number | null; better: boolean | null }> {
  return (Object.keys(MEASURES) as MeasureId[]).map((id) => {
    const x = totalMeasure(a, id)
    const y = totalMeasure(b, id)
    const better = x === null || y === null || x === y ? null : MEASURES[id].better === 'more' ? x > y : x < y
    return { measure: id, a: x, b: y, better }
  })
}

function plainValue(id: MeasureId, value: number): string {
  const unit = MEASURES[id].unit
  if (unit === 'money') return `$${value.toFixed(2)}`
  if (unit === 'share') return `${Math.round(value * 100)}%`
  if (unit !== 'time') return String(value)
  if (value < 90) return `${Math.round(value)} s`
  if (value < 5400) return `${Math.round(value / 60)} min`
  if (value < 2 * DAY) return `${Math.round(value / 360) / 10} h`
  return `${Math.round(value / (DAY / 10)) / 10} days`
}

/** A short, stable id from text: the engine makes no ids from chance or from a clock. */
function fingerprint(text: string): string {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}

/** A run without the record of how it went: what it was a run of and what it came to. */
export type RunCame = Omit<FactoryRun, 'items' | 'spans' | 'marks'>

/** What is kept of a run to compare with later: what it came to, not how it went. */
export function summarize(run: RunCame, name: string, keptAt: string): RunSummary {
  return {
    id: `k_${fingerprint(`${run.id}|${run.basis}|${run.seed}|${name}|${keptAt}`)}`,
    name,
    scenarioId: run.scenario.id,
    scenarioName: run.scenario.name,
    version: 2,
    part: run.part,
    ...(run.whatIf ? { whatIf: { ...run.whatIf } } : {}),
    ...(run.stopped === 'tooBig' ? { outgrew: run.outgrew ?? 'size' } : {}),
    keptAt,
    seed: run.seed,
    asDrawn: run.asDrawn,
    basis: run.basis,
    totals: structuredCloneTotals(run.totals),
    stations: Object.fromEntries(Object.entries(run.stations).map(([id, row]) => [id, { ...row, outcomes: { ...row.outcomes } }])),
    checks: run.checks.map(({ check, value, passed }) => ({
      say: check.say ?? `${MEASURES[check.measure].name} ${check.is} ${plainValue(check.measure, check.value)}`,
      value,
      passed,
    })),
  }
}

function structuredCloneTotals(totals: RunTotals): RunTotals {
  return { ...totals, leadTime: totals.leadTime ? { ...totals.leadTime } : null, time: { ...totals.time } }
}
