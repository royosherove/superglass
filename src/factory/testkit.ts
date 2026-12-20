import { ENGINE_LIMITS } from './engine/simulate'
import { DEFAULT_EDGE_FACTORY, DEFAULT_FACTORY_DOC, DEFAULT_NODE_FACTORY, WORK_KINDS } from '../model/factory'
import type { ArchDocument, DiagramContent, FactoryRun, ID, RunItem, RunSpan, RunSummary, RunTotals, Scenario, StationId, StationTotals } from '../model/types'
import { ENGINE_VERSION } from './engine/types'
import type { Beat, Cursor, FactoryGraph, FactoryProblem, Link, LinkNow, RunFrame, RunReader, SimulateOptions, Simulation, Station, StationNow } from './engine/types'

/**
 * A stand-in for the engine, for the tests of the runtime: it speaks the engine's contract
 * (engine/types.ts) and works out a record small enough to check by hand, so the store, the clock and the
 * stage contract are tested on their own. One piece of work walks the first hand-off out of each shape, from
 * the first shape nothing leads to; each visit takes the shape's `takes` (a minute when it has none) and costs
 * the run's seed in dollars, so a test can see which seed a record was made with.
 */

export const fake = {
  /** How many events a run takes to work out: more than the store's first slice makes it a long one. */
  events: 100,
  /** Runs come back too big unless they are asked for in light detail. */
  tooBig: false,
  /** Every function of the engine throws, as the stubs do before the engine is built. */
  broken: false,
  /**
   * A run asked for with options this says yes to cannot be worked out. The engine throws when the run is
   * started or, with `refusesAt: 'end'`, when it is worked out to its end, as the engine itself does when it
   * adds up a run with a change it cannot read.
   */
  refuses: null as ((opts: SimulateOptions, scenario: Scenario) => boolean) | null,
  refusesAt: 'start' as 'start' | 'end',
  /** Work goes into the diagram inside a shape it visits. Off: no work reaches an inner diagram. */
  goesInside: true,
  /** The diagram a beat is in, by the beat's index, when it is not the main one: the station whose diagram it is. */
  beatScopes: new Map<number, StationId>(),
  /** A line to show at a shape, by station id: how many wait there and how long the first has. */
  lines: new Map<StationId, { waiting: number; oldest: number }>(),
  calls: { readFactory: 0, startSimulation: 0, simulate: 0, readRun: 0, summarize: 0, frameAt: 0, station: 0 },
  /** The options every run was asked for with, in order. */
  options: [] as SimulateOptions[],
  reset(): void {
    fake.events = 100
    fake.tooBig = false
    fake.broken = false
    fake.refuses = null
    fake.refusesAt = 'start'
    fake.goesInside = true
    fake.lines.clear()
    fake.beatScopes.clear()
    fake.options = []
    for (const key of Object.keys(fake.calls) as Array<keyof typeof fake.calls>) fake.calls[key] = 0
  },
}

function check(): void {
  if (fake.broken) throw new Error('The AI factory engine is not built yet.')
}

/** The main diagram of a document, whichever diagram is open, and the content of each inner one. */
function contents(doc: ArchDocument): { main: DiagramContent; inner: (id: ID) => DiagramContent | undefined } {
  const main = doc.trail?.[0] ?? doc
  return { main, inner: (id) => (doc.openDiagramId === id ? doc : doc.diagrams?.[id]) }
}

function addDiagram(content: DiagramContent, prefix: string, parent: StationId | null, diagram: ID | null, stations: Map<StationId, Station>, links: Map<string, Link>): void {
  for (const node of Object.values(content.nodes)) {
    const id = prefix + node.id
    const outgoing = Object.values(content.edges).filter((edge) => edge.source.nodeId === node.id)
    stations.set(id, {
      ...DEFAULT_NODE_FACTORY,
      ...node.factory,
      id,
      nodeId: node.id,
      diagram,
      parent,
      label: node.label,
      flows: outgoing.map((edge) => prefix + edge.id),
      calls: [],
      uses: [],
      zone: null,
    })
  }
  for (const edge of Object.values(content.edges)) {
    links.set(prefix + edge.id, {
      ...DEFAULT_EDGE_FACTORY,
      ...edge.factory,
      id: prefix + edge.id,
      edgeId: edge.id,
      diagram,
      from: prefix + edge.source.nodeId,
      to: prefix + edge.target.nodeId,
      label: edge.label ?? '',
    })
  }
}

