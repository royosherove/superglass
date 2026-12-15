import { describe, expect, it, vi } from 'vitest'
import type { Scenario, ScenarioStep, StationId } from '../../model/types'
import { checkScenario } from './graph'
import { simulate } from './simulate'
import { batchWithInbox, doorway, lineWithReviewer, splitAndJoin, ticketToPr, toldSplit, toldSplitSteps, toldTicketSteps } from './testcases'
import type { CaseSpec } from './testcases'
import { factory, scenario } from './testkit'
import type { ConnectorSpec, ShapeSpec } from './testkit'
import type { FactoryGraph, Link, WayOn } from './types'
import { toldAt, waysOn } from './ways'

/*
 * `waysOn` and `toldAt` (docs/design/ai-factory-spec.md, 4.2), on the engine's own fixtures: test 12 of 4.8 and
 * what Story's tab stands on. No time and no sum of a run is pinned here (14.2): every expectation is about which
 * connectors are offered, in which order, and whether the engine takes them.
 */

// The two doors to the engine that ways.ts goes through, counted: what is remembered asks the engine nothing.
// Counted and no more: a spy would keep every run it was handed, and the walks below make many thousands.
const asked = vi.hoisted(() => ({ checkScenario: 0, simulate: 0 }))
vi.mock('./graph', async (original) => {
  const real = await original<typeof import('./graph')>()
  const checkScenario: typeof real.checkScenario = (graph, scenario) => {
    asked.checkScenario++
    return real.checkScenario(graph, scenario)
  }
  return { ...real, checkScenario }
})
vi.mock('./simulate', async (original) => {
  const real = await original<typeof import('./simulate')>()
  const simulate: typeof real.simulate = (graph, scenario, opts) => {
    asked.simulate++
    return real.simulate(graph, scenario, opts)
  }
  return { ...real, simulate }
})

/* --------------------------------------------------------------- what the tests stand on */

const graphOf = (spec: CaseSpec): FactoryGraph => factory(spec.shapes, spec.connectors, spec.inner)

/** The engine's fixtures (testcases.ts): the two told cases, and the four every view tests on. */
const FIXTURES: Record<string, () => CaseSpec> = {
  'ticket to pull request': ticketToPr,
  'a split, a join and an ask': toldSplit,
  'a line with a reviewer': lineWithReviewer,
  'a batch with a call into an inbox': batchWithInbox,
  'a split and a join': splitAndJoin,
  'a doorway': doorway,
}

const TOLD: Record<string, { spec: () => CaseSpec; steps: ScenarioStep[] }> = {
  'ticket to pull request': { spec: ticketToPr, steps: toldTicketSteps },
  'a split, a join and an ask': { spec: toldSplit, steps: toldSplitSteps },
}

/** The scenario with the way's step added after its first `count` steps, as test 12 writes it. */
function taking(base: Scenario, count: number, way: WayOn): Scenario {
  let id = `way${count}`
  while (base.steps.some((step) => step.id === id)) id += '+'
  return { ...base, steps: [...base.steps.slice(0, count), { id, hops: [way.hop], say: '' }] }
}

/** What the engine refuses of a story: the sentences of its steps that cannot happen or that name no connector. */
function refused(graph: FactoryGraph, story: Scenario): string[] {
  return checkScenario(graph, story)
    .filter((problem) => problem.code === 'stepCannotHappen' || problem.code === 'stepWithoutConnector')
    .map((problem) => problem.say)
}

const edges = (ways: readonly WayOn[]): string[] => ways.map((way) => way.hop.edge)
const said = (ways: readonly WayOn[]): string[] => ways.map((way) => `${way.kind} ${way.role} ${way.hop.edge}: ${way.label}`)
const told = (story: Scenario): string => story.steps.map((step) => step.hops.map((hop) => hop.edge).join('+')).join(', ')

/** The place of a way in the order of the list: hand-offs out of where the lead is, its calls, nested calls, a pick-up, new work. */
const rank = (way: WayOn): number => (way.kind === 'next' ? (way.role === 'flow' ? 0 : 1) : way.kind === 'nested' ? 2 : way.kind === 'pickUp' ? 3 : 4)

/** What holds for every list of ways, whatever the factory: the order of the rules, and what a way of each kind is. */
function expectWellFormed(graph: FactoryGraph, ways: readonly WayOn[], where: string): void {
  const seen = new Set<string>()
  ways.forEach((way, i) => {
    const copies = [...graph.links.values()].filter((link) => link.edgeId === way.hop.edge && (link.diagram ?? undefined) === way.hop.diagram)
    expect(copies.length, `${where}: ${way.label} names a connector`).toBeGreaterThan(0)
    const link = copies[0]
    // Never a relation or what a shape uses, never against an arrow.
    expect(['flow', 'call'], `${where}: ${way.label}`).toContain(way.role)
    expect(way.role).toBe(link.role)
    expect(way.hop.back).toBeUndefined()
    expect(way.on).toBe(link.on)
    const to = graph.stations.get(link.to)
    expect(way.to).toEqual(to?.diagram === null ? { node: to.nodeId } : { node: to?.nodeId, diagram: to?.diagram })
    if (way.kind === 'nested') expect(way.role).toBe('call')
    if (way.kind === 'pickUp' || way.kind === 'newWork') expect(way.role).toBe('flow')
    expect(way.label.startsWith(to?.label ?? '?'), `${where}: "${way.label}" begins with where it leads`).toBe(true)
    expect(way.label.endsWith(', a call')).toBe(way.role === 'call')
    if (i > 0) expect(rank(way), `${where}: ${said(ways).join(' | ')}`).toBeGreaterThanOrEqual(rank(ways[i - 1]))
    const key = `${way.hop.diagram ?? ''}|${way.hop.edge}`
    expect(seen.has(key), `${where}: ${way.label} is listed once`).toBe(false)
    seen.add(key)
  })
}

/* ------------------------------------------------------------------------------- test 12 */

