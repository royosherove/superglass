import type { FactoryGraph, Link, Station } from '../../../../factory/engine/types'
import type { EdgeFactory, NodeFactory, NodeRef, Scenario, ScenarioChange, ScenarioClock, ScenarioStart, Seconds } from '../../../../model/types'
import { FACTORY_LIMITS } from '../../../../model/validate'
import { familyOf, hereFor, isGateway, shapeIs } from './fields'
import type { ShapeIs } from './fields'
import { edgeRefOf, inForce, linkOf, nodeRefOf, skipSet, sourcesOf, stationsOf } from './whatIf'
import type { Target, WhatIf } from './whatIf'
import { ALL_FREE_ALREADY, CALL_FREES_LABEL, FREE_THEIR_PLACE_FOR_PEOPLE, nameNow } from '../../../../factory/words/callWaits'

/**
 * The ready-made what-ifs, the lengths of a run and the menu of a source in Load, as data: each row with whom
 * it fits and what it sets from the number in force. Pure: no React, no store.
 *
 * For the whole factory (docs/design/ai-factory-spec.md, 10.6): the five of its table lead, in its order, and
 * the first wave's other five stand behind them (`Preset.more`). For one shape or connector: the rows of the
 * view's own design (docs/design/ai-factory-simulate.md, 7.1), which the card's "More" and the lists show. A row
 * is found by its id or by its name (12.1: `{ preset: 'A second reviewer' }`, `{ preset: 'Skip it', at:
 * 'Reviewer' }`): `expandPreset`.
 */

export interface Preset {
  id: string
  name: string
  /** What it is made on: the selected shape, the selected connector, or the whole factory. */
  scope: 'shape' | 'connector' | 'factory'
  /** Whom it is for, as the menu heads its rows: "A shape worked by a person". */
  group: string
  /**
   * Set on a row for the whole factory that is not one of the five of the specification's 10.6: the rows the
   * first wave built, which stay behind them. A menu puts a rule before the first row that has it.
   */
  more?: true
}

export interface Offer {
  preset: Preset
  /** Why it cannot be used here: "This diagram has no reviewer." */
  unfit?: string
}

/* ------------------------------------------------------------------- the rules */

type Fields = Record<string, unknown>
/** The number in force for a property of the shape or connector a row is asked about. */
type Now = (field: string) => unknown
/** What a row sets, or the reason it sets nothing here. */
type Sets = Fields | string

interface ShapeRule extends Preset {
  fits: (is: ShapeIs, station: Station) => boolean
  sets: (now: Now, station: Station) => Sets
}

interface CallRule extends Preset {
  sets: (now: Now, link: Link) => Sets
}

interface FactoryRule extends Preset {
  /** The shapes or calls it is about, in the order of the graph. With a scenario: by what is in force there. */
  about: (graph: FactoryGraph, context: Context) => Array<Station | Link>
  sets: (now: Now, one: Station | Link) => Sets
  /** Said when it is about nothing in this diagram. */
  none: string
  /** Said when what it is about would not change. */
  nothing: string
  /** A row about what the sources send: said when the scenario only lists its work, and no source sends. */
  listed?: string
}

const NOTHING = 'It would change nothing here.'
const NO_LIMIT = 'There is no limit here on how many at once.'
const DECIDED_INSIDE = 'Work goes inside this shape: this is decided by the shapes inside it.'

/**
 * The numbers of its own that a shape with a diagram inside does not run by (the core's 3.6, I2): the inside is
 * the detailed version of them. How many may be inside at once, its hours, how often work may come back to it
 * and how long work waits at its door are its own all the same.
 */
const NOT_ITS_OWN = new Set(['by', 'takes', 'varies', 'outcomes', 'cost', 'costPerHour', 'tokens', 'fails', 'resumes'])

const num = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0)
const time = (value: number): number => Math.min(FACTORY_LIMITS.seconds, Math.max(0, value))
const money = (value: number): number => Math.min(FACTORY_LIMITS.money, Math.max(0, value))

const oneMore: ShapeRule['sets'] = (now) => (num(now('workers')) > 0 ? { workers: Math.min(FACTORY_LIMITS.workers, num(now('workers')) + 1) } : NO_LIMIT)
const half: ShapeRule['sets'] = (now) => {
  const workers = num(now('workers'))
  return workers > 1 ? { workers: Math.ceil(workers / 2) } : workers === 1 ? 'There is only one here.' : NO_LIMIT
}
const takesTimes =
  (factor: number): ShapeRule['sets'] =>
  (now) =>
    num(now('takes')) > 0 ? { takes: time(num(now('takes')) * factor) } : 'It takes no time.'
const everyTimes =
  (factor: number): ShapeRule['sets'] =>
  (now) =>
    num(now('every')) > 0 ? { every: time(num(now('every')) * factor) } : 'It sends work only when asked.'