/** What a run depends on: the run properties and the wiring, never where a shape stands or what it is called. */
function fingerprint(content: DiagramContent): unknown {
  return {
    nodes: Object.values(content.nodes).map((node) => [node.id, node.factory ?? null, node.explodesTo ?? null]),
    edges: Object.values(content.edges).map((edge) => [edge.id, edge.source.nodeId, edge.target.nodeId, edge.factory ?? null]),
  }
}

/** The graphs that were read for one inner diagram alone (I7): a run of such a graph is told in that diagram, as the engine has it. */
const alone = new WeakSet<FactoryGraph>()

function readFactory(doc: ArchDocument, opts?: { root?: ID | null }): FactoryGraph {
  check()
  fake.calls.readFactory++
  const { main, inner } = contents(doc)
  const stations = new Map<StationId, Station>()
  const links = new Map<string, Link>()
  const prints: unknown[] = []
  const root = opts?.root ? inner(opts.root) : undefined
  if (root) {
    addDiagram(root, '', null, null, stations, links)
    prints.push('alone', fingerprint(root))
  } else {
    addDiagram(main, '', null, null, stations, links)
    prints.push(fingerprint(main))
    for (const node of Object.values(main.nodes)) {
      const inside = node.explodesTo ? inner(node.explodesTo) : undefined
      if (!inside) continue
      addDiagram(inside, `${node.id}/`, node.id, node.explodesTo ?? null, stations, links)
      prints.push(fingerprint(inside))
      const entry = Object.keys(inside.nodes)[0]
      const doorway = stations.get(node.id)
      if (doorway && entry) doorway.inner = { entries: [`${node.id}/${entry}`] }
    }
  }
  const top = [...stations.values()].filter((station) => station.parent === null)
  const reached = new Set([...links.values()].map((link) => link.to))
  const problems: FactoryProblem[] = top
    .filter((station) => station.facts.broken)
    .map((station) => ({ level: 'error', code: 'unreached', at: { node: station.nodeId }, say: `No work can get to ${station.label}.` }))
  const graph: FactoryGraph = {
    stations,
    links,
    zones: new Map(),
    kinds: new Map(WORK_KINDS.map((kind) => [kind.id, kind])),
    entries: top.filter((station) => !reached.has(station.id)).map((station) => station.id),
    office: doc.factory?.office ?? DEFAULT_FACTORY_DOC.office,
    problems,
    basis: JSON.stringify(prints),
  }
  if (root) alone.add(graph)
  return graph
}

function checkScenario(_graph: FactoryGraph, scenario: Scenario): FactoryProblem[] {
  check()
  return scenario.steps
    .filter((step) => step.hops.length === 0 && step.say === '')
    .map((step) => ({ level: 'warning', code: 'stepWithoutConnector', at: { scenario: scenario.id, step: step.id }, say: 'A step with nothing in it.' }))
}

function totalsOf(run: FactoryRun, until = Number.POSITIVE_INFINITY): RunTotals {
  const cases = run.items.filter((item) => item.born <= until)
  const done = cases.filter((item) => item.ended !== null && item.ended <= until)
  const work = run.spans.filter((span) => span.kind === 'work' && span.start < until)
  const lead = done.length > 0 ? Math.max(...done.map((item) => (item.ended ?? 0) - item.born)) : null
  const cost = work.reduce((sum, span) => sum + (span.cost ?? 0), 0)
  return {
    started: cases.length,
    done: done.length,
    failed: 0,
    dropped: 0,
    open: cases.length - done.length,
    leadTime: lead === null ? null : { typical: lead, slow: lead },
    time: { working: work.reduce((sum, span) => sum + Math.min(span.end, until) - span.start, 0), withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 },
    escaped: 0,
    cost,
    tokens: work.reduce((sum, span) => sum + (span.tokens ?? 0), 0),
    costPerDone: done.length > 0 ? cost / done.length : null,
    peopleTime: 0,
    touches: 0,
    laps: 0,
    bottleneck: null,
  }
}

