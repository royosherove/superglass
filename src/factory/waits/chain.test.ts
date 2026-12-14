import { describe, expect, it } from 'vitest'
import { scenariosOf } from '../../model/factory'
import type { FactoryRun, RunSpan, Seconds, StationId } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { countingList } from '../../testing/countingList'
import { readFactory, readRun, simulate, startSimulation } from '../engine'
import type { FactoryGraph, RunReader } from '../engine'
import { closedByChange, heldByTimer, WAIT_CASES, waitingPlace } from '../engine/testcases'
import type { ScenarioSpec, WaitCase } from '../engine/testcases'
import { DAY, factory, factoryDoc, HOUR, scenario } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import { THRESHOLDS } from '../findings'
import { heldLongest, indexesMade, waitingAt, worthTelling } from './chain'
import type { Stop, Wait, Waiting } from './types'

/**
 * The reader of what work waits for (ai-factory-toc.md, T2.1, T2.3, T9.1), on records the product's engine makes:
 * the engine's fixtures, a reason each (`WAIT_CASES`), a few factories of this file's own where a row needs a
 * second moment, and the examples as they ship.
 */

interface Made {
  run: FactoryRun
  graph: FactoryGraph
  reader: RunReader
}

function made(spec: Pick<WaitCase, 'shapes' | 'connectors' | 'inner' | 'scenario'>, more: ScenarioSpec = {}): Made {
  const graph = factory(spec.shapes, spec.connectors, spec.inner)
  const run = simulate(graph, scenario({ ...spec.scenario, ...more, clock: { ...spec.scenario.clock, ...more.clock } }))
  return { run, graph, reader: readRun(run, graph) }
}

function at(one: Made, time: Seconds, opts?: Parameters<typeof waitingAt>[4]): Waiting {
  return waitingAt(one.run, one.graph, one.reader, time, opts)
}

/** T2.3, "On what is blocked": the shapes at which work waits for something elsewhere. */
function waitsElsewhere(waiting: Waiting): StationId[] {
  return [...new Set(waiting.waits.filter((wait) => wait.end !== wait.at).map((wait) => wait.at))].sort()
}

/** T2.3, "On what blocks it": the shapes at the end of a chain. */
function holdsUp(waiting: Waiting): StationId[] {
  return waiting.stops.map((stop) => stop.at).sort()
}

function waitAt(waiting: Waiting, where: StationId, cause?: Wait['cause']): Wait {
  const found = waiting.waits.filter((wait) => wait.at === where && (cause === undefined || wait.cause === cause))
  expect(found, `one wait at ${where}${cause ? ` (${cause})` : ''}`).toHaveLength(1)
  return found[0]
}

function stopAt(waiting: Waiting, where: StationId): Stop {
  const found = waiting.stops.filter((stop) => stop.at === where)
  expect(found, `one stop at ${where}`).toHaveLength(1)
  return found[0]
}

/** A run of an example as it ships: the scenario by its name, its load. */
function example(sample: string, name: string): Made {
  const doc = loadSample(sample)
  if (!doc) throw new Error(`no example ${sample}`)
  const graph = readFactory(doc)
  const told = scenariosOf(doc).find((one) => one.name === name)
  if (!told) throw new Error(`${sample} has no scenario "${name}"`)
  const run = simulate(graph, told, { part: 'load' })
  return { run, graph, reader: readRun(run, graph) }
}

/* -------------------------------------------------------- every reason work can wait */