const skips: ShapeRule['sets'] = (_now, station) => skipSet(station)

/** The outcomes in force with these shares, when the shape ends in exactly these ways; in its own order. */
function shares(now: Now, wanted: Record<string, number>): Sets {
  const outcomes = now('outcomes')
  const names = outcomes && typeof outcomes === 'object' ? Object.keys(outcomes) : []
  const asked = Object.keys(wanted)
  if (names.length !== asked.length || !asked.every((name) => names.includes(name))) return `It does not end as ${asked.join(' or ')}.`
  return { outcomes: Object.fromEntries(names.map((name) => [name, wanted[name]])) }
}

const PERSON = 'A shape worked by a person'
const AGENT = 'A shape worked by an agent'
const MODEL = 'A model'
const WORKS = 'A tool, a store or a gateway'
const CHECK = 'A pipeline or a test'
const SOURCE = 'A source'
const FILTER = 'A filter'
const ROUTER = 'A risk router'
const WAIT = 'A waiting place'
const BATCH = 'A batch'
const COMPUTER = 'A computer'
const BUDGET = 'A budget'
const CALL = 'A call'

const isPerson: ShapeRule['fits'] = (is) => is === 'person'
const isAgent: ShapeRule['fits'] = (is) => is === 'agent'
const isModel: ShapeRule['fits'] = (is) => is === 'model'
const isCheck: ShapeRule['fits'] = (is) => is === 'check'
const isSource: ShapeRule['fits'] = (is) => is === 'source'
const isFilter: ShapeRule['fits'] = (is, station) => is !== 'none' && station.concept === 'filter'
const isRouter: ShapeRule['fits'] = (is, station) => is !== 'none' && station.concept === 'risk-router'
const isWait: ShapeRule['fits'] = (is) => is === 'wait'
const isBatch: ShapeRule['fits'] = (is, station) => is === 'batch' && (station.gathers > 0 || station.concept === 'batch')
const isComputer: ShapeRule['fits'] = (is) => is === 'computer'
const isBudget: ShapeRule['fits'] = (_is, station) => station.concept === 'budget' || station.budget > 0
const isWorks: ShapeRule['fits'] = (is) => is === 'works'

/**
 * "Closed" (the view's own design, 4.1, rule 10, where it was "Out of action"; the word is the Design tab's now,
 * 8.4): the shape starts nothing and work waits at its door (`hours: 'closed'`). The table at the head of 4.1
 * has it for a shape worked by an agent or a person, a model, a tool, a store, a gateway, a pipeline, a test and
 * a computer: a row for each of those, the last of its group.
 */
const outOfAction: ShapeRule['sets'] = () => ({ hours: 'closed' })
const OUT = 'Closed'

const shape = (id: string, name: string, group: string, fits: ShapeRule['fits'], sets: ShapeRule['sets']): ShapeRule => ({ id, name, scope: 'shape', group, fits, sets })
const call = (id: string, name: string, sets: CallRule['sets']): CallRule => ({ id, name, scope: 'connector', group: CALL, sets })

/**
 * The view's own design, 7.1, row for row; and rule 10's "Closed" at the end of each group the table of 4.1 gives
 * it to. Four rows are named in the Design tab's words for their number (the specification's 8.4), where the
 * first design had words of its own: "Gives up after two laps" and "… five laps" (were "May try twice", "May try
 * five times"), "Waits at most a day" (was "Gives up after a day": "gives up after" is said of laps) and "Passes
 * on in batches of twenty, or after an hour" (was "Gathers twenty, or an hour"). Their ids and what they set are
 * as they were.
 */
