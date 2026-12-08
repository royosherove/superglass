import { create } from 'zustand'
import type { StoreApi, UseBoundStore } from 'zustand'
import type { FactoryRun, ID, Scenario, ScenarioStart } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { isSingle } from '../engine'
import type { FactoryGraph, SimulateOptions } from '../engine'
import { openScenario, runInternals, useRun } from '../runStore'
import { ask, canAsk, countHere, counts, letWorkerGo } from './client'
import type { Asked } from './client'
import { luckOf, tallyOf } from './tally'
import { LUCKS } from './types'
import type { LuckSummary, LuckTally, LucksWhy, RunAsk, RunKey } from './types'

/**
 * The page's half of "lucks" (the feature): the store a component reads a count
 * from, and when a count is asked of the worker. The load of the scenario in hand is worked out under forty
 * lucks beside the stage, as the stage's own run was asked but for the seed, and only while a component that
 * shows a count is mounted, the interface is AI factory and the run on the stage is ready and can be counted.
 *
 * It never touches the runtime: nothing is written to `useRun`, `runInternals.touch()` is not called, and no
 * record is held here: summaries only.
 *
 * The count in the store is the count of the run on the stage, or there is none: while a component shows a
 * count every change of the stage is followed, and once none does the count goes from the store (`unshown`), so
 * that whoever reads the store without drawing it (a command of the palette, a copied text) never takes the
 * count of another scenario, another what-if or another drawing for this one's.
 */

export interface LucksState {
  /** `none`: nothing is counted. `filling`: a count is on its way, or waits for the run on the stage. `in`: the forty are in. */
  state: 'none' | 'filling' | 'in'
  /** How many of the forty are worked out, and how many there will be. */
  done: number
  of: number
  /** The count that is current: only while `in`. */
  tally: LuckTally | null
  /** The count that stood before what was asked changed: it stands, muted, until the new one replaces it. */
  last: LuckTally | null
  /** With a what-if on the stage: the count of "No what-if" over the same lucks, and how far it is. */
  without: LuckTally | null
  withoutDone: number
  /** The luck on the stage. */
  stage: number | null
  /** Why no count is made, where luck plays a part and none is. */
  why: LucksWhy | null
  /** When the count in hand was asked (`performance.now()`); null where none was. */
  askedAt: number | null
  /** From the ask to the last answer of the forty, and of the forty with no what-if, in milliseconds. */
  ms: number | null
  withoutMs: number | null
}

const NONE: LucksState = { state: 'none', done: 0, of: LUCKS, tally: null, last: null, without: null, withoutDone: 0, stage: null, why: null, askedAt: null, ms: null, withoutMs: null }

export const useLucks: UseBoundStore<StoreApi<LucksState>> = create<LucksState>()(() => ({ ...NONE }))

/** How many tallies are kept by their key: a what-if taken off and put on again costs no run. */
const KEPT = 6
/** `done` is published this often at the most. */
const PUBLISH_EVERY = 100
/** The last component that shows a count has gone: the count goes from the store, and what is being worked out is dropped, after this long; the worker is let go after that long. */
const UNWANTED_AFTER = 200
const LET_GO_AFTER = 30_000

/** What a proof reads of a record: no record is held here, only this of the one a count was asked on. */
type Carried = Pick<FactoryRun, 'id' | 'seed' | 'stopped' | 'ended' | 'totals' | 'checks'>

const carriedBy = (run: FactoryRun): Carried => ({ id: run.id, seed: run.seed, stopped: run.stopped, ended: run.ended, totals: run.totals, checks: run.checks })

/** What is asked now, and what has come back of it. */
interface Held {
  key: string
  /** The key of the same ask with no what-if; null when no what-if is on the stage. */
  withoutKey: string | null
  graph: FactoryGraph
  scenario: Scenario
  /** The stage's own ask, but for the seed; and the same with no what-if. */
  options: SimulateOptions
  seeds: number[]
  /** What the record whose luck leads the ask carries (the proof), and the id of the record the count was last proven on. */
  record: Carried
  provenOn: ID | null
  /** The proof failed, and on which record: nothing is counted while that one is on the stage. */
  unproven: boolean
  unprovenOn: ID | null
  summaries: Map<number, LuckSummary>
  without: Map<number, LuckSummary>
  flight: Asked | null
  askedAt: number
  landed: boolean
  withoutLanded: boolean
}