function stationTotals(run: FactoryRun, id: StationId, until = Number.POSITIVE_INFINITY): StationTotals {
  const work = run.spans.filter((span) => span.kind === 'work' && span.at === id && span.start < until)
  const finished = work.filter((span) => span.end <= until)
  return {
    arrived: work.length,
    finished: finished.length,
    outcomes: finished.length > 0 ? { done: finished.length } : {},
    waited: 0,
    longestWait: 0,
    longestLine: 0,
    worked: work.reduce((sum, span) => sum + Math.min(span.end, until) - span.start, 0),
    busy: null,
    cost: work.reduce((sum, span) => sum + (span.cost ?? 0), 0),
    tokens: work.reduce((sum, span) => sum + (span.tokens ?? 0), 0),
    waitedClosed: 0,
    held: 0,
    caught: 0,
  }
}

function startSimulation(graph: FactoryGraph, scenario: Scenario, opts: SimulateOptions = {}): Simulation {
  check()
  fake.calls.startSimulation++
  fake.options.push(opts)
  const refused = fake.refuses?.(opts, scenario) === true
  if (refused && fake.refusesAt === 'start') throw new Error('The engine cannot work this run out.')
  const seed = opts.seed ?? scenario.clock.seed
  // As the engine does (R16): the what-if a run is asked with is laid in here, after the scenario's own changes
  // and before what was dropped in by hand, each for the whole run; `asDrawn` leaves out all of them.
  const tried = opts.whatIf ? scenario.whatIfs?.find((one) => one.id === opts.whatIf) : undefined
  const changes = opts.asDrawn ? [] : [...scenario.changes, ...(tried?.changes ?? []), ...(opts.extra?.changes ?? [])]
  const takes = (station: Station): number => {
    const change = changes.find((candidate) => 'node' in candidate.target && candidate.target.node === station.nodeId)
    const set = (change?.set ?? {}) as { takes?: number }
    return set.takes ?? (station.takes || 60)
  }
  const items: RunItem[] = []
  const spans: RunSpan[] = []
  const starts = [{ at: graph.entries[0], when: 0 }, ...(opts.extra?.starts ?? []).map((start) => ({ at: start.at.node, when: start.when }))]
  for (const start of starts) {
    let station = start.at === undefined ? undefined : graph.stations.get(start.at)
    if (!station) continue
    const id = items.length + 1
    let time = start.when
    const visited = new Set<StationId>()
    while (station && !visited.has(station.id)) {
      visited.add(station.id)
      const link: Link | undefined = graph.links.get(station.flows[0] ?? '')
      const next: Station | undefined = link ? graph.stations.get(link.to) : undefined
      if (!link || !next) break
      spans.push({ id: spans.length + 1, item: id, case: id, kind: 'move', at: link.id, start: time, end: time })
      const lasts = takes(next)
      spans.push({ id: spans.length + 1, item: id, case: id, kind: 'work', at: next.id, start: time, end: time + lasts, outcome: 'done', lap: 1, by: next.by, cost: seed, tokens: 1000 })
      const entry: StationId | undefined = fake.goesInside ? next.inner?.entries[0] : undefined
      if (entry) spans.push({ id: spans.length + 1, item: id, case: id, kind: 'work', at: entry, start: time, end: time + lasts, outcome: 'done', lap: 1 })
      time += lasts
      station = next
    }
    items.push({ id, case: id, parent: null, call: false, kinds: [[start.when, 'task']], born: start.when, ended: time, fate: 'done', into: null, outcome: 'done', count: 1, cost: 0, tokens: 0 })
  }
  spans.sort((a, b) => a.start - b.start || a.id - b.id)
  const ended = Math.max(0, ...items.map((item) => item.ended ?? 0))
  const tooBig = fake.tooBig && opts.detail !== 'light'
  // As the engine says them: the part it was asked for, the what-if it was asked with, what everything is called.
  const names: FactoryRun['names'] = {}
  for (const [id, station] of graph.stations) names[id] = station.label
  for (const [id, link] of graph.links) names[id] = link.label
  const run: FactoryRun = {
    format: 'superglass-run',
    version: 1,
    id: `run-${fake.calls.startSimulation}`,
    source: 'simulated',
    scenario,
    seed,
    asDrawn: opts.asDrawn === true,
    basis: graph.basis,
    engine: ENGINE_VERSION,
    part: opts.part ?? 'load',
    ...(tried ? { whatIf: { id: tried.id, name: tried.name } } : {}),
    names,
    ended,
    stopped: tooBig ? 'tooBig' : 'finished',
    items,
    spans,
    marks: [],
    totals: totalsOf({ items, spans } as FactoryRun),
    stations: {},
    checks: [],
  }
  let worked = 0
  return {
    run,
    get computedTo() {
      return worked >= fake.events ? ended : (ended * worked) / fake.events
    },
    get done() {
      return worked >= fake.events
    },
    advance(_until: number, maxEvents = Number.POSITIVE_INFINITY) {
      worked = Math.min(fake.events, worked + maxEvents)
      if (refused && worked >= fake.events) throw new Error('The engine cannot work this run out.')
    },
  }
}