const SHAPE_RULES: readonly ShapeRule[] = [
  shape('person.more', 'One more person', PERSON, isPerson, oneMore),
  shape('person.fewer', 'One person fewer', PERSON, isPerson, (now) => {
    const workers = num(now('workers'))
    return workers > 1 ? { workers: workers - 1 } : workers === 1 ? 'There is only one person here.' : NO_LIMIT
  }),
  shape('person.allHours', 'Works all hours', PERSON, isPerson, () => ({ hours: 'always' })),
  shape('person.faster', 'Twice as fast', PERSON, isPerson, takesTimes(0.5)),
  shape('person.skip', 'Skip it', PERSON, isPerson, skips),
  shape('person.out', OUT, PERSON, isPerson, outOfAction),

  shape('agent.more', 'One more at once', AGENT, isAgent, oneMore),
  shape('agent.sixteen', 'Sixteen at once', AGENT, isAgent, () => ({ workers: 16 })),
  shape('agent.cheaper', 'Half the price, twice the time', AGENT, isAgent, (now) => ({ cost: money(num(now('cost')) / 2), takes: time(num(now('takes')) * 2) })),
  shape('agent.dearer', 'Twice the price, half the time', AGENT, isAgent, (now) => ({ cost: money(num(now('cost')) * 2), takes: time(num(now('takes')) / 2) })),
  shape('agent.twice', 'Gives up after two laps', AGENT, isAgent, () => ({ laps: 2 })),
  shape('agent.five', 'Gives up after five laps', AGENT, isAgent, () => ({ laps: 5 })),
  shape('agent.crashes', 'Crashes one time in ten', AGENT, isAgent, () => ({ fails: 0.1 })),
  shape('agent.resumes', 'Carries on where it was after a crash', AGENT, isAgent, () => ({ resumes: true })),
  shape('agent.out', OUT, AGENT, isAgent, outOfAction),

  shape('model.slower', 'A slower model', MODEL, isModel, takesTimes(3)),
  shape('model.faster', 'A faster model', MODEL, isModel, takesTimes(0.5)),
  shape('model.limited', 'Rate limited to two at once', MODEL, isModel, () => ({ workers: 2 })),
  shape('model.dearer', 'Twice the price', MODEL, isModel, (now) => (num(now('cost')) > 0 ? { cost: money(num(now('cost')) * 2) } : 'It costs nothing.')),
  shape('model.out', OUT, MODEL, isModel, outOfAction),

  shape('works.out', OUT, WORKS, isWorks, outOfAction),

  shape('check.flaky', 'Flaky: fails one time in three', CHECK, isCheck, (now) => {
    const outcomes = now('outcomes')
    const first = (outcomes && typeof outcomes === 'object' ? Object.keys(outcomes)[0] : undefined) ?? 'done'
    return first === 'failed' ? 'It fails first as it is.' : { outcomes: { [first]: 0.67, failed: 0.33 } }
  }),
  shape('check.slower', 'Twice as slow', CHECK, isCheck, takesTimes(2)),
  shape('check.halfRunners', 'Half the runners', CHECK, isCheck, half),
  shape('check.skip', 'Skip it', CHECK, isCheck, skips),
  shape('check.out', OUT, CHECK, isCheck, outOfAction),

  shape('source.twice', 'Twice as often', SOURCE, isSource, everyTimes(0.5)),
  shape('source.half', 'Half as often', SOURCE, isSource, everyTimes(2)),
  shape('source.ten', 'Ten times as often', SOURCE, isSource, everyTimes(0.1)),
  shape('source.stops', 'Stops', SOURCE, isSource, () => ({ every: 0 })),

  shape('filter.half', 'Keeps half', FILTER, isFilter, (now) => shares(now, { kept: 0.5, dropped: 0.5 })),
  shape('filter.all', 'Keeps everything', FILTER, isFilter, (now) => shares(now, { kept: 1, dropped: 0 })),

  shape('router.mostToPeople', 'Sends eight in ten to people', ROUTER, isRouter, (now) => shares(now, { routine: 0.2, risky: 0.8 })),
  shape('router.fewToPeople', 'Sends one in ten to people', ROUTER, isRouter, (now) => shares(now, { routine: 0.9, risky: 0.1 })),

  shape('wait.patience', 'Waits at most a day', WAIT, isWait, () => ({ patience: 86_400 })),
  shape('wait.holds', 'Holds at most twenty', WAIT, isWait, () => ({ holds: 20 })),

  shape('batch.twenty', 'Passes on in batches of twenty, or after an hour', BATCH, isBatch, () => ({ gathers: 20, patience: 3600 })),

  shape('computer.half', 'Half the machines', COMPUTER, isComputer, half),
  shape('computer.twice', 'Twice the machines', COMPUTER, isComputer, (now) =>
    num(now('workers')) > 0 ? { workers: Math.min(FACTORY_LIMITS.workers, num(now('workers')) * 2) } : NO_LIMIT,
  ),
  shape('computer.slow', 'Slow to start: two minutes', COMPUTER, isComputer, () => ({ takes: 120 })),
  shape('computer.out', OUT, COMPUTER, isComputer, outOfAction),

  shape('budget.half', 'Half the budget', BUDGET, isBudget, (now) => (num(now('budget')) > 0 ? { budget: money(num(now('budget')) / 2) } : 'It has no budget.')),
]

const CALL_RULES: readonly CallRule[] = [
  call('call.parks', CALL_FREES_LABEL, () => ({ parks: true })),
  call('call.tenth', 'Asks one time in ten', () => ({ share: 0.1 })),
  call('call.always', 'Asks every time', () => ({ share: 1 })),
  call('call.twice', 'Twice the calls', (now) => (num(now('times')) > 0 ? { times: Math.min(FACTORY_LIMITS.times, num(now('times')) * 2) } : 'It is never made.')),
]

/** The five concepts a person reviews work at (10.6). */
const REVIEW = new Set(['reviewer', 'code-review', 'approval-gate', 'human-in-the-loop', 'domain-owner'])