let held: Held | null = null
const kept = new Map<string, LuckTally>()
let wanted = 0
/** What each mounted component says of itself: true while it shows a count as things stand now. */
const showing = new Set<() => boolean>()
let listening: Array<() => void> = []
let documents = -1
let scenarioInHand: ID | null = null
let publishTimer: ReturnType<typeof setTimeout> | null = null
let published = 0
let unwantedTimer: ReturnType<typeof setTimeout> | null = null
let letGoTimer: ReturnType<typeof setTimeout> | null = null

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now())

function set(next: Partial<LucksState>): void {
  const state = useLucks.getState()
  for (const key of Object.keys(next) as Array<keyof LucksState>) {
    if (state[key] !== next[key]) {
      useLucks.setState(next)
      return
    }
  }
}

/** What a person sent while watching: the last `run.sent` starts of the scenario as it was run. */
function sentOf(run: FactoryRun): ScenarioStart[] {
  return run.sent ? (run.scenario.starts ?? []).slice(-run.sent) : []
}

/** The stage's own ask, but for the seed, read off the record on the stage. */
function optionsOf(run: FactoryRun): SimulateOptions {
  const options: SimulateOptions = {}
  if (run.whatIf) options.whatIf = run.whatIf.id
  if (run.asDrawn) options.asDrawn = true
  if (run.detail === 'light') options.detail = 'light'
  const sent = sentOf(run)
  if (sent.length > 0) options.extra = { starts: sent }
  return options
}

/**
 * Everything the record's id is made of but the luck on the stage: the graph's basis, the scenario as it reads
 * now, whole (its words and its own luck included: the scenario's own luck says which forty), and the options.
 */
function keyOf(graph: FactoryGraph, scenario: Scenario, options: SimulateOptions): string {
  return JSON.stringify([graph.basis, scenario, 'load', options.whatIf ?? null, !!options.asDrawn, options.detail ?? 'full', options.extra?.starts ?? []])
}

function takesPart(graph: FactoryGraph): boolean {
  for (const station of graph.stations.values()) if (station.role !== 'none') return true
  return false
}

/**
 * The proof: the summary of the stage's luck has what the record on the stage itself carries, to the last
 * digit: why it stopped, how long it went on, its totals whole, and what each expectation got.
 */
function proves(summary: LuckSummary, run: Carried): boolean {
  if (summary.stopped !== run.stopped || summary.ended !== run.ended) return false
  if (JSON.stringify(summary.totals) !== JSON.stringify(run.totals)) return false
  if (summary.checks.length !== run.checks.length) return false
  return summary.checks.every((check, index) => Object.is(check.value, run.checks[index].value) && check.passed === run.checks[index].passed)
}

function keep(key: string, tally: LuckTally): void {
  kept.delete(key)
  kept.set(key, tally)
  while (kept.size > KEPT) kept.delete(kept.keys().next().value as string)
}

function dropFlight(): void {
  held?.flight?.drop()
  if (held) held.flight = null
}

/** Nothing is counted: chance plays no part (`why` null: nothing is said), or it does and no count is made. */
function none(why: LucksWhy | null): void {
  dropFlight()
  if (why !== 'unproven') held = null
  if (publishTimer !== null) clearTimeout(publishTimer)
  publishTimer = null
  set({ ...NONE, why })
}

/** What was asked no longer stands: the count in hand becomes the last one, and nothing is asked until the run is ready. */
function stale(): void {
  dropFlight()
  held = null
  const state = useLucks.getState()
  if (state.state === 'none') return
  set({ state: 'filling', done: 0, tally: null, last: state.tally ?? state.last, without: null, withoutDone: 0, askedAt: null, ms: null, withoutMs: null, why: null })
}

function publish(): void {
  if (publishTimer !== null) clearTimeout(publishTimer)
  publishTimer = null
  published = now()
  if (!held) return
  const state = useLucks.getState()
  // The tally is published once, when it lands; until then, how far the forty are.
  if (state.state === 'filling') set({ done: held.summaries.size })
  if (held.withoutKey !== null && !held.withoutLanded) set({ withoutDone: held.without.size })
}

function publishSoon(): void {
  if (publishTimer !== null) return
  const wait = PUBLISH_EVERY - (now() - published)
  if (wait <= 0) publish()
  else publishTimer = setTimeout(publish, wait)
}

/** The forty are in: the tally, once. */
function land(of: Held): void {
  of.landed = true
  const tally = tallyOf([...of.summaries.values()], of.scenario)
  keep(of.key, tally)
  if (publishTimer !== null) clearTimeout(publishTimer)
  publishTimer = null
  set({ state: 'in', tally, last: null, done: of.summaries.size, why: null, ms: Math.round(now() - of.askedAt) })
  proveAgain(of)
}