function simulate(graph: FactoryGraph, scenario: Scenario, opts?: SimulateOptions): FactoryRun {
  fake.calls.simulate++
  const simulation = startSimulation(graph, scenario, opts)
  simulation.advance(Number.POSITIVE_INFINITY)
  return simulation.run
}

function readRun(run: FactoryRun, graph: FactoryGraph): RunReader {
  check()
  fake.calls.readRun++
  const inScope = (id: string, scope: StationId): string | null => {
    const prefix = scope ? `${scope}/` : ''
    if (!id.startsWith(prefix)) return null
    const rest = id.slice(prefix.length)
    return rest.includes('/') ? null : rest
  }
  const beats = (opts?: { case?: number }): readonly Beat[] => {
    const caseId = opts?.case ?? run.items[0]?.case
    const moves = run.spans.filter((span) => span.kind === 'move' && span.case === caseId)
    return moves.map((span, index): Beat => {
      const link = graph.links.get(span.at)
      const from = link ? graph.stations.get(link.from) : undefined
      const to = link ? graph.stations.get(link.to) : undefined
      return {
        index,
        steps: [],
        title: `To ${to?.label ?? 'the next shape'}`,
        say: `${from?.label ?? 'A shape'} hands the work to ${to?.label ?? 'the next shape'}.`,
        start: span.start,
        end: moves[index + 1]?.start ?? run.ended,
        // A run of one inner diagram alone has every beat in that diagram, which is its main one.
        scope: alone.has(graph) ? '' : (fake.beatScopes.get(index) ?? ''),
        nodes: [from?.nodeId ?? '', to?.nodeId ?? ''],
        edges: [link?.edgeId ?? ''],
        moves: [span.id],
      }
    })
  }
  const timeOf = (cursor: Cursor): number => (cursor.at === 'time' ? cursor.time : cursor.beat.start)
  return {
    frameAt(cursor, opts) {
      fake.calls.frameAt++
      const scope = opts?.scope ?? ''
      const time = timeOf(cursor)
      const stations = new Map<ID, StationNow>()
      for (const station of graph.stations.values()) {
        const nodeId = inScope(station.id, scope)
        // Only the shapes that take part are in a picture.
        if (nodeId === null || station.role === 'none') continue
        const here = run.spans.filter((span) => span.kind === 'work' && span.at === station.id && span.start <= time)
        const working = here.filter((span) => span.end > time).length
        const finished = here.filter((span) => span.end <= time)
        const last = finished[finished.length - 1]
        const moments = here.flatMap((span) => (span.end <= time ? [span.start, span.end] : [span.start]))
        const line = fake.lines.get(station.id)
        stations.set(nodeId, {
          waiting: line?.waiting ?? 0,
          working,
          held: 0,
          inside: 0,
          load: station.workers > 0 ? Math.min(1, working / station.workers) : 0,
          state: working > 0 ? 'busy' : 'idle',
          oldest: line?.oldest ?? 0,
          finished: finished.length,
          last: last ? { outcome: 'done', time: last.end } : null,
          stirred: moments.length > 0 ? Math.max(...moments) : null,
        })
      }
      const links = new Map<ID, LinkNow>()
      const moving: RunFrame['moving'][number][] = []
      for (const link of graph.links.values()) {
        const edgeId = inScope(link.id, scope)
        if (edgeId === null) continue
        const passed = run.spans.filter((span) => span.kind === 'move' && span.at === link.id && span.start <= time)
        const gliding =
          cursor.at === 'beat'
            ? passed.filter((span) => cursor.beat.moves.includes(span.id) && cursor.progress < 1)
            : passed.filter((span) => time - span.start < cursor.glide)
        for (const span of gliding) {
          const t = cursor.at === 'beat' ? cursor.progress : (time - span.start) / cursor.glide
          moving.push({ item: span.item, case: span.case, kind: 'task', edgeId, t, back: false, call: false, count: 1, lap: 1, followed: span.case === opts?.follow })
        }
        links.set(edgeId, { carrying: gliding.length, passed: passed.length, holding: 0, stirred: passed.length > 0 ? passed[passed.length - 1].start : null })
      }
      const totals = totalsOf(run, time)
      return {
        time,
        moving,
        resting: [],
        stations,
        links,
        counts: { started: totals.started, done: totals.done, failed: 0, dropped: 0, inside: totals.open, cost: totals.cost, tokens: totals.tokens },
      }
    },
    beats,
    beatAt(time, opts) {
      const list = beats(opts)
      let at = -1
      for (const beat of list) if (beat.start <= time) at = beat.index
      return at
    },
    nextStop(time, direction, caseId) {
      const starts = beats(caseId === undefined ? undefined : { case: caseId }).map((beat) => beat.start)
      const stops = [...new Set([...starts, run.ended])].sort((a, b) => a - b)
      const found = direction > 0 ? stops.find((stop) => stop > time) : [...stops].reverse().find((stop) => stop < time)
      return found ?? null
    },
    caseOf(caseId) {
      return { items: run.items.filter((item) => item.case === caseId), spans: run.spans.filter((span) => span.case === caseId) }
    },
    itemsAt(where, time) {
      const ids = new Set(run.spans.filter((span) => span.at === where && span.start <= time && span.end >= time).map((span) => span.item))
      return run.items.filter((item) => ids.has(item.id))
    },
    series(_measure, _at, slices) {
      return Array.from({ length: slices }, () => 0)
    },
    totals(until) {
      return totalsOf(run, until)
    },
    station(id, until) {
      fake.calls.station++
      return stationTotals(run, id, until)
    },
    cases() {
      // Every piece of work of this record is a task that entered and was done: the first of them is the lead.
      return run.items.map((item, index) => {
        const own = run.spans.filter((span) => span.item === item.id)
        const first = own.find((span) => span.kind === 'move')
        const last = [...own].reverse().find((span) => span.kind === 'work')
        const source = (first ? graph.links.get(first.at)?.from : undefined) ?? last?.at ?? ''
        return {
          case: item.case,
          number: index + 1,
          name: `Task ${index + 1}`,
          lead: index === 0,
          kind: 'task',
          endedAs: 'task',
          source,
          born: item.born,
          ended: item.ended,
          fate: 'done' as const,
          at: last?.at ?? source,
          outcome: item.outcome,
          time: { working: 0, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 },
          cost: own.reduce((sum, span) => sum + (span.cost ?? 0), 0),
          tokens: own.reduce((sum, span) => sum + (span.tokens ?? 0), 0),
          touches: 0,
          laps: 0,
          flawed: false,
        }
      })
    },
  }
}

function summarize(run: FactoryRun, name: string, keptAt: string): RunSummary {
  check()
  fake.calls.summarize++
  return {
    id: `kept-${run.id}`,
    name,
    scenarioId: run.scenario.id,
    scenarioName: run.scenario.name,
    keptAt,
    seed: run.seed,
    asDrawn: run.asDrawn,
    basis: run.basis,
    totals: run.totals,
    stations: {},
    checks: [],
    version: 2,
    part: run.part,
    ...(run.whatIf ? { whatIf: { ...run.whatIf } } : {}),
  }
}

/** What `vi.mock('./engine', …)` hands the runtime in place of the engine. */
export const fakeEngine = {
  readFactory,
  checkScenario,
  startSimulation,
  simulate,
  readRun,
  summarize,
  PROBLEM_TITLES: { unreached: 'No work can get here' },
  // The words of a run that stopped at a limit name the limits: the real ones, read where they stand.
  ENGINE_LIMITS,
}