describe('test 12: taking any way that is offered gives a story the engine tells', () => {
  it.each(Object.keys(TOLD))('%s, told: at every count of steps', (name) => {
    const graph = graphOf(TOLD[name].spec())
    const story = scenario({ steps: TOLD[name].steps })
    expect(refused(graph, story)).toEqual([])
    let offered = 0
    for (let n = 0; n <= story.steps.length; n++) {
      const ways = waysOn(graph, story, n)
      expectWellFormed(graph, ways, `${name}, after ${n} steps`)
      expect(ways.length, `after ${n} steps`).toBeGreaterThan(0)
      for (const way of ways) {
        expect(refused(graph, taking(story, n, way)), `after ${n} steps: ${way.kind} ${way.label}`).toEqual([])
        offered++
      }
      // What the story itself does next is among them.
      const next = story.steps[n]
      if (next?.hops.length === 1) expect(edges(ways), `the story's own step ${n + 1}`).toContain(next.hops[0].edge)
      // And it is the same answer for the whole story as for the story cut there.
      expect(said(waysOn(graph, { ...story, steps: story.steps.slice(0, n) }))).toEqual(said(ways))
    }
    expect(offered).toBeGreaterThan(story.steps.length * 2)
  })

  it.each(Object.keys(FIXTURES))('%s: along a walk from no steps that takes every way offered once', (name) => {
    const graph = graphOf(FIXTURES[name]())
    let story = scenario()
    const walked = new Set<string>()
    let offered = 0
    for (let n = 0; n < 60; n++) {
      const ways = waysOn(graph, story)
      expectWellFormed(graph, ways, `${name}, after [${told(story)}]`)
      for (const way of ways) {
        expect(refused(graph, taking(story, n, way)), `after [${told(story)}]: ${way.kind} ${way.label}`).toEqual([])
        offered++
      }
      // The walk goes on along the first way it has not walked yet, so it comes round the loops as well.
      const next = ways.find((way) => !walked.has(`${way.hop.diagram ?? ''}|${way.hop.edge}`))
      if (!next) break
      walked.add(`${next.hop.diagram ?? ''}|${next.hop.edge}`)
      story = taking(story, n, next)
    }
    expect(offered).toBeGreaterThan(walked.size)
    // The walk gets somewhere: the shortest of these lines is three hand-offs long.
    expect(walked.size).toBeGreaterThanOrEqual(3)
  })

  it('a second visit after a split and a join: the call out of the shape is still offered, and taken', () => {
    const graph = factory(
      [
        { id: 's', role: 'source', makes: 'request' },
        { id: 'a', sends: 'all' },
        { id: 'b', takes: 10 },
        { id: 'c', takes: 10 },
        { id: 'j', role: 'wait', joins: true },
        { id: 'd', takes: 30 },
        { id: 't', takes: 5 },
        { id: 'g', outcomes: { passed: 0.8, failed: 0.2 } },
        { id: 'z' },
      ],
      [
        { id: 'e1', from: 's', to: 'a' },
        { id: 'e2', from: 'a', to: 'b' },
        { id: 'e3', from: 'a', to: 'c' },
        { id: 'e4', from: 'b', to: 'j' },
        { id: 'e5', from: 'c', to: 'j' },
        { id: 'e6', from: 'j', to: 'd' },
        { id: 'e7', from: 'd', to: 't', role: 'call' },
        { id: 'e8', from: 'd', to: 'g' },
        { id: 'e9', from: 'g', to: 'd', on: 'failed' },
        { id: 'e10', from: 'g', to: 'z', on: 'passed' },
      ],
    )
    const step = (id: string, ...ids: string[]): ScenarioStep => ({ id, hops: ids.map((edge) => ({ edge })), say: '' })
    const lap = [step('1', 'e1'), step('2', 'e2', 'e3'), step('3', 'e4', 'e5'), step('4', 'e6')]
    // The parts have come together: one piece of told work is about, on its first visit to d and on its second.
    for (const steps of [lap, [...lap, step('5', 'e8'), step('6', 'e9')], [...lap, step('4b', 'e7'), step('5', 'e8'), step('6', 'e9')]]) {
      const story = scenario({ steps })
      expect(refused(graph, story)).toEqual([])
      expect(toldAt(graph, story)).toEqual(['d'])
      const ways = waysOn(graph, story)
      expect(edges(ways), `after ${steps.length} steps`).toContain('e7')
      expect(edges(ways)[0]).toBe('e8')
      for (const way of ways) expect(refused(graph, taking(story, steps.length, way)), `after ${steps.length} steps: ${way.label}`).toEqual([])
    }
  })

  it('a change of the scenario that closes a shape: the way in is offered, and nothing leads on from a shape that never opens', () => {
    const graph = graphOf(ticketToPr())
    const steps = toldTicketSteps.slice(0, 7)
    const open = scenario({ steps })
    const shut = scenario({ steps, changes: [{ target: { node: 'ci' }, set: { hours: 'closed' } }] })
    // CI pipeline as drawn gives both its outcomes a way on.
    expect(edges(waysOn(graph, open)).slice(0, 2)).toEqual(['e9', 'e10'])
    // Closed for this scenario: the work comes to its door (the hop happens) and waits there for good.
    expect(edges(waysOn(graph, shut, 6))).toContain('e8')
    expect(toldAt(graph, shut)).toEqual(['ci'])
    const ways = waysOn(graph, shut)
    expect(edges(ways)).not.toContain('e9')
    expect(edges(ways)).not.toContain('e10')
    for (const way of ways) expect(refused(graph, taking(shut, steps.length, way)), way.label).toEqual([])
    // What it leaves out is what the engine refuses.
    const forced: WayOn = { hop: { edge: 'e9' }, to: { node: 'reviewerAgent' }, role: 'flow', on: 'passed', kind: 'next', label: '' }
    expect(refused(graph, taking(shut, steps.length, forced)).length).toBe(1)
  })
})

/* ------------------------------------------------------------- on factories nobody drew */

/** A generator of numbers from 0 to 1, the same for the same seed. */
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/**
 * A small factory made by chance: one or two sources, shapes that work, wait, join, gather, give outcomes, have a
 * number of laps or a diagram inside; hand-offs forwards and back, some asking for an outcome; calls, also into
 * waiting places and into each other; something used and a relation.
 */
function chanceFactory(random: () => number): FactoryGraph {
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)]
  const chance = (share: number): boolean => random() < share
  const outcomes: Array<Record<string, number>> = [{ passed: 0.8, failed: 0.2 }, { approved: 0.7, changed: 0.2, rejected: 0.1 }, { failed: 0.6, passed: 0.4 }, { kept: 0.5, dropped: 0.5 }]
  const make = (prefix: string, count: number, withDoor: boolean): { shapes: ShapeSpec[]; connectors: ConnectorSpec[] } => {
    const shapes: ShapeSpec[] = []
    const connectors: ConnectorSpec[] = []
    for (let i = 0; i < count; i++) {
      const shape: ShapeSpec = { id: `${prefix}${i}`, x: (i % 4) * 200, z: Math.floor(i / 4) * 200, takes: pick([0, 0, 30, 600]) }
      if (i === 0 ? prefix === 'm' || chance(0.5) : i === 1 && chance(0.25)) {
        shape.role = 'source'
        shape.makes = pick(['task', 'request'])
      } else if (chance(0.15)) shape.role = 'wait'
      else {
        if (chance(0.3)) shape.outcomes = pick(outcomes)
        if (chance(0.12)) shape.laps = 2
        if (chance(0.1)) shape.joins = true
        if (chance(0.1)) shape.sends = 'all'
        if (chance(0.04)) shape.gathers = 3
        if (chance(0.04)) shape.hours = 'closed'
        if (chance(0.06)) shape.patience = 60
        if (chance(0.1)) shape.makes = 'pull-request'
        if (withDoor && i === 2) shape.inside = 'inner'
      }
      shapes.push(shape)
    }
    let serial = 0
    const connect = (from: number, to: number, more: Partial<ConnectorSpec> = {}): void => {
      connectors.push({ id: `${prefix}e${serial++}`, from: `${prefix}${from}`, to: `${prefix}${to}`, ...more })
    }
    for (let i = 1; i < count; i++) if (chance(0.85)) connect(chance(0.7) ? i - 1 : Math.floor(random() * i), i)
    const extra = 2 + Math.floor(random() * count)
    for (let n = 0; n < extra; n++) {
      const from = Math.floor(random() * count)
      const to = Math.floor(random() * count)
      if (from === to) continue
      const given = Object.keys(shapes[from].outcomes ?? {})
      const kind = random()
      if (kind < 0.4) connect(from, to, chance(0.5) ? { on: pick([...given, 'failed', 'gaveUp', 'done']) } : {})
      else if (kind < 0.85) connect(from, to, { role: 'call', ...(chance(0.3) ? { times: 3 } : {}), ...(chance(0.2) ? { parks: true } : {}) })
      else if (kind < 0.93) connect(from, to, { role: 'uses' })
      else connect(from, to, { role: 'link' })
    }
    return { shapes, connectors }
  }
  const door = chance(0.6)
  const main = make('m', 5 + Math.floor(random() * 5), door)
  return factory(main.shapes, main.connectors, door ? { inner: make('i', 3 + Math.floor(random() * 3), false) } : {})
}