const everyShape = (graph: FactoryGraph, fits: (station: Station) => boolean): Station[] => {
  const out: Station[] = []
  for (const station of graph.stations.values()) if (station.role !== 'none' && fits(station)) out.push(station)
  return out
}

/**
 * Whether a shape is worked by a person: by what is in force (10.6, rule 7: the what-if's, else the scenario's
 * own change, else what is drawn). A shape the what-if on the stage has skipped is done by code in that what-if
 * and is still the person's shape it was: the row then says "skipped already", not that there is no reviewer.
 */
function byPerson(graph: FactoryGraph, station: Station, context: Context): boolean {
  if (!context) return station.by === 'person'
  const target = nodeRefOf(station)
  return inForce(graph, context.scenario, context.whatIf, target, 'by')?.value === 'person' || inForce(graph, context.scenario, null, target, 'by')?.value === 'person'
}

const people = (graph: FactoryGraph): Station[] => everyShape(graph, (station) => station.role !== 'source' && station.by === 'person')
/** Every `reviewer`, `code-review`, `approval-gate`, `human-in-the-loop` and `domain-owner` worked by a person: a gate done by code is no human review. */
const reviewers = (graph: FactoryGraph, context: Context): Station[] =>
  everyShape(graph, (station) => station.concept !== undefined && REVIEW.has(station.concept) && byPerson(graph, station, context))
const asShape = (one: Station | Link): Station => one as Station

const WHOLE = 'The whole factory'
const factory = (id: string, name: string, rule: Omit<FactoryRule, keyof Preset>, more = false): FactoryRule =>
  more ? { id, name, scope: 'factory', group: WHOLE, more: true, ...rule } : { id, name, scope: 'factory', group: WHOLE, ...rule }

/** 10.6, for "Twice the work" where the scenario only lists its work: a what-if changes shapes and connectors, not what a scenario lists. */
const LISTED = 'This scenario lists its work. Change how many under Load.'

/**
 * The five of 10.6, in the order of its table; then, behind them, the five more of the view's own design (7.2),
 * which the first wave built and which stay (`more`).
 */
const FACTORY_RULES: readonly FactoryRule[] = [
  factory('factory.twice', 'Twice the work', {
    about: sourcesOf,
    sets: (now, one) => everyTimes(0.5)(now, asShape(one)),
    none: 'This diagram has no source.',
    nothing: 'No source here sends work by itself.',
    listed: LISTED,
  }),
  factory('factory.secondReviewer', 'A second reviewer', {
    about: reviewers,
    sets: (now, one) => oneMore(now, asShape(one)),
    none: 'This diagram has no reviewer.',
    nothing: 'No reviewer here has a limit on how many at once.',
  }),
  factory('factory.noReview', 'No human review', {
    about: reviewers,
    sets: (now, one) => skips(now, asShape(one)),
    none: 'This diagram has no reviewer.',
    nothing: 'Every reviewer here is skipped already.',
  }),
  factory('factory.slowerModel', 'A slower model', {
    about: (graph) => everyShape(graph, (station) => familyOf(station) === 'Models' && !isGateway(station)),
    sets: (now, one) => takesTimes(3)(now, asShape(one)),
    none: 'This diagram has no model.',
    nothing: 'No model here takes any time.',
  }),
  factory('factory.letGo', FREE_THEIR_PLACE_FOR_PEOPLE, {
    about: (graph, context) => {
      const out: Link[] = []
      for (const link of graph.links.values()) {
        const to = graph.stations.get(link.to)
        if (link.role === 'call' && to && (to.role === 'wait' || (to.role === 'work' && byPerson(graph, to, context)))) out.push(link)
      }
      return out
    },
    sets: () => ({ parks: true }),
    none: 'Nothing here asks a person or a waiting place.',
    nothing: ALL_FREE_ALREADY,
  }),

  factory(
    'factory.half',
    'Half the work',
    {
      about: sourcesOf,
      sets: (now, one) => everyTimes(2)(now, asShape(one)),
      none: 'This diagram has no source.',
      nothing: 'No source here sends work by itself.',
      listed: LISTED,
    },
    true,
  ),
  factory(
    'factory.halfPeople',
    'Half the people',
    {
      about: people,
      sets: (now, one) => half(now, asShape(one)),
      none: 'This diagram has no shape worked by a person.',
      nothing: 'Nobody here works more than one at once.',
    },
    true,
  ),
  factory(
    'factory.allHours',
    'People work all hours',
    {
      about: people,
      sets: () => ({ hours: 'always' }),
      none: 'This diagram has no shape worked by a person.',
      nothing: 'People here work all hours already.',
    },
    true,
  ),
  factory(
    'factory.flakyTests',
    'Flaky tests',
    {
      about: (graph) => everyShape(graph, (station) => station.family === 'Tests' || station.concept === 'ci-pipeline'),
      sets: (now) => {
        const outcomes = now('outcomes')
        const was = outcomes && typeof outcomes === 'object' ? (outcomes as Record<string, number>) : {}
        const failed = num(was.failed)
        const flaky = Math.max(failed, Math.min(0.5, failed * 3))
        if (!(failed > 0) || !(flaky > failed) || failed >= 1) return 'It cannot fail more often.'
        // The other outcomes share what is left as they shared it before.
        const out: Record<string, number> = {}
        for (const [name, part] of Object.entries(was)) out[name] = name === 'failed' ? flaky : Math.round(((num(part) * (1 - flaky)) / (1 - failed)) * 1e6) / 1e6
        return { outcomes: out }
      },
      none: 'This diagram has no tests.',
      nothing: 'No test here can fail more often.',
    },
    true,
  ),
  factory(
    'factory.halfMachines',
    'Half the machines',
    {
      about: (graph) => everyShape(graph, (station) => station.concept === 'computer' || station.concept === 'local-computer'),
      sets: (now, one) => half(now, asShape(one)),
      none: 'This diagram has no computer.',
      nothing: 'No computer here has more than one machine.',
    },
    true,
  ),
]

