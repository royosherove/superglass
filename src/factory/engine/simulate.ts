import { hasLoad, isBadOutcome, isTour, leadStart } from '../../model/factory'
import { markWritten } from '../../model/formatMarks'
import type {
  EdgeFactory,
  FactoryRun,
  ID,
  LinkId,
  NodeFactory,
  RunItem,
  RunMark,
  RunSpan,
  RunTotals,
  Scenario,
  ScenarioChange,
  ScenarioStart,
  ScenarioStep,
  Seconds,
  StationId,
  WorkKindId,
} from '../../model/types'
import { EventQueue } from '../../sim/eventQueue'
import type { QueuedEvent } from '../../sim/eventQueue'
import { Rng } from '../../sim/rng'
import { insideLeftOut } from './bound'
import { draw, hashText, normalAt } from './chance'
import type { DrawFor } from './chance'
import { checkRun, emptyTimeSplit, tallyRun } from './measures'
import { budgetWatches, firstNo, nameOf, outOf, stepName } from './problems'
import { createStory } from './told'
import type { ToldHop } from './told'
import { ENGINE_VERSION } from './types'
import type { EngineLimits, FactoryGraph, Link, SimulateOptions, Simulation, Station } from './types'
import { callWaitsWords } from '../words/callWaits'

/**
 * The rules of a run (docs/design/ai-factory-core.md, section 3.3, R1 to R17 and R19; inner diagrams, 3.6; the told
 * path is in told.ts), as revised by docs/design/ai-factory-spec.md, 4.3 to 4.6: chance belongs to the piece of
 * work (chance.ts), the lead is in every run, a single piece of work leaves nothing to luck, and a story that
 * stays outside a shape lets its inside run by itself (T7). A discrete-event simulation: every visit of a piece of work to a shape is a small process that
 * waits for time to pass, for a worker, for an answer or for the other parts, and the events are handled strictly
 * in order of time. Pure and seeded: the same graph, scenario and seed give the same record, object for object.
 */

export const ENGINE_LIMITS: EngineLimits = { items: 400_000, spans: 1_500_000, events: 5_000_000, alive: 125_000, held: 250_000, depth: 3, placed: 100_000, seconds: 366 * 86_400 }

const HOUR = 3600
const DAY = 86_400
const WEEK = 7 * DAY
/** A run with no time limit gives up after this long (R17). */
const STALL_AFTER = 60 * DAY
/**
 * R19: how often a single piece of work that no step tells may come to a shape that has no number of laps of its
 * own. One more arrival gives up, so that "One piece of work" ends whatever loops the drawing has.
 */
export const SINGLE_LAPS = 3
/** A stream with no length of its own lasts one working day (the scenario's clock). */
const WORKING_DAY = 8 * HOUR
/** How long work is held after a crash at a shape that resumes (R14). */
const CRASH_PAUSE = 60
/** The shares of a budget at which there is a mark (R15). */
const BUDGET_LEVELS = [0.5, 0.8, 1]
/** How deep one free worker may hand on to the next within one moment before the rest waits for the next event. */
const GRANT_DEPTH = 64
/**
 * How many calls or copies may start inside one another within one moment: beyond it they lead round in a circle.
 * Each is several frames deep, and the stack of a new Node process holds far fewer of them than of warm code:
 * 64, as for `GRANT_DEPTH`, is more than any drawing nests in one moment and well within the stack everywhere.
 */
const NESTING = 64
/**
 * How many hops one piece of work may make within one moment (R17): beyond it, it goes round a circle of hand-offs
 * that takes no time, and time would never pass again. Far more than any drawing that ends asks of one moment (a
 * file holds `laps` to a thousand at most, core 2.5), and few enough to be found in a blink instead of at a size limit.
 */
const SPIN = 50_000
/** "a fourth time": the number of an arrival in words, read from the limit in force (R19). */
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth']
const nth = (n: number): string => ORDINALS[n - 1] ?? `${n}th`
/** A stack that ran out, as each JavaScript engine says it. */
const stackRanOut = (error: unknown): boolean =>
  error instanceof Error && (error.name === 'RangeError' || error.name === 'InternalError') && /call stack|recursion/i.test(error.message)

/** The counts that a run can outgrow while it is worked out. */
type Count = 'items' | 'spans' | 'events' | 'alive' | 'held'

/** What a run that outgrew a count has too many of, as its last sentence names them. */
const TOO_MANY: Record<Count, string> = {
  items: 'pieces of work and calls',
  spans: 'stretches of time',
  events: 'moments',
  alive: 'pieces of work and calls under way at once',
  held: 'pieces of work held to gather a batch or to wait for their other parts',
}

/** Thrown from anywhere in a run that outgrew a limit; `advance` turns it into a run that stopped as `tooBig`. */
class Outgrown extends Error {
  what: Count | 'depth'
  /** A piece of work went round and round within one moment (`SPIN`). */
  round: boolean
  constructor(what: Count | 'depth', round = false) {
    super(`The run outgrew a limit (${what}).`)
    this.what = what
    this.round = round
  }
}

const isBad = isBadOutcome

/**
 * "A single piece of work", the one test (docs/design/ai-factory-spec.md, 4.3): the run's part is the lead; or the
 * scenario's load is 'one', it lists at most one piece of work and nothing extra was sent. Only then nothing in
 * the run is left to luck: the typical time at every shape, the first listed outcome, the largest share, the way
 * least travelled, three laps at most (R8 to R11, R14, R19), and no work is flawed (R20). `run.again` is
 * unavailable there. Everything else draws by chance, a scenario that lists forty included.
 */
export function isSingle(scenario: Scenario, options: SimulateOptions = {}): boolean {
  if (options.part === 'lead') return true
  return !hasLoad(scenario) && !(options.extra?.starts?.length ?? 0)
}

/* --------------------------------------------------------------------- pieces */

/** What a process waits for: time to pass (0), a worker (1), the answer to a call (2), or to be woken (3). */
type Wait =
  | { w: 0; s: Seconds }
  | { w: 1; ids: readonly StationId[]; ask: Ask }
  | { w: 2; box: Box }
  | { w: 3; list: Array<() => void> }
type Proc<R = void> = Generator<Wait, R, unknown>

interface Ask {
  patience: Seconds
  /** Ahead of the line: a visit that let go of its worker while it waited for an answer. */
  front: boolean
  /** Asked by a waiting place for whoever serves it: the line is seen there, so the server's `holds` does not count. */
  fromWait: boolean
}
interface Grant {
  outcome: string
  stationId: StationId
}
interface Request {
  ids: readonly StationId[]
  then: (grant: Grant) => void
  gone: boolean
}
/** Where the answer to a call is left for the visit that made it. */
interface Box {
  onAnswer: ((outcome: string) => void) | null
  outcome: string | null
}
/** A change of a scenario as the engine reads it. */
interface Change {
  set: Record<string, unknown>
  from: Seconds
  until: Seconds
}
/** A budget and what the shapes it watches have spent. */
interface Budget {
  holder: St
  /** Whose budget it is, in a sentence: the zone it stands in, the shape whose diagram it is inside, or the whole factory. */
  name: string
  spent: number
  said: number
}
/** A diagram inside a shape that a piece of work is in. */
interface Door {
  id: StationId
  outcome: string
  /** The way out the work took at a shape inside (I11): the stay ends there, and the doorway's visit travels it. */
  exit?: Exit
}
/** A connector of the diagram outside that work inside a shape by a stay took at the shape it comes out of. */
interface Exit {
  link: Link
  back: boolean
  to: StationId
  /** A waiting place inside already got it a worker where the connector leads. */
  seized: boolean
  /** A step of the story took it there (I16 b): it is travelled as it is. Else the story is asked first where the work is told (I16 c). */
  forced: boolean
}
/** The parts of one split that are still on their way, and those held at each join. */
interface Split {
  parts: Set<Live>
  original: Live
  joins: Map<StationId, Live[]>
}
/** Where a piece of work goes next. */
interface Next {
  to: StationId
  /** A waiting place already got it a worker there. */
  seized: boolean
  /** The shape inside `to` that the connector it came along says it goes in at (I10). Absent: none said. */
  entry?: StationId
}

/** A shape while a run is worked out. */
interface St {
  station: Station
  /**
   * Its connectors by role as a run reads them (`outOf`, I11 to I13): its own that do not say they come out of a
   * shape inside it, then the ones of the diagram outside that come out of it. The shape's own lists where no end
   * says a shape inside.
   */
  flows: readonly LinkId[]
  calls: readonly LinkId[]
  uses: readonly LinkId[]
  changes: Change[] | null
  /** A source: its own stream of random numbers, for the gaps between its arrivals and nothing else (4.4). */
  rng: Rng | null
  /** A source: how many pieces of work it has sent, and how many of them a story sent for (T5). Their names count from these. */
  sent: number
  toldSent: number
  busy: number
  /** The line: those who come back ahead of it, then the rest in the order they came. */
  front: Request[]
  line: Request[]
  head: number
  waiting: number
  /** How many pieces of work the shape has held in all to gather a batch or to wait for their other parts. */
  held: number
  /** A waiting place: how many pieces of work are in it. */
  inside: number
  wake: boolean
  ticking: boolean
  batch: Live[]
  batchSerial: number
  budgets: Budget[] | null
}

/** An item while a run is worked out: the record of it, and what only the engine needs to know. */
interface Live {
  item: RunItem
  /**
   * What chance knows it by (4.4), which does not depend on the order things happen in: for work that entered,
   * its source and its number among that source's arrivals ("n4#17"; "start2#5" for work a scenario lists, "lead"
   * for the one piece of work of a scenario that lists nothing); for a copy, its parent's name and its place in
   * the split ("n4#17/2"); for a call, its caller's name and lap, the connector and which call of the visit
   * along it ("n4#17@1>e9#3").
   */
  name: string
  /**
   * It goes by the rules of a single piece of work (4.3): every piece of work of a run that `isSingle`, and in
   * any run the lead, what a story sends, and their copies and calls. The typical time, the first listed outcome,
   * the largest share, the way least travelled, three laps at most; never flawed.
   */
  single: boolean
  /** How many splits it has been the original of: a copy of a later split has it in its name. */
  forks: number
  kind: WorkKindId
  laps: Map<StationId, number> | null
  step: ID | undefined
  /** The splits it is a part of that still have another part on its way, the latest last. */
  splits: number[] | null
  /** It is the last part of a split whose other parts ended elsewhere: at a join it brings its own verdict (R13). */
  alone: boolean
  /** The shapes it gave up at (R12). */
  quit: Set<StationId> | null
  agreed: string | null
  wake: Array<() => void> | null
  box: Box | null
  way: Link[] | null
  doors: Door[] | null
  told: boolean
  /** With `detail: 'light'`: a call that is worked out but leaves no item and no spans. */
  ghost: boolean
  /** Such a call: the piece of work or the call above it that is in the record. Its visit carries what this one costs. */
  host: Live | null
  /** With `detail: 'light'`, while a visit of it works: takes what a call under that visit that leaves no item has just cost. */
  owes: ((cost: number, tokens: number) => void) | null
  at: StationId | null
  /** A call, or a copy of one: the visit that asked. */
  caller: Live | null
  /** The moment of its last hop, and how many hops it has made within that moment (R17, `SPIN`). */
  hopAt: Seconds
  hops: number
}

/** A wait or a hold that becomes a span only if time passes while it lasts (R5: a wait of no time leaves no span). */
interface Lazy {
  live: Live
  kind: 'wait' | 'hold'
  at: StationId
  start: Seconds
  extra: Partial<RunSpan>
  span: RunSpan | null
  closed: boolean
}

function emptyTotals(): RunTotals {
  return {
    started: 0,
    done: 0,
    failed: 0,
    dropped: 0,
    open: 0,
    leadTime: null,
    time: emptyTimeSplit(),
    escaped: 0,
    cost: 0,
    tokens: 0,
    costPerDone: null,
    peopleTime: 0,
    touches: 0,
    laps: 0,
    bottleneck: null,
  }
}

/** How a property is called in the sentence a change leaves on the timeline. */
const PROPERTY_WORDS: Record<string, string> = {
  role: 'what it does',
  by: 'done by',
  workers: 'at once',
  takes: 'takes (s)',
  varies: 'varies',
  hours: 'hours',
  holds: 'room in line',
  patience: 'patience (s)',
  gathers: 'gathers',
  joins: 'joins',
  outcomes: 'outcomes',
  sends: 'sends to',
  laps: 'laps',
  makes: 'makes',
  every: 'every (s)',
  cost: 'cost',
  costPerHour: 'cost an hour',
  tokens: 'tokens',
  fails: 'crashes',
  resumes: 'resumes',
  budget: 'budget',
  carries: 'carries',
  on: 'on',
  share: 'share',
  times: 'times',
  parks: callWaitsWords(true),
}