describe('every reason work can wait (T2.3), on the engine\'s fixtures', () => {
  it.each(Object.entries(WAIT_CASES))('%s: the shapes that wait and the shapes that hold work up are the two columns of the table', (_name, make) => {
    const spec = make()
    const waiting = at(made(spec), spec.time)
    expect(waitsElsewhere(waiting), `${spec.reason}: waits`).toEqual([...spec.waits].sort())
    expect(holdsUp(waiting), `${spec.reason}: holds work up`).toEqual([...spec.holdsUp].sort())
    // Every wait that has an end has its stop, and a stop counts each piece of work once.
    for (const wait of waiting.waits) if (wait.end !== null) expect(holdsUp(waiting)).toContain(wait.end)
    for (const stop of waiting.stops) {
      const cases = new Set(waiting.waits.filter((wait) => wait.end === stop.at).flatMap((wait) => wait.cases))
      if (stop.cause !== 'budget') expect(stop.cases, `the pieces of work that wait for ${stop.at}`).toBe(cases.size)
    }
  })

  it('in line, every place taken: the shape itself holds work up, with who has its place and when it comes free', () => {
    const waiting = at(made(WAIT_CASES.waitInLine()), 50)
    expect(waiting).toEqual({
      time: 50,
      waits: [{ at: 'desk', cause: 'full', line: true, cases: [1, 2], since: 0, keeps: [], end: 'desk', via: [], through: [], ends: 'at', until: 100, then: 'desk', guess: false, standing: 2 }],
      stops: [{ at: 'desk', cause: 'full', cases: 2, from: ['desk'], has: [0], ends: 'at', until: 100, free: 100, standing: 2 }],
    })
  })

  it('in line at a shape outside its hours: closed, until the hour it opens', () => {
    // Eight requests straight to a reviewer who keeps office hours, on a Friday at 16:00: two are left at 17:00.
    const spec = waitingPlace()
    const one = made({
      shapes: spec.shapes.filter((shape) => shape.id !== 'inbox'),
      connectors: [
        { id: 'a', from: 'src', to: 'reviewer' },
        { id: 'b', from: 'reviewer', to: 'out' },
      ],
      scenario: spec.scenario,
    })
    const waiting = at(one, 20 * HOUR)
    expect(waiting.waits).toEqual([
      { at: 'reviewer', cause: 'closed', line: true, cases: [6, 7], since: 0, keeps: [], end: 'reviewer', via: [], through: [], ends: 'at', until: 65 * HOUR, then: 'reviewer', guess: false, standing: 2 },
    ])
    expect(waiting.stops).toEqual([{ at: 'reviewer', cause: 'closed', cases: 2, from: ['reviewer'], has: [], ends: 'at', until: 65 * HOUR, free: null, standing: 2 }])
    // By day the same shape is full: both are true of it, in turn (T2.2).
    const friday = at(one, 300)
    expect(stopAt(friday, 'reviewer')).toMatchObject({ cause: 'full', cases: 7, has: [0], free: 600 })
  })

  it('in line at a shape closed by a change: closed, until the change ends', () => {
    const waiting = at(made(closedByChange()), 500)
    expect(waiting.waits).toEqual([
      { at: 'gate', cause: 'closed', line: true, cases: [1, 2], since: 200, keeps: [], end: 'gate', via: [], through: [], ends: 'at', until: 1000, then: 'gate', guess: false, standing: 2 },
    ])
    expect(stopAt(waiting, 'gate')).toEqual({ at: 'gate', cause: 'closed', cases: 2, from: ['gate'], has: [], ends: 'at', until: 1000, free: null, standing: 2 })
  })

  it('in line, every place kept by work that itself waits: the line waits, and its chain is the chain of the work that has the places', () => {
    const waiting = at(made(WAIT_CASES.askKeepsPlace()), 19 * HOUR)
    const line = waitAt(waiting, 'lead', 'full')
    expect(line).toMatchObject({ line: true, cases: [1], keeps: [], end: 'person', via: ['ask', 'serve'], through: ['inbox'], ends: 'at', until: 64 * HOUR })
    // One piece of work is counted once at the end of the chain: the asker and its ask are one, and the one in line is the second.
    expect(stopAt(waiting, 'person')).toMatchObject({ cause: 'closed', cases: 2, from: ['lead', 'inbox'], until: 64 * HOUR })
  })

  it('in a waiting place: whoever serves it, closed by night and full by day', () => {
    const one = made(waitingPlace())
    const night = at(one, 20 * HOUR)
    expect(night.waits).toEqual([
      { at: 'inbox', cause: 'closed', line: true, cases: [6, 7], since: 0, keeps: [], end: 'reviewer', via: ['serve'], through: [], ends: 'at', until: 65 * HOUR, then: 'reviewer', guess: false, standing: 2 },
    ])
    expect(night.stops).toEqual([{ at: 'reviewer', cause: 'closed', cases: 2, from: ['inbox'], has: [], ends: 'at', until: 65 * HOUR, free: null, standing: 2 }])
    const day = at(one, 300)
    expect(waitAt(day, 'inbox')).toMatchObject({ cause: 'full', line: true, cases: [1, 2, 3, 4, 5, 6, 7], end: 'reviewer', via: ['serve'], until: 600, then: 'reviewer' })
    expect(stopAt(day, 'reviewer')).toEqual({ at: 'reviewer', cause: 'full', cases: 7, from: ['inbox'], has: [0], ends: 'at', until: 600, free: 600, standing: 7 })
  })

  it('held for a machine: the sign stands on the lender, across the uses connector, and the work keeps its place', () => {
    const waiting = at(made(WAIT_CASES.waitForMachine()), 50)
    expect(waiting).toEqual({
      time: 50,
      waits: [{ at: 'agent', cause: 'machine', line: false, cases: [1, 2], since: 0, keeps: ['agent'], end: 'computer', via: ['u'], through: [], ends: 'at', until: 100, then: 'agent', guess: false, standing: 2 }],
      stops: [{ at: 'computer', cause: 'machine', cases: 2, from: ['agent'], has: [0], ends: 'at', until: 100, free: 100, standing: 2 }],
    })
  })

  it('the machine\'s rule, H > L - V, at a moment when a unit is starting: the work whose unit only starts is not in the lender\'s count', () => {
    const one = made(WAIT_CASES.machineStarts())
    // At 20 s three are held, none is in use and none is free: the computer starts for the first, two wait for it.
    const first = at(one, 20, { least: 1 })
    expect(first.waits).toEqual([
      { at: 'agent', cause: 'machine', line: false, cases: [1, 2], since: 0, keeps: ['agent'], end: 'computer', via: ['u'], through: [], ends: 'at', until: 180, then: 'agent', guess: false, standing: 2 },
      { at: 'agent', cause: 'machine', line: false, cases: [0], since: 0, keeps: ['agent'], end: null, via: ['u'], through: ['computer'], ends: 'at', until: 40, then: 'agent', guess: false, standing: 1 },
    ])
    expect(first.stops).toEqual([{ at: 'computer', cause: 'machine', cases: 2, from: ['agent'], has: [], ends: 'at', until: 180, free: null, standing: 2 }])
    // The sign on the lender does not blink off at a start: it is there with its count while a unit starts (check 4 of T12).
    expect(stopAt(at(one, 20), 'computer').cases).toBe(2)
    // At 160 s the second's computer starts and the third waits; at 300 s the third's starts and nobody waits.
    const second = at(one, 160, { least: 1 })
    expect(second.waits.map((wait) => [wait.cases, wait.end])).toEqual([
      [[1], null],
      [[2], 'computer'],
    ])
    expect(stopAt(second, 'computer').cases).toBe(1)
    const third = at(one, 300, { least: 1 })
    expect(third.waits.map((wait) => [wait.cases, wait.end, wait.through])).toEqual([[[2], null, ['computer']]])
    expect(third.stops).toEqual([])
  })

  it('held for an answer, the call lets go: the asker waits, keeps nothing, and its chain ends where its ask\'s does', () => {
    const one = made(WAIT_CASES.askLetsGo())
    const waiting = at(one, 19 * HOUR)
    expect(waiting.waits).toEqual([
      { at: 'lead', cause: 'answer', line: false, cases: [0, 1], since: 30, keeps: [], end: 'person', via: ['ask', 'serve'], through: ['inbox'], ends: 'at', until: 64 * HOUR, then: 'person', guess: false, standing: 2 },
      { at: 'inbox', cause: 'closed', line: true, cases: [0, 1], since: 30, keeps: [], end: 'person', via: ['serve'], through: [], ends: 'at', until: 64 * HOUR, then: 'person', guess: false, standing: 2 },
    ])
    expect(waiting.stops).toEqual([{ at: 'person', cause: 'closed', cases: 2, from: ['lead', 'inbox'], has: [], ends: 'at', until: 64 * HOUR, free: null, standing: 2 }])
    // On Monday at 09:01 somebody is answering the first: nothing is in its way but time (the tie ends in a dot).
    const monday = at(one, 64 * HOUR + 60)
    const answered = monday.waits.find((wait) => wait.at === 'lead' && wait.cases.includes(0))
    expect(answered).toMatchObject({ cause: 'answer', line: false, end: null, via: ['ask', 'serve'], through: ['inbox', 'person'], keeps: [] })
    // The second's ask still stands in the inbox: the person is at work on the first, so every place is taken.
    expect(monday.waits.find((wait) => wait.at === 'inbox')).toMatchObject({ cause: 'full', cases: [1], end: 'person' })
    expect(stopAt(monday, 'person')).toMatchObject({ cause: 'full', cases: 1, has: [0] })
  })

  it('an ask that is being answered, where it went through a tool that keeps its place: the way ends where somebody is at work on it, not at the tool', () => {
    // The reference's Mail agent in small: the agent lets go and asks a tool, which keeps its place (the record says
    // it works) while its own ask goes by the inbox to the person.
    const one = made({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        { id: 'mail', by: 'agent', workers: 1, takes: 60 },
        { id: 'tool', by: 'code', takes: 4 },
        { id: 'inbox', role: 'wait', by: 'system' },
        { id: 'person', by: 'person', workers: 1, takes: 300 },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'mail' },
        { id: 'ask', from: 'mail', to: 'tool', role: 'call', parks: true },
        { id: 'put', from: 'tool', to: 'inbox', role: 'call', carries: 'approval' },
        { id: 'serve', from: 'inbox', to: 'person' },
        { id: 'b', from: 'mail', to: 'out' },
      ],
      scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 2 }] },
    })
    // Half way through the person's work on the first task's ask: the tool it went through is recorded as working.
    const visit = one.run.spans.find((span) => span.kind === 'work' && span.at === 'person' && span.case === 0)
    expect(visit, 'the person works on the first ask').toBeDefined()
    const time = ((visit as RunSpan).start + (visit as RunSpan).end) / 2
    const underWay = (where: StationId, kind: RunSpan['kind'], piece: number): boolean =>
      one.run.spans.some((span) => span.kind === kind && span.at === where && span.case === piece && span.via === undefined && span.start <= time && time < span.end)
    expect([underWay('mail', 'hold', 0), underWay('tool', 'work', 0), underWay('person', 'work', 0)]).toEqual([true, true, true])
    const waiting = at(one, time)
    // T2.1: "the chain goes to where the call stands now, and on from there"; T2.3: "a dot where somebody is answering now".
    expect(waiting.waits.find((wait) => wait.at === 'mail' && wait.cases.includes(0))).toMatchObject({
      cause: 'answer',
      line: false,
      keeps: [],
      cases: [0],
      end: null,
      via: ['ask', 'put', 'serve'],
      through: ['tool', 'inbox', 'person'],
    })
    // The second task's ask stands in the inbox meanwhile: the same way, with the person, whose one place is taken, as its end.
    expect([underWay('mail', 'hold', 1), underWay('inbox', 'wait', 1)]).toEqual([true, true])
    expect(waiting.waits.find((wait) => wait.at === 'mail' && wait.cases.includes(1))).toMatchObject({ cause: 'answer', cases: [1], end: 'person', via: ['ask', 'put', 'serve'], through: ['tool', 'inbox'] })
    expect(stopAt(waiting, 'person')).toMatchObject({ cause: 'full', cases: 1, has: [0] })
    // The tool is a link of both chains, never a wait of its own.
    expect(waiting.waits.some((wait) => wait.at === 'tool')).toBe(false)
  })

  it('"working" with its ask out and its place kept: the record says work, the reader says it waits, and what it keeps', () => {
    const waiting = at(made(WAIT_CASES.askKeepsPlace()), 19 * HOUR)
    expect(waitAt(waiting, 'lead', 'answer')).toEqual({
      at: 'lead',
      cause: 'answer',
      line: false,
      cases: [0],
      since: 30,
      keeps: ['lead'],
      end: 'person',
      via: ['ask', 'serve'],
      through: ['inbox'],
      ends: 'at',
      until: 64 * HOUR,
      then: 'person',
      guess: false,
      standing: 1,
    })
    expect(waitAt(waiting, 'inbox')).toMatchObject({ cause: 'closed', line: true, cases: [0], end: 'person', via: ['serve'] })
    // Before its ask stands still for a minute nothing is told of it: at 20 s the lead agent only works.
    expect(at(made(WAIT_CASES.askKeepsPlace()), 20).waits.filter((wait) => wait.cause === 'answer')).toEqual([])
  })

  it('a record worked out without each call (light detail) does not say where an ask is: a caller that lets go is held for an answer with nothing named in its way, and one that keeps its place is at work', () => {
    const light = (spec: WaitCase): Waiting => {
      const graph = factory(spec.shapes, spec.connectors, spec.inner)
      const run = simulate(graph, scenario(spec.scenario), { detail: 'light' })
      expect(run.detail).toBe('light')
      expect(run.items.some((item) => item.call)).toBe(false)
      return waitingAt(run, graph, readRun(run, graph), spec.time)
    }
    // The call lets go: both tasks are held at the lead agent until the answer is in; no connector, no end, no stop.
    const letsGo = light(WAIT_CASES.askLetsGo())
    expect(letsGo.waits).toMatchObject([{ at: 'lead', cause: 'answer', line: false, cases: [0, 1], keeps: [], end: null, via: [], through: [], ends: 'at', then: 'lead' }])
    expect(letsGo.stops).toEqual([])
    // The call keeps its place: the record says the first task works, so the second stands in line at a full shape, and that is all the reader can say.
    const keepsPlace = light(WAIT_CASES.askKeepsPlace())
    expect(keepsPlace.waits).toMatchObject([{ at: 'lead', cause: 'full', line: true, cases: [1], end: 'lead', via: [] }])
    expect(keepsPlace.stops).toMatchObject([{ at: 'lead', cause: 'full', cases: 1, has: [0] }])
    // What the record has in either detail is read alike: a machine, a waiting place, the other parts.
    for (const name of ['waitForMachine', 'waitingPlace', 'waitForParts'] as const) {
      const spec = WAIT_CASES[name]()
      expect(light(spec), name).toEqual(at(made(spec), spec.time))
    }
  })

  it('held for the other parts: the join waits for the shape where the slowest missing part stands, with its own cause; a dot when it is worked on', () => {
    const waiting = at(made(WAIT_CASES.waitForParts()), 300)
    expect(waiting.waits).toEqual([
      // The third part of the second pull request stands in line at Security review.
      { at: 'security', cause: 'full', line: true, cases: [3], since: 0, keeps: [], end: 'security', via: [], through: [], ends: 'at', until: 600, then: 'security', guess: false, standing: 1 },
      // The first pull request's is being worked on there: nothing is in the way but time.
      { at: 'join', cause: 'parts', line: false, cases: [0], since: 60, keeps: [], end: null, via: ['r5'], through: ['security'], ends: 'at', until: 600, then: null, guess: false, of: 3, missing: 1, standing: 1 },
      { at: 'join', cause: 'parts', line: false, cases: [3], since: 60, keeps: [], end: 'security', via: ['r5'], through: [], ends: 'at', until: 600, then: 'security', guess: false, of: 3, missing: 1, standing: 1 },
    ])
    expect(waiting.stops).toEqual([{ at: 'security', cause: 'full', cases: 1, from: ['join', 'security'], has: [0], ends: 'at', until: 600, free: 600, standing: 1 }])
  })

  it('held for the rest of a batch, by a timer, after a crash: the same shape holds the work up, with its cause', () => {
    expect(at(made(WAIT_CASES.waitForBatch()), 300)).toEqual({
      time: 300,
      waits: [{ at: 'pack', cause: 'batch', line: false, cases: [0, 1, 2], since: 0, keeps: [], end: 'pack', via: [], through: [], ends: 'at', until: 600, then: 'pack', guess: false, of: 4, standing: 3 }],
      stops: [{ at: 'pack', cause: 'batch', cases: 3, from: ['pack'], has: [], ends: 'at', until: 600, free: null, standing: 3 }],
    })
    expect(at(made(heldByTimer()), 300)).toEqual({
      time: 300,
      waits: [{ at: 'pause', cause: 'timer', line: false, cases: [0, 1], since: 0, keeps: [], end: 'pause', via: [], through: [], ends: 'at', until: 600, then: 'desk', guess: false, standing: 2 }],
      stops: [{ at: 'pause', cause: 'timer', cases: 2, from: ['pause'], has: [], ends: 'at', until: 600, free: null, standing: 2 }],
    })
    expect(at(made(WAIT_CASES.afterCrash()), 130)).toEqual({
      time: 130,
      waits: [{ at: 'runner', cause: 'crash', line: false, cases: [0], since: 100, keeps: ['runner'], end: 'runner', via: [], through: [], ends: 'at', until: 160, then: 'runner', guess: false, standing: 1 }],
      stops: [{ at: 'runner', cause: 'crash', cases: 1, from: ['runner'], has: [0], ends: 'at', until: 160, free: null, standing: 1 }],
    })
  })

  it('the budget is spent: nothing is held; the shapes that are stopped wait for the shape that holds the budget, which says how much work it turned away', () => {
    const one = made(WAIT_CASES.budgetSpent())
    expect(at(one, 450)).toEqual({
      time: 450,
      waits: [{ at: 'agent', cause: 'budget', line: false, cases: [], since: 300, keeps: [], end: 'purse', via: [], through: [], ends: 'open', until: null, then: null, guess: false }],
      stops: [{ at: 'purse', cause: 'budget', cases: 2, from: ['agent'], has: [], ends: 'open', until: null, free: null }],
    })
    // Before the third visit is paid for the budget is not spent; at the end it has turned three away.
    expect(at(one, 250).waits.filter((wait) => wait.cause === 'budget')).toEqual([])
    expect(stopAt(at(one, one.run.ended), 'purse').cases).toBe(3)
    // A budget whose shape stands in no zone is the whole drawing's, and says so: the same factory
    // without its zone stops the source, the agent and the end alike.
    const spec = WAIT_CASES.budgetSpent()
    const open = made({ ...spec, shapes: spec.shapes.filter((shape) => shape.id !== 'tenant') })
    const everywhere = at(open, 450)
    // (Three by then: the two that came at 400 s, and the third task, which the spent budget turns away at the end shape.)
    expect(stopAt(everywhere, 'purse')).toMatchObject({ cause: 'budget', cases: 3, whole: true })
    expect(waitsElsewhere(everywhere)).toEqual(['agent', 'out', 'src'])
    expect(stopAt(at(one, 450), 'purse').whole).toBeUndefined()
  })

  it('something that never comes: in a run that stalled every wait that is still open never ends', () => {
    // A pull request is read in two lanes and joined; one lane is switched off for the whole run.
    const one = made({
      shapes: [
        { id: 'pr', role: 'source', by: 'system', makes: 'pull-request', sends: 'all' },
        { id: 'tests', by: 'agent', takes: 10 },
        { id: 'gate', by: 'code', workers: 1, takes: 60 },
        { id: 'join', by: 'code', joins: true },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'r1', from: 'pr', to: 'tests' },
        { id: 'r2', from: 'pr', to: 'gate' },
        { id: 'r3', from: 'tests', to: 'join' },
        { id: 'r4', from: 'gate', to: 'join' },
        { id: 'r5', from: 'join', to: 'out' },
      ],
      scenario: { starts: [{ at: { node: 'pr' }, when: 0 }], changes: [{ target: { node: 'gate' }, set: { hours: 'closed' } }] },
    })
    expect(one.run.stopped).toBe('stalled')
    const waiting = at(one, one.run.ended)
    expect(waiting.waits).toEqual([
      { at: 'gate', cause: 'closed', line: true, cases: [0], since: 0, keeps: [], end: 'gate', via: [], through: [], ends: 'never', until: null, then: null, guess: false, standing: 1 },
      // Held at the join for the part that stands at the gate, by the hand-off that part would come by (the record never
      // brings it: the drawing has the hand-off): told though it has only begun.
      { at: 'join', cause: 'parts', line: false, cases: [0], since: 10, keeps: [], end: 'gate', via: ['r4'], through: [], ends: 'never', until: null, then: null, guess: false, of: 2, missing: 1, standing: 1 },
    ])
    expect(waiting.stops).toEqual([{ at: 'gate', cause: 'closed', cases: 1, from: ['gate', 'join'], has: [], ends: 'never', until: null, free: null, standing: 1 }])
    // Asked past the end of the record, the answer is the record's last.
    expect(at(one, one.run.ended + DAY).waits).toEqual(waiting.waits)
  })

  it('the tie of a join whose part the record does not bring: that part\'s hand-offs as the drawing has them, an arc only where no connector ties the two', () => {
    // The run stalled: the part in line at Audit never comes, and the hand-off from Audit to the join ties the two.
    const never = made(WAIT_CASES.neverComes())
    expect(waitAt(at(never, never.run.ended), 'join')).toMatchObject({ end: 'audit', via: ['r4'], through: [], ends: 'never' })
    // A record that ends before the slowest part comes says what the whole record says at that moment.
    const spec = WAIT_CASES.waitForParts()
    const whole = at(made(spec), 300).waits.filter((wait) => wait.at === 'join')
    const cut = made(spec, { clock: { lasts: 400 } })
    expect(cut.run.ended).toBeLessThan(600)
    expect(at(cut, 300).waits.filter((wait) => wait.at === 'join').map((wait) => [wait.cases, wait.end, wait.via, wait.through])).toEqual(whole.map((wait) => [wait.cases, wait.end, wait.via, wait.through]))
    expect(whole.map((wait) => wait.via)).toEqual([['r5'], ['r5']])
    // So does a record that is still being worked out, at its edge.
    const graph = factory(spec.shapes, spec.connectors)
    const working = startSimulation(graph, scenario(spec.scenario))
    working.advance(300)
    expect(working.done).toBe(false)
    const half = waitingAt(working.run, graph, readRun(working.run, graph), 300).waits.filter((wait) => wait.at === 'join')
    expect(half.map((wait) => [wait.cases, wait.end, wait.via, wait.through, wait.ends])).toEqual([
      [[0], null, ['r5'], ['security'], 'working'],
      [[3], 'security', ['r5'], [], 'working'],
    ])
    // A part two hand-offs from the join, in line at a desk that is closed for the whole run: both hand-offs, the join's first.
    const shapes: ShapeSpec[] = [
      { id: 'pr', role: 'source', by: 'system', makes: 'pull-request', sends: 'all' },
      { id: 'tests', by: 'agent', takes: 10 },
      { id: 'desk', by: 'person', workers: 1, takes: 60 },
      { id: 'sign', by: 'code', takes: 5 },
      { id: 'join', by: 'code', joins: true },
      { id: 'out', by: 'system' },
    ]
    const closed: ScenarioSpec = { starts: [{ at: { node: 'pr' }, when: 0 }], changes: [{ target: { node: 'desk' }, set: { hours: 'closed' } }] }
    const far = made({
      shapes,
      connectors: [
        { id: 'r1', from: 'pr', to: 'tests' },
        { id: 'r2', from: 'pr', to: 'desk' },
        { id: 'r3', from: 'tests', to: 'join' },
        { id: 'r4', from: 'desk', to: 'sign' },
        { id: 'r5', from: 'sign', to: 'join' },
        { id: 'r6', from: 'join', to: 'out' },
      ],
      scenario: closed,
    })
    expect(waitAt(at(far, far.run.ended), 'join')).toMatchObject({ end: 'desk', via: ['r5', 'r4'], through: ['sign'], ends: 'never' })
    // More than eight hand-offs lie between the part and the join (a chain is eight links at the most): it is told
    // by its first eight connectors, the join's first, and by its true end, as every other long chain is.
    const steps = Array.from({ length: 8 }, (_, n) => `s${n + 1}`)
    const apart = made({
      shapes: [...shapes.filter((shape) => shape.id !== 'sign'), ...steps.map((id): ShapeSpec => ({ id, by: 'code', takes: 1 }))],
      connectors: [
        { id: 'r1', from: 'pr', to: 'tests' },
        { id: 'r2', from: 'pr', to: 'desk' },
        { id: 'r3', from: 'tests', to: 'join' },
        ...['desk', ...steps].map((from, n): ConnectorSpec => ({ id: `d${n}`, from, to: steps[n] ?? 'join' })),
        { id: 'r6', from: 'join', to: 'out' },
      ],
      scenario: closed,
    })
    expect(waitAt(at(apart, apart.run.ended), 'join')).toMatchObject({
      end: 'desk',
      via: ['d8', 'd7', 'd6', 'd5', 'd4', 'd3', 'd2', 'd1'],
      through: ['s8', 's7', 's6', 's5', 's4', 's3', 's2', 's1'],
      ends: 'never',
    })
  })

  it('the tie of a join half way and whole where the drawing has more than one way to the join: a hand-off that asks for an outcome its shape never gives is no way of the part\'s', () => {
    /** The slow part works at the gate for 600 s; `gives` is the one outcome the gate lists. The record whole, and cut at 300 s. */
    const both = (connectors: ConnectorSpec[], more: ShapeSpec[], gives: string): Array<Wait | undefined> => {
      const spec = {
        shapes: [
          { id: 'pr', role: 'source', by: 'system', makes: 'pull-request', sends: 'all' },
          { id: 'fast', by: 'agent', takes: 10 },
          { id: 'gate', by: 'agent', workers: 1, takes: 600, outcomes: { [gives]: 1 } },
          ...more,
          { id: 'join', by: 'code', joins: true },
          { id: 'merge', by: 'system', takes: 5 },
        ] satisfies ShapeSpec[],
        connectors: [{ id: 'f1', from: 'pr', to: 'fast' }, { id: 'f2', from: 'fast', to: 'join' }, { id: 'g0', from: 'pr', to: 'gate' }, ...connectors, { id: 'out', from: 'join', to: 'merge' }],
        scenario: { starts: [{ at: { node: 'pr' }, when: 0 }] } satisfies ScenarioSpec,
      }
      const cut = made(spec, { clock: { lasts: 300 } })
      expect(cut.run.ended).toBeLessThan(600)
      return [made(spec), cut].map((one) => at(one, 200).waits.find((wait) => wait.at === 'join'))
    }
    // A shorter way is drawn for an outcome the gate never gives: the part goes the long way, and half way the tie says so too.
    const [whole, cut] = both(
      [
        { id: 'short', from: 'gate', to: 'join', on: 'skipped' },
        { id: 'g1', from: 'gate', to: 'long', on: 'fine' },
        { id: 'g2', from: 'long', to: 'join' },
      ],
      [{ id: 'long', by: 'agent', takes: 10 }],
      'fine',
    )
    expect(whole).toMatchObject({ end: null, via: ['g2', 'g1'], through: ['long', 'gate'] })
    expect([cut?.end, cut?.via, cut?.through]).toEqual([whole?.end, whole?.via, whole?.through])
    // Two ways of one length, by outcome: the one the gate can take, whichever is drawn first.
    for (const gives of ['yes', 'no']) {
      const [all, half] = both(
        [
          { id: 'ga', from: 'gate', to: 'a', on: 'no' },
          { id: 'gb', from: 'gate', to: 'b', on: 'yes' },
          { id: 'aj', from: 'a', to: 'join' },
          { id: 'bj', from: 'b', to: 'join' },
        ],
        [
          { id: 'a', by: 'agent', takes: 10 },
          { id: 'b', by: 'agent', takes: 10 },
        ],
        gives,
      )
      expect(all?.via, gives).toEqual(gives === 'yes' ? ['bj', 'gb'] : ['aj', 'ga'])
      expect(half?.via, gives).toEqual(all?.via)
    }
    // A hand-off that asks for no outcome is not taken where the gate's one outcome has a hand-off of its own (R11).
    const [plain, plainCut] = both(
      [
        { id: 'any', from: 'gate', to: 'join' },
        { id: 'g1', from: 'gate', to: 'long', on: 'fine' },
        { id: 'g2', from: 'long', to: 'join' },
      ],
      [{ id: 'long', by: 'agent', takes: 10 }],
      'fine',
    )
    expect(plain?.via).toEqual(['g2', 'g1'])
    expect(plainCut?.via).toEqual(plain?.via)
    // Where the only way drawn asks for an outcome the gate does not list, it still ties the two: an arc only where no connector does.
    const [, only] = both([{ id: 'odd', from: 'gate', to: 'join', on: 'skipped' }], [], 'fine')
    expect(only?.via).toEqual(['odd'])
  })

  it('a join on an example as it ships, worked out in slices: at every edge its tie is the one the whole record has at that moment', () => {
    const doc = loadSample('review-bottleneck')
    if (!doc) throw new Error('no example')
    const graph = readFactory(doc)
    const told = scenariosOf(doc).find((one) => one.name === 'One pull request in a busy week')
    const whatIf = told?.whatIfs?.find((one) => one.name === 'Nothing goes to people first')
    if (!told || !whatIf) throw new Error('no scenario')
    const working = startSimulation(graph, told, { part: 'load', whatIf: whatIf.id })
    const lasts = told.clock.lasts ?? 0
    expect(lasts).toBeGreaterThan(0)
    /** Where the part a join's wait is held for stands: the end of its chain, or where somebody is at work on it. */
    const farOf = (wait: Wait): StationId | null => wait.end ?? wait.through[wait.through.length - 1] ?? null
    /** At each edge: the waits of the join, each by its oldest piece of work, with the way the reader gives it. */
    const half: Array<{ time: Seconds; piece: number; far: StationId | null; via: readonly string[] }> = []
    for (let slice = 1; slice <= 40 && !working.done; slice++) {
      working.advance((lasts * slice) / 40)
      const run = working.run
      let edge = 0
      for (const span of run.spans) if (span.end > edge) edge = span.end
      for (const wait of waitingAt(run, graph, readRun(run, graph), edge, { scope: '' }).waits) {
        if (wait.cause === 'parts') half.push({ time: edge, piece: wait.cases[0], far: farOf(wait), via: wait.via })
      }
    }
    working.advance(Infinity)
    expect(half.length).toBeGreaterThan(0)
    const reader = readRun(working.run, graph)
    let compared = 0
    for (const one of half) {
      // No join of this drawing is tied to its missing part by an arc: a hand-off leads from every lane to it.
      expect(one.far, `the part the join waits for at ${one.time} s`).not.toBeNull()
      expect(one.via.length, `the join's tie to ${one.far} at ${one.time} s`).toBeGreaterThan(0)
      // Whole, the record may bring another part last than the one that was missing at the edge; where it names the same part, by the same hand-offs.
      const again = waitingAt(working.run, graph, reader, one.time, { scope: '' }).waits.find((wait) => wait.cause === 'parts' && wait.cases.includes(one.piece) && farOf(wait) === one.far)
      if (!again) continue
      compared++
      expect(again.via, `piece of work ${one.piece} at ${one.time} s`).toEqual(one.via)
    }
    expect(compared).toBeGreaterThan(0)
  })
})