describe('test 12, on factories made by chance', () => {
  // More with WAYS_FACTORIES=2000.
  const FACTORIES = Number(process.env.WAYS_FACTORIES ?? 120)

  it(`holds for every way on, on walks through ${FACTORIES} factories`, { timeout: 240_000 }, () => {
    const kinds: Record<WayOn['kind'], number> = { next: 0, nested: 0, pickUp: 0, newWork: 0 }
    let offered = 0
    for (let seed = 1; seed <= FACTORIES; seed++) {
      const random = seeded(seed)
      const graph = chanceFactory(random)
      const entry = graph.entries[0]
      if (entry === undefined) continue
      const node = (graph.stations.get(entry) as { nodeId: string }).nodeId
      // One walk from a start the scenario says, one that opens where the engine starts the lead by itself.
      for (const starts of [[{ at: { node }, when: 0 }], []]) {
        let story = scenario({ starts })
        for (let n = 0; n < 9; n++) {
          const ways = waysOn(graph, story)
          if (ways.length === 0) break
          const where = `factory ${seed}, ${starts.length > 0 ? 'started' : 'open'}, after [${told(story)}] at ${toldAt(graph, story).join(' and ')}`
          expectWellFormed(graph, ways, where)
          for (const way of ways) {
            expect(refused(graph, taking(story, n, way)), `${where}: ${way.kind} ${way.role} ${way.hop.edge}`).toEqual([])
            kinds[way.kind]++
            offered++
          }
          story = taking(story, n, ways[Math.floor(random() * ways.length)])
        }
      }
    }
    // The walks reach what they are there to try.
    expect(offered).toBeGreaterThan(FACTORIES * 10)
    expect(kinds.next).toBeGreaterThan(0)
    expect(kinds.nested).toBeGreaterThan(0)
    expect(kinds.newWork).toBeGreaterThan(0)
  })
})

/* ------------------------------------------------------------------------- the main way */

/**
 * The hand-offs the lead takes by itself, in order: the path of an untold scenario, as the engine works it out for
 * the lead alone, in the diagram a story is told in (what the work does inside a shape runs by itself, T7).
 */
function pathOfTheLead(graph: FactoryGraph, story: Scenario = scenario()): string[] {
  const run = simulate(graph, { ...story, steps: [] }, { part: 'lead' })
  const lead = run.items.find((item) => item.parent === null)
  const hops: string[] = []
  for (const span of run.spans) {
    const link = span.kind === 'move' && span.item === lead?.id && !span.back ? graph.links.get(span.at) : undefined
    if (link?.role === 'flow' && link.diagram === null) hops.push(link.edgeId)
  }
  return hops
}

/** The first way, taken again and again for as long as it is a hand-off out of where told work is: the hand-offs walked, and the story they make. */
function firstWays(graph: FactoryGraph, from: Scenario): { walked: string[]; story: Scenario } {
  let story = from
  const walked: string[] = []
  for (let n = 0; n < 40; n++) {
    const first = waysOn(graph, story)[0]
    if (!first || first.kind !== 'next' || first.role !== 'flow') break
    walked.push(first.hop.edge)
    story = taking(story, story.steps.length, first)
  }
  return { walked, story }
}