const plain = ({ id, name, scope, group, more }: Preset): Preset => Object.freeze(more ? { id, name, scope, group, more } : { id, name, scope, group })

/** The rows for one shape or connector, in the order of the view's own design (7.1): for a shape (each group that can be closed ends with "Closed"), then for a call. */
export const SHAPE_PRESETS: readonly Preset[] = Object.freeze([...SHAPE_RULES, ...CALL_RULES].map(plain))
/** The rows for the whole factory: the five of 10.6 in its order, then the five more (`more`). */
export const FACTORY_PRESETS: readonly Preset[] = Object.freeze(FACTORY_RULES.map(plain))

/* ------------------------------------------------------------ fitting and making */

type Context = { scenario: Scenario; whatIf: WhatIf | null } | undefined

/** The number in force for a property of a shape or connector: with a scenario, as the card shows it; else what is drawn. */
function nowOf(graph: FactoryGraph, target: Target, drawn: Station | Link, context: Context): Now {
  return (field) => (context ? inForce(graph, context.scenario, context.whatIf, target, field)?.value : undefined) ?? (drawn as unknown as Fields)[field]
}

function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
  return a !== null && b !== null && typeof a === 'object' && typeof b === 'object' ? JSON.stringify(a) === JSON.stringify(b) : a === b
}

/** What a row sets on one shape or connector, or why it sets nothing there. */
function made(sets: Sets, now: Now, station: Station | null): Sets {
  if (typeof sets === 'string') return sets
  const fields = Object.keys(sets)
  // Work goes into the diagram inside: a row that sets a number the inside stands for would change nothing.
  if (station?.inner && fields.some((field) => NOT_ITS_OWN.has(field))) return DECIDED_INSIDE
  return fields.every((field) => sameValue(sets[field], now(field))) ? NOTHING : sets
}

/** What a row of 7.1 does to one target: undefined when it is not for it, else what it sets or why it sets nothing. */
function onTarget(rule: ShapeRule | CallRule, graph: FactoryGraph, target: Target, context: Context): Sets | undefined {
  if ('edge' in target) {
    const link = linkOf(graph, target)
    if (!link || rule.scope !== 'connector' || link.role !== 'call') return undefined
    const now = nowOf(graph, target, link, context)
    return made((rule as CallRule).sets(now, link), now, null)
  }
  const station = stationsOf(graph, target)[0]
  if (!station || rule.scope !== 'shape' || !(rule as ShapeRule).fits(shapeIs(graph, station), station)) return undefined
  const now = nowOf(graph, target, station, context)
  return made((rule as ShapeRule).sets(now, station), now, station)
}

/** What a row for the whole factory does: a change for each shape or call it is about and would change, and why when there is none. */
function onFactory(rule: FactoryRule, graph: FactoryGraph, context: Context): { changes: ScenarioChange[]; unfit?: string } {
  // No source sends in a scenario that only lists its work (the engine's R3): a faster source would change nothing.
  if (rule.listed !== undefined && context && context.scenario.load !== 'stream') return { changes: [], unfit: rule.listed }
  const about = rule.about(graph, context)
  if (about.length === 0) return { changes: [], unfit: rule.none }
  const changes: ScenarioChange[] = []
  const seen = new Set<string>()
  for (const one of about) {
    const isLink = 'edgeId' in one
    const target: Target = isLink ? edgeRefOf(one) : nodeRefOf(one)
    // A diagram that is inside several shapes has each of its shapes once.
    const key = JSON.stringify(target)
    if (seen.has(key)) continue
    seen.add(key)
    const now = nowOf(graph, target, one, context)
    const sets = made(rule.sets(now, one), now, isLink ? null : one)
    if (typeof sets !== 'string') changes.push({ target, set: sets as Partial<NodeFactory> | Partial<EdgeFactory> })
  }
  return changes.length > 0 ? { changes } : { changes, unfit: rule.nothing }
}