function landWithout(of: Held): void {
  of.withoutLanded = true
  const tally = tallyOf([...of.without.values()], of.scenario)
  if (of.withoutKey !== null) keep(of.withoutKey, tally)
  set({ without: tally, withoutDone: of.without.size, withoutMs: Math.round(now() - of.askedAt) })
}

function unproven(of: Held): void {
  of.unproven = true
  of.unprovenOn = useRun.getState().run?.id ?? null
  of.provenOn = null
  none('unproven')
}

/**
 * The proof, held again when another record has come onto the stage: its summary is found by its seed. A luck
 * that is not one of the forty is worked out once more for the proof alone and is in no count.
 */
function proveAgain(of: Held): void {
  const run = useRun.getState().run
  if (held !== of || !run || of.provenOn === run.id || of.unproven) return
  const summary = of.summaries.get(run.seed)
  if (summary) {
    if (proves(summary, run)) of.provenOn = run.id
    else unproven(of)
    return
  }
  // Not in yet: it is held when the forty land. Not one of the forty: one run more, for the proof alone.
  if (of.seeds.includes(run.seed)) return
  const carried = carriedBy(run)
  ask(
    of.graph,
    of.scenario,
    [{ key: 'proof', options: { ...of.options, seed: carried.seed } }],
    (_key, proof) => {
      if (held !== of || useRun.getState().run?.id !== carried.id) return
      if (proof !== null && proves(proof, carried)) of.provenOn = carried.id
      else unproven(of)
    },
    'proof',
  )
}

function take(of: Held, key: RunKey, summary: LuckSummary | null): void {
  if (held !== of || of.unproven) return
  if (summary === null) {
    unproven(of)
    return
  }
  if (of.provenOn === null) {
    // The first answer is the stage's own luck: it must have what the record on the stage carries.
    if (!proves(summary, of.record)) {
      unproven(of)
      return
    }
    of.provenOn = of.record.id
  }
  if (typeof key === 'number') of.summaries.set(key, summary)
  else if (key.startsWith('w')) of.without.set(Number(key.slice(1)), summary)
  if (!of.landed && of.summaries.size >= of.seeds.length) land(of)
  else if (!of.withoutLanded && of.withoutKey !== null && of.without.size >= of.seeds.length) landWithout(of)
  else publishSoon()
}

/** Asks for what is not in yet: the stage's luck first (the proof), the rest of the forty, then the forty with no what-if. */
function fly(of: Held): void {
  const stage = of.record.seed
  const asks: RunAsk[] = []
  if (of.provenOn === null) asks.push({ key: of.seeds.includes(stage) ? stage : 'proof', options: { ...of.options, seed: stage } })
  for (const seed of of.seeds) {
    if (of.summaries.has(seed) || (of.provenOn === null && seed === stage)) continue
    asks.push({ key: seed, options: { ...of.options, seed } })
  }
  if (of.withoutKey !== null && !of.withoutLanded) {
    const { whatIf: _whatIf, ...options } = of.options
    for (const seed of of.seeds) if (!of.without.has(seed)) asks.push({ key: `w${seed}`, options: { ...options, seed } })
  }
  if (asks.length === 0) return
  of.flight = ask(of.graph, of.scenario, asks, (key, summary) => take(of, key, summary))
  void of.flight.done.then(() => {
    if (held === of && of.flight !== null) of.flight = null
  })
}

/** What the last look saw: a look at the same things does nothing (the playhead is published ten times a second). */
let seen: readonly unknown[] = []

/** What a look reads of the stores: the count in the store is the count of this. */
function sightNow(): readonly unknown[] {
  const { run, status, alone, part } = useRun.getState()
  return [run, status, alone, part, useUI.getState().appMode, useUI.getState().scenarioId, useDoc.getState().doc, runInternals.drops(), canAsk()]
}

const asSeen = (sight: readonly unknown[]): boolean => sight.length === seen.length && sight.every((one, index) => one === seen[index])

/**
 * No component shows a count as things stand: nothing is asked. What the store holds stands only while it is
 * still the count of what is on the stage: at the first change of what a look reads it goes, and nothing is
 * said of why. So nothing reads the count of another run as this one's where nothing keeps it current: the
 * view Bottleneck after Simulate, the card's short form with a what-if on the stage. What was counted is kept
 * by its key, and costs no run when a count is shown again.
 */