/* ----------------------------------------------------------------------- a chain */

describe('a chain (T2.1)', () => {
  /** Ten agents, each asking the next and keeping its place; the last asks a person through an inbox on a Friday at 17:00. */
  function tenAsks(): Made {
    const shapes: ShapeSpec[] = [{ id: 'src', role: 'source', by: 'system', makes: 'task' }]
    const connectors: ConnectorSpec[] = [{ id: 'in', from: 'src', to: 'a1' }]
    for (let n = 1; n <= 10; n++) {
      shapes.push({ id: `a${n}`, by: 'agent', workers: 1, takes: 60 })
      if (n < 10) connectors.push({ id: `c${n}`, from: `a${n}`, to: `a${n + 1}`, role: 'call' })
    }
    shapes.push({ id: 'inbox', role: 'wait', by: 'system' }, { id: 'person', by: 'person', workers: 1, takes: 300, hours: 'office' }, { id: 'out', by: 'system' })
    connectors.push({ id: 'ask', from: 'a10', to: 'inbox', role: 'call' }, { id: 'serve', from: 'inbox', to: 'person' }, { id: 'b', from: 'a1', to: 'out' })
    return made({ shapes, connectors, scenario: { starts: [{ at: { node: 'src' }, when: 0 }], clock: { day: 4, hour: 17 } } })
  }

  it('is at most eight links: a longer one is told by its first eight connectors and by its end', () => {
    const waiting = at(tenAsks(), 19 * HOUR)
    // Eleven links from the first agent to the person.
    expect(waitAt(waiting, 'a1')).toMatchObject({
      cause: 'answer',
      keeps: ['a1'],
      end: 'person',
      via: ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'],
      through: ['a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9'],
      until: 64 * HOUR,
    })
    for (const wait of waiting.waits) expect(wait.via.length, `${wait.at}`).toBeLessThanOrEqual(8)
    // An asker and its ask are one: the wait is told where the piece of work itself stands and where the last ask
    // stands still. The nine asks between are links of the chain, not waits of their own.
    expect(waiting.waits.map((wait) => [wait.at, wait.cause, wait.cases])).toEqual([
      ['a1', 'answer', [0]],
      ['inbox', 'closed', [0]],
    ])
    // One piece of work, one end: the person holds one piece of work up.
    expect(waiting.stops).toEqual([{ at: 'person', cause: 'closed', cases: 1, from: ['a1', 'inbox'], has: [], ends: 'at', until: 64 * HOUR, free: null, standing: 1 }])
  })

  it('a shape inside a closed shape answers at its doorway when the diagram on the stage is the outer one', () => {
    // A team with a diagram inside: a desk that takes one at a time. Three tickets at once.
    const one = made({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        { id: 'team', by: 'agent', workers: 0, inside: 'inner' },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'team' },
        { id: 'b', from: 'team', to: 'out' },
      ],
      inner: {
        inner: {
          shapes: [
            { id: 'desk', by: 'agent', workers: 1, takes: 100 },
            { id: 'done', by: 'system' },
          ],
          connectors: [{ id: 'i', from: 'desk', to: 'done' }],
        },
      },
      scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 3 }] },
    })
    // With no stage every shape answers for itself; on the outer diagram the doorway does; inside, the desk.
    expect(at(one, 50).stops.map((stop) => [stop.at, stop.cases])).toEqual([['team/desk', 2]])
    expect(at(one, 50, { scope: '' }).stops.map((stop) => [stop.at, stop.cases])).toEqual([['team', 2]])
    // The doorway says which shape inside holds the work up; a shape that answers for itself says none.
    expect(at(one, 50, { scope: '' }).stops[0].inner).toBe('team/desk')
    expect(at(one, 50).stops[0].inner).toBeUndefined()
    expect(at(one, 50, { scope: 'team' }).stops[0].inner).toBeUndefined()
    expect(at(one, 50, { scope: '' }).waits.map((wait) => [wait.at, wait.end, wait.via])).toEqual([['team', 'team', []]])
    expect(at(one, 50, { scope: 'team' }).stops.map((stop) => [stop.at, stop.cases])).toEqual([['team/desk', 2]])
  })

  it('a join and its missing part inside one closed shape: the wait at the doorway says where inside its chain ends (`Wait.inner`)', () => {
    // Inside CI pipeline: a fan-out, Lint (60 s), Tests (600 s, one at a time) and a join. Two pull requests at once.
    const one = made({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'pull-request' },
        { id: 'ci', label: 'CI pipeline', by: 'code', workers: 0, inside: 'in' },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'ci' },
        { id: 'b', from: 'ci', to: 'out' },
      ],
      inner: {
        in: {
          shapes: [
            { id: 'fan', label: 'Fan out', by: 'code', sends: 'all' },
            { id: 'lint', label: 'Lint', by: 'code', takes: 60 },
            { id: 'tests', label: 'Tests', by: 'code', workers: 1, takes: 600 },
            { id: 'join', label: 'Join', by: 'code', joins: true },
          ],
          connectors: [
            { id: 'f1', from: 'fan', to: 'lint' },
            { id: 'f2', from: 'fan', to: 'tests' },
            { id: 'j1', from: 'lint', to: 'join' },
            { id: 'j2', from: 'tests', to: 'join' },
          ],
        },
      },
      scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 2 }] },
    })
    const [first, second] = [...new Set(one.run.items.map((item) => item.case))].sort((a, b) => a - b)
    const partsOf = (waiting: Waiting, piece: number): Wait => {
      const found = waiting.waits.filter((wait) => wait.cause === 'parts' && wait.cases.includes(piece))
      expect(found, `one wait for the other parts of piece ${piece}`).toHaveLength(1)
      return found[0]
    }
    // At 300 s the join holds the Lint part of both; Tests is at work on the first's and the second's stands in line there.
    // With no stage, and with the inner diagram on the stage, every shape answers for itself: the place is in `through`, or the end.
    for (const opts of [undefined, { scope: 'ci' }]) {
      const inside = at(one, 300, opts)
      expect(partsOf(inside, first)).toMatchObject({ at: 'ci/join', end: null, via: ['ci/j2'], through: ['ci/tests'], of: 2, missing: 1 })
      expect(partsOf(inside, second)).toMatchObject({ at: 'ci/join', end: 'ci/tests', via: ['ci/j2'], through: [] })
      for (const wait of inside.waits) expect(wait.inner, `${wait.at}, ${wait.cause}`).toBeUndefined()
    }
    // On the outer diagram the doorway answers for the join and for Tests: nothing of the stage ties the two or
    // names the place, so the wait says the shape inside where its chain ends.
    const outer = at(one, 300, { scope: '' })
    expect(partsOf(outer, first)).toEqual({ at: 'ci', cause: 'parts', line: false, cases: [first], since: 60, keeps: [], end: null, via: [], through: [], ends: 'at', until: 600, then: 'ci', guess: false, of: 2, missing: 1, standing: 1, inner: 'ci/tests' })
    // The second's part stands in line inside: the doorway is its end and has the stop; `inner` is the shape inside that holds it up, as the stop's is.
    expect(partsOf(outer, second)).toMatchObject({ at: 'ci', end: 'ci', via: [], through: [], inner: 'ci/tests' })
    expect(waitAt(outer, 'ci', 'full')).toMatchObject({ line: true, end: 'ci', cases: [second], inner: 'ci/tests' })
    expect(stopAt(outer, 'ci')).toMatchObject({ cause: 'full', cases: 1, inner: 'ci/tests' })
    // At 700 s Tests is at work on the second's part and nothing holds work up: the doorway has no stop to say
    // "Inside:", and the one wait there says where somebody is at work on what it waits for.
    const later = at(one, 700, { scope: '' })
    expect(later.stops).toEqual([])
    expect(later.waits).toHaveLength(1)
    expect(later.waits[0]).toMatchObject({ at: 'ci', cause: 'parts', cases: [second], end: null, via: [], through: [], until: 1200, inner: 'ci/tests' })
  })

  it('an ask that goes into a closed shape ends at the shape inside where it stands or is being answered, never at the doorway on its way; where its chain left that same shape, the doorway says where inside it ends (`Wait.inner`)', () => {
    /** The wait of a piece of work that is held for an answer. */
    const asking = (waiting: Waiting, piece: number): Wait => {
      const found = waiting.waits.filter((wait) => wait.cause === 'answer' && wait.cases.includes(piece))
      expect(found, `one wait for an answer of piece ${piece}`).toHaveLength(1)
      return found[0]
    }
    // Team is closed, with Agent and Expert (one at a time, 400 s) inside. Agent's call, which lets go, comes out
    // of Team to the Ticket tool, and the tool's own call goes into Team at Expert. Two tasks at once.
    const doc = factoryDoc(
      [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        { id: 'team', label: 'Team', by: 'code', workers: 0, inside: 'in' },
        { id: 'tool', label: 'Ticket tool', by: 'system', workers: 4, takes: 5 },
        { id: 'out', by: 'system' },
      ],
      [
        { id: 'a', from: 'src', to: 'team' },
        { id: 'b', from: 'team', to: 'out' },
        { id: 'c1', from: 'team', to: 'tool', role: 'call', parks: true },
        { id: 'c2', from: 'tool', to: 'team', role: 'call' },
      ],
      {
        in: {
          shapes: [
            { id: 'agent', label: 'Agent', by: 'agent', workers: 4, takes: 20 },
            { id: 'expert', label: 'Expert', by: 'person', workers: 1, takes: 400, hours: 'always' },
            { id: 'done', label: 'Done', by: 'system' },
          ],
          connectors: [{ id: 'i', from: 'agent', to: 'done' }],
        },
      },
    )
    doc.edges.c1.source.inside = 'agent'
    doc.edges.c2.target.inside = 'expert'
    const graph = readFactory(doc)
    expect(graph.links.get('c1')).toMatchObject({ from: 'team', fromInside: 'team/agent', to: 'tool' })
    expect(graph.links.get('c2')).toMatchObject({ from: 'tool', to: 'team', toInside: 'team/expert' })
    const run = simulate(graph, scenario({ load: 'stream', starts: [{ at: { node: 'src' }, when: 0, count: 2 }] }))
    const one: Made = { run, graph, reader: readRun(run, graph) }
    const [first, second] = [...new Set(run.items.map((item) => item.case))].sort((a, b) => a - b)
    // At 100 s Expert is at work on the first's ask and the second's stands in line there (until 412.5 s).
    // With no stage every shape answers for itself: both chains end at Expert, past the tool and the doorway
    // the ask came in by, and Expert is the one shape that holds work up.
    const plain = at(one, 100)
    expect(asking(plain, first)).toMatchObject({ at: 'team/agent', end: null, via: ['c1', 'c2'], through: ['tool', 'team', 'team/expert'] })
    expect(asking(plain, second)).toMatchObject({ at: 'team/agent', end: 'team/expert', via: ['c1', 'c2'], through: ['tool', 'team'] })
    expect(waitAt(plain, 'team/expert', 'full')).toMatchObject({ line: true, end: 'team/expert', cases: [second] })
    expect(holdsUp(plain)).toEqual(['team/expert'])
    expect(stopAt(plain, 'team/expert')).toMatchObject({ cause: 'full', cases: 1, has: [first], free: 412.5 })
    expect([...stopAt(plain, 'team/expert').from].sort()).toEqual(['team/agent', 'team/expert'])
    for (const wait of plain.waits) expect(wait.inner, `${wait.at}, ${wait.cause}`).toBeUndefined()
    // With the inner diagram on the stage the two connectors are not on it: the same ends, and nothing to say inside of.
    const inside = at(one, 100, { scope: 'team' })
    expect(asking(inside, first)).toMatchObject({ at: 'team/agent', end: null, via: [], through: ['tool', 'team', 'team/expert'] })
    expect(asking(inside, second)).toMatchObject({ at: 'team/agent', end: 'team/expert', via: [] })
    expect(holdsUp(inside)).toEqual(['team/expert'])
    for (const wait of inside.waits) expect(wait.inner, `${wait.at}, ${wait.cause}`).toBeUndefined()
    // On the outer diagram the doorway answers for Agent and for Expert: the way out and in again is on the
    // stage (the two connectors, the tool), and where inside it ends is said by `inner`.
    const outer = at(one, 100, { scope: '' })
    expect(asking(outer, first)).toMatchObject({ at: 'team', end: null, via: ['c1', 'c2'], through: ['tool'], until: 415, inner: 'team/expert' })
    expect(asking(outer, second)).toMatchObject({ at: 'team', end: 'team', via: ['c1', 'c2'], through: ['tool'], until: 412.5, inner: 'team/expert' })
    expect(waitAt(outer, 'team', 'full')).toMatchObject({ line: true, end: 'team', cases: [second], inner: 'team/expert' })
    expect(outer.stops).toHaveLength(1)
    expect(stopAt(outer, 'team')).toMatchObject({ cause: 'full', cases: 1, from: ['team'], has: [first], free: 412.5, inner: 'team/expert' })
    // At 500 s Expert is at work on the second's ask: nothing holds work up, and the wait says where it is being answered.
    const later = at(one, 500, { scope: '' })
    expect(later.stops).toEqual([])
    expect(later.waits).toHaveLength(1)
    expect(later.waits[0]).toMatchObject({ at: 'team', cause: 'answer', cases: [second], end: null, via: ['c1', 'c2'], through: ['tool'], until: 815, inner: 'team/expert' })
    expect(asking(at(one, 500), second)).toMatchObject({ at: 'team/agent', end: null, through: ['tool', 'team', 'team/expert'] })

    // The same where no end says a shape inside: an agent outside asks Team, and its ask goes in at the doorway
    // and is taken by the desk inside (one at a time, 400 s).
    const other = made({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        { id: 'asker', label: 'Asker', by: 'agent', workers: 4, takes: 20 },
        { id: 'team', label: 'Team', by: 'code', workers: 0, inside: 'in' },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'asker' },
        { id: 'b', from: 'asker', to: 'out' },
        { id: 'c', from: 'asker', to: 'team', role: 'call', parks: true },
      ],
      inner: {
        in: {
          shapes: [
            { id: 'desk', label: 'Desk', by: 'person', workers: 1, takes: 400, hours: 'always' },
            { id: 'done', label: 'Done', by: 'system' },
          ],
          connectors: [{ id: 'i', from: 'desk', to: 'done' }],
        },
      },
      scenario: { load: 'stream', starts: [{ at: { node: 'src' }, when: 0, count: 2 }] },
    })
    const [one1, one2] = [...new Set(other.run.items.map((item) => item.case))].sort((a, b) => a - b)
    // With no stage the desk is the end, and the one stop: the doorway is on the way.
    const bare = at(other, 100)
    expect(asking(bare, one1)).toMatchObject({ at: 'asker', end: null, via: ['c'], through: ['team', 'team/desk'] })
    expect(asking(bare, one2)).toMatchObject({ at: 'asker', end: 'team/desk', via: ['c'], through: ['team'] })
    expect(holdsUp(bare)).toEqual(['team/desk'])
    expect(stopAt(bare, 'team/desk')).toMatchObject({ cause: 'full', cases: 1, has: [one1] })
    // On the outer diagram the asker waits for the doorway, which says the desk inside and who has its place; the
    // asker stands outside Team, so its own wait names no shape inside.
    const staged = at(other, 100, { scope: '' })
    expect(asking(staged, one1)).toMatchObject({ at: 'asker', end: null, via: ['c'], through: ['team'] })
    expect(asking(staged, one2)).toMatchObject({ at: 'asker', end: 'team', via: ['c'], through: [] })
    expect(asking(staged, one1).inner).toBeUndefined()
    expect(asking(staged, one2).inner).toBeUndefined()
    expect(staged.stops).toHaveLength(1)
    expect(stopAt(staged, 'team')).toMatchObject({ cause: 'full', cases: 1, has: [one1], inner: 'team/desk' })
  })

  it('a budget inside a shape: the shape it stops inside waits for the shape that holds it, with no stage and with the inner diagram on the stage', () => {
    // The factory of `budgetSpent`, inside a team: an agent in a zone whose budget of $5 is spent by the third visit.
    const one = made({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task', x: -400 },
        { id: 'team', by: 'agent', workers: 0, inside: 'inner', x: 0 },
        { id: 'out', by: 'system', x: 1000 },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'team' },
        { id: 'b', from: 'team', to: 'out' },
      ],
      inner: {
        inner: {
          shapes: [
            { id: 'tenant', kind: 'zone', x: 0, z: 0, width: 300, depth: 300 },
            { id: 'purse', role: 'none', by: 'system', budget: 5, x: 0, z: 100 },
            { id: 'agent', by: 'agent', workers: 1, takes: 100, cost: 2, x: 50, z: 0 },
            { id: 'done', by: 'system', x: 1000 },
          ],
          connectors: [{ id: 'i', from: 'agent', to: 'done' }],
        },
      },
      scenario: {
        starts: [
          { at: { node: 'src' }, when: 0, count: 3 },
          { at: { node: 'src' }, when: 400, count: 2 },
          { at: { node: 'src' }, when: 600 },
        ],
      },
    })
    for (const opts of [undefined, { scope: 'team' }]) {
      // Nothing before the budget is spent (300 s); then the agent inside waits for the purse inside, which has turned two away, three at the end.
      expect(at(one, 250, opts).waits).toEqual([])
      expect(at(one, 450, opts).waits).toMatchObject([{ at: 'team/agent', cause: 'budget', cases: [], end: 'team/purse', via: [], ends: 'open' }])
      expect(at(one, 450, opts).stops).toMatchObject([{ at: 'team/purse', cause: 'budget', cases: 2, from: ['team/agent'] }])
      expect(stopAt(at(one, one.run.ended, opts), 'team/purse')).toMatchObject({ cases: 3 })
      // Its shape stands in a zone: the budget is not the whole drawing's.
      expect(stopAt(at(one, 450, opts), 'team/purse').whole).toBeUndefined()
    }
    // With the outer diagram on the stage the two answer at one doorway (T9.1), as every other cause does: the doorway
    // holds work up with what the budget has turned away, says which shape inside holds it, and no shape on the stage
    // waits for it. It is not the whole drawing's there, whatever zone its shape stands in.
    expect(at(one, 250, { scope: '' })).toEqual({ time: 250, waits: [], stops: [] })
    expect(at(one, 450, { scope: '' })).toEqual({
      time: 450,
      waits: [],
      stops: [{ at: 'team', cause: 'budget', cases: 2, from: [], has: [], ends: 'open', until: null, free: null, inner: 'team/purse' }],
    })
    expect(stopAt(at(one, one.run.ended, { scope: '' }), 'team')).toMatchObject({ cases: 3, inner: 'team/purse' })
  })

  it('a budget inside a shape that stands in no zone there: the whole of that diagram\'s with it on the stage, and its doorway\'s on the outer one', () => {
    const inside = (zone: boolean): Made =>
      made({
        shapes: [
          { id: 'src', role: 'source', by: 'system', makes: 'task', x: -400 },
          { id: 'team', by: 'agent', workers: 0, inside: 'inner', x: 0 },
          { id: 'out', by: 'system', x: 1000 },
        ],
        connectors: [
          { id: 'a', from: 'src', to: 'team' },
          { id: 'b', from: 'team', to: 'out' },
        ],
        inner: {
          inner: {
            shapes: [
              ...(zone ? [{ id: 'tenant', kind: 'zone' as const, x: 0, z: 0, width: 300, depth: 300 }] : []),
              { id: 'purse', role: 'none', by: 'system', budget: 5, x: 0, z: 100 },
              { id: 'agent', by: 'agent', workers: 1, takes: 100, cost: 2, x: 50, z: 0 },
              { id: 'done', by: 'system', x: 1000 },
            ],
            connectors: [{ id: 'i', from: 'agent', to: 'done' }],
          },
        },
        scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 3 }, { at: { node: 'src' }, when: 400, count: 2 }] },
      })
    const open = inside(false)
    expect(stopAt(at(open, 450, { scope: 'team' }), 'team/purse')).toMatchObject({ cause: 'budget', whole: true })
    const door = stopAt(at(open, 450, { scope: '' }), 'team')
    expect(door).toMatchObject({ cause: 'budget', from: [], inner: 'team/purse' })
    expect(door.whole).toBeUndefined()
    // The shapes of the outer diagram are not stopped by it and carry nothing.
    expect(at(open, 450, { scope: '' }).waits).toEqual([])
  })

  it('one stop a shape (T2.2): a doorway with a spent budget inside and a line beside it says the line while work stands still, then the budget', () => {
    // Inside the team: the zone with its budget of $5 and the agent it stops, and beside the zone a reviewer who
    // takes one at a time (400 s), so that a line stands there while the budget is spent.
    const one = made({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task', x: -400 },
        { id: 'team', by: 'agent', workers: 0, inside: 'inner', x: 0 },
        { id: 'out', by: 'system', x: 1000 },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'team' },
        { id: 'b', from: 'team', to: 'out' },
      ],
      inner: {
        inner: {
          shapes: [
            { id: 'tenant', kind: 'zone', x: 0, z: 0, width: 300, depth: 300 },
            { id: 'purse', role: 'none', by: 'system', budget: 5, x: 0, z: 100 },
            { id: 'agent', by: 'agent', workers: 1, takes: 100, cost: 2, x: 50, z: 0 },
            { id: 'review', by: 'person', workers: 1, takes: 400, x: 600, z: 0 },
            { id: 'done', by: 'system', x: 1000 },
          ],
          connectors: [
            { id: 'i', from: 'agent', to: 'review' },
            { id: 'j', from: 'review', to: 'done' },
          ],
        },
      },
      scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 3 }, { at: { node: 'src' }, when: 400, count: 2 }] },
    })
    // At no moment of the run does a shape have two stops, on the stage or off it.
    let both = 0
    for (let time = 0; time <= one.run.ended; time += 10) {
      for (const opts of [undefined, { scope: '' }, { scope: 'team' }]) {
        const stops = at(one, time, opts).stops.map((stop) => stop.at)
        expect(new Set(stops).size, `${time} s, ${JSON.stringify(opts)}`).toBe(stops.length)
      }
      // The moments this test is about: a line at the reviewer while the budget is spent.
      const inside = at(one, time).stops.map((stop) => stop.cause).sort()
      if (inside.includes('budget') && inside.includes('full')) both++
    }
    expect(both).toBeGreaterThan(10)
    // With no stage each shape inside answers for itself: the reviewer is full, the purse has turned two away.
    expect(at(one, 450).stops.map((stop) => [stop.at, stop.cause, stop.cases])).toEqual([
      ['team/review', 'full', 2],
      ['team/purse', 'budget', 2],
    ])
    // On the outer diagram the doorway is ONE stop, and it is the one of the work that stands still: its cause, its
    // count and the shape inside it waits for, in line with the wait at the doorway. The budget holds no work.
    const door = at(one, 450, { scope: '' })
    expect(door.stops).toEqual([{ at: 'team', cause: 'full', cases: 2, from: ['team'], has: [0], ends: 'at', until: 500, free: 500, standing: 2, inner: 'team/review' }])
    expect(door.waits.map((wait) => [wait.at, wait.cause, wait.line, wait.cases, wait.end])).toEqual([['team', 'full', true, [1, 2], 'team']])
    // Once nothing stands still inside, the doorway says the budget.
    const after = at(one, one.run.ended, { scope: '' })
    expect(after.stops).toEqual([{ at: 'team', cause: 'budget', cases: 2, from: [], has: [], ends: 'open', until: null, free: null, inner: 'team/purse' }])
    expect(after.waits).toEqual([])
  })

  it('one stop a shape: two budgets that are spent inside one closed shape answer at its doorway as one; a shape that holds work and the whole drawing\'s budget stays one stop and still says `whole`', () => {
    // Two tenants inside a team, each with a budget of its own; the work passes both agents.
    const two = made({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task', x: -400 },
        { id: 'team', by: 'agent', workers: 0, inside: 'inner', x: 0 },
        { id: 'out', by: 'system', x: 1000 },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'team' },
        { id: 'b', from: 'team', to: 'out' },
      ],
      inner: {
        inner: {
          shapes: [
            { id: 'north', kind: 'zone', x: 0, z: 0, width: 300, depth: 300 },
            { id: 'purse1', role: 'none', by: 'system', budget: 5, x: 0, z: 100 },
            { id: 'first', by: 'agent', workers: 1, takes: 100, cost: 2, x: 50, z: 0 },
            { id: 'south', kind: 'zone', x: 600, z: 0, width: 300, depth: 300 },
            { id: 'purse2', role: 'none', by: 'system', budget: 3, x: 600, z: 100 },
            { id: 'second', by: 'agent', workers: 1, takes: 100, cost: 2, x: 650, z: 0 },
            { id: 'done', by: 'system', x: 1200 },
          ],
          connectors: [
            { id: 'i', from: 'first', to: 'second' },
            { id: 'j', from: 'second', to: 'done' },
          ],
        },
      },
      scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 3 }, { at: { node: 'src' }, when: 400, count: 2 }] },
    })
    expect(at(two, 450).stops.map((stop) => [stop.at, stop.cause, stop.cases])).toEqual([
      ['team/purse1', 'budget', 2],
      ['team/purse2', 'budget', 1],
    ])
    // At the doorway: one stop, every piece of work either has turned away once, and the shape inside that turned more away.
    expect(at(two, 450, { scope: '' }).stops).toEqual([{ at: 'team', cause: 'budget', cases: 3, from: [], has: [], ends: 'open', until: null, free: null, inner: 'team/purse1' }])
    // A waiting place that holds files by its timer and holds the budget of the whole drawing (it stands in no zone).
    const held = made({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task', x: -400 },
        { id: 'agent', by: 'agent', workers: 1, takes: 100, cost: 2, x: 50, z: 0 },
        { id: 'files', role: 'source', by: 'system', makes: 'task', x: -400, z: 400 },
        { id: 'pause', role: 'wait', by: 'system', takes: 600, budget: 5, x: 0, z: 400 },
        { id: 'desk', by: 'code', takes: 30, x: 400, z: 400 },
        { id: 'out', by: 'system', x: 1000 },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'agent' },
        { id: 'b', from: 'agent', to: 'out' },
        { id: 'c', from: 'files', to: 'pause' },
        { id: 'd', from: 'pause', to: 'desk' },
        { id: 'e', from: 'desk', to: 'out' },
      ],
      scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 3 }, { at: { node: 'files' }, when: 250, count: 2 }, { at: { node: 'src' }, when: 400, count: 2 }] },
    })
    // Before the budget is spent: the timer's stop alone. After: still one stop, the timer's, and it says the budget
    // is the whole drawing's, so that the shapes it stops (they wait for it) carry no sign of their own.
    expect(at(held, 280).stops).toMatchObject([{ at: 'pause', cause: 'timer', cases: 2 }])
    expect(at(held, 280).stops[0].whole).toBeUndefined()
    const spent = at(held, 450)
    expect(spent.stops).toMatchObject([{ at: 'pause', cause: 'timer', cases: 2, standing: 2, from: ['pause'], whole: true }])
    expect(spent.waits.filter((wait) => wait.cause === 'budget').map((wait) => [wait.at, wait.end]).sort()).toEqual([
      ['agent', 'pause'],
      ['desk', 'pause'],
      ['files', 'pause'],
      ['out', 'pause'],
      ['src', 'pause'],
    ])
  })

  it('a unit taken by a shape inside, through a connector of the shape it is inside (the engine\'s comesFrom, goesTo and usesOf): that connector ties the two', () => {
    // Inside W a builder takes a computer of the pool outside for its own visit: W's `uses` connector says it comes out of the builder.
    const doc = factoryDoc(
      [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        { id: 'w', by: 'agent', workers: 0, inside: 'in' },
        { id: 'out', by: 'system' },
        { id: 'pool', by: 'system', workers: 1, takes: 0 },
      ],
      [
        { id: 'e1', from: 'src', to: 'w' },
        { id: 'e2', from: 'w', to: 'out' },
        { id: 'u', from: 'w', to: 'pool', role: 'uses' },
      ],
      {
        in: {
          shapes: [
            { id: 'plan', by: 'agent', takes: 10 },
            { id: 'build', by: 'agent', workers: 2, takes: 300 },
          ],
          connectors: [{ id: 'i1', from: 'plan', to: 'build' }],
        },
      },
    )
    doc.edges.u.source.inside = 'build'
    const graph = readFactory(doc)
    expect(graph.links.get('u')).toMatchObject({ from: 'w', fromInside: 'w/build', to: 'pool' })
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 2 }] }))
    const one: Made = { run, graph, reader: readRun(run, graph) }
    // The second task is held at the builder for the one computer, which the first has.
    const held = run.spans.find((span) => span.kind === 'hold' && span.reason === 'machine' && span.at === 'w/build' && span.end - span.start >= 60)
    expect(held, 'a hold for a machine at the shape inside').toBeDefined()
    const time = ((held as RunSpan).start + (held as RunSpan).end) / 2
    expect(waitAt(at(one, time), 'w/build', 'machine')).toMatchObject({ end: 'pool', via: ['u'], through: [] })
    expect(stopAt(at(one, time), 'pool')).toMatchObject({ cause: 'machine', cases: 1 })
    // On the outer diagram the doorway answers for the builder, and the same connector ties it to the pool.
    expect(waitAt(at(one, time, { scope: '' }), 'w', 'machine')).toMatchObject({ end: 'pool', via: ['u'], through: [] })
    // With the inner diagram on the stage the connector is not on it: the end is still the pool.
    expect(waitAt(at(one, time, { scope: 'w' }), 'w/build', 'machine')).toMatchObject({ end: 'pool', via: [] })
  })

  it('a hold for opening hours and a hold for the budget, which the engine as it stands does not write: closed at the shape itself, and the budget\'s shape where one watches it', () => {
    // The engine writes a plain wait for hours and ends work over budget; a record that has such a hold all the same
    // (an older one, or one made elsewhere) is read by the same rows. Made here from the timer's record by naming its hold anew.
    const spec = heldByTimer()
    const base = made(spec)
    const renamed = (reason: NonNullable<RunSpan['reason']>): Made => {
      const run: FactoryRun = { ...base.run, spans: base.run.spans.map((span) => (span.kind === 'hold' && span.reason === 'timer' ? { ...span, reason } : span)) }
      return { run, graph: base.graph, reader: readRun(run, base.graph) }
    }
    const hours = at(renamed('hours'), 300)
    expect(hours.waits).toMatchObject([{ at: 'pause', cause: 'closed', line: true, cases: [0, 1], end: 'pause', via: [], through: [], ends: 'at', until: 600 }])
    expect(hours.stops).toMatchObject([{ at: 'pause', cause: 'closed', cases: 2, from: ['pause'] }])
    // No budget is spent and none watches the shape: the hold is the shape's own.
    const budget = at(renamed('budget'), 300)
    expect(budget.waits).toMatchObject([{ at: 'pause', cause: 'budget', line: false, cases: [0, 1], end: 'pause', via: [], through: [] }])
    expect(budget.stops).toMatchObject([{ at: 'pause', cause: 'budget', cases: 2 }])
    // The same line with a budget in force that watches the timer (both stand in one zone): the work held there waits
    // for the shape that holds the budget, with no connector between them.
    const where: Record<string, number> = { src: -400, pause: 50, desk: 1000, out: 1400 }
    const zoned = made({
      ...spec,
      shapes: [
        { id: 'tenant', kind: 'zone', x: 0, z: 0, width: 300, depth: 300 },
        { id: 'purse', role: 'none', by: 'system', budget: 500, x: 0, z: 100 },
        ...spec.shapes.map((shape) => ({ ...shape, x: where[shape.id], z: 0 })),
      ],
    })
    const run: FactoryRun = { ...zoned.run, spans: zoned.run.spans.map((span) => (span.kind === 'hold' && span.reason === 'timer' ? { ...span, reason: 'budget' as const } : span)) }
    const watched = waitingAt(run, zoned.graph, readRun(run, zoned.graph), 300)
    expect(zoned.graph.stations.get('pause')?.zone).toBe('tenant')
    expect(watched.waits).toMatchObject([{ at: 'pause', cause: 'budget', line: false, cases: [0, 1], end: 'purse', via: [], through: [] }])
    expect(watched.stops).toMatchObject([{ at: 'purse', cause: 'budget', cases: 2, from: ['pause'] }])
  })
})

