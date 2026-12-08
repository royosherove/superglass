import { describe, expect, it } from 'vitest'
import type { FactoryRun, RunSpan, Scenario, ScenarioChange, ScenarioStep } from '../../model/types'
import { checkScenario, ENGINE_VERSION, isSingle, readFactory, readRun, simulate, startSimulation, summarize, toldAt, waysOn } from './index'
import { stepsFromRun } from '../story/steps'
import { doorway, emails, lineWithReviewer, splitAndJoin, ticketToPr, toldTicketSteps } from './testcases'
import type { CaseSpec } from './testcases'
import { casesOf, DAY, factory, factoryDoc, HOUR, scenario, spansOf, story } from './testkit'
import type { ConnectorSpec, ShapeSpec } from './testkit'

/*
 * What the first revision adds to the engine's contract (docs/design/ai-factory-spec.md, 4.2 and 14.1, items 7
 * and 7b), each in its first form. No number of a run that draws by chance is pinned here: counts are compared
 * with one another, and the times and sums asserted are those of a single piece of work on shapes that do not vary.
 */

const graphOf = (spec: CaseSpec) => factory(spec.shapes, spec.connectors, spec.inner)
const week = (more: Partial<Omit<Scenario, 'clock'>> = {}): Scenario => scenario({ load: 'stream', ...more, clock: { lasts: 5 * DAY } })