function unshown(): void {
  const { state, why } = useLucks.getState()
  if (held === null && state === 'none' && why === null) return
  if (asSeen(sightNow())) return
  seen = []
  none(null)
}

/** Looks at the stores and does what follows: nothing, a new ask, a drop, or the count back from what was kept. */
function look(): void {
  // A component that is mounted and shows no count as things stand asks for none: the card's short form at the
  // moment a what-if's run comes onto the stage, before the card has drawn it. With none mounted likewise: the
  // moment after the last one went.
  let shown = false
  for (const shows of showing) {
    if (shows()) {
      shown = true
      break
    }
  }
  if (!shown) {
    unshown()
    return
  }
  const sight = sightNow()
  if (asSeen(sight)) return
  seen = sight
  const { run, status, alone, part } = useRun.getState()
  if (useUI.getState().appMode !== 'factory' || run === null || status === 'none') {
    none(null)
    return
  }
  // Another document drops everything that was kept.
  const drops = runInternals.drops()
  if (drops !== documents) {
    documents = drops
    kept.clear()
    dropFlight()
    held = null
    set({ ...NONE })
  }
  const scenario = openScenario()
  // A sentence about another scenario never stands under this one's verdict.
  if (scenario.id !== scenarioInHand) {
    scenarioInHand = scenario.id
    dropFlight()
    held = null
    set({ ...NONE })
  }
  const graph = runInternals.graph()
  // Luck plays no part, or this is not a simulated run of the load: nothing is counted and nothing is said.
  const counted = run.source === 'simulated' && run.part === 'load' && part === 'load' && !isSingle(scenario, { part: 'load', extra: { starts: sentOf(run) } }) && takesPart(graph) && canAsk()
  if (!counted) {
    none(null)
    return
  }
  set({ stage: run.seed })
  if (status === 'old') {
    stale()
    return
  }
  // While the run is worked out (with other luck, or after a change) what stands stands, and nothing is asked.
  if (status !== 'ready' || run.scenario.id !== scenario.id) return
  // Two cases are known before anything is asked, and are not asked.
  if (alone) {
    none('alone')
    return
  }
  if ((run.scenario.changes ?? []).length > (scenario.changes ?? []).length) {
    none('fault')
    return
  }
  const options = optionsOf(run)
  const key = keyOf(graph, scenario, options)
  const { whatIf: _whatIf, ...bare } = options
  const withoutKey = options.whatIf === undefined ? null : keyOf(graph, scenario, bare)
  if (held !== null && (held.key === key || (held.provenOn !== null && held.provenOn === run.id))) {
    if (held.unproven) {
      if (held.unprovenOn === run.id) return
    } else {
      // A change of words alone: the runtime kept the record, so the count stands under its new key.
      if (held.key !== key) {
        held.key = key
        held.withoutKey = withoutKey
        const tally = useLucks.getState().tally
        if (held.landed && tally) keep(key, tally)
      }
      proveAgain(held)
      // What was let go before it was all in (a worker that ended) is asked again, the luck on the stage first.
      if (held === null || held.unproven) return
      if (held.flight === null && (!held.landed || (held.withoutKey !== null && !held.withoutLanded))) {
        held.record = carriedBy(run)
        fly(held)
      }
      return
    }
  }
  // Another ask: what is in flight is dropped the moment the key changes.
  dropFlight()
  const first = scenario.clock?.seed ?? 1
  const next: Held = {
    key,
    withoutKey,
    graph,
    scenario,
    options,
    seeds: Array.from({ length: LUCKS }, (_, index) => first + index),
    record: carriedBy(run),
    provenOn: null,
    unproven: false,
    unprovenOn: null,
    summaries: new Map(),
    without: new Map(),
    flight: null,
    askedAt: now(),
    landed: false,
    withoutLanded: false,
  }
  held = next
  const state = useLucks.getState()
  const last = state.tally ?? state.last
  const tally = kept.get(key)
  if (tally) {
    // Kept by its key: it costs no run. The proof is held on what was kept, by the seed.
    for (const summary of tally.summaries) next.summaries.set(summary.seed, summary)
    next.landed = true
    const own = luckOf(tally, run.seed)
    if (own && !proves(own, run)) {
      kept.delete(key)
      unproven(next)
      return
    }
    if (own) next.provenOn = run.id
    const without = withoutKey === null ? undefined : kept.get(withoutKey)
    if (without) {
      for (const summary of without.summaries) next.without.set(summary.seed, summary)
      next.withoutLanded = true
    }
    keep(key, tally)
    set({ state: 'in', tally, last: null, done: tally.of, of: LUCKS, without: without ?? null, withoutDone: without ? without.of : 0, why: null, askedAt: next.askedAt, ms: 0, withoutMs: without ? 0 : null })
    if (!own) proveAgain(next)
    if (held === next && !next.unproven && withoutKey !== null && !next.withoutLanded) fly(next)
    return
  }
  const without = withoutKey === null ? undefined : kept.get(withoutKey)
  if (without) {
    for (const summary of without.summaries) next.without.set(summary.seed, summary)
    next.withoutLanded = true
  }
  set({ state: 'filling', done: 0, of: LUCKS, tally: null, last, without: without ?? null, withoutDone: without ? without.of : 0, why: null, askedAt: next.askedAt, ms: null, withoutMs: without ? 0 : null })
  fly(next)
}