/* ------------------------------------------------------------------ how a wait ends */

describe('how a wait ends: ends, until, then, guess (T2.1)', () => {
  it('at Sat 08:45 of "One pull request in a busy week": closed until Mon 09:00, two days after the run ends', () => {
    const week = example('review-bottleneck', 'One pull request in a busy week')
    // The run begins on a Monday at 09:00 and ends on the Saturday at 09:00.
    expect(week.run.ended).toBe(5 * DAY)
    expect(week.run.stopped).toBe('timeUp')
    const saturday = 4 * DAY + 23.75 * HOUR
    expect(saturday).toBe(431_100)
    const waiting = at(week, saturday)
    const reviewers = stopAt(waiting, 'n_reviewers')
    expect(reviewers).toMatchObject({ cause: 'closed', ends: 'at', until: 7 * DAY, free: null })
    expect(reviewers.until as number).toBeGreaterThan(week.run.ended)
    expect(waitAt(waiting, 'n_reviewers')).toMatchObject({ cause: 'closed', line: true, end: 'n_reviewers', ends: 'at', until: 7 * DAY, then: 'n_reviewers' })
    // Coding agents is full at the same moment, and the record has the moment its next place comes free.
    const agents = stopAt(waiting, 'n_agents')
    expect(agents).toMatchObject({ cause: 'full', ends: 'at' })
    expect(agents.has).toHaveLength(6)
    expect(agents.free as number).toBeGreaterThan(saturday)
    expect(agents.free as number).toBeLessThanOrEqual(week.run.ended)
    // The counts are the pieces of work in line at each, as the record has them at that moment.
    for (const stop of [reviewers, agents]) {
      const inLine = new Set(week.run.spans.filter((span) => span.kind === 'wait' && span.at === stop.at && span.start <= saturday && span.end > saturday && span.end - span.start >= 60).map((span) => span.case))
      expect(stop.cases, stop.at).toBe(inLine.size)
      expect(stop.cases).toBeGreaterThanOrEqual(40)
    }
    // Where the run ends first and no hour says when: still waiting when the run ends.
    const end = at(week, week.run.ended)
    expect(stopAt(end, 'n_agents')).toMatchObject({ cause: 'full', ends: 'open', until: null, free: null })
    expect(stopAt(end, 'n_reviewers')).toMatchObject({ cause: 'closed', ends: 'at', until: 7 * DAY })
  })

  it('a record cut short before the hour: the hour is read past its end', () => {
    const cut = made(waitingPlace(), { clock: { lasts: DAY } })
    expect(cut.run.ended).toBe(DAY)
    const waiting = at(cut, 20 * HOUR)
    expect(waitAt(waiting, 'inbox')).toMatchObject({ cause: 'closed', ends: 'at', until: 65 * HOUR, then: 'reviewer' })
    expect(stopAt(waiting, 'reviewer')).toMatchObject({ cause: 'closed', ends: 'at', until: 65 * HOUR })
  })

  it('a record taken half way: a wait that reaches the edge is not worked out yet, and what is told half way is told whole, at the same shapes', () => {
    const spec = WAIT_CASES.twoFullInARow()
    const graph = factory(spec.shapes, spec.connectors)
    const working = startSimulation(graph, scenario(spec.scenario))
    working.advance(HOUR)
    expect(working.done).toBe(false)
    const run = working.run
    const reader = readRun(run, graph)
    const moments = [15 * 60, 30 * 60, 45 * 60, HOUR]
    const half = moments.map((time) => waitingAt(run, graph, reader, time))
    // At the edge every wait is still open: how it ends is not worked out yet, and no place is said to come free.
    expect(half[3].waits.map((wait) => [wait.at, wait.ends, wait.until, wait.then])).toEqual([
      ['first', 'working', null, null],
      ['second', 'working', null, null],
    ])
    expect(half[3].stops.map((stop) => [stop.at, stop.cause, stop.ends, stop.until, stop.free])).toEqual([
      ['first', 'full', 'working', null, null],
      ['second', 'full', 'working', null, null],
    ])
    // Before the edge the record has the moment a wait ended.
    expect(half[0].waits.every((wait) => wait.ends === 'at' || wait.ends === 'working')).toBe(true)
    expect(half[0].waits.some((wait) => wait.ends === 'at')).toBe(true)
    working.advance(Infinity)
    expect(working.done).toBe(true)
    const whole = moments.map((time) => waitingAt(run, graph, readRun(run, graph), time))
    moments.forEach((time, n) => {
      for (const wait of half[n].waits) {
        const same = whole[n].waits.filter((other) => other.at === wait.at && other.end === wait.end)
        expect(same, `${wait.at} at ${time} s`).toHaveLength(1)
        for (const piece of wait.cases) expect(same[0].cases, `piece of work ${piece} at ${wait.at}, ${time} s`).toContain(piece)
      }
      expect(holdsUp(whole[n])).toEqual(holdsUp(half[n]))
    })
    // Whole, the same moment has its ends: the record has when the first went on.
    expect(whole[3].waits.map((wait) => [wait.at, wait.ends, wait.then])).toEqual([
      ['first', 'at', 'first'],
      ['second', 'at', 'second'],
    ])
    // And it is what a record worked out in one go says.
    const fresh = made(spec)
    expect(whole[3]).toEqual(at(fresh, HOUR))
  })

  it('"probably": splits inside one another', () => {
    // A pull request is read in two lanes, and one lane splits again; two joins, the inner first.
    const one = made({
      shapes: [
        { id: 'pr', role: 'source', by: 'system', makes: 'pull-request', sends: 'all' },
        { id: 'x', by: 'agent', takes: 10 },
        { id: 'y', by: 'agent', takes: 10, sends: 'all' },
        { id: 'y1', by: 'agent', takes: 50 },
        { id: 'y2', by: 'agent', workers: 1, takes: 500 },
        { id: 'j2', by: 'code', joins: true },
        { id: 'j1', by: 'code', joins: true },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'e1', from: 'pr', to: 'x' },
        { id: 'e2', from: 'pr', to: 'y' },
        { id: 'e3', from: 'y', to: 'y1' },
        { id: 'e4', from: 'y', to: 'y2' },
        { id: 'e5', from: 'y1', to: 'j2' },
        { id: 'e6', from: 'y2', to: 'j2' },
        { id: 'e7', from: 'j2', to: 'j1' },
        { id: 'e8', from: 'x', to: 'j1' },
        { id: 'e9', from: 'j1', to: 'out' },
      ],
      scenario: { starts: [{ at: { node: 'pr' }, when: 0 }] },
    })
    const waiting = at(one, 300)
    // The inner join waits for the part that is worked on at y2, by the hand-off it comes by.
    expect(waitAt(waiting, 'j2')).toMatchObject({ cause: 'parts', end: null, via: ['e6'], through: ['y2'], guess: true, until: 510 })
    // The outer join waits for what the inner join passes on, and so for the same part: two links, against the arrows.
    expect(waitAt(waiting, 'j1')).toMatchObject({ cause: 'parts', end: null, via: ['e7', 'e6'], through: ['j2', 'y2'], guess: true })
    // Each join is of two parts, one of them still to come: the parts of the other split are not counted where the record brings them elsewhere.
    expect([waitAt(waiting, 'j2'), waitAt(waiting, 'j1')].map((wait) => [wait.of, wait.missing])).toEqual([[2, 1], [2, 1]])
    // One split alone is no guess.
    expect(at(made(WAIT_CASES.waitForParts()), 300).waits.every((wait) => !wait.guess)).toBe(true)
  })
})