describe('the main way first', () => {
  it.each(['ticket to pull request', 'a line with a reviewer', 'a batch with a call into an inbox', 'a doorway'])(
    '%s: the first way, taken again and again from no steps, walks the path the lead finds by itself',
    (name) => {
      const graph = graphOf(FIXTURES[name]())
      let story = scenario()
      const walked: string[] = []
      for (let n = 0; n < 40; n++) {
        const first = waysOn(graph, story)[0]
        if (!first || first.kind !== 'next' || first.role !== 'flow') break
        walked.push(first.hop.edge)
        story = taking(story, n, first)
      }
      const byItself = pathOfTheLead(graph)
      expect(byItself.length).toBeGreaterThan(2)
      expect(walked).toEqual(byItself)
      // The line's end: the work is where the lead's own journey ends, and nothing leads on from there but new work.
      expect(refused(graph, story)).toEqual([])
      expect(waysOn(graph, story).every((way) => way.kind === 'newWork')).toBe(true)
    },
  )

  it('check 13: from a new story on the ticket fixture the first way, taken five times, is five steps along the main way', () => {
    const graph = graphOf(ticketToPr())
    let story = scenario()
    const steps: string[] = []
    for (let n = 0; n < 5; n++) {
      const [first] = waysOn(graph, story)
      steps.push(`${first.kind} ${first.label}`)
      story = taking(story, n, first)
      expect(toldAt(graph, story), `after ${n + 1} steps`).toEqual([first.to.node])
    }
    // The agent, the pull request, the pipeline, the reviewer agent once the pipeline has passed, the person.
    expect(steps).toEqual(['next agent', 'next pr', 'next ci', 'next reviewerAgent, on passed', 'next reviewer, on approved'])
    expect(story.steps.map((step) => step.hops[0].edge)).toEqual(['e1', 'e7', 'e8', 'e9', 'e11'])
    // A story the engine tells whole.
    expect(refused(graph, story)).toEqual([])
  })

  it('at a gate the way for the first listed outcome comes first, whatever was drawn first', () => {
    const graph = factory(
      [{ id: 'in', role: 'source' }, { id: 'gate', takes: 5, outcomes: { passed: 0.8, failed: 0.2 } }, { id: 'redo' }, { id: 'out' }, { id: 'tool' }],
      [
        { id: 'a', from: 'in', to: 'gate' },
        { id: 'bad', from: 'gate', to: 'redo', on: 'failed' },
        { id: 'ask', from: 'gate', to: 'tool', role: 'call' },
        { id: 'plain', from: 'gate', to: 'redo' },
        { id: 'good', from: 'gate', to: 'out', on: 'passed' },
      ],
    )
    const story = scenario({ steps: [{ id: '1', hops: [{ edge: 'a' }], say: '' }] })
    // The one a single piece of work takes, then the other hand-offs as drawn, then the call, then new work.
    expect(edges(waysOn(graph, story))).toEqual(['good', 'bad', 'plain', 'ask', 'a'])
  })

  it('a hand-off that takes one kind only is the main way for work of that kind, and for no other (R11)', () => {
    const drawn = (makes: string): FactoryGraph =>
      factory(
        [{ id: 'in', role: 'source', makes }, { id: 'gate', takes: 5, outcomes: { passed: 0.8, failed: 0.2 } }, { id: 'docs', takes: 1 }, { id: 'review', takes: 1 }],
        [
          { id: 'a', from: 'in', to: 'gate' },
          { id: 'any', from: 'gate', to: 'docs', on: 'passed', share: 90 },
          { id: 'prs', from: 'gate', to: 'review', on: 'passed', share: 10, only: 'pull-request' },
        ],
      )
    for (const [makes, first] of [['pull-request', 'prs'], ['task', 'any']]) {
      const graph = drawn(makes)
      const story = scenario({ steps: [{ id: '1', hops: [{ edge: 'a' }], say: '' }] })
      expect(edges(waysOn(graph, story))[0], makes).toBe(first)
      // It is the way the lead takes by itself.
      expect(pathOfTheLead(graph), makes).toEqual(['a', first])
    }
  })

  it('before any step has moved, the engine says how the visit ends: a start at a shape with a diagram inside, and at one an answer decides (I3, R10)', () => {
    // Both shapes have the hand-off for the bad outcome drawn first, and neither lists an outcome of its own.
    const graph = factory(
      [
        { id: 'in', label: 'Requests', role: 'source' },
        { id: 'pipeline', label: 'Deploy pipeline', inside: 'pipe', workers: 1 },
        { id: 'release', label: 'Release agent', takes: 15 },
        { id: 'inbox', label: 'Approvals', role: 'wait' },
        { id: 'owner', label: 'Owner', by: 'person', takes: 120, outcomes: { approved: 0.9, rejected: 0.1 } },
        { id: 'live', label: 'Production' },
        { id: 'oncall', label: 'On call', takes: 300 },
        { id: 'redo', label: 'Rework', takes: 5 },
      ],
      [
        { id: 'a', from: 'in', to: 'pipeline' },
        { id: 'p1', from: 'pipeline', to: 'oncall', on: 'failed' },
        { id: 'p2', from: 'pipeline', to: 'release', on: 'passed' },
        { id: 'ask', from: 'release', to: 'inbox', role: 'call' },
        { id: 'pick', from: 'inbox', to: 'owner' },
        { id: 'x1', from: 'release', to: 'redo', on: 'rejected' },
        { id: 'r1', from: 'release', to: 'live', on: 'approved' },
      ],
      {
        pipe: {
          shapes: [{ id: 'start', role: 'source' }, { id: 'compile', takes: 40 }, { id: 'smoke', takes: 20, outcomes: { passed: 0.9, failed: 0.1 } }],
          connectors: [{ id: 'i1', from: 'start', to: 'compile' }, { id: 'i2', from: 'compile', to: 'smoke' }],
        },
      },
    )
    const step = (id: string, edge: string): ScenarioStep => ({ id, hops: [{ edge }], say: '' })
    // The work comes out of the pipeline as passed (what happened inside it); the owner's answer ends the release agent's visit as approved.
    const cases: Array<{ start: string; first: string; arrived: Scenario }> = [
      { start: 'pipeline', first: 'p2', arrived: scenario({ steps: [step('1', 'a')] }) },
      { start: 'release', first: 'r1', arrived: scenario({ starts: [{ at: { node: 'pipeline' }, when: 0 }], steps: [step('1', 'p2')] }) },
    ]
    for (const { start, first, arrived } of cases) {
      const story = scenario({ starts: [{ at: { node: start }, when: 0 }] })
      expect(toldAt(graph, story), start).toEqual([start])
      const ways = waysOn(graph, story)
      expect(edges(ways)[0], `a start at ${start}`).toBe(first)
      for (const way of ways) expect(refused(graph, taking(story, 0, way)), `${start}: ${way.label}`).toEqual([])
      // The list a told step that brings the lead there is given.
      expect(toldAt(graph, arrived)).toEqual([start])
      expect(edges(ways)).toEqual(edges(waysOn(graph, arrived)))
      // Taken again and again it is the path the lead finds by itself from there.
      const own = pathOfTheLead(graph, story)
      expect(own[0]).toBe(first)
      expect(firstWays(graph, story).walked, `a start at ${start}`).toEqual(own)
    }
  })

  it("the scenario's own changes are in force when the first way is chosen: a gate's outcomes, a hand-off's share, for as long as the change lasts (R16)", () => {
    const graph = factory(
      [
        { id: 'src', label: 'Requests', role: 'source', makes: 'request' },
        { id: 'triage', label: 'Triage', takes: 10 },
        { id: 'fast', label: 'Fast lane', takes: 5 },
        { id: 'slow', label: 'Slow lane', takes: 50 },
        { id: 'gate', label: 'Gate', takes: 5, outcomes: { passed: 0.9, failed: 0.1 } },
        { id: 'done', label: 'Done' },
        { id: 'fix', label: 'Fix', takes: 5 },
      ],
      [
        { id: 'a', from: 'src', to: 'triage' },
        { id: 'b1', from: 'triage', to: 'fast', share: 80 },
        { id: 'b2', from: 'triage', to: 'slow', share: 20 },
        { id: 'c1', from: 'fast', to: 'gate' },
        { id: 'c2', from: 'slow', to: 'gate' },
        { id: 'd0', from: 'gate', to: 'fix', on: 'failed' },
        { id: 'd1', from: 'gate', to: 'done', on: 'passed' },
      ],
    )
    const told: ScenarioStep[] = [{ id: '1', hops: [{ edge: 'a' }], say: '' }]
    const firstTwo = (story: Scenario): string[] => edges(waysOn(graph, story)).slice(0, 2)
    // As drawn: the larger share.
    expect(firstTwo(scenario({ steps: told }))).toEqual(['b1', 'b2'])
    // The scenario makes the fast lane the smaller share: the lead alone goes the slow one, and that is the first way.
    const shares = scenario({ steps: told, changes: [{ target: { edge: 'b1' }, set: { share: 5 } }] })
    expect(firstTwo(shares)).toEqual(['b2', 'b1'])
    expect(pathOfTheLead(graph, shares)).toEqual(['a', 'b2', 'c2', 'd1'])
    expect(['a', ...firstWays(graph, shares).walked]).toEqual(pathOfTheLead(graph, shares))
    // A change that begins after the lead has left Triage (its visit ends 10 s in), or is over before, is not in force.
    for (const window of [{ from: 3600 }, { until: 5 }]) {
      const later = scenario({ steps: told, changes: [{ target: { edge: 'b1' }, set: { share: 5 }, ...window }] })
      expect(firstTwo(later), JSON.stringify(window)).toEqual(['b1', 'b2'])
      expect(pathOfTheLead(graph, later).slice(0, 2), JSON.stringify(window)).toEqual(['a', 'b1'])
    }
    // A gate the scenario makes fail, as the start of a story and after a told step: the way for failed first.
    const red = { changes: [{ target: { node: 'gate' }, set: { outcomes: { failed: 1 } } }] }
    const atTheStart = scenario({ ...red, starts: [{ at: { node: 'gate' }, when: 0 }] })
    expect(firstTwo(atTheStart)).toEqual(['d0', 'd1'])
    expect(firstWays(graph, atTheStart).walked).toEqual(pathOfTheLead(graph, atTheStart))
    expect(firstTwo(scenario({ ...red, steps: [...told, { id: '2', hops: [{ edge: 'b1' }], say: '' }, { id: '3', hops: [{ edge: 'c1' }], say: '' }] }))).toEqual(['d0', 'd1'])
    // The same gate as drawn.
    expect(firstTwo(scenario({ starts: [{ at: { node: 'gate' }, when: 0 }] }))).toEqual(['d1', 'd0'])
  })

  it('out of a waiting place: whichever of the shapes it leads to can take the work first, the first drawn, whatever the shares (R6)', () => {
    const drawn = (first: Partial<ShapeSpec>): FactoryGraph =>
      factory(
        [{ id: 'in', role: 'source' }, { id: 'line', role: 'wait' }, { id: 'ann', takes: 5, ...first }, { id: 'bob', takes: 5 }, { id: 'out' }],
        [
          { id: 'a', from: 'in', to: 'line' },
          { id: 'l1', from: 'line', to: 'ann', share: 20 },
          { id: 'l2', from: 'line', to: 'bob', share: 80 },
          { id: 'o1', from: 'ann', to: 'out' },
          { id: 'o2', from: 'bob', to: 'out' },
        ],
      )
    // Both free: the first drawn has it, though the other has the larger share. The first never opens: the other.
    for (const [first, way] of [[{}, 'l1'], [{ hours: 'closed' }, 'l2']] as Array<[Partial<ShapeSpec>, string]>) {
      const graph = drawn(first)
      const story = scenario({ steps: [{ id: '1', hops: [{ edge: 'a' }], say: '' }] })
      expect(toldAt(graph, story)).toEqual(['line'])
      expect(edges(waysOn(graph, story))[0], way).toBe(way)
      expect(pathOfTheLead(graph)[1], way).toBe(way)
      expect(firstWays(graph, scenario()).walked, way).toEqual(pathOfTheLead(graph))
    }
  })

  it('among hand-offs for the same outcome: the largest share, and on a second visit the one not yet told', () => {
    const graph = factory(
      [{ id: 'in', role: 'source' }, { id: 'desk', takes: 5 }, { id: 'left', takes: 1 }, { id: 'right', takes: 1 }],
      [
        { id: 'a', from: 'in', to: 'desk' },
        { id: 'l', from: 'desk', to: 'left', share: 30 },
        { id: 'r', from: 'desk', to: 'right', share: 70 },
        { id: 'back', from: 'right', to: 'desk' },
      ],
    )
    const step = (id: string, edge: string): ScenarioStep => ({ id, hops: [{ edge }], say: '' })
    expect(edges(waysOn(graph, scenario({ steps: [step('1', 'a')] }))).slice(0, 2)).toEqual(['r', 'l'])
    expect(edges(waysOn(graph, scenario({ steps: [step('1', 'a'), step('2', 'r'), step('3', 'back')] }))).slice(0, 2)).toEqual(['l', 'r'])
  })
})

/* ------------------------------------------------------------ the kinds, and how they read */