function isThere(graph: FactoryGraph, target: Target): boolean {
  return 'edge' in target ? linkOf(graph, target) !== null : stationsOf(graph, target).length > 0
}

/**
 * For what is selected: the rows for one shape or connector that are for every one of the targets, in the
 * table's order; one that would change none of them says why. For nothing selected: every row for the whole
 * factory, the five of 10.6 first, the ones that fit nothing in this diagram with the reason ("This diagram has
 * no reviewer."). A row is judged by the number in force, as `expand` makes it: with `context`, the what-if's,
 * else the scenario's own, else what is drawn; without it, what is drawn. "Twice the work" needs `context` to
 * know that a scenario only lists its work: it is then greyed in 10.6's words.
 */
export function offersFor(graph: FactoryGraph, targets: readonly Target[], context?: { scenario: Scenario; whatIf: WhatIf | null }): Offer[] {
  if (targets.length === 0) {
    return FACTORY_RULES.map((rule, index) => {
      const { unfit } = onFactory(rule, graph, context)
      return unfit === undefined ? { preset: FACTORY_PRESETS[index] } : { preset: FACTORY_PRESETS[index], unfit }
    })
  }
  const there = targets.filter((target) => isThere(graph, target))
  if (there.length === 0) return []
  const offers: Offer[] = []
  ;[...SHAPE_RULES, ...CALL_RULES].forEach((rule, index) => {
    const each = there.map((target) => onTarget(rule, graph, target, context))
    if (each.some((sets) => sets === undefined)) return
    const reason = each.every((sets) => typeof sets === 'string') ? (each[0] as string) : undefined
    offers.push(reason === undefined ? { preset: SHAPE_PRESETS[index] } : { preset: SHAPE_PRESETS[index], unfit: reason })
  })
  return offers
}

/* ------------------------------------------------------------------ by its name */

const sameName = (a: string, b: string): boolean => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase()

/** True for the row a name stands for: the name it has, or one it had before (src/factory/words/callWaits.ts). */
const isNamed = (row: Preset, name: string): boolean => sameName(row.name, nameNow(name))

/** The row for the whole factory an id or a name stands for: "factory.noReview", "No human review". */
function wholeRule(preset: string): FactoryRule | undefined {
  return FACTORY_RULES.find((rule) => rule.id === preset) ?? FACTORY_RULES.find((rule) => isNamed(rule, preset))
}

/** The rows for one shape or connector an id or a name stands for. Several rows share a name ("Skip it", "Closed"): each is for another kind of shape. */
function targetRules(preset: string): Array<ShapeRule | CallRule> {
  const all = [...SHAPE_RULES, ...CALL_RULES]
  const byId = all.find((rule) => rule.id === preset)
  return byId ? [byId] : all.filter((rule) => isNamed(rule, preset))
}

/** One change for each target that one of the rows is for and would change: the first of them that is. */
function onTargets(rules: ReadonlyArray<ShapeRule | CallRule>, graph: FactoryGraph, targets: readonly Target[], context: Context): ScenarioChange[] {
  const changes: ScenarioChange[] = []
  const seen = new Set<string>()
  for (const target of targets) {
    const key = JSON.stringify('edge' in target ? { edge: target.edge, diagram: target.diagram ?? null } : { node: target.node, diagram: target.diagram ?? null })
    if (seen.has(key)) continue
    seen.add(key)
    for (const rule of rules) {
      const sets = onTarget(rule, graph, target, context)
      if (sets === undefined || typeof sets === 'string') continue
      changes.push({ target: { ...target }, set: sets as Partial<NodeFactory> | Partial<EdgeFactory> })
      break
    }
  }
  return changes
}

/**
 * One row by its id or by its name, for what is selected (nothing: the whole factory), with the reason when it
 * fits nothing: `offerOf('A second reviewer', graph)` says "This diagram has no reviewer." where there is none.
 * A name that several rows have ("Skip it") is the one of them that is for the selection. A name that is no row
 * for the selection is looked for among the rows for the whole factory. Null for a row nobody knows.
 */
export function offerOf(preset: string, graph: FactoryGraph, targets: readonly Target[] = [], context?: { scenario: Scenario; whatIf: WhatIf | null }): Offer | null {
  const offers = offersFor(graph, targets, context)
  const found = offers.find((offer) => offer.preset.id === preset) ?? offers.find((offer) => isNamed(offer.preset, preset))
  if (found) return found
  return targets.length > 0 ? offerOf(preset, graph, [], context) : null
}