/* ------------------------------------------------------------- what is worth telling */

describe('what is worth telling: the one rule and the two bars (T2.1)', () => {
  it('worthTelling: the bar or more, or as long as the visit it leads to; never a wait of no length', () => {
    expect(THRESHOLDS.standsStill).toBe(60)
    // The minute, when no bar is handed in.
    expect(worthTelling(60, 1800)).toBe(true)
    expect(worthTelling(59.9, 1800)).toBe(false)
    expect(worthTelling(3 * HOUR, 1800)).toBe(true)
    // Story's second clause: a wait of 40 s before a visit of 30 s; and always at a place that only holds the work.
    expect(worthTelling(40, 30, 60)).toBe(true)
    expect(worthTelling(40, 41, 60)).toBe(false)
    expect(worthTelling(5, 0)).toBe(true)
    expect(worthTelling(0, 0)).toBe(false)
    // A bar of its own; and the bar alone, when the visit is not asked about.
    expect(worthTelling(4 * HOUR, 30, 5 * HOUR)).toBe(true)
    expect(worthTelling(4 * HOUR, Infinity, 5 * HOUR)).toBe(false)
    expect(worthTelling(5 * HOUR, Infinity, 5 * HOUR)).toBe(true)
    // It is `tellsWait` of Story as built, to the letter.
    for (const [waited, took] of [[0, 0], [1, 0], [30, 30], [30, 31], [59, 600], [60, 600], [61, 0], [3600, 7200]]) {
      expect(worthTelling(waited, took), `${waited} s before ${took} s`).toBe(waited > 0 && (waited >= 60 || waited >= took))
    }
  })

  /** A gate that is closed for the first `wait` seconds and then takes `takes`: one job waits that long, then is worked on. */
  function gate(wait: Seconds, takes: Seconds): Made {
    return made({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        { id: 'gate', by: 'code', workers: 1, takes },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'gate' },
        { id: 'b', from: 'gate', to: 'out' },
      ],
      scenario: { starts: [{ at: { node: 'src' }, when: 0 }], changes: [{ target: { node: 'gate' }, set: { hours: 'closed' }, from: 0, until: wait }] },
    })
  }

  it('in steps, the minute: a wait of 59 s is not told, one of a minute is; and with Story\'s clause a wait as long as its visit', () => {
    expect(at(gate(59, 600), 20).waits).toEqual([])
    expect(at(gate(60, 600), 20).waits.map((wait) => [wait.at, wait.cause, wait.until])).toEqual([['gate', 'closed', 60]])
    // 40 s before a visit of 30 s: told with `orVisit`, as Story's caption tells it; not before a visit of 50 s.
    expect(at(gate(40, 30), 20).waits).toEqual([])
    expect(at(gate(40, 30), 20, { orVisit: true }).waits.map((wait) => wait.at)).toEqual(['gate'])
    expect(at(gate(40, 50), 20, { orVisit: true }).waits).toEqual([])
    // Always where the work arrives at a place that only holds it: ten seconds in an inbox.
    const inbox = made({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        { id: 'inbox', role: 'wait', by: 'system' },
        { id: 'desk', by: 'code', workers: 1, takes: 10 },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'inbox' },
        { id: 'serve', from: 'inbox', to: 'desk' },
        { id: 'b', from: 'desk', to: 'out' },
      ],
      scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 2 }] },
    })
    expect(at(inbox, 5).waits).toEqual([])
    expect(at(inbox, 5, { orVisit: true }).waits.map((wait) => [wait.at, wait.end, wait.cases])).toEqual([['inbox', 'desk', [1]]])
    // The piece of work that is followed is always told, whatever the bar.
    expect(at(inbox, 5, { follow: 1 }).waits.map((wait) => [wait.at, wait.cases])).toEqual([['inbox', [1]]])
    expect(at(inbox, 5, { follow: 0 }).waits).toEqual([])
  })

  it('in time, the bar the stage hands in (one beat of the sign on screen: the run\'s length x 1.6 / 45, never under the minute): about 4 h in a week', () => {
    const week = example('review-bottleneck', 'One pull request in a busy week')
    const beat = Math.max(THRESHOLDS.standsStill, (week.run.ended * 1.6) / 45)
    expect(beat).toBe(15_360)
    // The thousand agents' 2.4 h: about 5 min; a run of ten minutes: the minute.
    expect(Math.round(Math.max(60, (2.4 * HOUR * 1.6) / 45))).toBe(307)
    expect(Math.max(60, (600 * 1.6) / 45)).toBe(60)
    const saturday = 431_100
    /** The pieces of work in line at Reviewers at that moment whose wait is, whole, a bar or more in the record. */
    const inLine = (bar: Seconds): number =>
      new Set(week.run.spans.filter((span: RunSpan) => span.kind === 'wait' && span.at === 'n_reviewers' && span.start <= saturday && span.end > saturday && span.end - span.start >= bar).map((span) => span.case)).size
    const byTheMinute = stopAt(at(week, saturday), 'n_reviewers').cases
    const byTheBeat = stopAt(at(week, saturday, { least: beat }), 'n_reviewers').cases
    expect(byTheMinute).toBe(inLine(60))
    expect(byTheBeat).toBe(inLine(beat))
    // What came in the last four hours has not stood a beat yet: fewer are told, and none under the bar.
    expect(byTheBeat).toBeLessThan(byTheMinute)
    expect(byTheBeat).toBeGreaterThan(0)
    // The bar decides whether a wait is told, not the number that is said: all that stand still there.
    expect(stopAt(at(week, saturday, { least: beat }), 'n_reviewers').standing).toBe(inLine(0))
    expect(stopAt(at(week, saturday), 'n_reviewers').standing).toBe(inLine(0))
    expect(inLine(0)).toBe(403)
  })
})