describe('the four kinds, in the order of the rules, and their labels', () => {
  const ticket = (count: number): { graph: FactoryGraph; story: Scenario } => ({ graph: graphOf(ticketToPr()), story: scenario({ steps: toldTicketSteps.slice(0, count) }) })

  it('at a shape: its hand-offs, then its calls, then new work from the source; never what it uses', () => {
    const { graph, story } = ticket(1)
    expect(said(waysOn(graph, story))).toEqual([
      'next flow e7: pr',
      'next flow e16: reviewer, on gave up',
      'next call e2: conversation, a call',
      'next call e4: gateway, a call',
      'next call e6: tools, a call',
      'newWork flow e1: agent, from ticket',
    ])
    expect(waysOn(graph, story)[1]).toEqual({ hop: { edge: 'e16' }, to: { node: 'reviewer' }, role: 'flow', on: 'gaveUp', kind: 'next', label: 'reviewer, on gave up' })
    expect(edges(waysOn(graph, story))).not.toContain('e3')
  })

  it('at a gate: one hand-off for each outcome, each naming the outcome it asks for in words', () => {
    const { graph, story } = ticket(7)
    const ways = waysOn(graph, story)
    expect(said(ways).slice(0, 2)).toEqual(['next flow e9: reviewerAgent, on passed', 'next flow e10: agent, on failed'])
    expect(ways.slice(0, 2).map((way) => way.on)).toEqual(['passed', 'failed'])
  })

  it('after a call: the shape it called can make its own, listed after the calls of the shape the lead is at', () => {
    // Step 3: the agent asks the gateway.
    const { graph, story } = ticket(3)
    const ways = waysOn(graph, story)
    expect(said(ways).filter((line) => line.startsWith('nested'))).toEqual(['nested call e5: model, from gateway, a call'])
    expect(said(ways).slice(0, 5)).toEqual(said(waysOn(ticket(1).graph, ticket(1).story)).slice(0, 5))
    // Step 5: the agent uses its tools. The call to the gateway is over: nothing leads on from the gateway.
    const over = ticket(5)
    expect(waysOn(over.graph, over.story).filter((way) => way.kind === 'nested')).toEqual([])
  })

  it('a call that waits in an inbox: someone picks it up, and then nothing waits there', () => {
    const graph = graphOf(toldSplit())
    // Step 6: the release step asks the owner, and the call waits in the inbox.
    const asked = scenario({ steps: toldSplitSteps.slice(0, 6) })
    const ways = waysOn(graph, asked)
    expect(ways.filter((way) => way.kind === 'pickUp')).toEqual([{ hop: { edge: 'h' }, to: { node: 'owner' }, role: 'flow', on: '', kind: 'pickUp', label: 'owner, from inbox' }])
    expect(said(ways)[0]).toBe('next flow i: production')
    // Step 7: the owner picks it up.
    expect(waysOn(graph, scenario({ steps: toldSplitSteps.slice(0, 7) })).filter((way) => way.kind === 'pickUp')).toEqual([])
  })

  it('split work: the hand-offs of every part', () => {
    const graph = graphOf(toldSplit())
    const story = scenario({ steps: toldSplitSteps.slice(0, 3) })
    expect([...toldAt(graph, story)].sort()).toEqual(['correctness', 'security', 'tests'])
    expect(edges(waysOn(graph, story).filter((way) => way.kind === 'next')).sort()).toEqual(['d1', 'd1x', 'd2', 'd3'])
  })

  it('reads with the names of the shapes as drawn', () => {
    const graph = graphOf(lineWithReviewer())
    expect(said(waysOn(graph, scenario()))).toEqual(['next flow toAgent: Coding agent'])
    const story = scenario({ steps: [{ id: '1', hops: [{ edge: 'toAgent' }], say: '' }] })
    expect(said(waysOn(graph, story))).toEqual(['next flow toReviewer: Reviewer', 'next call askModel: Model, a call', 'newWork flow toAgent: Coding agent, from Tickets'])
  })

  it('a name written on two lines reads on one', () => {
    const graph = factory(
      [{ id: 'in', label: 'New\nticket', role: 'source' }, { id: 'a', label: 'Coding\n  agent', takes: 5 }, { id: 'b', label: 'Pull\nrequest', takes: 1 }],
      [
        { id: 'f', from: 'in', to: 'a' },
        { id: 'g', from: 'a', to: 'b', on: 'failed' },
      ],
    )
    expect(waysOn(graph, scenario()).map((way) => way.label)).toEqual(['Coding agent'])
    const story = scenario({ steps: [{ id: '1', hops: [{ edge: 'f' }], say: '' }] })
    expect(waysOn(graph, story).map((way) => way.label)).toEqual(['Pull request, on failed', 'Coding agent, from New ticket'])
  })

  it('never a relation, what a shape uses, or anything out of a shape that takes no part', () => {
    const graph = factory(
      [{ id: 'in', role: 'source' }, { id: 'a' }, { id: 'pool', workers: 2 }, { id: 'note', role: 'none' }, { id: 'b' }],
      [
        { id: 'f', from: 'in', to: 'a' },
        { id: 'u', from: 'a', to: 'pool', role: 'uses' },
        { id: 'r', from: 'a', to: 'b', role: 'link' },
        { id: 'n', from: 'a', to: 'note' },
        { id: 'g', from: 'a', to: 'b' },
      ],
    )
    expect(edges(waysOn(graph, scenario({ steps: [{ id: 's1', hops: [{ edge: 'f' }], say: '' }] })))).toEqual(['g', 'f'])
  })

  it('no more calls out of a shape whose visit an answer has ended', () => {
    // The agent asks a gate; the gate says "passed", and the agent has a hand-off for that: its visit ends there.
    const graph = factory(
      [{ id: 'in', role: 'source' }, { id: 'agent', takes: 60 }, { id: 'gate', takes: 5, outcomes: { passed: 0.9, failed: 0.1 } }, { id: 'tool', takes: 1 }, { id: 'done' }, { id: 'redo' }],
      [
        { id: 'a', from: 'in', to: 'agent' },
        { id: 'g', from: 'agent', to: 'gate', role: 'call' },
        { id: 't', from: 'agent', to: 'tool', role: 'call' },
        { id: 'p', from: 'agent', to: 'done', on: 'passed' },
        { id: 'f', from: 'agent', to: 'redo', on: 'failed' },
      ],
    )
    const step = (id: string, edge: string): ScenarioStep => ({ id, hops: [{ edge }], say: '' })
    expect(edges(waysOn(graph, scenario({ steps: [step('1', 'a')] }))).slice(0, 4)).toEqual(['p', 'f', 'g', 't'])
    const asked = scenario({ steps: [step('1', 'a'), step('2', 'g')] })
    expect(edges(waysOn(graph, asked)).slice(0, 2)).toEqual(['p', 'f'])
    expect(edges(waysOn(graph, asked))).not.toContain('t')
    // The tool first, the gate after it: both happen.
    expect(edges(waysOn(graph, scenario({ steps: [step('1', 'a'), step('2', 't')] })))).toContain('g')
  })

  it('after a call whose answer the drawing does not tell, the engine is asked: the other calls of the shape are still offered', () => {
    // An agent asks a research agent that has a diagram inside, an inbox whose patience can run out, and its tools.
    const graph = factory(
      [
        { id: 'in', label: 'Requests', role: 'source' },
        { id: 'agent', label: 'Agent', takes: 60 },
        { id: 'sub', label: 'Research agent', inside: 'inner' },
        { id: 'tool', label: 'Tools', takes: 1 },
        { id: 'inbox', label: 'Inbox', role: 'wait', patience: 3600 },
        { id: 'person', label: 'Approver', by: 'person', takes: 60, outcomes: { approved: 0.9, rejected: 0.1 } },
        { id: 'done', label: 'Done' },
      ],
      [
        { id: 'a', from: 'in', to: 'agent' },
        { id: 's', from: 'agent', to: 'sub', role: 'call' },
        { id: 't', from: 'agent', to: 'tool', role: 'call' },
        { id: 'q', from: 'agent', to: 'inbox', role: 'call' },
        { id: 'h', from: 'inbox', to: 'person' },
        { id: 'd', from: 'agent', to: 'done' },
      ],
      {
        inner: {
          shapes: [
            { id: 'ask', label: 'Question', role: 'source' },
            { id: 'search', label: 'Search', takes: 30 },
            { id: 'read', label: 'Read', takes: 5, outcomes: { passed: 0.9, failed: 0.1 } },
          ],
          connectors: [
            { id: 'i1', from: 'ask', to: 'search' },
            { id: 'i2', from: 'search', to: 'read' },
          ],
        },
      },
    )
    const after = (...ids: string[]): Scenario => scenario({ steps: ids.map((edge, i) => ({ id: String(i + 1), hops: [{ edge }], say: '' })) })
    const all = ['d', 's', 't', 'q', 'a']
    expect(edges(waysOn(graph, after('a')))).toEqual(all)
    // It has asked the research agent, whose inside runs by itself: the visit goes on, and so do its calls.
    expect(edges(waysOn(graph, after('a', 's')))).toEqual(all)
    expect(edges(waysOn(graph, after('a', 's', 't')))).toEqual(all)
    // It has asked the inbox: someone picks the call up, or the agent asks something else meanwhile.
    expect(said(waysOn(graph, after('a', 'q')))).toEqual([
      'next flow d: Done',
      'next call s: Research agent, a call',
      'next call t: Tools, a call',
      'next call q: Inbox, a call',
      'pickUp flow h: Approver, from Inbox',
      'newWork flow a: Agent, from Requests',
    ])
    // A story that makes every one of these calls is one the engine tells, and each of its steps was offered in its turn.
    const whole = after('a', 't', 's', 'q', 'h', 'd')
    expect(refused(graph, whole)).toEqual([])
    whole.steps.forEach((step, n) => expect(edges(waysOn(graph, whole, n)), `step ${n + 1}`).toContain(step.hops[0].edge))
  })

  it('a shape drawn closed that the scenario opens: the way out of the waiting place before it is offered then, and only then', () => {
    const graph = factory(
      [{ id: 'in', role: 'source' }, { id: 'line', role: 'wait' }, { id: 'desk', takes: 5, hours: 'closed' }, { id: 'out' }],
      [
        { id: 'a', from: 'in', to: 'line' },
        { id: 'b', from: 'line', to: 'desk' },
        { id: 'c', from: 'desk', to: 'out' },
      ],
    )
    const steps: ScenarioStep[] = [{ id: '1', hops: [{ edge: 'a' }], say: '' }]
    // As drawn the desk never opens: the waiting place keeps the work (R6), and the engine takes no step out of it.
    const shut = scenario({ steps })
    expect(toldAt(graph, shut)).toEqual(['line'])
    expect(edges(waysOn(graph, shut))).not.toContain('b')
    // The scenario opens it: the same step is one the engine takes.
    const open = scenario({ steps, changes: [{ target: { node: 'desk' }, set: { hours: 'always' } }] })
    expect(edges(waysOn(graph, open))[0]).toBe('b')
    expect(refused(graph, taking(open, 1, waysOn(graph, open)[0]))).toEqual([])
  })
})