/**
 * The changes a ready-made what-if makes; the row is named by its id or by its name. A row for one shape or
 * connector: one change for each of the targets it is for and would change. A row for the whole factory: one
 * for every shape or call of the factory it is about and would change; the targets are not looked at. A name
 * that both tables have ("A slower model", "Half the machines") is the row for the selection when something is
 * selected, and the row for the whole factory when nothing is. "x 2" doubles the number in force: with
 * `context`, the what-if's, else the scenario's own, else what is drawn; without it, what is drawn. Empty when
 * it fits nothing, and for a row nobody knows.
 */
export function expand(preset: string | Preset, graph: FactoryGraph, targets: readonly Target[], context?: { scenario: Scenario; whatIf: WhatIf | null }): ScenarioChange[] {
  const key = typeof preset === 'string' ? preset : preset.id
  const byId = FACTORY_RULES.find((rule) => rule.id === key)
  if (byId) return onFactory(byId, graph, context).changes
  const rules = targetRules(key)
  if (rules.length > 0 && (targets.length > 0 || !wholeRule(key))) return onTargets(rules, graph, targets, context)
  const whole = wholeRule(key)
  return whole ? onFactory(whole, graph, context).changes : []
}

/** The shapes, else the connector, a word names: a shape by its id, else every shape with that written on it, else a connector by its id. */
function namedAt(graph: FactoryGraph, at: string): Target[] {
  const asked = at.trim()
  const out: Target[] = []
  const seen = new Set<string>()
  const add = (target: Target): void => {
    const key = JSON.stringify(target)
    if (seen.has(key)) return
    seen.add(key)
    out.push(target)
  }
  // A shape of a diagram that several shapes share is one shape of the document: one target, and the change holds for every copy (4.7).
  for (const station of graph.stations.values()) if (station.nodeId === asked) add(nodeRefOf(station))
  if (out.length === 0) for (const station of graph.stations.values()) if (station.role !== 'none' && sameName(station.label ?? '', asked)) add(nodeRefOf(station))
  if (out.length === 0) for (const link of graph.links.values()) if (link.edgeId === asked) add(edgeRefOf(link))
  return out
}

/** "Skip it" (10.6, rule 9) on a shape the card offers it for: one worked by a person or an agent, a pipeline, a test. Nothing where it is skipped already, by the numbers in force. */
function skipAt(graph: FactoryGraph, target: Target, context: Context): ScenarioChange[] {
  if ('edge' in target) return []
  const station = stationsOf(graph, target)[0]
  if (!station || !hereFor(graph, [target]).buttons.some((button) => button.id === 'skip')) return []
  const set = skipSet(station) as Fields
  const now = nowOf(graph, target, station, context)
  return Object.keys(set).every((field) => sameValue(set[field], now(field))) ? [] : [{ target: { ...target }, set: set as Partial<NodeFactory> }]
}

/**
 * The changes a ready-made what-if makes, by its name (10.6; 12.1: `{ preset: 'A second reviewer' }`, `{ preset:
 * 'Skip it', at: 'Reviewer' }`). Without `at`: a row for the whole factory, one of the five of 10.6 or of the
 * five behind them. With `at` (a shape's id, or what is written on it; a connector's id): a row for one shape
 * or connector there, "Skip it" first of all; a row for the whole factory named with `at` makes only its
 * changes there ("A second reviewer" at one of two reviewers). Empty when it fits nothing: no such row, nothing
 * of that name in the diagram, or nothing it would change.
 *
 * With `context` it works from the number in force (10.6, rule 7), as `expand` does and as the card's "+" makes
 * the same row: the what-if's, else the scenario's own change, else what is drawn. So a source the scenario
 * stops stays stopped under "Twice the work", a scenario that only lists its work gets nothing from it, and a
 * shape that is skipped already is not skipped again. Without it: from what is drawn.
 */
export function expandPreset(preset: string, graph: FactoryGraph, at?: string, context?: { scenario: Scenario; whatIf: WhatIf | null }): ScenarioChange[] {
  if (at === undefined || at.trim() === '') {
    const whole = wholeRule(preset)
    return whole ? onFactory(whole, graph, context).changes : []
  }
  const targets = namedAt(graph, at)
  if (targets.length === 0) return []
  const changes = onTargets(targetRules(preset), graph, targets, context)
  if (changes.length > 0) return changes
  if (sameName(preset, 'Skip it')) return targets.flatMap((target) => skipAt(graph, target, context))
  const whole = wholeRule(preset)
  if (!whole) return []
  const keys = new Set(targets.map((target) => JSON.stringify(target)))
  return onFactory(whole, graph, context).changes.filter((change) => keys.has(JSON.stringify(change.target)))
}

/* ------------------------------------------------------------- lengths and rates */

const HOUR = 3600
const DAY = 86_400