/* ------------------------------------------------------- what held one piece of work */

describe('heldLongest: what held one piece of work, the longest first', () => {
  it('an asker and its ask are one wait, told where the piece of work itself stands', () => {
    const one = made(WAIT_CASES.askKeepsPlace())
    expect(heldLongest(one.run, one.graph, one.reader, 0, 3)).toEqual([
      { at: 'lead', cause: 'answer', line: false, cases: [0], since: 30, keeps: ['lead'], end: 'person', via: ['ask', 'serve'], through: ['inbox'], ends: 'at', until: 64 * HOUR, then: 'person', guess: false, standing: 1 },
    ])
    // The second stood in line behind it for as long, at the same shape.
    expect(heldLongest(one.run, one.graph, one.reader, 1, 3).map((wait) => [wait.at, wait.cause, wait.end, wait.cases])).toEqual([['lead', 'full', 'person', [1]]])
  })

  it('the longest first, and no more than asked for', () => {
    // Two files are held ten minutes by a timer; the desk then takes one at a time, 100 s each: the second waits 100 s more.
    const spec = heldByTimer()
    const one = made({ ...spec, shapes: spec.shapes.map((shape) => (shape.id === 'desk' ? { ...shape, workers: 1, takes: 100 } : shape)) })
    const second = heldLongest(one.run, one.graph, one.reader, 1, 3)
    expect(second.map((wait) => [wait.at, wait.cause, wait.end, wait.since, wait.until, wait.cases])).toEqual([
      ['pause', 'timer', 'pause', 0, 600, [1]],
      ['pause', 'full', 'desk', 600, 700, [1]],
    ])
    expect(heldLongest(one.run, one.graph, one.reader, 1, 1).map((wait) => wait.cause)).toEqual(['timer'])
    expect(heldLongest(one.run, one.graph, one.reader, 0, 3).map((wait) => wait.cause)).toEqual(['timer'])
  })

  it('nothing for a piece of work that met no wait worth telling, for one the record does not have, and when none is asked for', () => {
    const one = made(WAIT_CASES.waitInLine())
    // The first is taken at once; the two behind it stood in line 100 s and 200 s.
    expect(heldLongest(one.run, one.graph, one.reader, 0, 3)).toEqual([])
    expect(heldLongest(one.run, one.graph, one.reader, 2, 3).map((wait) => [wait.at, wait.since, wait.until])).toEqual([['desk', 0, 200]])
    expect(heldLongest(one.run, one.graph, one.reader, -1, 3)).toEqual([])
    expect(heldLongest(one.run, one.graph, one.reader, 2, 0)).toEqual([])
  })
})

/* ------------------------------------------------------------------ what it may cost */

describe('its row of 5.5: 3 ms a moment on the reference\'s largest load, 25 ms once a record for its index, extended as the record grows', () => {
  it('the index is extended and never made again while a record grows', () => {
    const week = example('review-bottleneck', 'One pull request in a busy week')
    const told = week.run.scenario
    const working = startSimulation(week.graph, told, { part: 'load' })
    const run = working.run
    const before = indexesMade()
    const seen: Waiting[] = []
    for (let day = 1; day <= 5 && !working.done; day++) {
      working.advance(day * DAY)
      seen.push(waitingAt(run, week.graph, readRun(run, week.graph), Math.min(day * DAY, run.ended) - HOUR))
    }
    working.advance(Infinity)
    const whole = waitingAt(run, week.graph, readRun(run, week.graph), 431_100)
    // Asked again, a record that has not changed makes none either.
    waitingAt(run, week.graph, readRun(run, week.graph), 100_000)
    expect(indexesMade() - before, 'indexes made for one record that grew in five slices').toBe(1)
    expect(seen).toHaveLength(5)
    // The record that grew says what the record worked out in one go says; that record has an index of its own.
    expect(whole).toEqual(at(week, 431_100))
    expect(indexesMade() - before).toBe(2)
  })

  it('holds its reads of the record on the reference\'s largest load: one index of eight reads an entry at the most, and a moment that reads at most as many entries as the record has on average and twice as many at the worst', () => {
    const doc = loadSample('agent-platform-2027')
    if (!doc) throw new Error('no reference')
    const graph = readFactory(doc)
    let largest: FactoryRun | null = null
    for (const told of scenariosOf(doc)) {
      const run = simulate(graph, told, { part: 'load' })
      if (largest === null || run.spans.length > largest.spans.length) largest = run
    }
    const whole = largest as FactoryRun
    expect(whole.scenario.name).toBe('A thousand agents on a hundred computers')
    // The record counts how often one of its spans or of its items is read: the same figure on every machine.
    let reads = 0
    const run: FactoryRun = { ...whole, spans: countingList(whole.spans, () => reads++), items: countingList(whole.items, () => reads++) }
    const readsIn = (work: () => void): number => {
      reads = 0
      work()
      return reads
    }
    const reader = readRun(run, graph)
    const entries = run.spans.length + run.items.length
    const moments = Array.from({ length: 48 }, (_, n) => (run.ended * (n + 1)) / 49)
    const before = indexesMade()
    const index = readsIn(() => waitingAt(run, graph, reader, 0))
    const each = moments.map((time) => readsIn(() => waitingAt(run, graph, reader, time)))
    const [sum, worst] = [each.reduce((all, one) => all + one, 0), Math.max(...each)]
    expect(indexesMade() - before, 'indexes made for one record asked at 49 moments').toBe(1)
    // Measured: 5.7 reads an entry for the index; a moment reads 0.7 of the record on average and 1.3 at the
    // worst of the 48. A reader that makes its index again, or walks the record once more, is over each bound.
    expect(index / entries, `the index read the ${entries} entries of the record ${index} times`).toBeLessThanOrEqual(8)
    expect(sum / moments.length / entries, `a moment read ${(sum / moments.length).toFixed(0)} entries of ${entries} on average`).toBeLessThanOrEqual(1)
    expect(worst / entries, `the worst of 48 moments read ${worst} entries of ${entries}`).toBeLessThanOrEqual(2)
  })
})

/* --------------------------------------------------------- every scenario that ships */

describe('on every scenario that ships it explains every wait, with nothing left over', () => {
  /** The pieces of work that stand still at a moment, as the record itself has it: a wait or a hold of a minute or more that is under way. */
  function standing(run: FactoryRun, time: Seconds): Map<number, RunSpan> {
    const last = new Map<number, RunSpan>()
    const before = new Map<number, RunSpan[]>()
    for (const span of run.spans) {
      if (span.via !== undefined) continue
      last.set(span.item, span)
      const mine = before.get(span.item)
      if (mine) mine.push(span)
      else before.set(span.item, [span])
    }
    const still = new Map<number, RunSpan>()
    for (const span of run.spans) {
      if (span.via !== undefined || (span.kind !== 'wait' && span.kind !== 'hold') || span.start > time) continue
      const open = span.end >= run.ended && run.items[span.item].ended === null && last.get(span.item) === span
      if (!(time < span.end || open)) continue
      const whole = (open ? run.ended : span.end) - span.start
      if (!(whole >= 60) && !(open && run.stopped === 'stalled')) continue
      // Work that rests after its own visit while a story tells another part first is never told (T2.1).
      const mine = before.get(span.item) as RunSpan[]
      let rests = false
      for (let n = mine.indexOf(span) - 1; n >= 0 && mine[n].kind !== 'move'; n--) if (mine[n].kind === 'work' && mine[n].at === span.at) rests = true
      if (span.kind === 'wait' && rests) continue
      still.set(span.id, span)
    }
    return still
  }

  it('at eight moments of every part of every scenario of every example', () => {
    let records = 0
    let moments = 0
    let told = 0
    const left: string[] = []
    for (const sample of SAMPLES) {
      const doc = loadSample(sample.id)
      if (!doc) continue
      const graph = readFactory(doc)
      for (const scene of scenariosOf(doc)) {
        for (const part of ['lead', 'load'] as const) {
          const run = simulate(graph, scene, { part })
          const reader = readRun(run, graph)
          records++
          for (let n = 1; n <= 8; n++) {
            const time = (run.ended * n) / 8
            const name = `${sample.id} · ${scene.name} · ${part} · ${Math.round(time)} s`
            const waiting = waitingAt(run, graph, reader, time)
            moments++
            // Every piece of work that stands still is in a wait at the shape where it stands.
            for (const span of standing(run, time).values()) {
              told++
              const mine = waiting.waits.filter((wait) => wait.at === span.at && wait.cases.includes(span.case))
              if (mine.length === 0) left.push(`${name}: piece of work ${span.case} stands at ${span.at} (${span.kind}${span.reason ? `, ${span.reason}` : ''}) and no wait says so`)
            }
            for (const wait of waiting.waits) {
              // Nothing is told that the drawing does not have; a chain is eight links at the most; an end has its stop.
              if (!graph.stations.has(wait.at)) left.push(`${name}: a wait at ${wait.at}, which is no shape`)
              if (wait.via.length > 8) left.push(`${name}: a chain of ${wait.via.length} links at ${wait.at}`)
              for (const link of wait.via) if (!graph.links.has(link)) left.push(`${name}: ${link} is no connector`)
              if (wait.end !== null && !waiting.stops.some((stop) => stop.at === wait.end)) left.push(`${name}: ${wait.at} waits for ${wait.end}, which has no stop`)
              if (wait.cases.length === 0 && wait.cause !== 'budget') left.push(`${name}: a wait at ${wait.at} with no work in it`)
              if ((wait.ends === 'at') !== (wait.until !== null)) left.push(`${name}: ${wait.at} ends ${wait.ends} with until ${wait.until}`)
              if (wait.ends === 'working') left.push(`${name}: ${wait.at} is not worked out yet in a record that is whole`)
              if ((wait.ends === 'never') !== (run.stopped === 'stalled' && wait.until === null && wait.ends !== 'open') && wait.ends === 'never') left.push(`${name}: ${wait.at} never ends in a run that did not stall`)
            }
            for (const stop of waiting.stops) {
              // A stop is the end of a wait, and counts each piece of work that waits for it once.
              const mine = waiting.waits.filter((wait) => wait.end === stop.at)
              if (mine.length === 0) left.push(`${name}: ${stop.at} holds work up and nothing waits for it`)
              const cases = new Set(mine.flatMap((wait) => wait.cases))
              if (stop.cause !== 'budget' && stop.cases !== cases.size) left.push(`${name}: ${stop.at} holds up ${stop.cases}, and ${cases.size} wait for it`)
            }
          }
        }
      }
    }
    console.info(`what work waits for, on the examples: ${records} records, ${moments} moments, ${told} pieces of work that stood still, ${left.length} left over`)
    expect(left.slice(0, 20)).toEqual([])
    expect(records).toBeGreaterThan(60)
    expect(told).toBeGreaterThan(1000)
  })
})

/* ------------------------------------------------------------------ the reference case */

describe('the reference, "An approval that waits over a weekend", the lead in steps', () => {
  it('has the three signs and their chain at the step where the ask reaches Inbox, and nothing at the step before', () => {
    const doc = loadSample('agent-platform-2027')
    if (!doc) throw new Error('no reference')
    const graph = readFactory(doc)
    const told = scenariosOf(doc).find((one) => one.name === 'An approval that waits over a weekend')
    if (!told) throw new Error('no such scenario')
    const run = simulate(graph, told, { part: 'lead' })
    const reader = readRun(run, graph)
    const beats = reader.beats()
    /** The moment the last move of a step has arrived (T2.1, "Which moment"). */
    const arrived = (n: number): Seconds => Math.max(beats[n].start, ...beats[n].moves.map((move) => run.spans[move].end))
    const step = beats.findIndex((beat) => beat.moves.some((move) => graph.links.get(run.spans[move].at)?.to === 'n_inbox'))
    expect(step).toBeGreaterThan(0)
    const waiting = waitingAt(run, graph, reader, arrived(step), { scope: '', orVisit: true })
    const monday = 7 * DAY - (4 * DAY + told.clock.hour * HOUR) + 9 * HOUR
    expect(told.clock.day).toBe(4)
    expect(waiting.waits.map((wait) => [wait.at, wait.cause, wait.line])).toEqual([
      ['n_lead', 'answer', false],
      ['n_inbox', 'closed', true],
    ])
    // Lead agent keeps its place and a Cloud computer, and waits for Reviewer by way of Ask a person and Inbox, until Monday 09:00.
    expect(waitAt(waiting, 'n_lead')).toMatchObject({
      keeps: ['n_lead', 'n_computers'],
      end: 'n_reviewer',
      via: ['e_lead_to_ask', 'e_ask_to_inbox', 'e_inbox_to_reviewer'],
      through: ['n_ask', 'n_inbox'],
      ends: 'at',
      until: monday,
      then: 'n_reviewer',
      guess: false,
    })
    expect(waitAt(waiting, 'n_inbox')).toMatchObject({ end: 'n_reviewer', via: ['e_inbox_to_reviewer'], until: monday })
    expect(waiting.stops).toEqual([{ at: 'n_reviewer', cause: 'closed', cases: 1, from: ['n_lead', 'n_inbox'], has: [], ends: 'at', until: monday, free: null, standing: 1 }])
    // At the step before, nothing stands still.
    expect(waitingAt(run, graph, reader, arrived(step - 1), { scope: '', orVisit: true })).toEqual({ time: arrived(step - 1), waits: [], stops: [] })
    // What held the lead, for the strip's line: that one wait, longest for Reviewer.
    const lead = reader.cases().find((one) => one.lead)
    const held = heldLongest(run, graph, reader, lead?.case ?? -1, 1)
    expect(held.map((wait) => [wait.at, wait.cause, wait.end])).toEqual([['n_lead', 'answer', 'n_reviewer']])
    expect((held[0].until as number) - held[0].since).toBeGreaterThan(2.5 * DAY)
  })
})