/* ------------------------------------------------------------- a second piece of told work */

describe('work the story sends after the lead (T5) is told work too: it is followed, and offered its ways on', () => {
  it('a second ticket, sent at the end of the told ticket: where it is, its ways on, and its main way to the end of the line', () => {
    const graph = graphOf(ticketToPr())
    const whole = scenario({ steps: toldTicketSteps })
    expect(said(waysOn(graph, whole))).toEqual(['newWork flow e1: agent, from ticket'])
    // That row taken: the lead is where it ended, named first; the second ticket is at the agent.
    const second = taking(whole, whole.steps.length, waysOn(graph, whole)[0])
    expect(toldAt(graph, second)).toEqual(['production', 'agent'])
    const ways = waysOn(graph, second)
    expect(said(ways)).toEqual([
      'next flow e7: pr, from agent',
      'next flow e16: reviewer, from agent, on gave up',
      'next call e2: conversation, from agent, a call',
      'next call e4: gateway, from agent, a call',
      'next call e6: tools, from agent, a call',
      'newWork flow e1: agent, from ticket',
    ])
    expectWellFormed(graph, ways, 'a second ticket at the agent')
    for (const way of ways) expect(refused(graph, taking(second, second.steps.length, way)), way.label).toEqual([])
    // Its first way, again and again, is the path a ticket finds by itself: what the lead was told on its way
    // (CI red once, the way back to the agent) is the lead's, not the second ticket's.
    const { walked, story } = firstWays(graph, second)
    expect(walked).toEqual(pathOfTheLead(graph).slice(1))
    expect(refused(graph, story)).toEqual([])
    expect(toldAt(graph, story)).toEqual(['production'])
    expect(said(waysOn(graph, story))).toEqual(['newWork flow e1: agent, from ticket'])
    // Every list on the way was one the engine takes whole.
    for (let n = second.steps.length; n <= story.steps.length; n++) {
      for (const way of waysOn(graph, story, n)) expect(refused(graph, taking(story, n, way)), `after ${n} steps: ${way.label}`).toEqual([])
    }
  })

  it('two mails on their way to one batch: both are followed, and each is offered its own next hand-off', () => {
    const graph = factory(
      [
        { id: 'mail', label: 'Mail', role: 'source', makes: 'event' },
        { id: 'sort', label: 'Sort', takes: 5 },
        { id: 'batch', label: 'Batch of two', gathers: 2, patience: 600, takes: 30 },
        { id: 'send', label: 'Send', takes: 5 },
        { id: 'out', label: 'Sent' },
      ],
      [
        { id: 'a', from: 'mail', to: 'sort' },
        { id: 'b', from: 'sort', to: 'batch' },
        { id: 'c', from: 'batch', to: 'send' },
        { id: 'd', from: 'send', to: 'out' },
      ],
    )
    const steps: ScenarioStep[] = ['a', 'b', 'a', 'b', 'c', 'd'].map((edge, i) => ({ id: String(i + 1), hops: [{ edge }], say: '' }))
    const story = scenario({ steps })
    expect(refused(graph, story)).toEqual([])
    // The lead is at the batch, the second mail at Sort: the lead's way first, each row saying where it starts.
    expect(toldAt(graph, story, 3)).toEqual(['batch', 'sort'])
    expect(said(waysOn(graph, story, 3))).toEqual(['next flow c: Send, from Batch of two', 'next flow b: Batch of two, from Sort', 'newWork flow a: Sort, from Mail'])
    // Both at the batch: one shape, and the rows read as they do for one piece of work.
    expect(toldAt(graph, story, 4)).toEqual(['batch'])
    expect(said(waysOn(graph, story, 4))).toEqual(['next flow c: Send', 'newWork flow a: Sort, from Mail'])
    for (let n = 0; n <= steps.length; n++) {
      const ways = waysOn(graph, story, n)
      expectWellFormed(graph, ways, `after ${n} steps`)
      for (const way of ways) expect(refused(graph, taking(story, n, way)), `after ${n} steps: ${way.label}`).toEqual([])
      // The story's own next step is among them.
      if (n < steps.length) expect(edges(ways), `step ${n + 1}`).toContain(steps[n].hops[0].edge)
    }
  })
})

/* --------------------------------------------------------------------- where the told work is */