/**
 * "Runs for" (10.4; the view's own design, 7.4). `load: 'one'` on a row: it goes only with "Only what is listed here". "Until the work is
 * done" is such a row: a stream never is done, and the engine would read it as a working day.
 */
export const LENGTHS: ReadonlyArray<{ id: 'day' | 'fullDay' | 'week' | 'fullWeek' | 'month' | 'untilDone'; name: string; lasts: Seconds; load?: 'one' }> = Object.freeze([
  { id: 'day', name: 'A working day', lasts: 8 * HOUR },
  { id: 'fullDay', name: 'A day and a night', lasts: 24 * HOUR },
  { id: 'week', name: 'A working week', lasts: 5 * DAY },
  { id: 'fullWeek', name: 'A whole week', lasts: 7 * DAY },
  { id: 'month', name: 'A month', lasts: 30 * DAY },
  { id: 'untilDone', name: 'Until the work is done', lasts: 0, load: 'one' },
])

/**
 * 4.3, "Runs for": the scenario's clock with that length, and the new name when the scenario still has the
 * name of a length ("A working day" becomes "A working week"); a name a person typed stays. A length nobody
 * knows leaves the clock as it is, and so does one that does not go with how the scenario's work arrives
 * ("Until the work is done" for a stream).
 */
export function lengthPatch(scenario: Scenario, id: string): { clock: ScenarioClock; name?: string } {
  const length = LENGTHS.find((one) => one.id === id)
  if (!length || (length.load !== undefined && length.load !== scenario.load)) return { clock: { ...scenario.clock } }
  const clock: ScenarioClock = { ...scenario.clock, lasts: length.lasts }
  const named = LENGTHS.some((one) => one.name === scenario.name)
  return named && scenario.name !== length.name ? { clock, name: length.name } : { clock }
}

/**
 * 7.4, "Other…": a number and hours or days as the length of a run, kept inside what a run may last. Null when
 * it is no length: nothing, less than nothing, or not a number.
 */
export function otherLength(count: number, unit: 'hours' | 'days'): Seconds | null {
  if (!Number.isFinite(count) || !(count > 0)) return null
  return Math.min(FACTORY_LIMITS.seconds, Math.max(1, Math.round(count * (unit === 'days' ? DAY : HOUR))))
}

/** 7.4, "Add a burst": the three ready-made starts. `when`: at the start of the run, or at the playhead. Each is editable after. */
export const BURSTS: ReadonlyArray<{ id: 'monday' | 'storm' | 'batch'; name: string; count: number; when: 'start' | 'playhead' }> = Object.freeze([
  { id: 'monday', name: 'A Monday-morning burst: 50 at the start', count: 50, when: 'start' },
  { id: 'storm', name: 'A storm: 30 at the playhead', count: 30, when: 'playhead' },
  { id: 'batch', name: 'A batch: 40 at the start', count: 40, when: 'start' },
])

/**
 * The start a ready-made burst adds to a scenario: so many at once at the shape `at` (the selected one, or a
 * source), at the start of the run or at the playhead. Null for a burst nobody knows.
 */
export function burstFor(id: string, at: NodeRef, playhead: Seconds = 0): ScenarioStart | null {
  const burst = BURSTS.find((one) => one.id === id)
  if (!burst) return null
  const when = burst.when === 'playhead' && Number.isFinite(playhead) ? Math.min(FACTORY_LIMITS.seconds, Math.max(0, Math.round(playhead))) : 0
  return { at: at.diagram === undefined ? { node: at.node } : { node: at.node, diagram: at.diagram }, when, count: burst.count }
}

/** The menu of a source in Load (the view's own design, 3.5), without "Other…": a rate that is typed is read by Build's field for "Every" (8.4). */
export const RATES: ReadonlyArray<{ id: 'twice' | 'half' | 'four' | 'ten' | 'stops' | 'asDrawn'; name: string }> = Object.freeze([
  { id: 'twice', name: 'Twice as often' },
  { id: 'half', name: 'Half as often' },
  { id: 'four', name: '4 times' },
  { id: 'ten', name: '10 times' },
  { id: 'stops', name: 'Stops' },
  { id: 'asDrawn', name: 'As drawn' },
])

const RATE_FACTORS: Record<string, number> = { twice: 2, half: 0.5, four: 4, ten: 10 }

/**
 * The gap a row of that menu gives a source, from the gap that is drawn: twice as often is half the gap.
 * 0 for "Stops". Null for "As drawn", and for a row nobody knows: the scenario then says nothing about it.
 */
export function everyFor(id: string, drawn: Seconds): Seconds | null {
  if (id === 'stops') return 0
  if (!Object.hasOwn(RATE_FACTORS, id)) return null
  return drawn > 0 ? Math.min(FACTORY_LIMITS.seconds, drawn / RATE_FACTORS[id]) : 0
}