/* ------------------------------------------- how many of how many: a batch, a join */

describe('how many of how many: the size of a batch and the parts of a join', () => {
  it('a batch: how many the shape gathers into one, as drawn, by a change of the scenario while it is in force, by the what-if the run was asked with', () => {
    const spec = WAIT_CASES.waitForBatch()
    const pack = { target: { node: 'pack' } }
    // As drawn the packer gathers four: three are held, "3 of 4", until the fourth comes.
    expect(waitAt(at(made(spec), 300), 'pack')).toMatchObject({ cases: [0, 1, 2], of: 4, until: 600 })
    expect(waitAt(at(made(spec), 300), 'pack').missing).toBeUndefined()
    // A change of the scenario makes it five: the fourth order does not fill the batch, and four are held of five.
    const five = made(spec, { changes: [{ ...pack, set: { gathers: 5 } }] })
    expect(waitAt(at(five, 300), 'pack')).toMatchObject({ cases: [0, 1, 2], of: 5 })
    expect(waitAt(at(five, five.run.ended), 'pack')).toMatchObject({ cases: [0, 1, 2, 3], of: 5, ends: 'never' })
    // It is the engine's own number: with three, the three that come at once leave as one and nothing is held.
    const three = made(spec, { changes: [{ ...pack, set: { gathers: 3 } }] })
    expect(at(three, 300).waits).toEqual([])
    expect(waitAt(at(three, three.run.ended), 'pack')).toMatchObject({ cases: [3], of: 3 })
    // A change counts while it is in force, and a later one wins.
    const forAWhile = made(spec, { changes: [{ ...pack, set: { gathers: 9 } }, { ...pack, set: { gathers: 6 }, from: 200, until: 400 }] })
    expect([100, 300, 500].map((time) => waitAt(at(forAWhile, time), 'pack').of)).toEqual([9, 6, 9])
    // The what-if a run is asked with comes after the scenario's own changes and holds for the whole run (R16);
    // a run of the factory as it is drawn reads neither.
    const graph = factory(spec.shapes, spec.connectors)
    const told = scenario({ ...spec.scenario, changes: [{ ...pack, set: { gathers: 5 } }], whatIfs: [{ id: 'w', name: 'Seven', changes: [{ ...pack, set: { gathers: 7 } }] }] })
    const of = (run: FactoryRun): number | undefined => waitAt(waitingAt(run, graph, readRun(run, graph), 300), 'pack').of
    expect([of(simulate(graph, told)), of(simulate(graph, told, { whatIf: 'w' })), of(simulate(graph, told, { asDrawn: true }))]).toEqual([5, 7, 4])
    // No other wait has a number: a line, a timer.
    expect(at(made(heldByTimer()), 300).waits.every((wait) => wait.of === undefined && wait.missing === undefined)).toBe(true)
  })

  it('a batch on the examples as they ship: "In batches of twenty" is a what-if in both, and the batch is of 20', () => {
    for (const [sample, name] of [
      ['agent-platform-2027', 'Every email, then in batches'],
      ['emails-filtered', 'Every email, filtered, answered'],
    ] as const) {
      const doc = loadSample(sample)
      if (!doc) throw new Error(`no example ${sample}`)
      const graph = readFactory(doc)
      const told = scenariosOf(doc).find((one) => one.name === name)
      const twenty = told?.whatIfs?.find((one) => one.name === 'In batches of twenty')
      if (!told || !twenty) throw new Error(`${sample}: the scenario or its what-if is gone`)
      const run = simulate(graph, told, { part: 'load', whatIf: twenty.id })
      const reader = readRun(run, graph)
      let seen = 0
      for (let n = 1; n <= 24; n++) {
        for (const wait of waitingAt(run, graph, reader, (run.ended * n) / 24, { scope: '' }).waits) {
          if (wait.cause !== 'batch') continue
          seen++
          // Fewer are held than the batch is of: a batch that is full has left.
          expect([sample, wait.of, wait.cases.length < 20]).toEqual([sample, 20, true])
        }
      }
      expect(seen, `${sample}: moments at which work is held for the rest of a batch`).toBeGreaterThan(5)
    }
  })

  it('a join: the parts of the oldest piece of work in all and those still to come, as they come; "1 of 3"', () => {
    const one = made(WAIT_CASES.waitForParts())
    const numbers = (time: Seconds, from: Made = one): Array<[readonly number[], number | undefined, number | undefined]> =>
      at(from, time)
        .waits.filter((wait) => wait.at === 'join')
        .map((wait) => [wait.cases, wait.of, wait.missing])
    // Each pull request is read in three lanes. The part that was tested comes first (60 s): two are still to come.
    expect(numbers(75)).toEqual([[[0], 3, 2], [[3], 3, 2]])
    // Correctness has come (90 s): one is still to come, the part at Security review.
    expect(numbers(95)).toEqual([[[0], 3, 1], [[3], 3, 1]])
    expect(numbers(300)).toEqual([[[0], 3, 1], [[3], 3, 1]])
    // The first pull request has gone on (600 s); the second waits for its third part until 1,200 s.
    expect(numbers(900)).toEqual([[[3], 3, 1]])
    // What held one piece of work says the same of its wait at the join.
    expect(heldLongest(one.run, one.graph, one.reader, 3, 1)).toMatchObject([{ at: 'join', cause: 'parts', of: 3, missing: 1 }])
    // A record taken half way says the same numbers: a part the record has not yet brought to the join is still to come.
    const spec = WAIT_CASES.waitForParts()
    const graph = factory(spec.shapes, spec.connectors)
    const working = startSimulation(graph, scenario(spec.scenario))
    working.advance(300)
    const half: Made = { run: working.run, graph, reader: readRun(working.run, graph) }
    expect(numbers(75, half).map(([, of, missing]) => [of, missing])).toEqual([[3, 2]])
    expect(numbers(300, half)).toEqual([[[0], 3, 1], [[3], 3, 1]])
    // A run that stalled: one part of each pull request is held at the join for the other, which never comes.
    const never = made(WAIT_CASES.neverComes())
    expect(waitAt(at(never, never.run.ended), 'join')).toMatchObject({ cause: 'parts', ends: 'never', of: 2, missing: 1 })
  })

  it('on every example with a join the numbers hold together: one part at least is still to come, and one at least is held', () => {
    let joins = 0
    for (const [sample, name] of [
      ['review-bottleneck', 'One pull request in a busy week'],
      ['ai-software-factory', 'A chat message becomes a release'],
      ['dev-workflow', 'A working day'],
    ] as const) {
      const doc = loadSample(sample)
      if (!doc) throw new Error(`no example ${sample}`)
      const graph = readFactory(doc)
      const told = scenariosOf(doc).find((one) => one.name === name)
      if (!told) throw new Error(`${sample} has no scenario "${name}"`)
      for (const whatIf of [undefined, ...(told.whatIfs ?? [])]) {
        const run = simulate(graph, told, { part: 'load', ...(whatIf ? { whatIf: whatIf.id } : {}) })
        const reader = readRun(run, graph)
        for (let n = 1; n <= 24; n++) {
          for (const wait of waitingAt(run, graph, reader, (run.ended * n) / 24, { scope: '' }).waits) {
            if (wait.cause !== 'parts') {
              if (wait.cause !== 'batch') expect([wait.of, wait.missing]).toEqual([undefined, undefined])
              continue
            }
            joins++
            // Three lanes each: of three, one or two are still to come.
            expect([sample, wait.of, wait.missing === 1 || wait.missing === 2]).toEqual([sample, 3, true])
          }
        }
      }
    }
    expect(joins).toBeGreaterThan(10)
  })
})

/* ------------------------------------ the number that is said beside a "waits" sign */