/** A length of scenario time in its largest unit, rounded down to a tenth so that "at most" stays true. */
function lengthInWords(seconds: Seconds): string {
  for (const [size, unit] of [[DAY, 'day'], [HOUR, 'hour'], [60, 'minute']] as const) {
    if (seconds < size) continue
    const n = Math.floor((seconds / size) * 10) / 10
    return `${n} ${unit}${n === 1 ? '' : 's'}`
  }
  const n = Math.max(0, Math.floor(seconds))
  return `${n} second${n === 1 ? '' : 's'}`
}

function inWords(value: unknown): string {
  if (value === true) return 'yes'
  if (value === false) return 'no'
  if (value === '' || value === undefined || value === null) return 'nothing'
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

function changeInWords(name: string, base: object, set: Record<string, unknown>): string {
  const was = base as Record<string, unknown>
  const parts = Object.keys(set).map((key) => `${PROPERTY_WORDS[key] ?? key} ${inWords(was[key])}, now ${inWords(set[key])}`)
  return `${name}: ${parts.join('; ')}`
}

/* --------------------------------------------------------------------- engine */

interface Engine extends Simulation {
  /** The steps of the told path that happened, and those passed over with the shape each would have started at. */
  happened: Set<ID>
  skipped: Map<ID, StationId | null>
}

/** What each shape and connector is called, for a record that is read on a drawing that has changed, and on the server. */
function namesOf(graph: FactoryGraph): Record<StationId | LinkId, string> {
  const names: Record<StationId | LinkId, string> = {}
  for (const [id, station] of graph.stations) names[id] = station.label
  for (const [id, link] of graph.links) names[id] = link.label
  return names
}

function build(graph: FactoryGraph, asked: Scenario, opts: SimulateOptions): Engine {
  const part = opts.part ?? 'load'
  // The lead's part (docs/design/ai-factory-spec.md, 2.3, 4.2 and 4.3): the lead alone is the scenario narrowed
  // to its first piece of work, with no length of its own (R17: it lasts until the lead has ended; the length is
  // the load's). The lead is in every run (R3), the same piece of work in both parts. A tour has no lead: its
  // lead's part is empty, and in a load it sends only what its sources send.
  const alone = part === 'lead'
  const tour = isTour(asked)
  const lead = alone ? leadStart(asked) : null
  const scenario: Scenario = alone ? { ...asked, load: 'one', starts: lead ? [lead] : [], clock: { ...asked.clock, lasts: 0 } } : asked
  /** Nothing in this run is left to luck (4.3). Else only the lead and what a story sends go by these rules. */
  const single = isSingle(asked, opts)
  // R16: the what-if a run is asked with is said in its record, and its changes come after the scenario's own,
  // each for the whole run (`from` and `until` are not read there). `asDrawn` leaves out both: a run as drawn
  // was worked out with no what-if and names none, in its record and in its id.
  const asDrawn = !!opts.asDrawn
  const tried = !asDrawn && opts.whatIf ? (asked.whatIfs ?? []).find((one) => one.id === opts.whatIf) : undefined
  const triedChanges: ScenarioChange[] = (tried?.changes ?? []).map((change) => ({ target: change.target, set: change.set }))
  const limits: EngineLimits = { ...ENGINE_LIMITS, ...opts.limits }
  const light = opts.detail === 'light'
  const clock = scenario.clock
  const seed = opts.seed ?? clock?.seed ?? 1
  const stream = scenario.load === 'stream'
  const lasts = Math.max(0, clock?.lasts || (stream ? WORKING_DAY : 0))
  const tooLong = lasts > limits.seconds
  const horizon = Math.min(lasts > 0 ? lasts : STALL_AFTER, limits.seconds)
  const startOfWeek = ((clock?.day ?? 0) * 24 + (clock?.hour ?? 9)) * HOUR
  const office = graph.office

  const starts: ScenarioStart[] = [...(scenario.starts ?? []), ...(opts.extra?.starts ?? [])]
  const changes: ScenarioChange[] = asDrawn ? [] : [...(scenario.changes ?? []), ...triedChanges, ...(opts.extra?.changes ?? [])]
  const ran: Scenario =
    opts.extra?.starts?.length || opts.extra?.changes?.length
      ? { ...scenario, starts, changes: [...(scenario.changes ?? []), ...(opts.extra?.changes ?? [])] }
      : scenario

  const items: RunItem[] = []
  const spans: RunSpan[] = []
  const marks: RunMark[] = []
  const run: FactoryRun = {
    format: markWritten('run'),
    version: 1,
    id: `r_${hashText(`${graph.basis}|${seed}|${asDrawn}|${light}|${JSON.stringify(ran)}${alone ? '|lead' : ''}${tried ? `|${tried.id}` : ''}`).toString(36)}`,
    source: 'simulated',
    scenario: ran,
    // How many of the starts, the last ones, were sent while watching: the reader tells them from the scenario's own.
    ...(opts.extra?.starts?.length ? { sent: opts.extra.starts.length } : {}),
    seed,
    asDrawn,
    basis: graph.basis,
    engine: ENGINE_VERSION,
    part,
    ...(tried ? { whatIf: { id: tried.id, name: tried.name } } : {}),
    names: namesOf(graph),
    detail: light ? 'light' : 'full',
    ended: 0,
    stopped: 'timeUp',
    items,
    spans,
    marks,
    totals: emptyTotals(),
    stations: {},
    checks: [],
  }

  /* ---------------------------------------------------------------- state */

  let now = 0
  let events = 0
  let done = false
  let computedTo = 0
  let openItems = 0
  /** How many pieces of work the run has held in all to gather a batch or to wait for their other parts. */
  let heldInAll = 0
  /** Arrivals that are still to come: a run is not over while one is due (R17). */
  let due = 0
  let grantDepth = 0
  let nesting = 0
  let splitSerial = 0
  const queue = new EventQueue<() => void>()
  let held: QueuedEvent<() => void> | undefined
  const push = (at: Seconds, fn: () => void): void => queue.push(at, 0, fn)

  const st = new Map<StationId, St>()
  for (const station of graph.stations.values()) {
    st.set(station.id, {
      station,
      flows: outOf(graph.links, station, 'flows'),
      calls: outOf(graph.links, station, 'calls'),
      uses: outOf(graph.links, station, 'uses'),
      changes: null,
      rng: null,
      sent: 0,
      toldSent: 0,
      busy: 0,
      front: [],
      line: [],
      head: 0,
      waiting: 0,
      held: 0,
      inside: 0,
      wake: false,
      ticking: false,
      batch: [],
      batchSerial: 0,
      budgets: null,
    })
  }
  const splits = new Map<number, Split>()
  /** The splits of which a part is held at a join: the only ones a part that moves on has to look at again (R13). */
  const holding = new Set<number>()
  const openSpans = new Set<RunSpan>()
  const pending: Lazy[] = []
  const skipped = new Map<ID, StationId | null>()

  /** Arrivals keep one stream of random numbers for each source, seeded from the run's seed and the source's id (4.4). */
  const rngOf = (state: St): Rng => {
    if (state.rng === null) {
      state.rng = new Rng(0)
      state.rng.load((seed ^ hashText(state.station.id)) | 0)
    }
    return state.rng
  }
  /** One number of chance for a piece of work at a shape, on a lap, for one purpose (4.4). */
  const roll = (state: St, live: Live, lap: number, what: DrawFor): number => draw(seed, state.station.id, live.name, lap, what)

  /* ------------------------------------------------- what is different (R16) */

  const linkChanges = new Map<LinkId, Change[]>()
  const boundaries: Array<{ at: Seconds; starts: boolean; change: ScenarioChange; stations: St[]; links: Link[] }> = []
  for (const change of changes) {
    const target = change.target
    const set = (change.set ?? {}) as Record<string, unknown>
    if (!target || Object.keys(set).length === 0) continue
    const one: Change = { set, from: change.from ?? 0, until: change.until ?? Infinity }
    const hitStations: St[] = []
    const hitLinks: Link[] = []
    if ('edge' in target) {
      for (const link of graph.links.values()) {
        if (link.edgeId !== target.edge || link.diagram !== (target.diagram ?? null)) continue
        const list = linkChanges.get(link.id)
        if (list) list.push(one)
        else linkChanges.set(link.id, [one])
        hitLinks.push(link)
      }
    } else {
      for (const state of st.values()) {
        const station = state.station
        const hit = 'node' in target ? station.nodeId === target.node && station.diagram === (target.diagram ?? null) : station.concept !== undefined && station.concept === target.concept
        if (!hit) continue
        if (state.changes) state.changes.push(one)
        else state.changes = [one]
        hitStations.push(state)
      }
    }
    if (hitStations.length === 0 && hitLinks.length === 0) continue
    if (change.from !== undefined && change.from >= 0) boundaries.push({ at: change.from, starts: true, change, stations: hitStations, links: hitLinks })
    if (change.until !== undefined && Number.isFinite(change.until)) boundaries.push({ at: change.until, starts: false, change, stations: hitStations, links: hitLinks })
  }
  const noLinkChanges = linkChanges.size === 0

  /** A property of a shape at this moment: what a change in force says, else what the graph says. */
  const sp = <K extends keyof NodeFactory>(state: St, name: K): NodeFactory[K] => {
    const list = state.changes
    let value: NodeFactory[K] = state.station[name]
    if (list === null) return value
    for (const change of list) if (name in change.set && now >= change.from && now < change.until) value = change.set[name] as NodeFactory[K]
    return value
  }
  const lp = <K extends keyof EdgeFactory>(link: Link, name: K): EdgeFactory[K] => {
    let value: EdgeFactory[K] = link[name]
    if (noLinkChanges) return value
    const list = linkChanges.get(link.id)
    if (!list) return value
    for (const change of list) if (name in change.set && now >= change.from && now < change.until) value = change.set[name] as EdgeFactory[K]
    return value
  }

  /* ------------------------------------------------------------ budgets (R15) */

  for (const holder of st.values()) {
    const station = holder.station
    const dynamic = holder.changes?.some((change) => 'budget' in change.set) ?? false
    if (!(station.budget > 0) && !dynamic) continue
    const zone = station.zone === null ? undefined : graph.stations.get(station.zone)
    const door = station.parent === null ? undefined : graph.stations.get(station.parent)
    const budget: Budget = { holder, name: zone ? nameOf(zone) : door ? nameOf(door) : 'The factory', spent: 0, said: 0 }
    for (const state of st.values()) {
      if (!budgetWatches(graph, station, state.station)) continue
      if (state.budgets) state.budgets.push(budget)
      else state.budgets = [budget]
    }
  }

  /** R20: how often flawed work was caught at each shape. Written into the shapes' totals when the run is over. */
  const caught = new Map<StationId, number>()
  /** R20: true when the work a visit is about is flawed: the item itself, or for a call the work of the visit that asked. */
  const flawedWork = (live: Live): boolean => {
    let one = live
    while (one.item.call && one.caller !== null) one = one.caller
    return one.item.flawed === true
  }
  /** R20: the outcome a catch ends a visit with: the first of the shape's outcomes in force that says no. Null when it has none. */
  const catchOutcome = (state: St): string | null => firstNo(sp(state, 'outcomes')) ?? null

  /** R19: the hand-offs each case of a single-piece run has taken, and how often. */
  const taken = new Map<number, Map<LinkId, number>>()
  const trodden = (caseId: number): Map<LinkId, number> => {
    let ways = taken.get(caseId)
    if (ways === undefined) taken.set(caseId, (ways = new Map<LinkId, number>()))
    return ways
  }
  const mark = (kind: RunMark['kind'], say: string, at?: StationId | LinkId, item?: number): void => {
    const one: RunMark = { time: now, kind, say }
    if (at !== undefined) one.at = at
    if (item !== undefined && item >= 0) one.item = item
    marks.push(one)
  }

  const spend = (state: St, money: number): void => {
    if (state.budgets === null || !(money > 0)) return
    for (const budget of state.budgets) {
      budget.spent += money
      const limit = sp(budget.holder, 'budget')
      if (!(limit > 0)) continue
      while (budget.said < BUDGET_LEVELS.length && budget.spent >= limit * BUDGET_LEVELS[budget.said]) {
        const level = BUDGET_LEVELS[budget.said++]
        mark(
          'budget',
          level < 1
            ? `${budget.name} has spent ${Math.round(level * 100)}% of its budget of $${limit}.`
            : `${budget.name} has spent its whole budget of $${limit}: no more work starts there.`,
          budget.holder.station.id,
        )
      }
    }
  }
  const overBudget = (state: St): boolean => {
    if (state.budgets === null) return false
    for (const budget of state.budgets) {
      const limit = sp(budget.holder, 'budget')
      if (limit > 0 && budget.spent >= limit) return true
    }
    return false
  }

  /* --------------------------------------------------------- calendar (R1) */

  const isOpen = (state: St, t: Seconds): boolean => {
    const hours = sp(state, 'hours')
    // Closed for as long as that holds: a fault, a kill switch (core 11, row 5).
    if (hours === 'closed') return false
    if (hours !== 'office') return true
    const w = (((startOfWeek + t) % WEEK) + WEEK) % WEEK
    const day = Math.floor(w / DAY)
    const hour = (w % DAY) / HOUR
    return (office.weekends || day < 5) && hour >= office.from && hour < office.to
  }
  /** The next moment after `t` at which the office opens. */
  const nextOpening = (t: Seconds): Seconds => {
    const from = startOfWeek + t
    const midnight = Math.floor(from / DAY) * DAY
    for (let k = 0; k <= 8; k++) {
      const opens = midnight + k * DAY + office.from * HOUR
      const day = Math.floor(((((opens % WEEK) + WEEK) % WEEK) / DAY))
      if (opens > from && (office.weekends || day < 5) && office.to > office.from) return opens - startOfWeek
    }
    return t + WEEK
  }

  /* ---------------------------------------------------------------- records */

  const newLive = (kind: WorkKindId, parent: Live | null, call: boolean, name: string): Live => {
    const ghost = parent !== null && (parent.ghost || (light && call))
    const id = ghost ? -1 : items.length
    const item: RunItem = {
      id,
      case: parent ? parent.item.case : id,
      parent: parent ? parent.item.id : null,
      call,
      kinds: [[now, kind]],
      born: now,
      ended: null,
      fate: 'open',
      into: null,
      outcome: 'done',
      count: 1,
      cost: 0,
      tokens: 0,
    }
    if (!ghost) {
      if (items.length >= limits.items) throw new Outgrown('items')
      // R17: a piece of work that goes round in no time and leaves a copy or a call under way at each round
      // comes to this count long before `SPIN`: it is said as the circle that it is.
      if (openItems >= limits.alive) throw parent !== null && parent.hopAt === now && parent.hops > SPIN / 10 ? new Outgrown('depth', true) : new Outgrown('alive')
      items.push(item)
      openItems++
    }
    return {
      item,
      name,
      single: parent ? parent.single : single,
      forks: 0,
      kind,
      laps: null,
      step: parent ? parent.step : undefined,
      splits: null,
      alone: false,
      quit: null,
      agreed: null,
      wake: null,
      box: null,
      way: null,
      doors: null,
      told: parent ? parent.told : false,
      ghost,
      host: ghost && parent !== null ? (parent.ghost ? parent.host : parent) : null,
      owes: null,
      at: null,
      caller: parent === null ? null : call ? parent : parent.caller,
      hopAt: -1,
      hops: 0,
    }
  }

  /** A shape holds one more piece of work to gather a batch or to wait for its other parts: counted for the run and for the shape. */
  const holdOneMore = (state: St, live: Live): void => {
    if (live.ghost) return
    if (heldInAll >= limits.held) throw new Outgrown('held')
    heldInAll++
    state.held++
  }

  const addSpan = (live: Live, kind: RunSpan['kind'], at: StationId | LinkId, start: Seconds, extra?: Partial<RunSpan>): RunSpan => {
    const span: RunSpan = { id: spans.length, item: live.item.id, case: live.item.case, kind, at, start, end: start, ...extra }
    if (live.step !== undefined) span.step = live.step
    if (live.ghost) return span
    if (spans.length >= limits.spans) throw new Outgrown('spans')
    spans.push(span)
    return span
  }

  const openLazy = (live: Live, kind: 'wait' | 'hold', at: StationId, extra: Partial<RunSpan>): Lazy => {
    const lazy: Lazy = { live, kind, at, start: now, extra, span: null, closed: false }
    if (!live.ghost) pending.push(lazy)
    return lazy
  }
  /** Time is about to pass: whatever still waits gets its span. */
  const flushLazy = (): void => {
    if (pending.length === 0) return
    for (const lazy of pending) {
      if (lazy.closed) continue
      lazy.span = addSpan(lazy.live, lazy.kind, lazy.at, lazy.start, lazy.extra)
      openSpans.add(lazy.span)
    }
    pending.length = 0
  }
  /** `outcome`: why it ended early. Such a wait is in the record even when it took no time. */
  const closeLazy = (lazy: Lazy, outcome?: string): void => {
    lazy.closed = true
    if (lazy.span === null) {
      if (outcome !== undefined) addSpan(lazy.live, lazy.kind, lazy.at, lazy.start, { ...lazy.extra, outcome })
      return
    }
    lazy.span.end = now
    openSpans.delete(lazy.span)
    if (outcome !== undefined) lazy.span.outcome = outcome
  }

  const wakeLive = (live: Live): void => {
    const list = live.wake
    if (list === null) return
    live.wake = null
    for (const resume of list.splice(0)) resume()
  }

  /**
   * Light detail: a call that leaves no item says what it has just cost to the visit that carries it (of the first
   * piece of work or call above it that is in the record), the moment it is paid: the full record counts the money
   * of a span when that span ends. With no visit of that work under way the money is on its item alone.
   */
  const charge = (live: Live, cost: number, tokens: number): void => {
    const host = live.host
    if (host === null || (cost === 0 && tokens === 0)) return
    if (host.owes !== null) host.owes(cost, tokens)
    else {
      host.item.cost += cost
      host.item.tokens += tokens
    }
  }

  /* --------------------------------------------- splitting and joining (R13) */

  /** Hand-offs a story travels against the arrow: from the shape each ends at, the shape it starts at. */
  const toldBack = new Map<StationId, StationId[]>()
  for (const step of scenario.steps ?? []) {
    for (const hop of step.hops ?? []) {
      if (!hop.back) continue
      for (const link of graph.links.values()) {
        if (link.role !== 'flow' || link.edgeId !== hop.edge || link.diagram !== (hop.diagram ?? null)) continue
        const list = toldBack.get(link.to)
        if (list) list.push(link.from)
        else toldBack.set(link.to, [link.from])
      }
    }
  }
  /** The shapes work that is at a shape can still get to: along hand-offs, into the diagrams inside shapes and out of them again. */
  const reach = new Map<StationId, Set<StationId>>()
  const reachOf = (from: StationId): Set<StationId> => {
    let seen = reach.get(from)
    if (seen !== undefined) return seen
    seen = new Set<StationId>()
    reach.set(from, seen)
    const walk: StationId[] = []
    const spread = (id: StationId): void => {
      const station = graph.stations.get(id)
      if (!station) return
      for (const linkId of station.flows) {
        const link = graph.links.get(linkId) as Link
        walk.push(link.to)
        // I10: a hand-off that says where it goes in leads to that shape, as a doorway leads to its ways in.
        if (link.toInside !== undefined) walk.push(link.toInside)
      }
      // I11: and out of a shape inside along the hand-offs of the diagram outside that come out of it.
      if (station.outer) {
        for (const linkId of station.outer.flows) {
          const link = graph.links.get(linkId) as Link
          walk.push(link.to)
          if (link.toInside !== undefined) walk.push(link.toInside)
        }
      }
      for (const back of toldBack.get(id) ?? []) walk.push(back)
      if (station.inner) for (const entry of station.inner.entries) walk.push(entry)
      // Work whose journey ends inside a shape comes out and leaves by that shape's own hand-offs (I3).
      for (let up = station.parent; up !== null; ) {
        const door = graph.stations.get(up)
        if (!door) break
        for (const linkId of door.flows) walk.push((graph.links.get(linkId) as Link).to)
        up = door.parent
      }
    }
    spread(from)
    while (walk.length > 0) {
      const id = walk.pop() as StationId
      if (seen.has(id)) continue
      seen.add(id)
      spread(id)
    }
    return seen
  }
  /**
   * True when a part of a split that is not among those `here` can still come to this shape (R13: "still on its
   * way"): it is arriving there now, or a way leads there from where it is.
   */
  const comes = (group: Split, id: StationId, here: readonly Live[]): boolean => {
    for (const part of group.parts) {
      if (here.includes(part)) continue
      if (part.at === null || part.at === id || reachOf(part.at).has(id)) return true
    }
    return false
  }

  /**
   * The parts of a split that are held at a join become one: the original when it is among them, else the first
   * that came. It stays a part of the split while others are on their way to a join further on; the last one
   * leaves the split behind.
   */
  const settle = (stationId: StationId, key: number, arriving: Live | null): void => {
    const group = splits.get(key) as Split
    const waiting = group.joins.get(stationId) as Live[]
    group.joins.delete(stationId)
    const original = waiting.includes(group.original) ? group.original : waiting[0]
    let agreed = waiting[0].item.outcome
    for (const part of waiting) if (part.item.outcome !== agreed) agreed = 'mixed'
    original.item.outcome = agreed
    original.agreed = agreed
    // R20: what leaves a join is flawed when any part of it is.
    if (waiting.some((part) => part.item.flawed)) original.item.flawed = true
    // The copies stop being parts before they end, so that their ending does not count against the one that goes on.
    for (const part of waiting) if (part !== original) group.parts.delete(part)
    if (group.parts.size <= 1) {
      splits.delete(key)
      if (original.splits) {
        const i = original.splits.lastIndexOf(key)
        if (i >= 0) original.splits.splice(i, 1)
      }
    }
    for (const part of waiting) {
      if (part === original) continue
      part.item.into = original.item.id
      end(part, 'merged')
      wakeLive(part)
    }
    if (original !== arriving) wakeLive(original)
  }

  /** A part moved on or ended: the parts held at a join may now be all that can still come there. */
  const recheck = (key: number): void => {
    for (;;) {
      const group = splits.get(key)
      if (!group) return
      let ready: StationId | null = null
      for (const [stationId, waiting] of group.joins) {
        if (waiting.length > 0 && !comes(group, stationId, waiting)) {
          ready = stationId
          break
        }
      }
      if (ready === null) return
      settle(ready, key, null)
    }
  }

  const partEnded = (key: number, live: Live): void => {
    const group = splits.get(key)
    if (!group) return
    group.parts.delete(live)
    if (group.parts.size === 0) {
      splits.delete(key)
      return
    }
    // A part that ended elsewhere is not waited for.
    recheck(key)
    // The last part goes on alone: the split is over. It is not kept on the work's list, which would grow
    // without end where work goes round a loop that splits (R17, R19).
    const left = splits.get(key)
    if (left === undefined || left.parts.size !== 1) return
    splits.delete(key)
    for (const last of left.parts) {
      const keys = last.splits
      const i = keys === null ? -1 : keys.lastIndexOf(key)
      if (keys !== null && i >= 0) keys.splice(i, 1)
      last.alone = true
    }
  }

  /**
   * R13 at a join: the innermost split of this piece of work that has another part held here or still on its way
   * here, or of which it is the last part. A split whose other parts cannot come here is left for a join further
   * on (`passed`).
   */
  const splitToJoin = (live: Live, id: StationId): { key: number | null; passed: boolean } => {
    const keys = live.splits
    let passed = false
    if (keys === null) return { key: null, passed }
    for (let i = keys.length - 1; i >= 0; i--) {
      const group = splits.get(keys[i])
      if (!group) {
        keys.splice(i, 1)
        continue
      }
      if (group.parts.size <= 1 || (group.joins.get(id)?.length ?? 0) > 0 || comes(group, id, [live])) return { key: keys[i], passed }
      passed = true
    }
    return { key: null, passed }
  }

  function end(live: Live, fate: RunItem['fate']): void {
    const item = live.item
    if (item.ended !== null) return
    item.ended = now
    item.fate = fate
    if (!live.ghost) openItems--
    if (live.told && live.at !== null) {
      story.leave(live.at)
      live.at = null
    }
    const keys = live.splits
    if (keys !== null && keys.length > 0) {
      live.splits = null
      for (const key of keys) partEnded(key, live)
    }
  }

  /* ------------------------------------------------------------ the line (R5) */

  const headOf = (state: St): Request | undefined => {
    while (state.front.length > 0) {
      if (!state.front[0].gone) return state.front[0]
      state.front.shift()
    }
    const line = state.line
    while (state.head < line.length) {
      const request = line[state.head]
      if (!request.gone) return request
      state.head++
    }
    line.length = 0
    state.head = 0
    return undefined
  }
  const drop = (request: Request): void => {
    request.gone = true
    for (const id of request.ids) (st.get(id) as St).waiting--
  }

  /** Hands free workers to the head of the line. */
  function grant(id: StationId): void {
    const state = st.get(id) as St
    if (grantDepth >= GRANT_DEPTH) {
      push(now, () => grant(id))
      return
    }
    grantDepth++
    try {
      for (;;) {
        const request = headOf(state)
        if (!request) return
        const workers = sp(state, 'workers')
        if (workers > 0 && state.busy >= workers) return
        if (!isOpen(state, now)) {
          // A shape that is closed for good has no next opening: the change that ends moves its line on (R16).
          if (!state.wake && sp(state, 'hours') !== 'closed') {
            state.wake = true
            push(nextOpening(now), () => {
              state.wake = false
              grant(id)
            })
          }
          return
        }
        drop(request)
        if (state.head > 4096 && state.head * 2 > state.line.length) {
          state.line.splice(0, state.head)
          state.head = 0
        }
        state.busy++
        request.then({ outcome: 'ok', stationId: id })
      }
    } finally {
      grantDepth--
    }
  }
  const release = (state: St): void => {
    state.busy--
    grant(state.station.id)
  }

  /** Asks for a worker at one of several shapes (a waiting place asks all the shapes that serve it). */
  function seize(ids: readonly StationId[], ask: Ask, then: (grant: Grant) => void): void {
    const request: Request = { ids, then, gone: false }
    if (ids.length === 1 && !ask.front && !ask.fromWait) {
      const state = st.get(ids[0]) as St
      const holds = sp(state, 'holds')
      if (holds > 0 && state.waiting >= holds) {
        then({ outcome: 'turnedAway', stationId: ids[0] })
        return
      }
    }
    for (const id of ids) {
      const state = st.get(id) as St
      if (ask.front) state.front.unshift(request)
      else state.line.push(request)
      state.waiting++
    }
    if (ask.patience > 0) {
      push(now + ask.patience, () => {
        if (request.gone) return
        drop(request)
        then({ outcome: 'timedOut', stationId: ids[0] })
      })
    }
    for (const id of ids) grant(id)
  }

  /* -------------------------------------------------------------- processes */

  const start = (gen: Proc, value?: unknown): void => {
    const step = gen.next(value)
    if (step.done) return
    const wait = step.value
    if (wait.w === 0) push(now + Math.max(0, wait.s), () => start(gen))
    else if (wait.w === 1) seize(wait.ids, wait.ask, (got) => start(gen, got))
    else if (wait.w === 2) wait.box.onAnswer = (outcome) => start(gen, outcome)
    else wait.list.push(() => start(gen))
  }
  /**
   * Starts a call or a copy from inside the visit that made it. Shapes that take no time and call or copy round
   * in a circle would start one inside the other without end: that is a run that has outgrown what can be worked out.
   */
  const startInside = (gen: Proc): void => {
    if (nesting >= NESTING) throw new Outgrown('depth')
    nesting++
    try {
      start(gen)
    } finally {
      nesting--
    }
  }

  /**
   * R8: how long a shape takes this time: its `takes`, more or less by `varies`, from one number of chance; the
   * typical time for a single piece of work, as for told work (T6). `as`: the name the draw is made under when
   * it is not the visit's own (a unit that boots for it).
   */
  const sample = (state: St, live: Live, lap: number, as?: string): Seconds => {
    const takes = sp(state, 'takes')
    if (!(takes > 0)) return 0
    if (live.single) return takes
    const varies = sp(state, 'varies')
    return varies > 0 ? takes * Math.exp(varies * normalAt(as === undefined ? roll(state, live, lap, 'takes') : draw(seed, state.station.id, as, lap, 'takes'))) : takes
  }
  /** R10: one of the shape's outcomes, by their shares; the first listed for a single piece of work. */
  const outcomeOf = (state: St, live: Live, lap: number): string => {
    const outcomes = Object.entries(sp(state, 'outcomes'))
    if (outcomes.length === 0) return 'done'
    if (live.single) return outcomes[0][0]
    let total = 0
    for (const [, share] of outcomes) total += share
    let left = roll(state, live, lap, 'outcome') * total
    for (const [name, share] of outcomes) {
      left -= share
      if (left <= 0) return name
    }
    return outcomes[outcomes.length - 1][0]
  }

  const linkOf = (id: LinkId): Link => graph.links.get(id) as Link
  /** R11: the hand-offs that take work with this outcome. */
  const waysOut = (state: St, outcome: string, kind: WorkKindId): Link[] => {
    const ways = taking(state, outcome, kind)
    return ways.length > 0 || isBad(outcome) ? ways : taking(state, '', kind)
  }
  /** Among the hand-offs that ask for `on`, those whose `only` is the work's kind; when none has that kind, those with no `only`. */
  const taking = (state: St, on: string, kind: WorkKindId): Link[] => {
    const mine: Link[] = []
    const any: Link[] = []
    for (const id of state.flows) {
      const link = linkOf(id)
      if (lp(link, 'on') !== on) continue
      const only = lp(link, 'only')
      if (!only) any.push(link)
      else if (only === kind) mine.push(link)
    }
    return mine.length > 0 ? mine : any
  }
  const hasWayFor = (state: St, outcome: string): boolean => {
    for (const id of state.flows) if (lp(linkOf(id), 'on') === outcome) return true
    return false
  }

  /** Told work that is at a shape with a diagram inside and has not gone in yet: a step that starts inside waits for it (I5). */
  const goingIn = new Map<StationId, Set<Live>>()
  const comingIn = (door: StationId): number => {
    const set = goingIn.get(door)
    if (set === undefined) return 0
    let n = 0
    for (const live of set) {
      if (live.item.ended !== null || live.at !== door) set.delete(live)
      else n++
    }
    return n
  }

  /** Told work is at a shape now: the story keeps track of where it is. `out`: it comes out of the diagram inside that shape. */
  const moveTo = (live: Live, id: StationId, out = false): void => {
    if (live.told) {
      if (live.at !== null) story.leave(live.at)
      story.arrive(id)
      if (!out) {
        const state = st.get(id) as St
        if (state.station.inner !== undefined && sp(state, 'role') !== 'wait') {
          const set = goingIn.get(id)
          if (set) set.add(live)
          else goingIn.set(id, new Set([live]))
        }
      }
    }
    live.at = id
  }

  const NOBODY: readonly StationId[] = []
  /**
   * The shapes whose told work cannot go on before this visit is over: the shapes with a diagram inside that the
   * work is in and, for a call, the shapes its askers are at and are inside. A story never has a visit wait for
   * a step that only one of those can take (T3, I5).
   */
  const waitsOn = (live: Live): readonly StationId[] => {
    if (live.caller === null && (live.doors === null || live.doors.length === 0)) return NOBODY
    const out: StationId[] = []
    for (let one: Live | null = live; one !== null; one = one.caller) {
      if (one !== live && one.at !== null) out.push(one.at)
      if (one.doors !== null) for (const door of one.doors) out.push(door.id)
    }
    return out
  }

  /** A hop along a connector: it takes no scenario time (R1). */
  const travel = (live: Live, link: Link, back: boolean): void => {
    if (++events > limits.events) throw new Outgrown('events')
    // R17: work that goes round a circle of hand-offs that takes no time would keep the run at this moment for
    // ever. It is stopped here and says why, instead of at a size limit a million and a half spans later.
    if (live.hopAt !== now) {
      live.hopAt = now
      live.hops = 1
    } else if (++live.hops > SPIN) throw new Outgrown('depth', true)
    if (!back && !live.item.call) {
      // I11: the kind is read at the shape that hands the work on: the shape inside the connector comes out of, where it says one.
      const kind = lp(link, 'carries') || sp(st.get(link.fromInside ?? link.from) as St, 'makes') || live.kind
      if (kind !== live.kind) {
        live.kind = kind
        live.item.kinds.push([now, kind])
      }
    }
    addSpan(live, 'move', link.id, now, back ? { back: true } : undefined)
  }

  /** Where a hop along a connector leads: the shape, and the shape inside it that the connector goes in at, where it says one (I10). */
  const nextOf = (link: Link, back: boolean, to: StationId, seized: boolean): Next => {
    const entry = back ? link.fromInside : link.toInside
    return entry === undefined ? { to, seized } : { to, seized, entry }
  }
  /**
   * The stay that a hop along this connector ends (I11): the work is inside a shape by a stay, and the connector
   * is one of the diagram that shape stands in, which the work takes at the shape inside it comes out of. Null:
   * the hop ends no stay (a connector of the diagram the work is in; work that started inside; a copy of a split).
   */
  const stayOf = (live: Live, link: Link): Door | null => {
    const doors = live.doors
    if (doors === null || doors.length === 0) return null
    const door = doors[doors.length - 1]
    return link.from === door.id || link.to === door.id ? door : null
  }
  /**
   * The work takes a connector to where it leads: the hop (R1), and where it goes next. Where the hop ends a stay,
   * it is not travelled here: the journey inside is over, the stay closes with the outcome this visit ended with,
   * and the doorway's visit travels the connector (I11).
   */
  const depart = (live: Live, link: Link, back: boolean, to: StationId, seized: boolean, forced: boolean): Next | null => {
    const stay = stayOf(live, link)
    if (stay !== null) {
      stay.outcome = live.item.outcome
      stay.exit = { link, back, to, seized, forced }
      return null
    }
    travel(live, link, back)
    return nextOf(link, back, to, seized)
  }

  /** The work comes out of the diagram it is inside (I3). False when it is not inside one it went into. */
  const comesOut = (live: Live, station: Station, outcome: string): boolean => {
    const doors = live.doors
    if (doors === null || doors.length === 0 || station.parent === null) return false
    const door = doors[doors.length - 1]
    if (door.id !== station.parent) return false
    door.outcome = outcome
    return true
  }

  /** The answer to a call goes back along every connector the call took (R9). */
  const answer = (live: Live, outcome: string): void => {
    const way = live.way ?? []
    for (let i = way.length - 1; i >= 0; i--) travel(live, way[i], true)
    end(live, isBad(outcome) ? 'failed' : 'done')
    const box = live.box
    if (!box) return
    if (box.onAnswer) {
      const resume = box.onAnswer
      box.onAnswer = null
      resume(outcome)
    } else box.outcome = outcome
  }

  /** Nothing takes the work on: its journey ends here (R11), or it comes out of the diagram it is inside. */
  const finishJourney = (live: Live, station: Station, outcome: string): void => {
    if (comesOut(live, station, outcome)) return
    const fate = isBad(outcome) ? 'failed' : outcome === 'dropped' || outcome === 'skipped' ? 'dropped' : 'done'
    if (fate === 'done' && !live.item.call) {
      // K19: work that nothing takes and that ends, done, at a shape that makes a kind ends as that kind.
      const makes = sp(st.get(station.id) as St, 'makes')
      if (makes && makes !== live.kind) {
        live.kind = makes
        live.item.kinds.push([now, makes])
      }
    }
    end(live, fate)
  }

  /** A split: the work goes down the first way, a copy down each of the others (R13). */
  const fan = (live: Live, hops: readonly ToldHop[], forced: boolean): Next | null => {
    const key = splitSerial++
    if (live.splits) live.splits.push(key)
    else live.splits = [key]
    const copies: Live[] = []
    // A copy is named by its place in the split, and by which split of its original it is when that is not the first.
    const fork = ++live.forks
    for (let i = 1; i < hops.length; i++) {
      const copy = newLive(live.kind, live, false, `${live.name}/${i + 1}${fork > 1 ? `.${fork}` : ''}`)
      copy.splits = [key]
      // A copy is the same work: where it has been counts for it too (R12), so copies cannot go round for ever (R19).
      if (live.laps !== null) copy.laps = new Map(live.laps)
      if (live.quit !== null) copy.quit = new Set(live.quit)
      if (hops[i].label) copy.item.label = hops[i].label
      else if (live.item.label) copy.item.label = live.item.label
      // R20: a copy carries the flaw.
      if (live.item.flawed) copy.item.flawed = true
      copies.push(copy)
    }
    splits.set(key, { parts: new Set([live, ...copies]), original: live, joins: new Map() })
    // Every part is where its hop leads before any of them starts its visit there: a story then finds the work
    // that went down the first hop (T4), and a join knows which parts can still come to it (R13).
    for (let i = 1; i < hops.length; i++) moveTo(copies[i - 1], hops[i].to)
    // I11: the work itself, inside a shape by a stay, leaves by a connector of the diagram outside only when the stay has closed.
    if (stayOf(live, hops[0].link) === null) moveTo(live, hops[0].to)
    for (let i = 1; i < hops.length; i++) {
      const hop = hops[i]
      const copy = copies[i - 1]
      travel(copy, hop.link, hop.back)
      startInside(journey(copy, hop.to, false, hop.back ? hop.link.fromInside : hop.link.toInside))
    }
    return depart(live, hops[0].link, hops[0].back, hops[0].to, false, forced)
  }

  /** A piece of work goes from shape to shape until its journey ends. */
  function* journey(live: Live, to: StationId, seized: boolean, wayIn?: StationId): Proc {
    let next: Next | null = wayIn === undefined ? { to, seized } : { to, seized, entry: wayIn }
    while (next !== null) next = yield* visit(live, next.to, next.seized, next.entry)
  }

  /** A batch is full, or its time is up: the first goes on, standing for all of them (R13). */
  const flushBatch = (state: St): void => {
    const batch = state.batch.splice(0)
    state.batchSerial++
    if (batch.length === 0) return
    const first = batch[0]
    let count = 0
    for (const one of batch) count += one.item.count
    first.item.count = count
    // R20: what leaves a batch is flawed when any part of it is.
    if (batch.some((one) => one.item.flawed)) first.item.flawed = true
    for (const one of batch) {
      if (one !== first) {
        one.item.into = first.item.id
        end(one, 'merged')
      }
      wakeLive(one)
    }
  }

  /** One visit of a piece of work to a shape (R4). Returns where it goes next, or null when its journey ended. */
  function* visit(live: Live, id: StationId, seized: boolean, wayIn?: StationId): Proc<Next | null> {
    const state = st.get(id) as St
    const station = state.station
    const item = live.item
    moveTo(live, id)
    // R13: parts held at a join are not kept waiting for a part that has gone where it cannot come to them from.
    if (holding.size > 0 && live.splits !== null && live.splits.length > 0) {
      for (const key of [...holding]) {
        const group = splits.get(key)
        if (group === undefined || group.joins.size === 0) holding.delete(key)
        else if (group.parts.has(live)) recheck(key)
      }
    }
    const laps = live.laps ?? (live.laps = new Map<StationId, number>())
    const lap = (laps.get(id) ?? 0) + 1
    laps.set(id, lap)
    const role = sp(state, 'role')

    /* R12: one lap too many. R19: a single piece of work has a limit wherever none is set. */
    const ownCap = sp(state, 'laps')
    /** The rules of a single piece of work are asked of the piece of work (4.3): the lead in a load keeps them, and told work while the story leaves it free. */
    const loose = live.single && !live.told
    /** R19 holds at this door: three arrivals at most where the shape has no number of laps of its own. */
    let capped = loose
    /** R19: a way back to a shape the work gave up at ends its journey there. */
    let forGood = loose
    // I15: an arrival along a connector that says where it goes in is a lap of that shape inside, where this shape
    // has no number of laps of its own: R19's three arrivals are counted there, where the work arrives as often as
    // it would with no shape round it, and not at this door. What this shape draws keeps its own count (4.4).
    const passes = wayIn !== undefined && ownCap === 0 && station.inner !== undefined && role !== 'wait'
    if (passes) {
      capped = false
      forGood = false
    }
    if (!passes && live.told && ownCap === 0 && lap > SINGLE_LAPS) {
      // Told work, one arrival too many at a shape with no number of laps. A step is a forced choice (T1): where
      // the story takes the work on from here by a call of this visit, or along a hand-off that asks for anything
      // but `gaveUp`, the visit is made, however often the work has been here. Where its hand-off asks for
      // `gaveUp`, or no step leaves this shape, the story leaves the work free at this door, and it gives up there
      // as a single piece of work does: a wait of no length, then the step. So a path on which the lead gave up
      // at its fourth arrival keeps its time and its sum when it is kept as a story (4.3; 9.6).
      const onward = story.onward(station, waitsOn(live))
      forGood = onward === null
      capped = onward === null || (onward.link.role === 'flow' && !onward.back && lp(onward.link, 'on') === 'gaveUp')
    }
    const cap = ownCap > 0 ? ownCap : capped ? SINGLE_LAPS : 0
    if (cap > 0 && lap > cap) {
      if (seized) release(state)
      const name = station.label.trim() || 'this shape'
      if (forGood && live.quit !== null && live.quit.has(id)) {
        // R19: a single piece of work that gave up here and was handed back gives up for good: its journey ends
        // here, failed, whatever hand-offs ask for `gaveUp`. Without this a way back into the loop never ends.
        mark('problem', `The work gave up at ${name} and was handed back to it, so it ended there: lead the hand-off for work that gave up out of the loop.`, id, item.id)
        addSpan(live, 'wait', id, now, { lap, outcome: 'gaveUp' })
        // Told work leaves through the story, which then goes on with its other steps (one that sends new work
        // is taken when somebody asks): no step takes this work on, so its journey ends here all the same. A
        // call's answer goes back at once, and whoever asked goes on with the story.
        if (live.told && !item.call) return yield* leave(live, state, 'gaveUp', lap, false, null)
        item.outcome = 'gaveUp'
        if (item.call && (live.doors === null || live.doors.length === 0)) answer(live, 'gaveUp')
        else finishJourney(live, station, 'gaveUp')
        return null
      }
      if (live.quit === null) live.quit = new Set<StationId>()
      live.quit.add(id)
      if (ownCap === 0) mark('problem', `The work came to ${name} a ${nth(SINGLE_LAPS + 1)} time and gave up: give ${name} a number of laps, or the loop a way out.`, id, item.id)
      addSpan(live, 'wait', id, now, { lap, outcome: 'gaveUp' })
      return yield* leave(live, state, 'gaveUp', lap, false, null)
    }
    /* R19: calls of a single piece of work that lead round in a circle: the fourth in a row to one shape is not made */
    if (item.call && loose) {
      let round = 0
      for (let asker = live.caller; asker !== null; asker = asker.caller) if (asker.at === id) round++
      if (round >= SINGLE_LAPS) {
        if (seized) release(state)
        const name = station.label.trim() || 'this shape'
        mark('problem', `Calls lead round in a circle back to ${name}: the ${nth(SINGLE_LAPS + 1)} in a row gave up. Take one call out of the circle.`, id, item.id)
        addSpan(live, 'wait', id, now, { lap, outcome: 'gaveUp' })
        return yield* leave(live, state, 'gaveUp', lap, false, null)
      }
    }
    /* R15: the zone has spent its budget */
    if (overBudget(state)) {
      if (seized) release(state)
      addSpan(live, 'wait', id, now, { lap, outcome: 'overBudget' })
      return yield* leave(live, state, 'overBudget', lap, false, null)
    }

    /* R13: the parts of a split are held until all that are still on their way here have come, innermost split first */
    if (sp(state, 'joins')) {
      for (;;) {
        const { key, passed } = splitToJoin(live, id)
        if (key === null) {
          // What it brings is its own verdict when the other parts are joined further on, or ended elsewhere.
          if ((passed || live.alone) && live.agreed === null) live.agreed = item.outcome
          live.alone = false
          break
        }
        const group = splits.get(key) as Split
        let waiting = group.joins.get(id)
        if (!waiting) group.joins.set(id, (waiting = []))
        holdOneMore(state, live)
        waiting.push(live)
        holding.add(key)
        const parts = openLazy(live, 'hold', id, { reason: 'parts', lap })
        if (comes(group, id, waiting)) {
          live.wake = []
          yield { w: 3, list: live.wake }
        } else settle(id, key, live)
        closeLazy(parts)
        if (item.ended !== null) {
          if (seized) release(state)
          return null
        }
      }
    }
    /* R13: a batch */
    const gathers = sp(state, 'gathers')
    if (gathers > 1) {
      if (state.batch.length === 0) {
        const serial = ++state.batchSerial
        const wait = sp(state, 'patience')
        if (wait > 0) {
          push(now + wait, () => {
            if (state.batchSerial === serial && state.batch.length > 0) flushBatch(state)
          })
        }
      }
      holdOneMore(state, live)
      state.batch.push(live)
      const batch = openLazy(live, 'hold', id, { reason: 'batch', lap })
      live.wake = []
      if (state.batch.length >= gathers) flushBatch(state)
      else yield { w: 3, list: live.wake }
      closeLazy(batch)
      if (item.ended !== null) {
        if (seized) release(state)
        return null
      }
    }
    let agreed: string | null = null
    if (live.agreed !== null) {
      agreed = live.agreed
      live.agreed = null
    }

    /* R6: a waiting place keeps the work until whatever comes next can take it at once */
    if (role === 'wait') {
      if (seized) release(state)
      const room = sp(state, 'holds')
      if (room > 0 && state.inside >= room) {
        addSpan(live, 'wait', id, now, { lap, outcome: 'turnedAway' })
        return yield* leave(live, state, 'turnedAway', lap, false, null)
      }
      state.inside++
      const pause = sample(state, live, lap)
      if (pause > 0) {
        // R6: what a waiting place holds on purpose is a hold by a timer; it ends before the wait for whoever serves it begins.
        const timer = openLazy(live, 'hold', id, { reason: 'timer', lap })
        yield { w: 0, s: pause }
        closeLazy(timer)
      }
      const line = openLazy(live, 'wait', id, { lap })
      // R10: a join with no outcomes of its own leaves with what its parts agreed on, a waiting place too.
      const verdict = agreed !== null && Object.keys(sp(state, 'outcomes')).length === 0 ? agreed : 'done'
      let forced: { step: ScenarioStep; hop: ToldHop } | null = null
      let ways: Link[] | null = null
      if (live.told) {
        for (;;) {
          const next = story.flows(station, item.call && (live.doors === null || live.doors.length === 0), waitsOn(live), item.call)
          if (next === 'wait') {
            yield { w: 3, list: story.waiters }
            continue
          }
          if (next === 'free') ways = waysOut(state, verdict, live.kind)
          else if (next === 'end') ways = []
          else forced = { step: next.step, hop: next.hops[0] }
          break
        }
      } else ways = waysOut(state, verdict, live.kind)
      if (forced === null && (ways === null || ways.length === 0)) {
        state.inside--
        closeLazy(line)
        return yield* leave(live, state, verdict, lap, true, null)
      }
      const targets = forced !== null ? [forced.hop.to] : (ways as Link[]).map((way) => way.to)
      // Where work is gathered, patience is how long it gathers (R13): the batch then waits for whoever serves it.
      const got = (yield { w: 1, ids: targets, ask: { patience: gathers > 1 ? 0 : sp(state, 'patience'), front: false, fromWait: true } }) as Grant
      state.inside--
      if (got.outcome !== 'ok') {
        closeLazy(line, got.outcome)
        return yield* leave(live, state, got.outcome, lap, false, null)
      }
      closeLazy(line)
      item.outcome = forced !== null ? 'done' : verdict
      if (forced !== null) {
        live.step = forced.step.id
        story.take(forced.step, 1)
        if (forced.hop.label) item.label = forced.hop.label
        if (live.way && (live.doors === null || live.doors.length === 0)) live.way.push(forced.hop.link)
        return depart(live, forced.hop.link, forced.hop.back, forced.hop.to, true, true)
      }
      const way = (ways as Link[]).find((one) => one.to === got.stationId) as Link
      if (live.way && (live.doors === null || live.doors.length === 0)) live.way.push(way)
      return depart(live, way, false, way.to, true, false)
    }

    /* R5: in line at the door */
    if (!seized) {
      const line = openLazy(live, 'wait', id, { lap })
      const got = (yield { w: 1, ids: [id], ask: { patience: gathers > 1 ? 0 : sp(state, 'patience'), front: false, fromWait: false } }) as Grant
      if (got.outcome !== 'ok') {
        closeLazy(line, got.outcome)
        return yield* leave(live, state, got.outcome, lap, false, null)
      }
      if (overBudget(state)) {
        // The budget ran out while it waited: it does not start (R15).
        closeLazy(line, 'overBudget')
        release(state)
        return yield* leave(live, state, 'overBudget', lap, false, null)
      }
      closeLazy(line)
    }

    /* R7: what it uses: one unit of each, held for the whole visit */
    const using: Array<{ link: Link; pool: St; since: Seconds; span: RunSpan }> = []
    /**
     * One unit of what a connector lends. `through`: the visit's own connector to the shape that does it, where
     * the unit is lent to that shape and not to the visit's own: the record says the unit as taken along it, so
     * that the unit is held for as long as the visit lasts.
     */
    const takeUnit = function* (link: Link, through: Link | null): Proc {
      // The lender: the shape inside the connector's end that it says, where it says one.
      const lender = link.toInside ?? link.to
      const pool = st.get(lender) as St
      const machine = openLazy(live, 'hold', id, { reason: 'machine', lap })
      yield { w: 1, ids: [lender], ask: { patience: 0, front: false, fromWait: false } }
      const boot = pool.station.readyWhenUsed ? 0 : sample(pool, live, lap, `${live.name}@${lap}>${link.id}`)
      if (boot > 0) yield { w: 0, s: boot }
      closeLazy(machine)
      const span = addSpan(live, 'work', lender, now, { via: (through ?? link).id })
      openSpans.add(span)
      using.push({ link, pool, since: now, span })
      // A shape that does this visit works on what it uses: the visit holds one unit of each of those as well.
      if (through === null && pool.station.readyWhenUsed) for (const linkId of pool.uses) yield* takeUnit(linkOf(linkId), link)
    }
    const takeUnits = function* (): Proc {
      // I12: what this shape uses: its own, without what a shape inside it uses, then what it uses of the diagram outside.
      for (const linkId of state.uses) yield* takeUnit(linkOf(linkId), null)
    }
    const dropUnits = (): void => {
      for (const unit of using.splice(0)) {
        const money = ((now - unit.since) / HOUR) * sp(unit.pool, 'costPerHour')
        item.cost += money
        spend(unit.pool, money)
        if (live.ghost) charge(live, money, 0)
        unit.span.end = now
        unit.span.cost = money
        openSpans.delete(unit.span)
        release(unit.pool)
      }
    }
    yield* takeUnits()

    /* 3.6: a diagram inside. The work goes in; what happens inside is the detailed version of this visit. */
    if (station.inner !== undefined) {
      const door = addSpan(live, 'work', id, now, { lap, by: sp(state, 'by') })
      openSpans.add(door)
      const entries = station.inner.entries
      let entryId = entries[0]
      // I10: work that came along a connector that says where it goes in goes in there, and its kind is not asked.
      if (wayIn !== undefined) entryId = wayIn
      else {
        for (const candidate of entries) {
          const entry = st.get(candidate)
          if (entry && sp(entry, 'makes') === live.kind) {
            entryId = candidate
            break
          }
        }
      }
      const frame: Door = { id, outcome: 'done' }
      if (live.doors) live.doors.push(frame)
      else live.doors = [frame]
      goingIn.get(id)?.delete(live)
      if (live.told) story.arrive(id)
      // T7: the step the story is at is not a connector of this inside (nor one of this diagram that the work takes
      // at the shape it goes in at: I16 a), so the inside is not told: the work runs it by the rules of a single
      // piece of work and comes out with the outcome it ended with (I3). For the story it stays at the doorway
      // meanwhile, and the story goes on with that step from there.
      const untold = live.told && !story.goesInto(station, entryId)
      if (untold) live.told = false
      const entry = st.get(entryId) as St
      if (sp(entry, 'role') === 'source') yield* enter(live, entry)
      else yield* journey(live, entryId, false)
      if (untold) {
        live.told = true
        if (item.ended !== null) {
          // It ended inside while the story was not looking: the story hears that it has left the doorway.
          story.leave(id)
          live.at = null
        } else live.at = id
      }
      live.doors.pop()
      door.end = now
      openSpans.delete(door)
      dropUnits()
      release(state)
      if (item.ended !== null) {
        // It ended inside (it became part of a batch there): it does not come out.
        if (live.told) story.leave(id)
        door.outcome = item.outcome
        return null
      }
      moveTo(live, id, true)
      if (live.told) story.leave(id)
      door.outcome = frame.outcome
      // I11: the work took a way out at a shape inside: the stay has ended with the outcome that shape's visit ended
      // with, and the work travels the connector, which is one of this diagram. A step of the story that took it
      // there is travelled as it is (I16 b); else the story is asked first where the work is told (I16 c). A call
      // is answered as it comes out (I3), whichever way it took.
      const exit = frame.exit
      if (exit !== undefined && !(item.call && live.doors.length === 0)) {
        if (!exit.forced) return yield* leave(live, state, live.told && !item.call ? null : frame.outcome, lap, false, door, frame.outcome, exit)
        travel(live, exit.link, exit.back)
        return nextOf(exit.link, exit.back, exit.to, exit.seized)
      }
      // I3: the visit ends with the outcome the work ended with inside, unless a story says how it leaves (T2).
      return yield* leave(live, state, live.told && !item.call ? null : frame.outcome, lap, false, door, frame.outcome)
    }

    /* R8, R9: the work, and the calls made during it */
    const by = sp(state, 'by')
    const openWork = (): RunSpan => {
      const span = addSpan(live, 'work', id, now, { lap, by })
      openSpans.add(span)
      return span
    }
    let work = openWork()
    let outcome: string | null = null
    const told = live.told
    const total = sample(state, live, lap)
    /** Which call of this visit along each connector the next one is: a call's name counts from it (4.4). */
    let called: Map<LinkId, number> | null = null
    let callCost = 0
    let callTokens = 0
    /** The hold for an answer of a visit that let go of its worker (`parks`), while it lasts. */
    let parked: Lazy | null = null
    const closeWork = (how?: string): void => {
      work.end = now
      openSpans.delete(work)
      if (how !== undefined) work.outcome = how
    }
    /**
     * The price or the tokens of a whole visit: those of the shapes that do it (each worker that a blueprint's
     * stage holds), or the visit's own where none does. Charged once, with the visit.
     */
    const ofWholeVisit = (field: 'cost' | 'tokens'): number => {
      const doers = using.filter((unit) => unit.pool.station.readyWhenUsed)
      return doers.length === 0 ? sp(state, field) : doers.reduce((sum, doer) => sum + sp(doer.pool, field), 0)
    }
    /**
     * What a stretch of work cost. `whole`: the visit's price and tokens are due with it (`ofWholeVisit`). What
     * the calls of the visit came to in a light record (`callCost`, `callTokens`) is on the item since each of
     * them was paid.
     */
    const pay = (whole: boolean): void => {
      const own = (whole ? ofWholeVisit('cost') : 0) + ((work.end - work.start) / HOUR) * sp(state, 'costPerHour')
      const tokens = whole ? ofWholeVisit('tokens') : 0
      work.cost = own + callCost
      work.tokens = tokens + callTokens
      item.cost += own
      item.tokens += tokens
      callCost = 0
      callTokens = 0
      spend(state, own)
      if (live.ghost) charge(live, own, tokens)
    }
    if (light && !live.ghost) {
      // Light detail: the calls of this visit leave no item, so what they cost is the visit's, stretch by stretch
      // as each is paid (`charge`): on its item at once, and so far on the span of the visit that is open then (its
      // work, or its hold for the answer when it let go). The final figure replaces it when a stretch of work
      // ends. So a record that stops while a visit, or a call of it, is under way says what was spent, as the
      // full record does (measures.ts counts what an open span carries when the record ends).
      live.owes = (cost, tokens) => {
        callCost += cost
        callTokens += tokens
        item.cost += cost
        item.tokens += tokens
        if (parked !== null) {
          parked.extra.cost = callCost
          parked.extra.tokens = callTokens
          if (parked.span !== null) {
            parked.span.cost = callCost
            parked.span.tokens = callTokens
          }
        } else if (openSpans.has(work)) {
          work.cost = callCost
          work.tokens = callTokens
        }
      }
    }
    /** `free`: a call of a told visit that no step names (T3): it goes by the rules of a single piece of work, and the story is not asked about it. */
    const makeCall = function* (link: Link, label?: string, free = false): Proc<string> {
      if (called === null) called = new Map<LinkId, number>()
      const nthCall = (called.get(link.id) ?? 0) + 1
      called.set(link.id, nthCall)
      const child = newLive(lp(link, 'carries') || 'request', live, true, `${live.name}@${lap}>${link.id}#${nthCall}`)
      if (free) child.told = false
      if (label) child.item.label = label
      if (lp(link, 'parks')) {
        // The caller lets go of its worker and of what it uses while it waits for the answer.
        closeWork()
        pay(false)
        dropUnits()
        release(state)
        parked = openLazy(live, 'hold', id, { reason: 'answer', lap })
      }
      const box: Box = { onAnswer: null, outcome: null }
      child.box = box
      child.way = [link]
      travel(child, link, false)
      startInside(journey(child, link.to, false, link.toInside))
      const answered = box.outcome !== null ? box.outcome : ((yield { w: 2, box }) as string)
      // T3: the answer comes back in the step the call ended in: the one that moved it on last, or that a call
      // made under it came back in. The visit that asked goes on in that step.
      if (live.told && child.step !== undefined) live.step = child.step
      // (Light detail: what the call came to is the visit's already, since each stretch of it was paid: `owes`.)
      if (parked !== null) {
        // Back ahead of the line: a visit that was parked carries on before new work is started.
        yield { w: 1, ids: [id], ask: { patience: 0, front: true, fromWait: false } }
        const hold = parked
        closeLazy(hold)
        parked = null
        // Light detail: the hold keeps what the call came to while it lasted. A hold that took no time left no
        // span: that sum goes on to the stretch of work that follows, from its first moment.
        if (hold.span !== null) {
          callCost = 0
          callTokens = 0
        }
        yield* takeUnits()
        work = openWork()
        if (callCost > 0 || callTokens > 0) {
          work.cost = callCost
          work.tokens = callTokens
        }
      }
      return answered
    }

    /* R14: with the chance `fails` the visit crashes at a random moment of its own work */
    let crashAt = -1
    {
      const fails = sp(state, 'fails')
      // R14: a single piece of work crashes where a visit more often crashes than not, once, half-way through:
      // the lead in every run, told or not, so that keeping a path as a story changes no time and no sum (4.3).
      if (live.single) {
        if (fails >= 0.5) crashAt = total / 2
      } else if (fails > 0 && roll(state, live, lap, 'crash') < fails) crashAt = roll(state, live, lap, 'crashAt') * total
    }
    let worked = 0
    /** Works for a while. True when a crash cut it short and the visit has to start again. */
    const labour = function* (seconds: Seconds): Proc<boolean> {
      if (crashAt >= 0 && worked + seconds >= crashAt) {
        const before = Math.max(0, crashAt - worked)
        crashAt = -1
        if (before > 0) yield { w: 0, s: before }
        if (!sp(state, 'resumes')) {
          mark('crash', `${nameOf(station)} crashed and started again.`, id, item.id)
          return true
        }
        mark('crash', `${nameOf(station)} crashed and carried on after a minute.`, id, item.id)
        closeWork()
        pay(false)
        const pause = addSpan(live, 'hold', id, now, { reason: 'crash', lap })
        openSpans.add(pause)
        yield { w: 0, s: CRASH_PAUSE }
        pause.end = now
        openSpans.delete(pause)
        work = openWork()
        const rest = seconds - before
        if (rest > 0) yield { w: 0, s: rest }
        worked += seconds
        return false
      }
      if (seconds > 0) yield { w: 0, s: seconds }
      worked += seconds
      return false
    }

    // R9: calls made once in the order they were drawn; those made several times in turns, at the place of the first.
    // A call whose share is under 1 is made in that share of the visits: one draw for each connector (4.4), so
    // that two calls of one visit do not always come and go together; a single piece of work makes it when the
    // share is at least a half. A told visit plans its calls as any other does (T3, 4.6).
    const plan: Link[] = []
    // I13: its own calls, without those a shape inside it makes, then the calls of the diagram outside that come out of it.
    if (state.calls.length > 0) {
      const calls = state.calls.map(linkOf).filter((link) => {
        const share = lp(link, 'share')
        if (share >= 1) return true
        return live.single ? share >= 0.5 : roll(state, live, lap, `call>${link.id}`) < share
      })
      const loop = calls.filter((link) => lp(link, 'times') > 1)
      let looped = false
      for (const link of calls) {
        const times = lp(link, 'times')
        if (times <= 1) {
          if (times === 1) plan.push(link)
          continue
        }
        if (looped) continue
        looped = true
        let most = 0
        for (const one of loop) most = Math.max(most, lp(one, 'times'))
        for (let round = 0; round < most; round++) for (const one of loop) if (lp(one, 'times') > round) plan.push(one)
      }
    }
    // R8: the time is spread evenly before, between and after the calls of the plan.
    const slice = total / (plan.length + 1)
    if (told) {
      // T3 (4.6): a told visit makes every call its connectors ask for, as often as they say, like any other
      // visit, and in the plan's order, so that it calls at the moments the same visit does untold (where a try is
      // made again, or an answer waits for Monday, the order is the sum). The first call along each connector a
      // step names is the story's: it waits for its step and is made in it, in the order of the steps. The calls
      // no step names, and the repeats, keep their place in the plan: they ride in the step that is on the stage
      // when they happen and go by the rules of a single piece of work (a call under one of them is not told
      // either: R19 ends a circle of calls). So a told story costs what the same piece of work costs untold, and
      // keeping a path as a story changes no time and no sum (4.3). A call a step names that the plan does not
      // have is made all the same (T1), in no time of the visit's own: the time is spread over the plan.
      const waits = waitsOn(live)
      for (;;) {
        let again = false
        worked = 0
        const rest = plan.slice()
        /** The stretches of work still to do: one before each call of the plan, and one after the last. */
        let stretches = plan.length + 1
        /** The stretch of work before the next call is done. */
        let ready = false
        /** The answer of a call no step names that ends the visit (R10), while the calls the story still has for this visit are made. */
        let ended: string | null = null
        for (;;) {
          const next = story.call(station, waits, item.call)
          if (next === 'wait') {
            // It is another's turn in the story. T3 orders the calls, not the work: meanwhile the visit goes on as
            // far as the first call of its plan that waits for a step: the stretch of work before each call, and
            // the calls before that one that no step names. So the lanes of a fork work at the same time, told as
            // untold, and a call is ready at the moment the same visit makes it untold.
            if (ended === null) {
              const named = story.named(station, waits)
              let held = -1
              for (let i = 0; i < rest.length && held < 0; i++) if (named.includes(rest[i])) held = i
              if (held >= 0 && !ready && stretches > 1) {
                ready = true
                stretches--
                if (yield* labour(slice)) {
                  again = true
                  break
                }
                continue
              }
              if (held > 0) {
                ready = false
                const link = rest[0]
                rest.splice(0, 1)
                const answered = yield* makeCall(link, undefined, true)
                if (isBad(answered) || hasWayFor(state, answered)) ended = answered
                continue
              }
            }
            yield { w: 3, list: story.waiters }
            continue
          }
          if (next === 'none') break
          if (ended === null) {
            if (!ready) {
              // The work before the call. Then the story is asked again: other told work at this shape may have
              // made the call meanwhile, and a call is made once (T3).
              ready = true
              if (stretches > 1) {
                stretches--
                if (yield* labour(slice)) {
                  again = true
                  break
                }
                if (slice > 0) continue
              }
            }
            ready = false
            // The plan's order: what stands in it before the first call along the story's connector, and is no
            // step's to come, is made first, as a call no step names. Then the story is asked again.
            const first = rest.indexOf(next.hop.link)
            let ahead = -1
            if (first > 0) {
              const named = story.named(station, waits)
              for (let i = 0; i < first && ahead < 0; i++) if (!named.includes(rest[i])) ahead = i
            }
            if (ahead >= 0) {
              const link = rest[ahead]
              rest.splice(ahead, 1)
              const answered = yield* makeCall(link, undefined, true)
              // An answer that ends the visit takes no call away from the story, whose steps are forced choices
              // (T1): the calls it still has for this visit are made at once, and the visit ends as this answer says.
              if (isBad(answered) || hasWayFor(state, answered)) ended = answered
              continue
            }
          }
          live.step = next.step.id
          story.take(next.step, 1)
          const planned = rest.indexOf(next.hop.link)
          if (planned >= 0) rest.splice(planned, 1)
          const answered = yield* makeCall(next.hop.link, next.hop.label)
          if (isBad(answered) || hasWayFor(state, answered)) {
            outcome = ended ?? answered
            break
          }
        }
        if (ended !== null && outcome === null) outcome = ended
        if (!again && outcome === null) {
          for (const link of rest) {
            if (!ready && stretches > 1) {
              stretches--
              if (yield* labour(slice)) {
                again = true
                break
              }
            }
            ready = false
            const answered = yield* makeCall(link, undefined, true)
            if (isBad(answered) || hasWayFor(state, answered)) {
              outcome = answered
              break
            }
          }
        }
        if (!again && outcome === null && stretches > 0 && (yield* labour(slice * stretches))) again = true
        // While this visit worked, the story may have come to a call out of this shape: another piece of told work
        // that was here took the hand-off the story was at. A visit that is past its calls would pass that step
        // over as it leaves, as one that cannot happen, whoever else is still here: so it makes the call now, in
        // the call's own step, before the visit ends, and the call steps that follow it one after the other. Not
        // asked of a call's visit, which leaves the story to its asker.
        while (!again && outcome === null && !item.call) {
          const next = story.call(station, waits, false)
          if (next === 'wait' || next === 'none') break
          live.step = next.step.id
          story.take(next.step, 1)
          const answered = yield* makeCall(next.hop.link, next.hop.label)
          if (isBad(answered) || hasWayFor(state, answered)) outcome = answered
        }
        if (!again) break
        // What the try that crashed cost is paid, and the visit starts again from its first call: a call whose step
        // was told in the try that crashed is made again as one no step names; one whose step is still to come is
        // made in it.
        closeWork('crashed')
        pay(true)
        work = openWork()
        outcome = null
      }
    } else {
      for (;;) {
        let again = false
        worked = 0
        for (const link of plan) {
          if (yield* labour(slice)) {
            again = true
            break
          }
          const answered = yield* makeCall(link)
          if (isBad(answered) || hasWayFor(state, answered)) {
            outcome = answered
            break
          }
        }
        if (!again && outcome === null && (yield* labour(slice))) again = true
        if (!again) break
        // What the try that crashed cost is paid, and the visit starts again from its first call.
        closeWork('crashed')
        pay(true)
        work = openWork()
        outcome = null
      }
    }
    closeWork()
    pay(true)
    live.owes = null
    dropUnits()
    release(state)

    /* R10: the outcome */
    if (outcome === null && agreed !== null && Object.keys(sp(state, 'outcomes')).length === 0) outcome = agreed
    if (outcome === null && !(told && !item.call)) outcome = outcomeOf(state, live, lap)
    /* R20: first the catch, then the flaw. A single piece of work is never flawed, and neither is the lead in a load. */
    if (!live.single) {
      const catches = sp(state, 'catches')
      if (catches > 0 && flawedWork(live)) {
        // Flawed work is caught here with the chance `catches`: the visit ends with the shape's first bad or
        // warning outcome, whatever the shares say. Behind a call the answer carries it back to the caller.
        const found = catchOutcome(state)
        if (found !== null && roll(state, live, lap, 'catch') < catches) {
          outcome = found
          caught.set(id, (caught.get(id) ?? 0) + 1)
        }
      }
      const flaws = sp(state, 'flaws')
      if (flaws > 0 && !item.call && outcome !== null && !isBad(outcome)) {
        // The shape that makes work: the chance is drawn anew at every visit that does not end badly.
        if (roll(state, live, lap, 'flaw') < flaws) item.flawed = true
        else if (item.flawed !== undefined) delete item.flawed
      }
    }
    if (outcome !== null) work.outcome = outcome
    return yield* leave(live, state, outcome, lap, false, work)
  }

  /**
   * R11: leaving. `given`: the outcome of the visit; null for told work whose outcome the story decides (T2).
   * `noWay`: a waiting place nothing leads on from. `stamp`: the span the outcome is written on once it is known.
   */
  function* leave(live: Live, state: St, given: string | null, lap: number, noWay: boolean, stamp: RunSpan | null, inner?: string, carried?: Exit): Proc<Next | null> {
    const item = live.item
    const station = state.station
    const outcome = given
    /** What the visit ends as when nobody says: what happened inside a doorway, else the shape's main outcome. */
    const itself = (): string => inner ?? outcomeOf(state, live, lap)
    // A call that went into a diagram inside a shape travels it like any work; its answer goes back when it comes out (I3).
    const asCall = item.call && (live.doors === null || live.doors.length === 0)
    if (asCall) {
      // The answer comes back from the first shape that works on the call, and at once when it is bad (R9). A
      // call into a shape that is a source is answered by it too (the case: "a user and an agent
      // with a connector each way"): it starts nothing there and is handed on to nobody.
      const known = outcome ?? 'done'
      const role = sp(state, 'role')
      if (role === 'work' || role === 'source' || noWay || isBad(known)) {
        item.outcome = known
        answer(live, known)
        return null
      }
    }
    if (live.told) {
      goingIn.get(station.id)?.delete(live)
      const waits = waitsOn(live)
      for (;;) {
        const next = story.flows(station, asCall, waits, item.call)
        if (next === 'wait') {
          // It is another's turn in the story: it stays here until the story comes back to it.
          const idle = openLazy(live, 'wait', station.id, { lap })
          yield { w: 3, list: story.waiters }
          closeLazy(idle)
          continue
        }
        if (next === 'free') break
        if (next === 'end') {
          // T6: where the steps end, the journey ends.
          const last = outcome ?? itself()
          item.outcome = last
          if (stamp !== null) stamp.outcome = last
          if (carried !== undefined && carried.seized) release(st.get(carried.to) as St)
          finishJourney(live, station, last)
          return null
        }
        // T2: the outcome of the visit is what the connector asks for. Where it asks for none, the visit ends as
        // the shape says by itself (R10: its first listed outcome, or what happened inside it) when a plain
        // hand-off is what carries that outcome (R11: it is not bad and no connector asks for it); else as done.
        const first = next.hops[0]
        let said = outcome ?? (first.back ? 'done' : lp(first.link, 'on'))
        if (said === '') {
          const own = itself()
          said = isBad(own) || hasWayFor(state, own) ? 'done' : own
        }
        item.outcome = said
        if (stamp !== null) stamp.outcome = said
        live.step = next.step.id
        story.take(next.step, next.hops.length)
        if (first.label) item.label = first.label
        // I16 c: the story's step is travelled, not the way out the inside chose.
        if (carried !== undefined && carried.seized) release(st.get(carried.to) as St)
        if (next.hops.length > 1) return fan(live, next.hops, true)
        if (asCall && live.way) live.way.push(first.link)
        return depart(live, first.link, first.back, first.to, false, true)
      }
    }
    const known = outcome ?? itself()
    item.outcome = known
    if (stamp !== null && given === null) stamp.outcome = known
    // I11, I16 c: the way out the work took at a shape inside is travelled, where no step of a story took it on from here.
    if (carried !== undefined) {
      travel(live, carried.link, carried.back)
      return nextOf(carried.link, carried.back, carried.to, carried.seized)
    }
    const ways = waysOut(state, known, live.kind)
    if (ways.length === 0) {
      if (asCall) answer(live, known)
      else finishJourney(live, station, known)
      return null
    }
    if (ways.length > 1 && sp(state, 'sends') === 'all') return fan(live, ways.map((link) => ({ link, to: link.to, back: false })), false)
    let way = ways[0]
    // R19: a single piece of work prefers a way it has not gone (the lead in a load too, and told work a story leaves free).
    const gone = live.single ? trodden(item.case) : null
    if (ways.length > 1) {
      if (gone !== null) {
        // The way its case has travelled least often; among equals the largest share, the first drawn when equal.
        for (const one of ways) {
          const less = (gone.get(one.id) ?? 0) - (gone.get(way.id) ?? 0)
          if (less < 0 || (less === 0 && lp(one, 'share') > lp(way, 'share'))) way = one
        }
      } else {
        let total = 0
        for (const one of ways) total += lp(one, 'share')
        const chance = roll(state, live, lap, 'way')
        if (total > 0) {
          let left = chance * total
          for (const one of ways) {
            left -= lp(one, 'share')
            if (left <= 0) {
              way = one
              break
            }
          }
        } else {
          // Every share is 0: the ways take equal parts, as Basic's weights do and as Build says of them.
          way = ways[Math.min(ways.length - 1, Math.floor(chance * ways.length))]
        }
      }
    }
    if (gone !== null) gone.set(way.id, (gone.get(way.id) ?? 0) + 1)
    if (asCall && live.way) live.way.push(way)
    return depart(live, way, false, way.to, false, false)
  }

  /** Work appears at a source: it is sent on at once (R3). */
  function* enter(live: Live, state: St): Proc {
    const id = state.station.id
    moveTo(live, id)
    // R12: each arrival is a lap, at the entry of a diagram inside too, where the same work arrives again on every stay.
    const laps = live.laps ?? (live.laps = new Map<StationId, number>())
    const lap = (laps.get(id) ?? 0) + 1
    laps.set(id, lap)
    const span = addSpan(live, 'work', id, now, { lap, by: sp(state, 'by') })
    const blocked = overBudget(state)
    if (blocked) span.outcome = 'overBudget'
    const next = yield* leave(live, state, blocked ? 'overBudget' : 'done', lap, false, null)
    if (next !== null) yield* journey(live, next.to, next.seized, next.entry)
  }

  /* --------------------------------------------------------------- arrivals */

  /**
   * A piece of work arrives (R3). `how`: the lead, which follows the steps when the scenario tells any (T1) and
   * goes by the rules of a single piece of work in every run (4.6); work a story sent for (T5), the same; or
   * anything else, which goes by the run's rules.
   */
  const arrive = (state: St, name: string, kind: WorkKindId | undefined, how: 'lead' | 'told' | 'free', label?: string): void => {
    const role = sp(state, 'role')
    if (role === 'none') return
    const live = newLive(kind || sp(state, 'makes') || 'task', null, false, name)
    if (how !== 'free') {
      live.single = true
      live.told = how === 'told' || story.told
    }
    if (label) live.item.label = label
    // A source sends its work on at once. The shape that stands in as the start works on what it starts, always:
    // a visit with its line, its time, its cost and its calls like any other, whether or not it hands the work on.
    const sendsOn = role === 'source' && state.station.id !== standIn
    start(sendsOn ? enter(live, state) : journey(live, state.station.id, false))
  }

  const story = createStory(graph, scenario.steps ?? [], {
    send: (source) => {
      const state = st.get(source.id) as St
      arrive(state, `${source.id}~${++state.toldSent}`, undefined, 'told')
    },
    skipped: (step, index, at) => {
      skipped.set(step.id, at)
      const where = at === null ? undefined : graph.stations.get(at)
      mark(
        'problem',
        where ? `${stepName(index)} cannot happen: the work has not reached ${nameOf(where)}.` : `${stepName(index)} cannot happen: its connector is not in the diagram.`,
        at ?? undefined,
      )
    },
    soon: (fn) => push(now, fn),
    comingIn,
  })

  /**
   * The shape that stands in as the start where nothing starts work (the third rule about sources; the graph says
   * so with `noSource`). It works on what it starts: sent on at once, as from a source,
   * its own time, cost and calls were skipped, and where no hand-off leaves it the work ended where it began, so
   * "an agent and a model with a connector each way" showed nothing. A stream still starts a piece of work there
   * every `every`, and each visits the shape.
   */
  const standIn: StationId | null = graph.entries.length === 1 && graph.problems.some((problem) => problem.code === 'noSource') ? graph.entries[0] : null

  /** R3: the gap to a source's next arrival is `every` when it does not vary, random with that average when it does. */
  const tick = (state: St, first = false): void => {
    const every = sp(state, 'every')
    if (!(every > 0)) {
      state.ticking = false
      return
    }
    // A source that is closed for good sends nothing: the change that ends starts it again (R16).
    if (sp(state, 'hours') === 'closed') {
      state.ticking = false
      return
    }
    state.ticking = true
    const varies = Math.min(1, Math.max(0, sp(state, 'varies')))
    // 3.2, d: a source that sends like a clock sends its first piece of work at the start of the run, then one every `every`.
    const gap = first && varies === 0 ? 0 : every * (1 - varies + varies * -Math.log(Math.max(1e-12, rngOf(state).next())))
    let at = now + gap
    // A source sends only within its hours: an arrival that would fall outside them comes at the next opening.
    if (!isOpen(state, at)) at = nextOpening(at)
    due++
    push(at, () => {
      due--
      if (now >= horizon) return
      if (sp(state, 'hours') === 'closed') {
        state.ticking = false
        return
      }
      arrive(state, `${state.station.id}#${++state.sent}`, undefined, 'free')
      tick(state)
    })
  }

  const stationOfRef = (node: ID, diagram: ID | undefined): St | undefined => {
    const main = st.get(node)
    if (main && main.station.nodeId === node && main.station.diagram === (diagram ?? null)) return main
    for (const state of st.values()) if (state.station.nodeId === node && state.station.diagram === (diagram ?? null)) return state
    return undefined
  }

  /* R3: the lead is in every run, made before anything else that arrives at its shape at its moment */
  const listed = (scenario.starts ?? []).length
  if (!tour && listed === 0) {
    // Nothing is listed: one piece of work at 0, at the shape the first step leaves, else at the first entry.
    const first = (story.told ? story.opening : null) ?? graph.entries[0]
    const state = first === undefined ? undefined : st.get(first)
    if (state) {
      due++
      push(0, () => {
        due--
        arrive(state, 'lead', undefined, 'lead')
      })
    }
  }
  starts.forEach((one, index) => {
    const state = one.at ? stationOfRef(one.at.node, one.at.diagram) : undefined
    const when = Math.max(0, one.when ?? 0)
    due++
    if (!state) {
      push(when, () => {
        due--
        mark('problem', 'This scenario starts work at a shape that is not in the diagram: nothing was sent.')
      })
      return
    }
    push(when, () => {
      due--
      const count = Math.max(1, Math.floor(one.count ?? 1))
      // The first piece of work of the scenario's first start is its lead; a start's label names its first piece of work only.
      for (let k = 0; k < count; k++) arrive(state, `start${index}#${k + 1}`, one.kind, index === 0 && k === 0 && listed > 0 ? 'lead' : 'free', k === 0 ? one.label : undefined)
    })
  })
  for (const boundary of boundaries) {
    // In a stream a change may start a source sending, or let it send again: until then an arrival may still come.
    const set = boundary.change.set as Record<string, unknown>
    const sends = stream && boundary.stations.length > 0 && ('every' in set || 'role' in set || 'hours' in set)
    if (sends) due++
    push(boundary.at, () => {
      if (sends) due--
      if (boundary.starts) {
        const change = boundary.change
        const first = boundary.stations[0]?.station ?? boundary.links[0]
        const name = boundary.stations.length > 0 ? nameOf(boundary.stations[0].station) : boundary.links[0].label || 'This connector'
        mark('change', change.say || changeInWords(name, first, change.set as Record<string, unknown>), first.id)
      }
      // More workers, other hours, a source that starts or stops sending: the lines move.
      for (const state of boundary.stations) {
        grant(state.station.id)
        // A change starts no source that is not among the entries (a source by default that hands nothing on,
        // 3.2 a), unless it is the change that makes it a source.
        if (stream && !state.ticking && state.station.parent === null && sp(state, 'role') === 'source' && ('role' in set || graph.entries.includes(state.station.id))) tick(state)
      }
    })
  }
  if (stream) {
    for (const id of graph.entries) {
      const state = st.get(id)
      if (state && state.station.parent === null && state.station.role === 'source') tick(state, true)
    }
  }

  /* -------------------------------------------------------------------- run */

  /** Set for a graph whose diagrams inside were left out: the one problem that says why. */
  const tooLarge = insideLeftOut(graph)

  /** The shape with the most of a count, by its name; null where no shape has any. */
  const shapeWithMost = (count: (state: St) => number): { name: string; count: number } | null => {
    let most: { name: string; count: number } | null = null
    for (const [id, state] of st) {
      if (count(state) > (most?.count ?? 0)) most = { name: nameOf(graph.stations.get(id)), count: count(state) }
    }
    return most
  }

  const finish = (stopped: FactoryRun['stopped'], at: Seconds, outgrown?: Count | 'depth' | 'seconds' | 'workingTime', round = false): void => {
    try {
      flushLazy()
    } catch (error) {
      if (!(error instanceof Outgrown)) throw error
    }
    if (at > now) now = at
    for (const span of openSpans) span.end = now
    openSpans.clear()
    if (tooLarge) {
      mark('problem', tooLarge.say)
    } else if (stopped === 'tooBig') {
      // Where work piles up: the shape with the longest line of work that waits for it.
      const piled = outgrown === 'alive' ? shapeWithMost((state) => state.waiting) : null
      const holder = outgrown === 'held' ? shapeWithMost((state) => state.held) : null
      const what =
        outgrown === 'seconds'
          ? `it may last ${lengthInWords(limits.seconds)} at most`
          : outgrown === 'workingTime'
            ? `it takes more than ${lengthInWords(opts.workingTime?.most ?? 0)} to work out here`
          : outgrown === 'depth'
            ? round
              ? 'a piece of work goes round in a circle without taking any time'
              : 'calls or copies lead round in a circle without taking any time'
            : outgrown === undefined
            ? 'it is too large'
            : `it has more than ${limits[outgrown].toLocaleString('en-US')} ${TOO_MANY[outgrown]}${piled ? `, ${piled.count * 2 > openItems ? 'most' : 'the longest line'} of them waiting at ${piled.name} (${piled.count.toLocaleString('en-US')})` : ''}${holder ? `, ${holder.count * 2 > heldInAll ? 'most' : 'the most'} of them at ${holder.name} (${holder.count.toLocaleString('en-US')})` : ''}`
      const toTry = round ? 'Give a shape in the circle a time, or the circle a way out.' : piled ? `Try a shorter time, fewer arrivals, or more at once at ${piled.name}.` : holder ? `Try a shorter time, or fewer arrivals at ${holder.name}.` : 'Try a shorter time, or fewer arrivals.'
      mark('problem', `This run is too big to work out whole: ${what}. It stopped here. ${toTry}`)
    }
    run.ended = now
    run.stopped = stopped
    if (stopped === 'tooBig') run.outgrew = tooLarge ? 'size' : (outgrown ?? 'size')
    // One pass over the record gives the totals of the run and of every shape.
    const tally = tallyRun(run, graph)
    run.totals = tally.totals
    run.stations = tally.stations
    // R20: what was caught is known to the run alone (a record does not say why a visit ended as it did).
    for (const [id, times] of caught) if (run.stations[id]) run.stations[id].caught = times
    run.checks = checkRun(run, graph)
    computedTo = now
    done = true
  }

  const advance = (until: Seconds, maxEvents = Infinity): void => {
    if (done) return
    if (opts.workingTime && opts.workingTime.spent() > opts.workingTime.most) {
      finish('tooBig', now, 'workingTime')
      return
    }
    let left = maxEvents
    try {
      for (;;) {
        // R17: no work is left and none is still to come. Timers that no longer matter do not keep the run going.
        if (openItems === 0 && due === 0) {
          if (lasts > 0 && now >= horizon) finish(tooLong ? 'tooBig' : 'timeUp', horizon, 'seconds')
          else finish('finished', now)
          return
        }
        const event = held ?? queue.pop()
        held = undefined
        if (!event) {
          // Nothing is due any more. A story that is stuck moves on to its next step; else the run is over.
          if (story.unstick()) continue
          if (lasts > 0 && (openItems > 0 || now >= horizon)) finish(tooLong ? 'tooBig' : 'timeUp', horizon, 'seconds')
          else if (openItems > 0) finish('stalled', now)
          else finish('finished', now)
          return
        }
        if (event.at > horizon) {
          finish(tooLong ? 'tooBig' : lasts > 0 ? 'timeUp' : 'stalled', horizon, 'seconds')
          return
        }
        // A slice that has had its count of events still finishes the moment in hand: the record is complete there.
        if (event.at > until || (left <= 0 && event.at > now)) {
          held = event
          break
        }
        if (event.at > now) {
          flushLazy()
          now = event.at
        }
        if (++events > limits.events) throw new Outgrown('events')
        left--
        event.target()
      }
    } catch (error) {
      // A stack that ran out all the same is a run that outgrew what can be worked out: it stops as too big
      // and says so (R17), in Node as in the browser, instead of leaving a record that is neither done nor growing.
      if (error instanceof Outgrown) finish('tooBig', now, error.what, error.round)
      else if (stackRanOut(error)) finish('tooBig', now, 'depth')
      else throw error
      return
    }
    // The record is complete up to here: what is under way lasts at least this long, so what waits gets its span.
    const reached = held !== undefined && held.at <= until ? now : Math.max(now, Math.min(until, horizon))
    if (held === undefined || held.at > now) {
      try {
        flushLazy()
      } catch (error) {
        if (!(error instanceof Outgrown)) throw error
        finish('tooBig', now, error.what)
        return
      }
    }
    for (const span of openSpans) span.end = Math.max(span.start, reached)
    computedTo = reached
    run.ended = reached
  }

  // A drawing too large to run (bound.ts) is not worked out at all: its graph is the page alone, and what that
  // would come to is not a run of what was drawn. The run stops before anything starts and says the one problem.
  if (tooLarge) finish('tooBig', 0)

  return {
    run,
    get computedTo() {
      return computedTo
    },
    get done() {
      return done
    },
    advance,
    happened: story.happened,
    skipped,
  }
}

/** The same, a piece at a time, for a run too long to work out between two frames. */
export function startSimulation(graph: FactoryGraph, scenario: Scenario, opts: SimulateOptions = {}): Simulation {
  const engine = build(graph, scenario, opts)
  return {
    run: engine.run,
    get computedTo() {
      return engine.computedTo
    },
    get done() {
      return engine.done
    },
    advance: engine.advance,
  }
}

/** Works a run out to its end. */
export function simulate(graph: FactoryGraph, scenario: Scenario, opts: SimulateOptions = {}): FactoryRun {
  const engine = build(graph, scenario, opts)
  engine.advance(Infinity)
  return engine.run
}

/**
 * Tells a scenario's story with one piece of work and no chance, to see which of its steps can happen:
 * `happened` has the steps that did, `skipped` those that were passed over, with the shape each would have
 * started at. `checkScenario` reads it.
 */
export function tellStory(graph: FactoryGraph, scenario: Scenario): { happened: Set<ID>; skipped: Map<ID, StationId | null> } {
  const engine = build(graph, { ...scenario, expects: [] }, { part: 'lead', detail: 'light', limits: { items: 20_000, spans: 100_000, events: 200_000 } })
  engine.advance(Infinity)
  return { happened: engine.happened, skipped: engine.skipped }
}