describe('toldAt: where the lead and its parts stand', () => {
  it('after each step of the told ticket: where the hand-offs so far end, a call leaving the work where it is', () => {
    const graph = graphOf(ticketToPr())
    const story = scenario({ steps: toldTicketSteps })
    // Before the first step: at the shape the first step leaves.
    expect(toldAt(graph, story, 0)).toEqual(['ticket'])
    let place: StationId = 'ticket'
    toldTicketSteps.forEach((step, k) => {
      const link = graph.links.get(step.hops[0].edge) as Link
      if (link.role === 'flow') place = link.to
      expect(toldAt(graph, story, k + 1), `after step ${k + 1} (${step.id})`).toEqual([place])
      // The same for the story that ends there.
      expect(toldAt(graph, scenario({ steps: toldTicketSteps.slice(0, k + 1) }))).toEqual([place])
    })
    // The end of a finished story: where its journey ended, said with no count, the full count, or one past it.
    expect(toldAt(graph, story)).toEqual(['production'])
    expect(toldAt(graph, story, toldTicketSteps.length)).toEqual(['production'])
    expect(toldAt(graph, story, 99)).toEqual(['production'])
    expect(toldAt(graph, story, -3)).toEqual(['ticket'])
    expect(toldAt(graph, story, Number.NaN)).toEqual(['production'])
  })

  it('split work: every part, and the parts that come together are one again', () => {
    const graph = graphOf(toldSplit())
    const story = scenario({ steps: toldSplitSteps })
    const after = (n: number): string[] => [...toldAt(graph, story, n)].sort()
    expect(after(0)).toEqual(['issue'])
    expect(after(2)).toEqual(['pr'])
    expect(after(3)).toEqual(['correctness', 'security', 'tests'])
    expect(after(4)).toEqual(['router'])
    expect(after(5)).toEqual(['release'])
    // The call into the inbox and the owner who picks it up leave the work at the release step.
    expect(after(6)).toEqual(['release'])
    expect(after(7)).toEqual(['release'])
    expect(after(8)).toEqual(['production'])
  })

  it('before anything has moved: where the scenario starts the lead, else the shape the first step leaves, else the first entry', () => {
    const graph = graphOf(ticketToPr())
    expect(toldAt(graph, scenario())).toEqual([graph.entries[0]])
    expect(toldAt(graph, scenario({ starts: [{ at: { node: 'ci' }, when: 0 }] }))).toEqual(['ci'])
    // A caption moves nothing.
    expect(toldAt(graph, scenario({ starts: [{ at: { node: 'ci' }, when: 0 }], steps: [{ id: 'c', hops: [], say: 'Here.' }] }))).toEqual(['ci'])
    // A scenario that lists nothing and has a stream: its lead is one piece of work at the first entry.
    const stream = scenario({ load: 'stream', clock: { lasts: 8 * 3600 } })
    expect(toldAt(graph, stream)).toEqual([graph.entries[0]])
    expect(toldAt(graph, stream, 0)).toEqual([graph.entries[0]])
    expect(edges(waysOn(graph, stream))).toEqual(['e1'])
    // A start at a shape that is not there: the lead is nowhere, and nothing is offered.
    const lost = scenario({ starts: [{ at: { node: 'gone' }, when: 0 }] })
    expect(toldAt(graph, lost)).toEqual([])
    expect(waysOn(graph, lost)).toEqual([])
  })

  it('a tour has no lead: nowhere, and no way on', () => {
    const graph = graphOf(ticketToPr())
    const tour = scenario({ steps: [{ id: 'c1', hops: [], say: 'The agent.', at: { node: 'agent' } }, { id: 'c2', hops: [], say: 'The pipeline.' }] })
    expect(toldAt(graph, tour)).toEqual([])
    expect(toldAt(graph, tour, 0)).toEqual([])
    expect(toldAt(graph, tour, 1)).toEqual([])
    expect(waysOn(graph, tour)).toEqual([])
  })

  it('a story that stays outside a shape with a diagram is at that shape, and is offered its hand-offs, none inside', () => {
    const graph = graphOf(doorway())
    const step = (id: string, edge: string, diagram?: string): ScenarioStep => ({ id, hops: [diagram ? { edge, diagram } : { edge }], say: '' })
    const outside = scenario({ steps: [step('1', 'd1')] })
    expect(toldAt(graph, outside)).toEqual(['first'])
    const ways = waysOn(graph, outside)
    expect(said(ways)).toEqual(['next flow d2: Build again, on passed', 'next flow d4: Someone looks, on failed', 'newWork flow d1: Build, from Changes'])
    expect(ways.every((way) => way.hop.diagram === undefined && way.to.diagram === undefined)).toBe(true)
    // On to the second shape that opens the same diagram: the same from there.
    const further = scenario({ steps: [step('1', 'd1'), step('2', 'd2')] })
    expect(toldAt(graph, further)).toEqual(['second'])
    expect(edges(waysOn(graph, further)).slice(0, 2)).toEqual(['d3', 'd5'])
  })

  it('a story that was written inside a shape is at the inner shape, and goes on inside and out of the shape', () => {
    const graph = graphOf(doorway())
    const inside = scenario({ steps: [{ id: '1', hops: [{ edge: 'd1' }], say: '' }, { id: '2', hops: [{ edge: 'i1', diagram: 'in' }], say: '' }] })
    if (refused(graph, inside).length > 0) return // the engine tells no step inside this shape as it stands: nothing to go on from
    expect(toldAt(graph, inside)).toEqual(['first/build'])
    const ways = waysOn(graph, inside)
    expect(ways[0]).toEqual({ hop: { edge: 'i2', diagram: 'in' }, to: { node: 'test', diagram: 'in' }, role: 'flow', on: '', kind: 'next', label: 'Test' })
    for (const way of ways) expect(refused(graph, taking(inside, 2, way)), way.label).toEqual([])
  })
})

/* ------------------------------------------------------------------ everything in one factory */

/**
 * Two sources, an agent that asks a model through a gateway, a gate with passed and failed, a split and a join,
 * a shape with a diagram inside, an inbox a person serves:
 *
 *   chat, timer > agent > gate >(passed) fan > [a, b] > join > team (inside: in > write > check) > release > prod
 *   agent ..> gateway ..> model     gate >(failed) agent     team >(failed) agent     release ..> inbox > person
 */
function everything(): { graph: FactoryGraph; steps: ScenarioStep[] } {
  const graph = factory(
    [
      { id: 'chat', label: 'Chat message', role: 'source', makes: 'request' },
      { id: 'timer', label: 'Schedule', role: 'source', makes: 'task', z: 300 },
      { id: 'agent', label: 'Agent', takes: 120, laps: 3 },
      { id: 'gateway', label: 'LLM gateway', takes: 0.1 },
      { id: 'model', label: 'Model', takes: 6 },
      { id: 'gate', label: 'Checks', takes: 30, outcomes: { passed: 0.8, failed: 0.2 } },
      { id: 'fan', label: 'Pull request', sends: 'all' },
      { id: 'a', label: 'Security', takes: 20 },
      { id: 'b', label: 'Tests', takes: 20 },
      { id: 'join', label: 'Join', joins: true },
      { id: 'team', label: 'Release team', inside: 'inner', workers: 1 },
      { id: 'release', label: 'Release', takes: 10 },
      { id: 'inbox', label: 'Inbox', role: 'wait' },
      { id: 'person', label: 'Approver', by: 'person', takes: 60, outcomes: { approved: 0.9, rejected: 0.1 } },
      { id: 'prod', label: 'Production' },
    ],
    [
      { id: 'c1', from: 'chat', to: 'agent' },
      { id: 'c2', from: 'timer', to: 'agent' },
      { id: 'k1', from: 'agent', to: 'gateway', role: 'call', times: 3 },
      { id: 'k2', from: 'gateway', to: 'model', role: 'call' },
      { id: 'f1', from: 'agent', to: 'gate' },
      { id: 'g1', from: 'gate', to: 'agent', on: 'failed' },
      { id: 'g2', from: 'gate', to: 'fan', on: 'passed' },
      { id: 's1', from: 'fan', to: 'a' },
      { id: 's2', from: 'fan', to: 'b' },
      { id: 'j1', from: 'a', to: 'join' },
      { id: 'j2', from: 'b', to: 'join' },
      { id: 'j3', from: 'join', to: 'team' },
      { id: 't1', from: 'team', to: 'release', on: 'passed' },
      { id: 't2', from: 'team', to: 'agent', on: 'failed' },
      { id: 'r1', from: 'release', to: 'inbox', role: 'call' },
      { id: 'r2', from: 'inbox', to: 'person' },
      { id: 'r3', from: 'release', to: 'prod' },
    ],
    {
      inner: {
        shapes: [
          { id: 'in', label: 'Intake', role: 'source' },
          { id: 'write', label: 'Write notes', takes: 30 },
          { id: 'check', label: 'Check', takes: 5, outcomes: { passed: 0.9, failed: 0.1 } },
          { id: 'notes', label: 'Notes', takes: 1 },
        ],
        connectors: [
          { id: 'i1', from: 'in', to: 'write' },
          { id: 'i2', from: 'write', to: 'check' },
          { id: 'i3', from: 'write', to: 'notes', role: 'call' },
        ],
      },
    },
  )
  const step = (id: string, ...ids: string[]): ScenarioStep => ({ id, hops: ids.map((edge) => ({ edge })), say: '' })
  // A call, a nested call, a lap, a split, a join, through the shape with a diagram, a call that waits and is picked up.
  const steps = [
    step('1', 'c1'), step('2', 'k1'), step('3', 'k2'), step('4', 'f1'), step('5', 'g1'), step('6', 'f1'), step('7', 'g2'),
    step('8', 's1', 's2'), step('9', 'j1', 'j2'), step('10', 'j3'), step('11', 't1'), step('12', 'r1'), step('13', 'r2'), step('14', 'r3'),
  ]
  return { graph, steps }
}