/**
 * A component that shows a count calls this when it mounts, and its answer when it goes. A count is asked only
 * while one such component is mounted, and the store holds one only so long (see `unshown`). `shows`: asked
 * whenever things change; false while the component, though mounted, shows no count as things stand (always
 * true when not said).
 */
export function wantLucks(shows: () => boolean = () => true): () => void {
  // Where no run can be worked out (Node, jsdom: no `Worker`, and no test turned the page's own thread on) a
  // mount is nothing at all: no store is followed, no timer is set, nothing is asked.
  if (!canAsk()) return () => {}
  const mine = (): boolean => shows()
  showing.add(mine)
  wanted++
  if (unwantedTimer !== null) clearTimeout(unwantedTimer)
  unwantedTimer = null
  if (letGoTimer !== null) clearTimeout(letGoTimer)
  letGoTimer = null
  if (listening.length === 0) listening = [useRun.subscribe(look), useUI.subscribe(look), useDoc.subscribe(look)]
  seen = []
  look()
  let gone = false
  return () => {
    if (gone) return
    gone = true
    showing.delete(mine)
    wanted--
    if (wanted > 0) return
    // The last one has gone (a mount that goes and comes back at once is not that): nothing more is worked out,
    // and since nothing follows the stores from here on, the count goes from the store too. What landed is kept
    // by its key: it is there at once, and costs no run, when a component comes back to the same run.
    unwantedTimer = setTimeout(() => {
      unwantedTimer = null
      if (wanted > 0) return
      for (const stop of listening) stop()
      listening = []
      seen = []
      none(null)
      letGoTimer = setTimeout(() => {
        letGoTimer = null
        if (wanted === 0) letWorkerGo()
      }, LET_GO_AFTER)
    }, UNWANTED_AFTER)
  }
}

/**
 * Works any list of runs out beside the stage and answers a summary for each (null where the engine could not
 * work one out): a gain before a button is pressed is one ask with the thing to try as the what-if, and a proof
 * over several lucks the same ask with seeds. It waits its turn behind what is being worked out and drops
 * nothing of it. `done` answers null when the ask was dropped, or where nothing can be worked out here.
 */
export function askRuns(graph: FactoryGraph, scenario: Scenario, asks: readonly RunAsk[], each?: (key: RunKey, summary: LuckSummary | null) => void): { done: Promise<Map<RunKey, LuckSummary | null> | null>; drop: () => void } {
  const answers = new Map<RunKey, LuckSummary | null>()
  runsAsked++
  const asked = ask(
    graph,
    scenario,
    asks,
    (key, summary) => {
      answers.set(key, summary)
      each?.(key, summary)
    },
    `runs:${runsAsked}`,
  )
  return { done: asked.done.then((whole) => (whole ? answers : null)), drop: asked.drop }
}
let runsAsked = 0

export { countHere, counts }

/** For a test: everything as it was before the first component mounted. */
export function resetLucks(): void {
  dropFlight()
  held = null
  kept.clear()
  for (const stop of listening) stop()
  listening = []
  wanted = 0
  showing.clear()
  seen = []
  documents = -1
  scenarioInHand = null
  for (const timer of [publishTimer, unwantedTimer, letGoTimer]) if (timer !== null) clearTimeout(timer)
  publishTimer = unwantedTimer = letGoTimer = null
  useLucks.setState({ ...NONE })
}

// For a checker and the walk.
if (typeof window !== 'undefined') (window as unknown as { __arch3dLucks?: unknown }).__arch3dLucks = { useLucks, counts }