describe('Wait.standing: all the work that stands still at a wait\'s shape for the same end, the bar aside', () => {
  /** What is the same for the work of one wait, whatever the bar. */
  const sameWait = (wait: Wait): string => `${wait.at}|${wait.cause}|${wait.line}|${wait.end}|${wait.via.join(',')}|${wait.through.join(',')}|${wait.keeps.join(',')}`

  it('the bar decides whether a wait is told, not how many are counted: three tickets in line and a fourth that comes late', () => {
    const spec = WAIT_CASES.waitInLine()
    const one = made(spec, { starts: [...(spec.scenario.starts ?? []), { at: { node: 'src' }, when: 150 }] })
    // At 160 s the third ticket has stood in line since the start (200 s in all) and the fourth for ten seconds (150 s in all).
    expect(waitAt(at(one, 160), 'desk')).toMatchObject({ cases: [2, 3], standing: 2 })
    // With a bar of three minutes only the third is told, and both are counted: at the wait and at the stop.
    const high = at(one, 160, { least: 180 })
    expect(waitAt(high, 'desk')).toMatchObject({ cases: [2], standing: 2, end: 'desk' })
    expect(stopAt(high, 'desk')).toMatchObject({ cases: 1, standing: 2 })
    // With a bar nothing passes, nothing is told and nothing is counted.
    expect(at(one, 160, { least: DAY }).waits).toEqual([])
    // A shape a budget stops holds no work: no number there.
    expect(at(made(WAIT_CASES.budgetSpent()), 450).waits.map((wait) => wait.standing)).toEqual([undefined])
  })

  it('check 5 a: "Ten times the mail" at 16:52 with the stage\'s bar: 80 waits are told in Inbox and at Mail agent, and 83 stand there', () => {
    const doc = loadSample('agent-platform-2027')
    if (!doc) throw new Error('no reference')
    const graph = readFactory(doc)
    const told = scenariosOf(doc).find((one) => one.name === 'Every email, then in batches')
    const more = told?.whatIfs?.find((one) => one.name === 'Ten times the mail')
    if (!told || !more) throw new Error('the scenario or its what-if is gone')
    const run = simulate(graph, told, { part: 'load', whatIf: more.id })
    const reader = readRun(run, graph)
    // One beat of a sign on screen: the run's length x 1.6 / 45.
    const bar = Math.max(THRESHOLDS.standsStill, (run.ended * 1.6) / 45)
    expect(bar).toBe(1024)
    const staged = waitingAt(run, graph, reader, 28_320, { scope: '', least: bar })
    expect(waitAt(staged, 'n_inbox')).toMatchObject({ end: 'n_reviewer', standing: 83 })
    expect(waitAt(staged, 'n_inbox').cases).toHaveLength(80)
    expect(stopAt(staged, 'n_reviewer')).toMatchObject({ cases: 80, standing: 83 })
    // An asker and its ask are one: the 83 whose asks stand in Inbox stand at Mail agent too; one more is being answered.
    const asking = staged.waits.filter((wait) => wait.at === 'n_mail')
    expect(asking.map((wait) => [wait.end, wait.cases.length, wait.standing])).toEqual([
      ['n_reviewer', 80, 83],
      [null, 1, 1],
    ])
    // By the minute all 83 are told, and the number is the same.
    const minute = waitingAt(run, graph, reader, 28_320, { scope: '' })
    expect([waitAt(minute, 'n_inbox').cases.length, waitAt(minute, 'n_inbox').standing]).toEqual([83, 83])
  })

  it('on the busy week and the thousand agents: whatever the bar, a wait counts what is told there with no bar', () => {
    const records: Made[] = [example('review-bottleneck', 'One pull request in a busy week'), example('agent-platform-2027', 'A thousand agents on a hundred computers')]
    let waits = 0
    let more = 0
    for (const one of records) {
      const bar = Math.max(THRESHOLDS.standsStill, (one.run.ended * 1.6) / 45)
      for (let n = 1; n < 16; n++) {
        const time = (one.run.ended * n) / 16
        const all = new Map(at(one, time, { scope: '', least: 1e-9 }).waits.map((wait) => [sameWait(wait), wait]))
        for (const wait of at(one, time, { scope: '', least: bar }).waits) {
          waits++
          const whole = all.get(sameWait(wait))
          expect(whole, `${one.run.scenario.name} at ${time}: ${sameWait(wait)}`).toBeDefined()
          expect([wait.standing, wait.cases.every((piece) => whole?.cases.includes(piece))]).toEqual([whole?.cases.length, true])
          expect(whole?.standing).toBe(whole?.cases.length)
          if ((wait.standing ?? 0) > wait.cases.length) more++
        }
      }
    }
    // The test has something to hold: many waits, and work under the bar at some of them.
    expect(waits).toBeGreaterThan(20)
    expect(more).toBeGreaterThan(0)
    // Sat 08:45 of the busy week: 391 waits are told at Reviewers with the stage's bar, 403 stand there; all 186 at Coding agents.
    const week = records[0]
    const saturday = at(week, 431_100, { scope: '', least: Math.max(THRESHOLDS.standsStill, (week.run.ended * 1.6) / 45) })
    expect([waitAt(saturday, 'n_reviewers').standing, stopAt(saturday, 'n_reviewers').standing]).toEqual([403, 403])
    expect(waitAt(saturday, 'n_reviewers').cases.length).toBeLessThan(403)
    expect(waitAt(saturday, 'n_agents').standing).toBe(186)
  })

  it('Wait.first: the front of all that stand there, where some of it stands under the bar: three tickets in line and a fourth that comes at 50 s', () => {
    const spec = WAIT_CASES.waitInLine()
    const one = made(spec, { starts: [...(spec.scenario.starts ?? []), { at: { node: 'src' }, when: 50 }] })
    // At 60 s the second ticket stands in line for 100 s in all and the third for 200 s, both since the start; the
    // fourth since 50 s, for 250 s in all. With no bar in the way the wait says all three itself, and carries no front.
    const all = waitAt(at(one, 60, { least: 0 }), 'desk')
    expect(all).toMatchObject({ cases: [1, 2, 3], standing: 3, since: 0 })
    expect(all.first).toBeUndefined()
    // With a bar of 220 s only the fourth is told: the front of the line, which goes on soonest, is what the bar
    // leaves out. `since` and `cases` are of what is told; `first` is the front of all three.
    const high = waitAt(at(one, 60, { least: 220 }), 'desk')
    expect(high).toMatchObject({ cases: [3], standing: 3, since: 50, first: { since: 0, cases: [1, 2, 3] } })
    // With a bar of three minutes the third and the fourth are told, and the front is still the second.
    expect(waitAt(at(one, 60, { least: 180 }), 'desk')).toMatchObject({ cases: [2, 3], standing: 3, since: 0, first: { since: 0, cases: [1, 2, 3] } })
    // A fifth and a sixth at 55 s (345 s and 445 s in line in all): the front names three, the oldest first, however many stand there.
    const more = made(spec, { starts: [...(spec.scenario.starts ?? []), { at: { node: 'src' }, when: 50 }, { at: { node: 'src' }, when: 55, count: 2 }] })
    expect(waitAt(at(more, 60, { least: 300 }), 'desk')).toMatchObject({ cases: [4, 5], standing: 5, since: 55, first: { since: 0, cases: [1, 2, 3] } })
  })

  it('Wait.first on what ships: whatever the bar, it is the front of the same wait asked with no bar, and absent where nothing stands under the bar', () => {
    const records: Made[] = [example('review-bottleneck', 'One pull request in a busy week'), example('agent-platform-2027', 'A thousand agents on a hundred computers')]
    let fronts = 0
    let older = 0
    for (const one of records) {
      const bar = Math.max(THRESHOLDS.standsStill, (one.run.ended * 1.6) / 45)
      for (let n = 1; n < 16; n++) {
        const time = (one.run.ended * n) / 16
        const all = new Map(at(one, time, { scope: '', least: 0 }).waits.map((wait) => [sameWait(wait), wait]))
        // With no bar nothing stands under it: no wait carries a front.
        for (const wait of all.values()) expect(wait.first, `${one.run.scenario.name} at ${time}: ${sameWait(wait)}`).toBeUndefined()
        for (const wait of at(one, time, { scope: '', least: bar }).waits) {
          const whole = all.get(sameWait(wait))
          if ((wait.standing ?? 0) <= wait.cases.length) {
            expect(wait.first, `${one.run.scenario.name} at ${time}: ${sameWait(wait)}`).toBeUndefined()
            continue
          }
          fronts++
          expect(wait.first, `${one.run.scenario.name} at ${time}: ${sameWait(wait)}`).toEqual({ since: whole?.since, cases: whole?.cases.slice(0, 3) })
          if ((wait.first?.since ?? wait.since) < wait.since) older++
        }
      }
    }
    // The test has something to hold: waits with work under the bar, and some whose first is older than the first that is told.
    expect(fronts).toBeGreaterThan(0)
    expect(older).toBeGreaterThan(0)
    // Check 5 a, "Ten times the mail" at 16:52 with the stage's bar: 80 of the 83 in Inbox are told; the front is that of all 83.
    const doc = loadSample('agent-platform-2027')
    if (!doc) throw new Error('no reference')
    const graph = readFactory(doc)
    const told = scenariosOf(doc).find((scene) => scene.name === 'Every email, then in batches')
    const tenfold = told?.whatIfs?.find((scene) => scene.name === 'Ten times the mail')
    if (!told || !tenfold) throw new Error('the scenario or its what-if is gone')
    const run = simulate(graph, told, { part: 'load', whatIf: tenfold.id })
    const reader = readRun(run, graph)
    const staged = waitAt(waitingAt(run, graph, reader, 28_320, { scope: '', least: Math.max(THRESHOLDS.standsStill, (run.ended * 1.6) / 45) }), 'n_inbox')
    const minute = waitAt(waitingAt(run, graph, reader, 28_320, { scope: '' }), 'n_inbox')
    expect([staged.cases.length, staged.standing, minute.cases.length]).toEqual([80, 83, 83])
    expect(staged.first).toEqual({ since: minute.since, cases: minute.cases.slice(0, 3) })
    expect(minute.first).toBeUndefined()
  })

  it('Wait.first where a piece of work stands in one line with two parts and the bar leaves the older untold: the piece is counted once and stands since its older part', () => {
    // A fan-out sends every task down two lanes (10 s and 100 s), and both hand off to one desk (one at a time, 300 s).
    const lanes = (starts: NonNullable<ScenarioSpec['starts']>): Made =>
      made({
        shapes: [
          { id: 'src', role: 'source', by: 'system', makes: 'task' },
          { id: 'split', by: 'code', sends: 'all' },
          { id: 'a', by: 'code', takes: 10, workers: 8 },
          { id: 'b', by: 'code', takes: 100, workers: 8 },
          { id: 'desk', label: 'Desk', by: 'agent', workers: 1, takes: 300 },
          { id: 'out', by: 'system' },
        ],
        connectors: [
          { id: 's', from: 'src', to: 'split' },
          { id: 'sa', from: 'split', to: 'a' },
          { id: 'sb', from: 'split', to: 'b' },
          { id: 'ad', from: 'a', to: 'desk' },
          { id: 'bd', from: 'b', to: 'desk' },
          { id: 'o', from: 'desk', to: 'out' },
        ],
        scenario: { load: 'stream', starts },
      })
    const inLine = (one: Made): Array<[number, Seconds, Seconds]> => one.run.spans.filter((span) => span.at === 'desk' && span.kind === 'wait').map((span) => [span.case, span.start, span.end])
    // Two tasks at once. The desk takes the first's quick part at 10 s; the other task's quick part stands in line
    // from 10 s to 310 s, and its slow part from 100 s to 910 s; the first's slow part from 100 s to 610 s.
    const two = lanes([{ at: { node: 'src' }, when: 0, count: 2 }])
    const lines = inLine(two)
    const twice = lines[0][0]
    const once = lines[1][0]
    expect(lines).toEqual([
      [twice, 10, 310],
      [once, 100, 610],
      [twice, 100, 910],
    ])
    // At 250 s with no bar, and by the minute: the piece with two parts is the first, since 10 s; no front beside it.
    for (const least of [0, 60]) {
      const all = waitAt(at(two, 250, { scope: '', least }), 'desk')
      expect(all).toMatchObject({ cases: [twice, once], since: 10, standing: 2 })
      expect(all.first).toBeUndefined()
    }
    // A bar of 400 s tells both pieces, by their slow parts (510 s and 810 s in line), and leaves the older part of
    // one of them untold (300 s): nothing is counted twice, and the front is still the piece that came at 10 s.
    expect(waitAt(at(two, 250, { scope: '', least: 400 }), 'desk')).toMatchObject({ cases: [once, twice], since: 100, standing: 2, first: { since: 10, cases: [twice, once] } })
    // A bar of 600 s tells that piece alone, by its slow part: the front names it first, since its older part.
    expect(waitAt(at(two, 250, { scope: '', least: 600 }), 'desk')).toMatchObject({ cases: [twice], since: 100, standing: 2, first: { since: 10, cases: [twice, once] } })

    // Six tasks, three at once and three at 50 s: at every moment and whatever the bar, the front of a wait is
    // what the same wait says of itself with no bar, and it counts what is told there with no bar. Where every
    // piece of work is told, it carries a front of its own only where an older part moves it: where `since` and
    // `cases` do not say it.
    const six = lanes([
      { at: { node: 'src' }, when: 0, count: 3 },
      { at: { node: 'src' }, when: 50, count: 3 },
    ])
    expect(inLine(six)).toHaveLength(11)
    let fronts = 0
    let allTold = 0
    for (let time = 5; time < six.run.ended; time += 15) {
      const whole = at(six, time, { scope: '', least: 0 }).waits.find((wait) => wait.at === 'desk')
      for (const least of [30, 150, 250, 400, 600, 900, 1500, 2500, 4000]) {
        const wait = at(six, time, { scope: '', least }).waits.find((one) => one.at === 'desk')
        if (!wait) continue
        const where = `at ${time} s, a bar of ${least} s`
        expect(whole, where).toBeDefined()
        expect(wait.standing, where).toBe(whole?.cases.length)
        const said = { since: wait.since, cases: wait.cases.slice(0, 3) }
        expect(wait.first ?? said, where).toEqual({ since: whole?.since, cases: whole?.cases.slice(0, 3) })
        if (wait.first === undefined) continue
        fronts++
        if (wait.standing !== wait.cases.length) continue
        expect(wait.first, where).not.toEqual(said)
        allTold++
      }
    }
    // The test has something to hold: fronts, and among them some where every piece of work is told and an older part is not.
    expect(fronts).toBeGreaterThan(20)
    expect(allTold).toBeGreaterThan(5)

    // An older part under the bar that does not move the front makes none. Four tasks at once and two at 1,000 s:
    // at 1,300 s three of the first four stand in line since 100 s, and the fifth with two parts, since 1,010 s
    // (1,400 s in line) and since 1,100 s (1,910 s in line); the sixth's are both longer.
    const late = lanes([
      { at: { node: 'src' }, when: 0, count: 4 },
      { at: { node: 'src' }, when: 1000, count: 2 },
    ])
    const pieces = [...new Set(late.run.items.map((item) => item.case))].sort((a, b) => a - b)
    expect(waitAt(at(late, 1300, { scope: '', least: 0 }), 'desk')).toMatchObject({ cases: pieces.slice(1), since: 100, standing: 5 })
    // A bar of 1,405 s tells all five, the fifth by its younger part (so it comes after the sixth); its older part
    // would be the fourth of the line: `since` and the first three say the front as they are.
    const fifth = waitAt(at(late, 1300, { scope: '', least: 1405 }), 'desk')
    expect(fifth).toMatchObject({ cases: [pieces[1], pieces[2], pieces[3], pieces[5], pieces[4]], since: 100, standing: 5 })
    expect(fifth.first).toBeUndefined()
    // A bar of 1,500 s leaves the second task untold whole: the front names it, as before this case was cured.
    expect(waitAt(at(late, 1300, { scope: '', least: 1500 }), 'desk')).toMatchObject({ cases: [pieces[2], pieces[3], pieces[5], pieces[4]], standing: 5, first: { since: 100, cases: pieces.slice(1, 4) } })
  })
})

/* ------------------------------------------------------------------ check 5 of T12 */

describe('check 5 of T12: the examples\' loads as they ship', () => {
  it('the nearest moment they have: "Every email, then in batches" with "Ten times the mail" at 16:52, 83 at one shape and three chains', () => {
    const doc = loadSample('agent-platform-2027')
    if (!doc) throw new Error('no reference')
    const graph = readFactory(doc)
    const told = scenariosOf(doc).find((one) => one.name === 'Every email, then in batches')
    const more = told?.whatIfs?.find((one) => one.name === 'Ten times the mail')
    if (!told || !more) throw new Error('the scenario or its what-if is gone')
    const run = simulate(graph, told, { part: 'load', whatIf: more.id })
    const waiting = waitingAt(run, graph, readRun(run, graph), 28_320, { scope: '' })
    // One sign a shape: Mail agent and Inbox wait, Reviewer holds work up.
    expect(holdsUp(waiting)).toEqual(['n_reviewer'])
    expect(waitsElsewhere(waiting)).toEqual(['n_inbox', 'n_mail'])
    expect(stopAt(waiting, 'n_reviewer')).toMatchObject({ cause: 'full', cases: 83 })
    expect(waitAt(waiting, 'n_inbox').cases).toHaveLength(83)
    // No example's load has more than five chains at once (searched: every scenario, with each of its what-ifs,
    // 240 moments each): here are three waits, all for Reviewer, and nothing would be left out of the five ties.
    const way = ['e_mail_to_ask', 'e_ask_to_inbox', 'e_inbox_to_reviewer']
    expect(waiting.waits.filter((wait) => wait.end !== wait.at).map((wait) => [wait.at, wait.cause, wait.cases.length, wait.end, wait.via, wait.through])).toEqual([
      ['n_mail', 'answer', 83, 'n_reviewer', way, ['n_ask', 'n_inbox']],
      ['n_inbox', 'full', 83, 'n_reviewer', ['e_inbox_to_reviewer'], []],
      // The one whose ask is being answered: by the tool Ask a person, which keeps its place meanwhile, and Inbox to
      // Reviewer, who is at work on it (T2.3: "a dot where somebody is answering now"), not to the tool.
      ['n_mail', 'answer', 1, null, way, ['n_ask', 'n_inbox', 'n_reviewer']],
    ])
    const answered = waiting.waits.find((wait) => wait.end === null)
    const working = (where: StationId): boolean => run.spans.some((span) => span.kind === 'work' && span.via === undefined && span.at === where && span.case === answered?.cases[0] && span.start <= 28_320 && 28_320 < span.end)
    expect([working('n_ask'), working('n_reviewer')]).toEqual([true, true])
  })

  it('on every example as it ships: an ask that is being answered ends where the record has somebody at work on it', () => {
    let seen = 0
    for (const sample of SAMPLES) {
      const doc = loadSample(sample.id)
      if (!doc) continue
      const graph = readFactory(doc)
      for (const told of scenariosOf(doc)) {
        const run = simulate(graph, told, { part: 'load' })
        if (!run.items.some((item) => item.call)) continue
        const reader = readRun(run, graph)
        for (let n = 1; n <= 24; n++) {
          const time = (run.ended * n) / 25
          for (const wait of waitingAt(run, graph, reader, time).waits) {
            if (wait.cause !== 'answer' || wait.end !== null || wait.through.length === 0) continue
            seen++
            // The last shape of the way has that piece of work at work, and no ask of that work is out from there.
            const last = wait.through[wait.through.length - 1]
            const piece = wait.cases[0]
            const there = run.spans.filter((span) => span.case === piece && span.kind === 'work' && span.via === undefined && span.at === last && span.start <= time && time <= span.end)
            expect(there.length, `${sample.id} / ${told.name} at ${time} s: piece ${piece} at ${last}`).toBeGreaterThan(0)
            const asksOn = run.items.filter((item) => item.call && item.parent !== null && there.some((span) => span.item === item.parent) && item.born <= time && (item.ended === null || item.ended > time))
            const further = asksOn.filter((item) => run.spans.some((span) => span.item === item.id && span.kind === 'work' && span.via === undefined && span.start <= time && time < span.end))
            expect(further.map((item) => item.id), `${sample.id} / ${told.name} at ${time} s: piece ${piece} is worked on further on than ${last}`).toEqual([])
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(20)
  })
})

/* ------------------------------------------------------- a record that grows, once more */

describe('a record that grows: what is written to a span after it was indexed', () => {
  it('a wait that ends as over budget after it was read still counts as work the budget turned away', () => {
    // Five tasks at once for the agent of `budgetSpent`: the third visit spends the budget at 300 s, and the two
    // that stood in line since the start do not start (R15): their waits end as over budget, long after they began.
    const spec = WAIT_CASES.budgetSpent()
    const told = scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 5 }] })
    const graph = factory(spec.shapes, spec.connectors, spec.inner)
    const working = startSimulation(graph, told)
    working.advance(150)
    const run = working.run
    // Read while the two stand in line: they are waits like any other, at a full shape.
    const early = waitingAt(run, graph, readRun(run, graph), 150)
    expect(early.waits.map((wait) => [wait.at, wait.cause, wait.cases.length, wait.ends])).toEqual([['agent', 'full', 3, 'working']])
    working.advance(Infinity)
    const grown = waitingAt(run, graph, readRun(run, graph), run.ended)
    const whole = simulate(graph, told)
    const fresh = waitingAt(whole, graph, readRun(whole, graph), whole.ended)
    expect(stopAt(fresh, 'purse')).toMatchObject({ cause: 'budget', cases: 2, from: ['agent'] })
    expect(grown).toEqual(fresh)
  })
})

describe('check 5 of T12, its second half: the reference\'s "A budget runs out", to its end', () => {
  it('the shape that holds the budget has turned 38 pieces of work away, and the budget is the whole drawing\'s: every shape that takes part is stopped', () => {
    const doc = loadSample('agent-platform-2027')
    if (!doc) throw new Error('no reference')
    const graph = readFactory(doc)
    const told = scenariosOf(doc).find((one) => one.name === 'A budget runs out')
    if (!told) throw new Error('the scenario is gone')
    const run = simulate(graph, told, { part: 'load' })
    const reader = readRun(run, graph)
    const waiting = waitingAt(run, graph, reader, run.ended, { scope: '' })
    const budget = stopAt(waiting, 'n_budget')
    expect(budget).toMatchObject({ cause: 'budget', cases: 38, whole: true, has: [], until: null, free: null })
    expect(budget.standing).toBeUndefined()
    // A wait for each shape that is stopped, as the reader of the run says it is stopped: no work is in them, and no connector ties them.
    const stopped = [...reader.frameAt({ at: 'time', time: run.ended, glide: 0 }, { scope: '' }).stations].filter(([, now]) => now.state === 'stopped').map(([node]) => node)
    const coins = waiting.waits.filter((wait) => wait.cause === 'budget')
    expect(coins.map((wait) => wait.at).sort()).toEqual(stopped.filter((node) => node !== 'n_budget').sort())
    expect(coins.length).toBeGreaterThan(30)
    expect(coins.every((wait) => wait.end === 'n_budget' && wait.cases.length === 0 && wait.via.length === 0 && wait.ends === 'open')).toBe(true)
    expect([...budget.from].sort()).toEqual(coins.map((wait) => wait.at).sort())
  })
})