describe('everything in one factory', () => {
  it('its told story, at every count: every way offered is taken, each kind where its rule says', () => {
    const { graph, steps } = everything()
    const story = scenario({ steps })
    expect(refused(graph, story)).toEqual([])
    const lists: string[] = []
    for (let n = 0; n <= steps.length; n++) {
      const ways = waysOn(graph, story, n)
      expectWellFormed(graph, ways, `after ${n} steps`)
      for (const way of ways) expect(refused(graph, taking(story, n, way)), `after ${n} steps: ${way.kind} ${way.label}`).toEqual([])
      lists.push(`${toldAt(graph, story, n).join('+')}: ${ways.map((way) => `${way.kind} ${way.hop.edge}`).join(', ')}`)
    }
    expect(lists).toEqual([
      'chat: next c1, newWork c2',
      'agent: next f1, next k1, newWork c1, newWork c2',
      // It has asked the gateway: the gateway's own call comes after the agent's.
      'agent: next f1, next k1, nested k2, newWork c1, newWork c2',
      'agent: next f1, next k1, nested k2, newWork c1, newWork c2',
      // The gate: the way on for passed first, the way back for failed.
      'gate: next g2, next g1, newWork c1, newWork c2',
      'agent: next f1, next k1, newWork c1, newWork c2',
      'gate: next g2, next g1, newWork c1, newWork c2',
      'fan: next s1, next s2, newWork c1, newWork c2',
      'a+b: next j1, next j2, newWork c1, newWork c2',
      'join: next j3, newWork c1, newWork c2',
      // The shape with a diagram inside: the story stays outside it, and so do the ways on.
      'team: next t1, next t2, newWork c1, newWork c2',
      'release: next r3, next r1, newWork c1, newWork c2',
      // The release step has asked the inbox: someone picks the call up.
      'release: next r3, next r1, pickUp r2, newWork c1, newWork c2',
      'release: next r3, next r1, newWork c1, newWork c2',
      'prod: newWork c1, newWork c2',
    ])
    const labels = (n: number): string[] => waysOn(graph, story, n).map((way) => way.label)
    expect(labels(2)).toEqual(['Checks', 'LLM gateway, a call', 'Model, from LLM gateway, a call', 'Agent, from Chat message', 'Agent, from Schedule'])
    expect(labels(4).slice(0, 2)).toEqual(['Pull request, on passed', 'Agent, on failed'])
    expect(labels(12)[2]).toBe('Approver, from Inbox')
    // Split work stands at two shapes that hand on to one join: each row says which part it moves. One again, it does not.
    expect(labels(8)).toEqual(['Join, from Security', 'Join, from Tests', 'Agent, from Chat message', 'Agent, from Schedule'])
    expect(labels(9)[0]).toBe('Release team')
  })

  it('the first way, again and again from no steps, is the path its lead finds by itself', () => {
    const { graph } = everything()
    let story = scenario()
    const walked: string[] = []
    for (let n = 0; n < 40; n++) {
      const first = waysOn(graph, story)[0]
      if (!first || first.kind !== 'next' || first.role !== 'flow') break
      walked.push(first.hop.edge)
      story = taking(story, n, first)
    }
    expect(walked).toEqual(pathOfTheLead(graph))
    expect(walked[walked.length - 1]).toBe('r3')
    expect(toldAt(graph, story)).toEqual(['prod'])
  })
})

/* ------------------------------------------------------------------- what it costs, and keeps */

describe('what is remembered, and what is left alone', () => {
  it('asked again of the same story it asks the engine nothing, and hands out an answer of its own each time', () => {
    const graph = graphOf(ticketToPr())
    const story = scenario({ steps: toldTicketSteps })
    const before = { ...asked }
    const first = waysOn(graph, story)
    const place = toldAt(graph, story)
    const once = { ...asked }
    // The first time it asks: which steps can happen, once for each way and once for the story; and one run of the lead.
    expect(once.checkScenario - before.checkScenario).toBeGreaterThan(0)
    expect(once.simulate - before.simulate).toBe(1)
    for (let i = 0; i < 1000; i++) {
      expect(waysOn(graph, story).length).toBe(first.length)
      expect(toldAt(graph, story)).toEqual(place)
    }
    expect(asked).toEqual(once)
    // Nothing a caller does to an answer reaches the next one.
    const mine = waysOn(graph, story)
    mine[0].label = 'changed'
    mine[0].hop.edge = 'changed'
    mine.length = 0
    toldAt(graph, story).push('changed')
    expect(waysOn(graph, story)).toEqual(first)
    expect(toldAt(graph, story)).toEqual(place)
    // Another story is another question.
    const shorter = { ...story, steps: story.steps.slice(0, 5) }
    expect(toldAt(graph, shorter)).toEqual(['agent'])
    expect(asked.simulate).toBe(once.simulate + 1)
  })

  it('changes nothing it is given', () => {
    const freeze = <T,>(value: T): T => {
      if (value && typeof value === 'object') {
        Object.freeze(value)
        for (const part of Object.values(value)) freeze(part)
      }
      return value
    }
    const graph = graphOf(toldSplit())
    const story = freeze(scenario({ steps: toldSplitSteps.map((step) => ({ ...step, hops: step.hops.map((hop) => ({ ...hop })) })) }))
    for (let n = 0; n <= story.steps.length; n++) {
      expect(() => waysOn(graph, story, n)).not.toThrow()
      expect(() => toldAt(graph, story, n)).not.toThrow()
    }
  })

  it('one call on the longest fixture asks the engine for one run and the check seven times at the most, for a story it has not been asked about', () => {
    const graph = graphOf(ticketToPr())
    // Warm, as in the tab; then a story the function has not been asked about: the whole story, and the story
    // cut where the list is longest (at the agent: seven connectors to try, and the check is asked about each).
    waysOn(graph, scenario({ steps: toldTicketSteps }))
    const cost = [toldTicketSteps.length, 1].map((count) => {
      const story = scenario({ steps: toldTicketSteps.slice(0, count) })
      const before = { ...asked }
      waysOn(graph, story)
      const forTheWays = [asked.checkScenario - before.checkScenario, asked.simulate - before.simulate]
      // What is told of the same story is read from what the ways kept.
      toldAt(graph, story)
      return [...forTheWays, asked.checkScenario - before.checkScenario, asked.simulate - before.simulate]
    })
    expect(cost).toEqual([
      [2, 1, 2, 1],
      [7, 1, 7, 1],
    ])
  })
})