describe('what a record says of itself', () => {
  it('carries the version of the rules, the part it is of, and what every shape and connector was called', () => {
    const graph = graphOf(doorway())
    const run = simulate(graph, scenario())
    expect(ENGINE_VERSION).toBe(2)
    expect(run.engine).toBe(ENGINE_VERSION)
    expect(run.part).toBe('load')
    expect('whatIf' in run).toBe(false)
    expect(Object.keys(run.names).sort()).toEqual([...graph.stations.keys(), ...graph.links.keys()].sort())
    expect(run.names).toMatchObject({ src: 'Changes', first: 'Build', 'first/build': 'Compile', 'second/test': 'Test', d1: '' })
  })

  it('names the what-if it was asked with, when the scenario has it', () => {
    const graph = graphOf(lineWithReviewer())
    const tried = scenario({ whatIfs: [{ id: 'w1', name: 'A second reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] }] })
    expect(simulate(graph, tried, { whatIf: 'w1' }).whatIf).toEqual({ id: 'w1', name: 'A second reviewer' })
    expect(simulate(graph, tried, { whatIf: 'gone' }).whatIf).toBeUndefined()
    expect(simulate(graph, tried, { whatIf: null }).whatIf).toBeUndefined()
    expect(simulate(graph, tried, { whatIf: 'w1' }).id).not.toBe(simulate(graph, tried).id)
  })

  it('is kept as a summary of version 2 that says its part and its what-if', () => {
    const graph = graphOf(lineWithReviewer())
    const tried = scenario({ whatIfs: [{ id: 'w1', name: 'A second reviewer', changes: [] }] })
    const kept = summarize(simulate(graph, tried, { part: 'lead', whatIf: 'w1' }), 'Kept', '2026-11-23T09:00:00.000Z')
    expect(kept).toMatchObject({ version: 2, part: 'lead', whatIf: { id: 'w1', name: 'A second reviewer' } })
    const plain = summarize(simulate(graph, tried), 'Kept', '2026-11-23T09:00:00.000Z')
    expect(plain).toMatchObject({ version: 2, part: 'load' })
    expect('whatIf' in plain).toBe(false)
  })

  it('has the seven parts of the time, which add up to the lead time of a piece of work that is never split', () => {
    const run = simulate(graphOf(lineWithReviewer()), scenario())
    expect(Object.keys(run.totals.time)).toEqual(['working', 'withPeople', 'forPeople', 'closed', 'inLine', 'forMachines', 'held'])
    expect(Object.values(run.totals.time).reduce((sum, part) => sum + part, 0)).toBeCloseTo(run.totals.leadTime?.typical ?? Number.NaN, 6)
    // The agent and the model worked, and a person read it.
    expect(run.totals.time.working).toBeGreaterThan(0)
    expect(run.totals.time.withPeople).toBeGreaterThan(0)
    expect(run.totals.escaped).toBe(0)
    expect(run.stations.reviewer).toMatchObject({ waitedClosed: 0, held: 0, caught: 0 })
  })
})

describe("part: the scenario's lead, or everything it sends", () => {
  it('sends everything when nothing is said, as it always did', () => {
    const graph = graphOf(lineWithReviewer())
    expect(simulate(graph, week(), { part: 'load' })).toEqual(simulate(graph, week()))
  })

  it('sends the lead alone: one piece of work, whatever the scenario lists and however long it lasts', () => {
    const graph = graphOf(lineWithReviewer())
    const all = simulate(graph, week())
    const lead = simulate(graph, week(), { part: 'lead' })
    expect(all.totals.started).toBeGreaterThan(100)
    expect(lead.part).toBe('lead')
    expect(lead.totals).toMatchObject({ started: 1, done: 1, open: 0 })
    expect(lead.stopped).toBe('finished')
    expect(lead.id).not.toBe(all.id)
    // The same lead, asked for again, is the same record.
    expect(simulate(graph, week(), { part: 'lead' })).toEqual(lead)
    // It is the scenario's own, by id and by name.
    expect(lead.scenario).toMatchObject({ id: all.scenario.id, name: all.scenario.name })

    const forty = scenario({ starts: [{ at: { node: 'agent' }, when: 0, count: 40 }] })
    expect(simulate(graph, forty).totals.started).toBe(40)
    const first = simulate(graph, forty, { part: 'lead' })
    expect(first.totals.started).toBe(1)
    // It enters where the scenario's first start says.
    expect(readRun(first, graph).cases()[0]).toMatchObject({ lead: true, source: 'agent' })
  })

  it("is not cut by the scenario's length: that length is the load's", () => {
    const graph = graphOf(doorway())
    const short = scenario({ load: 'stream', clock: { lasts: 60 } })
    expect(simulate(graph, short)).toMatchObject({ stopped: 'timeUp', ended: 60 })
    expect(simulate(graph, short, { part: 'lead' })).toMatchObject({ stopped: 'finished', ended: 120 })
  })

  it('still sends what a person sent while watching', () => {
    const graph = graphOf(doorway())
    const run = simulate(graph, week(), { part: 'lead', extra: { starts: [{ at: { node: 'src' }, when: 600 }] } })
    expect(run.totals.started).toBe(2)
    expect(readRun(run, graph).cases().map((one) => one.lead)).toEqual([true, false])
  })

  it('sends nothing for a tour, which has no lead, and still tells its captions', () => {
    const graph = graphOf(lineWithReviewer())
    const tour = scenario({ steps: [{ id: 't1', hops: [], say: 'Tickets come in here.', at: { node: 'tickets' } }, { id: 't2', hops: [], say: 'A person reads every change.', at: { node: 'reviewer' } }] })
    const run = simulate(graph, tour, { part: 'lead' })
    expect(run).toMatchObject({ part: 'lead', stopped: 'finished', ended: 0, items: [], spans: [] })
    const reader = readRun(run, graph)
    expect(reader.cases()).toEqual([])
    expect(reader.beats().map((beat) => [beat.step, beat.say])).toEqual([['t1', 'Tickets come in here.'], ['t2', 'A person reads every change.']])
  })
})

describe('cases(): every piece of work, in order of entering', () => {
  it('lists each once, numbered from 1, with one lead, and its fates are the totals', () => {
    const graph = graphOf(lineWithReviewer())
    const run = simulate(graph, week())
    const cases = readRun(run, graph).cases()
    expect(cases).toHaveLength(run.totals.started)
    expect(cases.map((one) => one.number)).toEqual(cases.map((_, index) => index + 1))
    expect(cases.every((one, index) => index === 0 || one.born >= cases[index - 1].born)).toBe(true)
    expect(cases.filter((one) => one.lead).map((one) => one.number)).toEqual([1])
    const count = (fate: string) => cases.filter((one) => one.fate === fate).length
    expect({ done: count('done'), failed: count('failed'), dropped: count('dropped'), open: count('open') }).toEqual({
      done: run.totals.done,
      failed: run.totals.failed,
      dropped: run.totals.dropped,
      open: run.totals.open,
    })
    expect(cases.every((one) => (one.fate === 'open') === (one.ended === null))).toBe(true)
    expect(cases.every((one) => one.source === 'tickets')).toBe(true)
    // What was done ended as a pull request at the end of the line, and is named by that kind and its number.
    const done = cases.filter((one) => one.fate === 'done')
    expect(done.every((one) => one.kind === 'task' && one.endedAs === 'pull-request' && one.at === 'merged' && one.name === `Pull request ${one.number}`)).toBe(true)
    // Every dollar and every token of the run is some piece of work's.
    expect(cases.reduce((sum, one) => sum + one.cost, 0)).toBeCloseTo(run.totals.cost, 4)
    expect(cases.reduce((sum, one) => sum + one.tokens, 0)).toBe(run.totals.tokens)
  })

  it('counts work that was split and joined by what became of the whole', () => {
    const graph = graphOf(splitAndJoin())
    const run = simulate(graph, week())
    const cases = readRun(run, graph).cases()
    expect(cases).toHaveLength(run.totals.started)
    expect(cases.filter((one) => one.fate === 'done')).toHaveLength(run.totals.done)
    expect(cases.filter((one) => one.fate === 'failed')).toHaveLength(run.totals.failed)
    expect(cases.reduce((sum, one) => sum + one.cost, 0)).toBeCloseTo(run.totals.cost, 4)
  })

  it('says where a single piece of work entered, where it ended and what it cost', () => {
    const graph = graphOf(doorway())
    const run = simulate(graph, scenario())
    expect(readRun(run, graph).cases()).toMatchObject([{ case: 0, number: 1, name: 'Task 1', lead: true, kind: 'task', endedAs: 'task', source: 'src', born: 0, ended: 120, fate: 'done', at: 'ok', outcome: 'done', cost: 4, flawed: false }])
  })

  it('is read once for a record that stands, and again when the record has grown', () => {
    const graph = graphOf(lineWithReviewer())
    const growing = startSimulation(graph, week())
    growing.advance(DAY)
    const reader = readRun(growing.run, graph)
    const early = reader.cases()
    expect(reader.cases()).toBe(early)
    growing.advance(Infinity)
    const whole = reader.cases()
    expect(whole.length).toBeGreaterThan(early.length)
    expect(whole).toHaveLength(growing.run.totals.started)
    expect(reader.cases()).toBe(whole)
  })
})

describe('beats and the ways on', () => {
  it('gives every beat of a told scenario the step it tells, and a beat of work that finds its own way none', () => {
    const spec = ticketToPr()
    const graph = factory(spec.shapes, spec.connectors)
    const told = readRun(simulate(graph, scenario({ steps: toldTicketSteps })), graph).beats()
    expect(told).toHaveLength(toldTicketSteps.length)
    expect(told.map((beat) => beat.steps)).toEqual(toldTicketSteps.map((step) => [step.id]))
    const free = readRun(simulate(graph, scenario()), graph).beats()
    expect(free.length).toBeGreaterThan(0)
    expect(free.every((beat) => beat.steps.length === 0 && beat.step === undefined)).toBe(true)
  })

  it('exports `waysOn` and `toldAt`, which lists and stations', () => {
    const spec = ticketToPr()
    const graph = factory(spec.shapes, spec.connectors)
    expect(Array.isArray(waysOn(graph, scenario({ steps: toldTicketSteps }), 3))).toBe(true)
    expect(Array.isArray(toldAt(graph, scenario({ steps: toldTicketSteps })))).toBe(true)
  })
})

/* ------------------------------------------------------- the tests of 4.8, by number */

describe('the tests of 4.8 that are about the rules of a run', () => {
  const src: ShapeSpec = { id: 'src', role: 'source', by: 'system' }
  const flow = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, ...more })
  const call = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, role: 'call', carries: 'tool-call', ...more })
  /** Every whole visit to a shape, by the piece of work (the moment it entered) and the lap: a name that is the same in two runs. */
  const visits = (run: FactoryRun, at: string) =>
    new Map(spansOf(run, { at, kind: 'work' }).filter((span) => span.outcome !== undefined && span.via === undefined).map((span) => [`${run.items[span.case].born} ${span.lap}`, span]))
  const seconds = (span: { start: number; end: number }): number => Math.round(span.end - span.start)

  it('test 1: the same inputs give the same record twice, byte for byte', () => {
    const graph = graphOf(lineWithReviewer())
    for (const options of [{}, { part: 'lead' as const }, { seed: 7 }, { detail: 'light' as const }]) {
      const first = JSON.stringify(simulate(graph, week(), options))
      // Another run in between leaves nothing behind: a draw keeps nothing from the draw before it.
      simulate(graphOf(splitAndJoin()), week())
      expect(JSON.stringify(simulate(graph, week(), options))).toBe(first)
    }
    expect(JSON.stringify(simulate(graph, week(), { seed: 7 }))).not.toBe(JSON.stringify(simulate(graph, week())))
  })

  it('test 2: luck. Letting a caller go while it waits leaves the reviewer`s visit times unchanged to the second; a model three times slower leaves the failures at every gate unchanged', () => {
    const graph = graphOf(lineWithReviewer())
    // The fixture has no gate that fails: the reviewer sends one in five back, by a change of the scenario.
    const gate: ScenarioChange = { target: { node: 'reviewer' }, set: { outcomes: { approved: 0.8, changed: 0.2 } } }
    const plain = simulate(graph, week({ changes: [gate] }))
    const parks = simulate(graph, week({ changes: [gate, { target: { edge: 'askModel' }, set: { parks: true } }] }))
    const slow = simulate(graph, week({ changes: [gate, { target: { node: 'model' }, set: { takes: 18 } }] }))
    const born = (run: FactoryRun) => readRun(run, graph).cases().map((one) => one.born)
    expect(born(parks)).toEqual(born(plain))
    expect(born(slow)).toEqual(born(plain))

    // The same pieces of work are read by the reviewer in the three runs, and each visit takes what it took.
    const [was, parked, slower] = [visits(plain, 'reviewer'), visits(parks, 'reviewer'), visits(slow, 'reviewer')]
    expect(was.size).toBeGreaterThan(80)
    expect([...parked.keys()].sort()).toEqual([...was.keys()].sort())
    const sum = (all: Map<string, { start: number; end: number }>) => Math.round([...all.values()].reduce((total, span) => total + (span.end - span.start), 0))
    expect(sum(parked)).toBe(sum(was))
    expect([...parked].every(([visit, span]) => seconds(span) === seconds(was.get(visit) as RunSpan))).toBe(true)
    // The agents' own visits take their own time too, whoever lets go of what.
    const agents = visits(plain, 'agent')
    expect([...visits(slow, 'agent')].filter(([visit]) => agents.has(visit)).length).toBeGreaterThan(300)

    // A slower model: every gate fails what it failed, to the piece of work.
    expect([...slower.keys()].sort()).toEqual([...was.keys()].sort())
    expect([...slower].every(([visit, span]) => span.outcome === was.get(visit)?.outcome)).toBe(true)
    expect(slow.stations.reviewer.outcomes).toEqual(plain.stations.reviewer.outcomes)
    expect(plain.stations.reviewer.outcomes.changed).toBeGreaterThan(5)
  })

  it('test 21: two calls of one visit that are each made in half of the visits are made together in about a quarter of them, not in half', () => {
    const graph = factory(
      [{ ...src, every: 60, varies: 1 }, { id: 'a', takes: 10 }, { id: 'm1', takes: 1 }, { id: 'm2', takes: 1 }],
      [flow('e1', 'src', 'a'), call('c1', 'a', 'm1', { share: 0.5 }), call('c2', 'a', 'm2', { share: 0.5 })],
    )
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 2 * DAY } }))
    const made = (link: string) => new Set(spansOf(run, { at: link, kind: 'move' }).filter((span) => !span.back).map((span) => span.case))
    const [first, second] = [made('c1'), made('c2')]
    const all = run.totals.started
    expect(all).toBeGreaterThan(2500)
    const both = [...first].filter((one) => second.has(one)).length
    expect(first.size / all).toBeGreaterThan(0.46)
    expect(first.size / all).toBeLessThan(0.54)
    expect(second.size / all).toBeGreaterThan(0.46)
    expect(second.size / all).toBeLessThan(0.54)
    expect(both / all).toBeGreaterThan(0.21)
    expect(both / all).toBeLessThan(0.29)
    // A single piece of work makes a call whose share is at least a half, and not one below it (R9).
    const alone = (share: number) => simulate(factory([src, { id: 'a', takes: 10 }, { id: 'm1', takes: 1 }], [flow('e1', 'src', 'a'), call('c1', 'a', 'm1', { share })]), scenario()).items.filter((item) => item.call).length
    expect([alone(0.5), alone(0.6), alone(0.4), alone(1), alone(0)]).toEqual([1, 1, 0, 1, 0])
  })

  /** Nothing waits here: no shape has a limit. A gate fails three in ten and sends them round again. */
  const open = () =>
    factory(
      [
        { ...src, every: 300, varies: 1 },
        { id: 'agent', workers: 0, takes: 600, varies: 0.6, cost: 0.9 },
        { id: 'model', workers: 0, takes: 6, varies: 0.5, cost: 0.03 },
        { id: 'ci', workers: 0, takes: 200, varies: 0.4, outcomes: { passed: 0.7, failed: 0.3 } },
        { id: 'merge', workers: 0, takes: 5 },
      ],
      [flow('e1', 'src', 'agent'), call('ask', 'agent', 'model', { times: 3 }), flow('e2', 'agent', 'ci'), flow('e3', 'ci', 'merge', { on: 'passed' }), flow('e4', 'ci', 'agent', { on: 'failed' })],
    )
  /** One case as text: every span of its items, with its place, its times, its outcome and what it cost. */
  const journey = (run: FactoryRun, caseId: number): string[] =>
    run.spans.filter((span) => span.case === caseId).map((span) => `${span.kind} ${span.at} ${span.start}-${span.end} ${span.outcome ?? ''} ${span.cost ?? ''}`)

  it('test 3: the lead is one piece of work, the same in both parts, and a tour has none', () => {
    const graph = open()
    const steps: ScenarioStep[] = [
      { id: 's1', hops: [{ edge: 'e1' }], say: 'A ticket.' },
      { id: 's2', hops: [{ edge: 'e2' }], say: 'A pull request.' },
      { id: 's3', hops: [{ edge: 'e4' }], say: 'CI is red.' },
      { id: 's4', hops: [{ edge: 'e2' }], say: 'A fix.' },
      { id: 's5', hops: [{ edge: 'e3' }], say: 'Green.' },
    ]
    for (const told of [false, true]) {
      const day = scenario({ load: 'stream', steps: told ? steps : [], clock: { lasts: DAY } })
      const alone = simulate(graph, day, { part: 'lead' })
      const load = simulate(graph, day)
      // One case, and `cases()` marks it.
      expect(readRun(alone, graph).cases().map((one) => [one.lead, one.born, one.fate])).toEqual([[true, 0, 'done']])
      const all = readRun(load, graph).cases()
      expect(all.length).toBeGreaterThan(200)
      expect(all.filter((one) => one.lead).map((one) => [one.case, one.born])).toEqual([[0, 0]])
      // Where nothing waits, the lead of the load's run has the path, the outcomes, the times and the cost of the lead alone.
      expect(journey(load, 0)).toEqual(journey(alone, 0))
      expect(journey(alone, 0).length).toBeGreaterThan(told ? 10 : 8)
      const [inLoad, byItself] = [all[0], readRun(alone, graph).cases()[0]]
      expect([inLoad.ended, inLoad.cost, inLoad.outcome, inLoad.at]).toEqual([byItself.ended, byItself.cost, byItself.outcome, byItself.at])
      // The rest of the load draws by chance: some of it fails at the gate, which the lead never does unless it is told to.
      expect(load.stations.ci.outcomes.failed).toBeGreaterThan(30)
      expect(spansOf(alone, { at: 'ci', kind: 'work' }).map((span) => span.outcome)).toEqual(told ? ['failed', 'passed'] : ['passed'])
    }
    // With part 'lead' a run goes on past the scenario's length until the lead has ended.
    const short = scenario({ load: 'stream', clock: { lasts: 60 } })
    expect(simulate(graph, short)).toMatchObject({ stopped: 'timeUp', ended: 60 })
    expect(simulate(graph, short, { part: 'lead' })).toMatchObject({ stopped: 'finished', ended: 600 + 3 * 6 + 200 + 5 })
    // A tour's run of the lead is empty; in a load it sends what its sources send, and no lead.
    const tour = scenario({ load: 'stream', clock: { lasts: DAY }, steps: [{ id: 't1', hops: [], say: 'Tickets come in here.', at: { node: 'src' } }] })
    expect(simulate(graph, tour, { part: 'lead' }).items).toEqual([])
    const toured = readRun(simulate(graph, tour), graph).cases()
    expect(toured.length).toBeGreaterThan(200)
    expect(toured.some((one) => one.lead)).toBe(false)
    expect(toured[0].born).toBeGreaterThan(0)
    expect(simulate(graph, { ...tour, load: 'one' }).items).toEqual([])
  })

  it('test 3: `isSingle` is one test: the lead`s part, or one piece of work at most and nothing extra', () => {
    const forty = scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 40 }] })
    expect(isSingle(scenario())).toBe(true)
    expect(isSingle(scenario({ starts: [{ at: { node: 'src' }, when: 0 }] }))).toBe(true)
    expect(isSingle(forty)).toBe(false)
    expect(isSingle(scenario({ starts: [{ at: { node: 'src' }, when: 0 }, { at: { node: 'src' }, when: 9 }] }))).toBe(false)
    expect(isSingle(scenario({ load: 'stream' }))).toBe(false)
    expect(isSingle(scenario(), { extra: { starts: [{ at: { node: 'src' }, when: 5 }] } })).toBe(false)
    expect(isSingle(scenario(), { extra: { changes: [{ target: { node: 'src' }, set: { every: 5 } }] } })).toBe(true)
    for (const one of [forty, scenario({ load: 'stream' })]) expect(isSingle(one, { part: 'lead' })).toBe(true)
  })

  it('test 4: a scenario that lists forty draws outcomes by chance: at a gate that passes 80%, between 24 and 39 of forty pass', () => {
    const graph = factory([src, { id: 'gate', takes: 10, varies: 0.5, outcomes: { passed: 0.8, failed: 0.2 } }, { id: 'ok' }], [flow('e1', 'src', 'gate'), flow('e2', 'gate', 'ok', { on: 'passed' })])
    for (const seed of [1, 2, 3, 4, 5]) {
      const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 40, label: 'Acme, March close' }] }), { seed })
      expect(run.totals.started).toBe(40)
      expect(run.stations.gate.outcomes.passed).toBeGreaterThanOrEqual(24)
      expect(run.stations.gate.outcomes.passed).toBeLessThanOrEqual(39)
      // The lead is the first of the forty: it takes the first listed outcome and the typical time, and it alone has the start's label.
      expect(story(run, 0)).toBe('work src 0 > move e1 0 > work gate 0-10 passed > move e2 10 > work ok 10 done')
      expect(run.items.filter((item) => item.label !== undefined).map((item) => [item.id, item.label])).toEqual([[0, 'Acme, March close']])
      expect(new Set(spansOf(run, { at: 'gate', kind: 'work' }).map((span) => span.end - span.start)).size).toBeGreaterThan(30)
    }
  })

  it('test 5: a what-if`s changes come after the scenario`s own; `asDrawn` leaves out both', () => {
    const graph = graphOf(lineWithReviewer())
    const two: ScenarioChange = { target: { node: 'reviewer' }, set: { workers: 2 } }
    const six: ScenarioChange = { target: { node: 'reviewer' }, set: { workers: 6 }, from: 3 * DAY, until: 4 * DAY }
    const tried = week({ changes: [two], whatIfs: [{ id: 'w1', name: 'Six reviewers', changes: [six] }] })
    const drawn = simulate(graph, week())
    const own = simulate(graph, tried)
    const withIt = simulate(graph, tried, { whatIf: 'w1' })
    // Each of a what-if's changes holds for the whole run: its `from` and `until` are not read.
    const asOwn = simulate(graph, week({ changes: [{ target: { node: 'reviewer' }, set: { workers: 6 } }] }))
    expect(own.totals.done).toBeGreaterThan(drawn.totals.done)
    expect(withIt.totals.done).toBeGreaterThan(own.totals.done)
    expect(withIt.totals).toEqual(asOwn.totals)
    expect(withIt.marks.filter((mark) => mark.kind === 'change')).toEqual([])
    expect(simulate(graph, tried, { whatIf: 'w1', asDrawn: true }).totals).toEqual(drawn.totals)
    // A run as drawn was worked out with no what-if: it names none, and it is the run as drawn.
    const both = simulate(graph, tried, { whatIf: 'w1', asDrawn: true })
    expect(['whatIf' in both, both.id]).toEqual([false, simulate(graph, tried, { asDrawn: true }).id])
    expect(simulate(graph, tried, { asDrawn: true }).totals).toEqual(drawn.totals)
    // The same arrivals, whatever is tried.
    expect(withIt.totals.started).toBe(drawn.totals.started)
  })

  it('test 6: a closed shape starts nothing from the moment of the change and carries on after `until`; a visit under way ends', () => {
    const graph = factory([src, { id: 'a', workers: 1, takes: 60, holds: 2 }], [flow('e1', 'src', 'a')])
    const starts = [0, 90, 150, 200, 250, 300].map((when) => ({ at: { node: 'src' }, when }))
    const run = simulate(graph, scenario({ starts, changes: [{ target: { node: 'a' }, set: { hours: 'closed' }, from: 100, until: 400 }] }))
    // The visit that was under way at 100 ends at 150; nothing starts from 100 to 400; then the line moves on.
    expect(spansOf(run, { at: 'a', kind: 'work' }).map((span) => [span.start, span.end])).toEqual([[0, 60], [90, 150], [400, 460], [460, 520]])
    // `holds` still applies at its door while it is closed: two wait, the third and the fourth are turned away.
    expect(casesOf(run).map((item) => `${item.born} ${item.fate} ${item.outcome}`)).toEqual(['0 done done', '90 done done', '150 done done', '200 done done', '250 failed turnedAway', '300 failed turnedAway'])
  })

  it('test 8: a hand-off with `only` takes work of its kind alone; the others take the rest', () => {
    const graph = factory(
      [src, { id: 'sorter' }, { id: 'bugs', takes: 5 }, { id: 'rest', takes: 5 }, { id: 'alarms', takes: 5 }],
      [flow('e1', 'src', 'sorter'), flow('b', 'sorter', 'bugs', { only: 'bug' }), flow('r', 'sorter', 'rest'), flow('x', 'sorter', 'alarms', { only: 'alarm' })],
    )
    const sent = (kind: string, when: number) => ({ at: { node: 'src' }, when, kind })
    const run = simulate(graph, scenario({ starts: [sent('bug', 0), sent('task', 10), sent('alarm', 20), sent('spec', 30), sent('bug', 40)] }))
    const went = (link: string) => spansOf(run, { at: link, kind: 'move' }).map((span) => span.start)
    expect([went('b'), went('r'), went('x')]).toEqual([[0, 40], [10, 30], [20]])
    // Where no hand-off has no `only`, work of another kind has no way on and ends there.
    const strict = factory([src, { id: 'sorter' }, { id: 'bugs', takes: 5 }], [flow('e1', 'src', 'sorter'), flow('b', 'sorter', 'bugs', { only: 'bug' })])
    const ended = simulate(strict, scenario({ starts: [sent('bug', 0), sent('task', 10)] }))
    expect(casesOf(ended).map((item) => spansOf(ended, { item: item.id, kind: 'work' }).map((span) => span.at).join(' '))).toEqual(['src sorter bugs', 'src sorter'])
  })

  /** A maker whose work is flawed one time in five, a check that catches half of what is flawed and sends it back, an end. */
  const withCheck = (flaws: number) =>
    factory(
      [
        { ...src, every: 60, varies: 1 },
        { id: 'maker', workers: 0, takes: 30, varies: 0.5, flaws },
        { id: 'check', label: 'Review', workers: 0, takes: 10, catches: 0.5, cost: 1, outcomes: { approved: 1, changed: 0 } },
        { id: 'shipped', workers: 0 },
      ],
      [flow('e1', 'src', 'maker'), flow('e2', 'maker', 'check'), flow('ok', 'check', 'shipped', { on: 'approved' }), flow('redo', 'check', 'maker', { on: 'changed' })],
    )
  const escapedShare = (run: FactoryRun): number => {
    const done = casesOf(run).filter((item) => item.fate === 'done')
    return done.filter((item) => item.flawed).length / done.length
  }

  it('test 9: flawed work. With flaws 0.2 at the maker and a check that catches half, about a tenth of what is done has escaped; with the check skipped about a fifth; with no flaws none; the lead is never flawed', () => {
    const days = scenario({ load: 'stream', clock: { lasts: 4 * DAY } })
    const graph = withCheck(0.2)
    const run = simulate(graph, days)
    expect(run.totals.done).toBeGreaterThan(5000)
    // 0.2 flawed, half caught and made again: 0.1 / 0.9 of what is done.
    expect(escapedShare(run)).toBeGreaterThan(0.09)
    expect(escapedShare(run)).toBeLessThan(0.13)
    // What was caught went back to the maker; the check counts it.
    expect(run.stations.check.caught).toBe(run.stations.check.outcomes.changed)
    expect(run.stations.check.caught / run.totals.started).toBeGreaterThan(0.09)
    expect(run.stations.check.caught / run.totals.started).toBeLessThan(0.13)
    expect(run.stations.maker.caught).toBe(0)

    // The check skipped (10.6, rule 9): it catches nothing, and a fifth of what is done has escaped.
    const skip = { by: 'code' as const, workers: 0, takes: 0, varies: 0, hours: 'always' as const, outcomes: { approved: 1 }, cost: 0, costPerHour: 0, tokens: 0, fails: 0, catches: 0 }
    const skipped = simulate(graph, { ...days, changes: [{ target: { node: 'check' }, set: skip }] })
    expect(escapedShare(skipped)).toBeGreaterThan(0.18)
    expect(escapedShare(skipped)).toBeLessThan(0.22)
    expect(skipped.stations.check.caught).toBe(0)
    expect(skipped.totals.cost).toBe(0)

    // No flaws: nothing escapes and nothing is caught, whatever the check could catch.
    const clean = simulate(withCheck(0), days)
    expect(clean.items.some((item) => item.flawed)).toBe(false)
    expect(clean.stations.check.caught).toBe(0)

    // The lead is never flawed, alone or in a load, however often the maker gets it wrong.
    const always = withCheck(1)
    expect(simulate(always, days, { part: 'lead' }).items.some((item) => item.flawed)).toBe(false)
    const load = simulate(always, scenario({ load: 'stream', clock: { lasts: HOUR } }))
    expect(load.items[0].flawed).toBeUndefined()
    expect(casesOf(load).slice(1).every((item) => item.flawed === true || item.fate === 'open')).toBe(true)
  })

  it('test 9: a copy carries the flaw, what leaves a join is flawed when a part is, and a person behind an inbox catches it for the caller', () => {
    const split = factory(
      [{ ...src, every: 60, varies: 1 }, { id: 'maker', workers: 0, takes: 30, flaws: 1, sends: 'all' }, { id: 'left', workers: 0, takes: 5 }, { id: 'right', workers: 0, takes: 9 }, { id: 'join', workers: 0, joins: true }, { id: 'end', workers: 0 }],
      [flow('e1', 'src', 'maker'), flow('l', 'maker', 'left'), flow('r', 'maker', 'right'), flow('lj', 'left', 'join'), flow('rj', 'right', 'join'), flow('je', 'join', 'end')],
    )
    const fanned = simulate(split, scenario({ load: 'stream', clock: { lasts: HOUR } }))
    const copies = fanned.items.filter((item) => item.parent !== null && !item.call)
    expect(copies.length).toBeGreaterThan(20)
    // Every copy of work that is not the lead's is flawed, and so is what goes on from the join.
    expect(copies.filter((item) => item.case !== 0).every((item) => item.flawed === true)).toBe(true)
    expect(casesOf(fanned).filter((item) => item.case !== 0 && item.fate === 'done').every((item) => item.flawed === true)).toBe(true)
    expect(fanned.items.filter((item) => item.case === 0).some((item) => item.flawed)).toBe(false)

    // The step asks an inbox that a reviewer serves, and has a way on for what the reviewer finds.
    const asked = factory(
      [
        { ...src, every: 120, varies: 1 },
        { id: 'maker', workers: 0, takes: 30, flaws: 1 },
        { id: 'step', workers: 0, takes: 20 },
        { id: 'inbox', role: 'wait' },
        { id: 'reviewer', workers: 0, takes: 60, catches: 0.5, outcomes: { approved: 1, rejected: 0 } },
        { id: 'sent', workers: 0 },
        { id: 'binned', workers: 0 },
      ],
      [flow('e1', 'src', 'maker'), flow('e2', 'maker', 'step'), call('ask', 'step', 'inbox', { carries: 'approval' }), flow('serve', 'inbox', 'reviewer'), flow('ok', 'step', 'sent'), flow('no', 'step', 'binned', { on: 'rejected' })],
    )
    const run = simulate(asked, scenario({ load: 'stream', clock: { lasts: DAY } }))
    const rest = run.totals.started - 1
    expect(rest).toBeGreaterThan(600)
    // Half of the flawed work is caught behind the call: the answer carries "rejected" back, and the step takes that way.
    expect(run.stations.reviewer.caught / rest).toBeGreaterThan(0.44)
    expect(run.stations.reviewer.caught / rest).toBeLessThan(0.56)
    expect(run.stations.reviewer.outcomes.rejected).toBe(run.stations.reviewer.caught)
    expect(spansOf(run, { at: 'no', kind: 'move' }).length).toBe(run.stations.reviewer.caught)
    // A call's own item is never flawed.
    expect(run.items.filter((item) => item.call).some((item) => item.flawed)).toBe(false)
  })

  /** How often a call went out along a connector. */
  const callsAlong = (run: FactoryRun, link: string): number => spansOf(run, { at: link, kind: 'move' }).filter((span) => !span.back).length
  /** A run as its times and sums, whatever order its calls were made in: the end to the second, the cost to the cent, the tokens. */
  const sums = (run: FactoryRun) => [Math.round(run.ended), Math.round(run.totals.cost * 100), run.totals.tokens, run.totals.done]

  it('test 10: T3. The told "Ticket to merged pull request" takes, to the second, and costs, to the cent, what the same ticket does untold in a run of the lead', () => {
    const graph = graphOf(ticketToPr())
    // The plain path: the ticket, a note, the model through the gateway, a tool, the pull request, CI green, two reviews, merged.
    const plain = toldTicketSteps.filter((step) => !['s8', 's9', 's10'].includes(step.id))
    const untold = simulate(graph, scenario(), { part: 'lead' })
    const told = simulate(graph, scenario({ steps: plain }), { part: 'lead' })
    expect(told.marks).toEqual([])
    expect(checkScenario(graph, scenario({ steps: plain }))).toEqual([])
    expect(sums(told)).toEqual(sums(untold))
    expect(told.totals.cost).toBeGreaterThan(1)
    // Every call its connectors ask for, as often as they say, like any other visit: 2 notes, 8 model calls (each
    // passed on by the gateway), 6 tools. As built only the four calls the steps name were made.
    for (const link of ['e2', 'e4', 'e5', 'e6']) expect(callsAlong(told, link)).toBe(callsAlong(untold, link))
    expect(['e2', 'e4', 'e5', 'e6'].map((link) => callsAlong(told, link))).toEqual([2, 8, 8, 6])
    // Every visit takes what it takes untold, shape by shape.
    const worked = (run: FactoryRun) => Object.fromEntries(Object.entries(run.stations).map(([id, totals]) => [id, [totals.arrived, totals.finished, Math.round(totals.worked), Math.round(totals.cost * 100)]]))
    expect(worked(told)).toEqual(worked(untold))
    expect(worked(told)).toMatchObject({ agent: [1, 1, 662, 90], gateway: [8, 8, 48, 0], model: [8, 8, 48, 24], tools: [6, 6, 12, 0], conversation: [2, 2, 2, 0] })

    // A step that names a call has the first call along its connector, in the order of the steps, in a beat of its own.
    const out = spansOf(told, { kind: 'move' }).filter((span) => !span.back)
    expect(out.slice(0, 5).map((span) => `${span.at} ${span.step}`)).toEqual(['e1 s1', 'e2 s2', 'e4 s3', 'e5 s4', 'e6 s5'])
    // The calls no step names, and the repeats, ride in the step that is on the stage when they happen.
    const rest = out.slice(5, 5 + 20)
    expect(rest.map((span) => span.at).join(' ')).toBe('e2 e4 e5 e6 e4 e5 e6 e4 e5 e6 e4 e5 e6 e4 e5 e6 e4 e5 e4 e5')
    expect(new Set(rest.map((span) => span.step))).toEqual(new Set(['s5']))
    expect(out[25]).toMatchObject({ at: 'e7', step: 's6' })
    // In a load the told lead is the piece of work it is alone: the same calls, the same cost.
    const load = simulate(graph, scenario({ load: 'stream', steps: plain, clock: { lasts: DAY } }))
    const lead = readRun(load, graph).cases()[0]
    expect([lead.lead, Math.round(lead.cost * 100), lead.tokens]).toEqual([true, Math.round(untold.totals.cost * 100), untold.totals.tokens])
  })

  it('test 10: T3. A call made in six visits of ten is made by the lead, told or not, and one made in four of ten is not, unless a step names it; a doorway on the way and a visit that crashes change nothing', () => {
    const shapes: ShapeSpec[] = [
      src,
      { id: 'agent', takes: 100, cost: 1, tokens: 500 },
      { id: 'often', takes: 7, cost: 0.11 },
      { id: 'seldom', takes: 9, cost: 0.13 },
      { id: 'inside', workers: 1, inside: 'in' },
      { id: 'end', takes: 6, cost: 0.2, fails: 0.6 },
    ]
    const connectors: ConnectorSpec[] = [
      flow('e1', 'src', 'agent'),
      call('c6', 'agent', 'often', { share: 0.6, times: 3 }),
      call('c4', 'agent', 'seldom', { share: 0.4 }),
      flow('e2', 'agent', 'inside'),
      flow('e3', 'inside', 'end'),
    ]
    const inner = { in: { shapes: [{ id: 'i1', role: 'source' as const, by: 'system' as const }, { id: 'i2', takes: 30, cost: 0.5 }, { id: 'tool', takes: 3, cost: 0.07 }], connectors: [flow('i', 'i1', 'i2'), call('it', 'i2', 'tool', { times: 2 })] } }
    const graph = factory(shapes, connectors, inner)
    const step = (id: string, edge: string): ScenarioStep => ({ id, hops: [{ edge }], say: `Step ${id}.` })
    const untold = simulate(graph, scenario(), { part: 'lead' })
    // 100 s and three calls of 7 s; 30 s and two calls of 3 s inside; 6 s, of which the half before the crash is worked twice.
    expect(sums(untold)).toEqual([100 + 21 + 30 + 6 + 3 + 6, Math.round((1 + 0.33 + 0.5 + 0.14 + 0.4) * 100), 500, 1])
    expect([callsAlong(untold, 'c6'), callsAlong(untold, 'c4'), callsAlong(untold, 'inside/it')]).toEqual([3, 0, 2])
    expect(untold.marks.map((mark) => mark.kind)).toEqual(['crash'])

    // Told along the hand-offs only: no call is named, and every call is made; the inside runs by itself (T7).
    const outside = simulate(graph, scenario({ steps: [step('s1', 'e1'), step('s2', 'e2'), step('s3', 'e3')] }), { part: 'lead' })
    expect(sums(outside)).toEqual(sums(untold))
    expect([callsAlong(outside, 'c6'), callsAlong(outside, 'c4'), callsAlong(outside, 'inside/it')]).toEqual([3, 0, 2])
    expect(outside.marks.map((mark) => mark.kind)).toEqual(['crash'])
    // With the call named that is made most often: the same, with its first call in the step.
    const named = simulate(graph, scenario({ steps: [step('s1', 'e1'), step('s2', 'c6'), step('s3', 'e2'), step('s4', 'e3')] }), { part: 'lead' })
    expect(sums(named)).toEqual(sums(untold))
    expect(spansOf(named, { at: 'c6', kind: 'move' }).filter((span) => !span.back).map((span) => span.step)).toEqual(['s2', 's2', 's2'])
    // A step that names the call that is seldom made has it made (T1): that one call more, and nothing else.
    const forced = simulate(graph, scenario({ steps: [step('s1', 'e1'), step('s2', 'c4'), step('s3', 'e2'), step('s4', 'e3')] }), { part: 'lead' })
    expect([callsAlong(forced, 'c6'), callsAlong(forced, 'c4')]).toEqual([3, 1])
    expect(sums(forced)).toEqual([sums(untold)[0] + 9, sums(untold)[1] + 13, 500, 1])
    expect(spansOf(forced, { at: 'agent', kind: 'work' }).map((span) => Math.round(span.end - span.start))).toEqual([100 + 21 + 9])
  })

  /** The lead's own path, kept as a story the product's one way (9.6) and told again. */
  const keep = (spec: Pick<CaseSpec, 'shapes' | 'connectors' | 'inner'>, asked: Scenario) => {
    const doc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
    const graph = readFactory(doc)
    const untold = simulate(graph, { ...asked, steps: [] }, { part: 'lead' })
    const steps = stepsFromRun(doc, graph, untold, readRun(untold, graph))
    return { graph, untold, steps, told: simulate(graph, { ...asked, steps }, { part: 'lead' }) }
  }
  /** Every call with the moment it went out. */
  const sent = (run: FactoryRun): string[] => spansOf(run, { kind: 'move' }).filter((span) => !span.back && run.items[span.item].call).map((span) => `${span.at} ${Math.round(span.start)}`)
  /** The steps of a kept path, by their connectors. */
  const hopsOf = (steps: readonly ScenarioStep[]): string[] => steps.map((step) => step.hops.map((hop) => hop.edge).join('+'))

  it('test 10: T3. Keeping a path as a story changes no time and no sum where the order of a visit`s calls is the sum: a try that is made again after a crash, an answer that waits for Monday', () => {
    // A visit that crashes half-way and starts again (R14), with a cheap call made three times and a dear one made
    // once: 100 s in five stretches of 20 s. The try that crashed made two of the cheap calls; the second makes all four.
    const crash = keep(
      {
        shapes: [src, { id: 'agent', by: 'agent', takes: 100, cost: 0.5, fails: 0.5 }, { id: 'tools', takes: 2, cost: 1 }, { id: 'model', takes: 6, cost: 10 }, { id: 'end' }],
        connectors: [flow('e1', 'src', 'agent'), call('cTools', 'agent', 'tools', { times: 3 }), call('cModel', 'agent', 'model'), flow('e2', 'agent', 'end')],
      },
      scenario(),
    )
    expect(crash.steps.map((step) => step.hops.map((hop) => hop.edge).join('+'))).toEqual(['e1', 'cTools', 'cModel', 'e2'])
    expect([crash.untold.ended, crash.untold.totals.cost]).toEqual([54 + 112, 5 + 10 + 2 * 0.5])
    expect(sent(crash.untold)).toEqual(['cTools 20', 'cTools 42', 'cTools 74', 'cTools 96', 'cTools 118', 'cModel 140'])
    expect(sent(crash.told)).toEqual(sent(crash.untold))
    expect([crash.told.ended, crash.told.totals.cost, crash.told.totals.tokens]).toEqual([crash.untold.ended, crash.untold.totals.cost, crash.untold.totals.tokens])
    expect(crash.told.marks.map((mark) => mark.kind)).toEqual(['crash'])
    // The story's calls are in their steps; the repeats ride in the step on the stage when they happen.
    expect(spansOf(crash.told, { kind: 'move' }).filter((span) => !span.back).map((span) => `${span.at} ${crash.steps.findIndex((step) => step.id === span.step) + 1}`)).toEqual(['e1 1', 'cTools 2', 'cTools 2', 'cTools 2', 'cTools 2', 'cTools 2', 'cModel 3', 'e2 4'])

    // "Every email, filtered, answered", one mail on a Saturday at noon: the approval waits for Monday, among calls made several times.
    const weekend = keep(emails(), scenario({ clock: { day: 5, hour: 12 } }))
    expect(weekend.untold.ended).toBeGreaterThan(DAY)
    expect(weekend.told.marks.filter((mark) => mark.kind === 'problem')).toEqual([])
    expect(sent(weekend.told)).toEqual(sent(weekend.untold))
    expect(sums(weekend.told)).toEqual(sums(weekend.untold))
    // On a Monday morning, where nothing waits, the same.
    const monday = keep(emails(), scenario())
    expect(sent(monday.told)).toEqual(sent(monday.untold))
    expect(sums(monday.told)).toEqual(sums(monday.untold))
  })

  it('test 10: T3. Keeping a path as a story changes no time and no sum at a fork whose lanes both call: the story orders the calls, not the work', () => {
    // Two lanes at once: the quick one asks a tool half-way through its 100 s, the slow one half-way through its
    // 300 s, on a computer paid by the hour. Told, the slow lane's call step comes second; its work does not wait.
    const lanes = (quick: number, reads = false): Pick<CaseSpec, 'shapes' | 'connectors'> => ({
      shapes: [
        src,
        { id: 'fork', by: 'code', sends: 'all' },
        { id: 'quick', by: 'agent', takes: quick, cost: 0.5 },
        { id: 'slow', by: 'agent', takes: 300, cost: 0.5, costPerHour: 36 },
        { id: 'tool', takes: 2, cost: 1 },
        ...(reads ? [{ id: 'store', takes: 1 }] : []),
        { id: 'join', by: 'code', joins: true },
        { id: 'end' },
      ],
      connectors: [
        flow('in', 'src', 'fork'),
        flow('a', 'fork', 'quick'),
        flow('b', 'fork', 'slow'),
        call('x', 'quick', 'tool'),
        ...(reads ? [call('z', 'slow', 'store')] : []),
        call('y', 'slow', 'tool'),
        flow('aj', 'quick', 'join'),
        flow('bj', 'slow', 'join'),
        flow('out', 'join', 'end'),
      ],
    })
    const fork = keep(lanes(100), scenario())
    expect(hopsOf(fork.steps)).toEqual(['in', 'a+b', 'x', 'y', 'aj+bj', 'out'])
    expect(sent(fork.untold)).toEqual(['x 50', 'y 150'])
    expect(sums(fork.untold)).toEqual([302, 602, 0, 1])
    expect(sent(fork.told)).toEqual(sent(fork.untold))
    expect(sums(fork.told)).toEqual(sums(fork.untold))
    // The slow lane works from the moment it arrives, while the story is still at the quick lane's call.
    expect(spansOf(fork.told, { at: 'slow', kind: 'work' }).map((span) => `${span.start}-${span.end}`)).toEqual(['0-302'])
    expect(fork.told.marks).toEqual([])

    // The slow lane reads a store before it asks the tool, and the quick lane asks later than both (at 200 of its
    // 400 s). With the read's step taken out of the story the read is a call no step names: it keeps its place in
    // the plan and goes out while the slow lane waits for its turn, as it does untold.
    const read = keep(lanes(400, true), scenario())
    expect(hopsOf(read.steps)).toEqual(['in', 'a+b', 'z', 'x', 'y', 'bj+aj', 'out'])
    expect(sent(read.untold)).toEqual(['z 100', 'x 200', 'y 201'])
    expect(sent(read.told)).toEqual(sent(read.untold))
    expect(sums(read.told)).toEqual(sums(read.untold))
    const thinned = simulate(read.graph, scenario({ steps: read.steps.filter((step) => step.hops[0].edge !== 'z') }), { part: 'lead' })
    expect(sent(thinned)).toEqual(sent(read.untold))
    expect(sums(thinned)).toEqual(sums(read.untold))
    expect(thinned.marks).toEqual([])
  })

  it('test 10: R19. Keeping a path as a story changes no time and no sum where the lead goes round and gives up at its fourth arrival; a step that takes the work on is still a forced choice', () => {
    // An agent whose work fails its check goes round: a single piece of work comes to it three times and gives up
    // at its door the fourth (R19), which leaves a wait of no length there (R12).
    const shapes: ShapeSpec[] = [src, { id: 'agent', by: 'agent', takes: 100, cost: 1 }, { id: 'checks', by: 'code', takes: 20, outcomes: { failed: 0.6, passed: 0.4 } }, { id: 'end' }, { id: 'person', by: 'code', takes: 300 }]
    const round = [flow('e1', 'src', 'agent'), flow('e2', 'agent', 'checks'), flow('back', 'checks', 'agent', { on: 'failed' }), flow('ok', 'checks', 'end', { on: 'passed' })]
    const atAgent = (run: FactoryRun): string[] => spansOf(run, { at: 'agent' }).filter((span) => span.kind !== 'move').map((span) => `${span.kind} ${span.start}-${span.end} ${span.outcome}`)
    const problems = (run: FactoryRun): string[] => run.marks.filter((mark) => mark.kind === 'problem').map((mark) => mark.say)
    const fourth = ['work 0-100 done', 'work 120-220 done', 'work 240-340 done', 'wait 360-360 gaveUp']

    // What gave up is handed to a person: the story's last step asks for `gaveUp`, and the lead gives up at the door told as untold.
    const handed = keep({ shapes, connectors: [...round, flow('quit', 'agent', 'person', { on: 'gaveUp' })] }, scenario())
    expect(hopsOf(handed.steps)).toEqual(['e1', 'e2', 'back', 'e2', 'back', 'e2', 'back', 'quit'])
    expect(sums(handed.untold)).toEqual([660, 300, 0, 1])
    expect(atAgent(handed.untold)).toEqual(fourth)
    expect(sums(handed.told)).toEqual(sums(handed.untold))
    expect(atAgent(handed.told)).toEqual(fourth)
    expect(problems(handed.told)).toEqual(problems(handed.untold))
    expect(problems(handed.told)).toHaveLength(1)
    expect(spansOf(handed.told, { at: 'quit', kind: 'move' }).map((span) => span.step)).toEqual([handed.steps[7].id])

    // Nothing takes what gave up: the journey ends at the agent's door, failed, and the story ends there with it.
    const ends = keep({ shapes, connectors: round }, scenario())
    expect(hopsOf(ends.steps)).toEqual(['e1', 'e2', 'back', 'e2', 'back', 'e2', 'back'])
    expect([sums(ends.untold), ends.untold.totals.failed]).toEqual([[360, 300, 0, 0], 1])
    expect([sums(ends.told), ends.told.totals.failed]).toEqual([sums(ends.untold), 1])
    expect(atAgent(ends.told)).toEqual(fourth)
    expect(problems(ends.told)).toEqual(problems(ends.untold))

    // The person hands it back to the agent it gave up at: there its journey ends for good, told as untold.
    const again = keep({ shapes, connectors: [...round, flow('quit', 'agent', 'person', { on: 'gaveUp' }), flow('retry', 'person', 'agent')] }, scenario())
    expect(hopsOf(again.steps).slice(-2)).toEqual(['quit', 'retry'])
    expect([sums(again.told), again.told.totals.failed]).toEqual([sums(again.untold), 1])
    expect(problems(again.told)).toEqual(problems(again.untold))
    expect(problems(again.told)).toHaveLength(2)
    const step = (id: string, edge: string): ScenarioStep => ({ id, hops: [{ edge }], say: `Step ${id}.` })
    // The story goes on when its lead has ended at a door: a step that sends new work is still taken.
    const goesOn = scenario({ steps: [...again.steps, step('new', 'e1')] })
    expect(checkScenario(again.graph, goesOn).filter((problem) => problem.code === 'stepCannotHappen')).toEqual([])
    const after = simulate(again.graph, goesOn, { part: 'lead' })
    expect(spansOf(after, { at: 'e1', kind: 'move' }).map((span) => span.step)).toEqual([again.steps[0].id, 'new'])
    expect([Math.round(after.ended), after.totals.done, after.totals.failed]).toEqual([760, 1, 1])

    // T1: a story that takes the work on from the agent a fourth time is a forced choice. The visit is made, and no one gives up.
    const forced = simulate(handed.graph, scenario({ steps: ['e1', 'e2', 'back', 'e2', 'back', 'e2', 'back', 'e2', 'ok'].map((edge, index) => step(`s${index + 1}`, edge)) }), { part: 'lead' })
    expect(sums(forced)).toEqual([480, 400, 0, 1])
    expect(atAgent(forced)).toEqual(['work 0-100 done', 'work 120-220 done', 'work 240-340 done', 'work 360-460 done'])
    expect(forced.marks).toEqual([])
  })

  it('test 20: T7. On "a doorway", a story whose steps stay outside takes, to the second, and costs, to the cent, what the same work does untold; a story that goes inside the second doorway is told there and runs the first by itself', () => {
    const graph = graphOf(doorway())
    const step = (id: string, edge: string, diagram?: string): ScenarioStep => ({ id, hops: [diagram ? { edge, diagram } : { edge }], say: `Step ${id}.` })
    const untold = simulate(graph, scenario(), { part: 'lead' })
    const outside = simulate(graph, scenario({ steps: [step('s1', 'd1'), step('s2', 'd2'), step('s3', 'd3')] }), { part: 'lead' })
    expect([untold.ended, untold.totals.cost]).toEqual([120, 4])
    expect([outside.ended, outside.totals.cost, outside.totals.done]).toEqual([120, 4, 1])
    expect(outside.marks).toEqual([])
    // The same spans in the same places at the same moments, with what each cost: only the steps are new.
    const plain = (run: FactoryRun) => run.spans.map((span) => `${span.kind} ${span.at} ${span.start}-${span.end} ${span.outcome ?? ''} ${span.cost ?? ''}`)
    expect(plain(outside)).toEqual(plain(untold))
    // What happens inside rides in the beat of the step that brought the work to the doorway.
    expect(spansOf(outside, { at: 'first/i1' }).map((span) => span.step)).toEqual(['s1'])
    expect(spansOf(outside, { at: 'second/i2' }).map((span) => span.step)).toEqual(['s2'])

    // Two doorways share the inner diagram "in": the story goes inside the second only.
    const steps = [step('s1', 'd1'), step('s2', 'd2'), step('s3', 'i1', 'in'), step('s4', 'i2', 'in'), step('s5', 'd3')]
    const inside = simulate(graph, scenario({ steps }), { part: 'lead' })
    expect(inside.marks).toEqual([])
    expect(checkScenario(graph, scenario({ steps }))).toEqual([])
    expect(spansOf(inside, { kind: 'move' }).map((span) => `${span.at} ${span.start} ${span.step}`)).toEqual(['d1 0 s1', 'first/i1 0 s1', 'first/i2 40 s1', 'd2 60 s2', 'second/i1 60 s3', 'second/i2 100 s4', 'd3 120 s5'])
    expect([inside.ended, inside.totals.cost]).toEqual([120, 4])
    // In a load the told lead still runs the inside by itself, in line with the rest.
    const load = simulate(graph, scenario({ load: 'stream', steps, clock: { lasts: HOUR } }))
    expect(spansOf(load, { kind: 'move' }).filter((span) => span.case === 0).map((span) => `${span.at} ${span.step}`)).toEqual(['d1 s1', 'first/i1 s1', 'first/i2 s1', 'd2 s2', 'second/i1 s3', 'second/i2 s4', 'd3 s5'])
  })
})
