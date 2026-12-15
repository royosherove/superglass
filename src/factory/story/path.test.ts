import { describe, expect, it } from 'vitest'
import { isTour, scenariosOf } from '../../model/factory'
import type { ArchDocument, FactoryRun, Scenario, ScenarioStep, StationId, StepHop } from '../../model/types'
import { linkSpec, startDiagram } from '../../samples/builder'
import { call, handOff, on, relation, uses } from '../../samples/factory/kit'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { alarmAtNight } from '../../samples/factory/alarmAtNight'
import { emailsFiltered } from '../../samples/factory/emailsFiltered'
import { reviewBottleneck } from '../../samples/factory/reviewBottleneck'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { aiSoftwareFactory } from '../../samples/softwareFactory'
import { checkScenario, readFactory, readRun, simulate, waysOn } from '../engine'
import type { Beat, FactoryGraph, Link, RunReader, SimulateOptions } from '../engine'
import { doorway as doorwayCase, ticketToPr, toldSplit, toldSplitSteps, toldTicketSteps } from '../engine/testcases'
import { factoryDoc, scenario } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import { captionFor, describeStep } from './captions'
import type { RecordingWay, StepContext } from './path'
import {
  cutAfter,
  followers,
  insertStep,
  insertSteps,
  leadCase,
  moveStep,
  noteStep,
  pathAsSteps,
  recordingWays,
  removeSteps,
  routesTo,
  stepsFor,
  stepsOf,
  whereIsTheWork,
  withWorkName,
  workName,
} from './path'

/* --------------------------------------------------------------- what the tests stand on */

interface Told {
  doc: ArchDocument
  graph: FactoryGraph
  scenario: Scenario
}

const told = (doc: ArchDocument, steps: readonly ScenarioStep[]): Told => ({ doc, graph: readFactory(doc), scenario: scenario({ steps: [...steps] }) })

/** The three told stories the condition is held to: the engine's two told cases and the story an example ships with. */
const STORIES: Record<string, () => Told> = {
  'ticket to pull request (engine case)': () => told(factoryDoc(ticketToPr().shapes, ticketToPr().connectors), toldTicketSteps),
  'a split, a join and an ask (engine case)': () => told(factoryDoc(toldSplit().shapes, toldSplit().connectors), toldSplitSteps),
  'Ticket to merged pull request (the example)': () => {
    const doc = ticketToPullRequest()
    const shipped = scenariosOf(doc).find((one) => one.steps.length > 0) as Scenario
    return { doc, graph: readFactory(doc), scenario: shipped }
  },
}

/** The copies of the connector a hop names. */
function linksOf(graph: FactoryGraph, hop: StepHop): Link[] {
  return [...graph.links.values()].filter((link) => link.edgeId === hop.edge && (link.diagram ?? undefined) === hop.diagram)
}

/** True when the run has the work travel every hop of the step, in the hop's direction, because of that step. */
function travelled(graph: FactoryGraph, run: FactoryRun, step: ScenarioStep): boolean {
  return step.hops.every((hop) => {
    const ids = new Set(linksOf(graph, hop).map((link) => link.id))
    return run.spans.some((span) => span.kind === 'move' && span.step === step.id && ids.has(span.at) && !!span.back === !!hop.back)
  })
}

/** A way taken: put in after step `after` with the steps after it cut. What the engine says about it. */
function take(graph: FactoryGraph, base: Scenario, after: number, way: RecordingWay, opts: SimulateOptions = {}): { refused: string[]; travelled: boolean; scenario: Scenario } {
  const added = stepsFor(way)
  const next = insertSteps(cutAfter(base, after), after, added)
  const refused = checkScenario(graph, next)
    .filter((problem) => problem.code === 'stepCannotHappen' || problem.code === 'stepWithoutConnector')
    .map((problem) => problem.say)
  const run = simulate(graph, next, opts)
  return { refused, travelled: added.every((step) => travelled(graph, run, step)), scenario: next }
}

/** The stop that tells a step: its own, or the stop of the step before it when the engine folds a step with no caption into that one (4.6). */
function beatOf(beats: readonly Beat[], step: ScenarioStep | undefined): Beat | undefined {
  return step === undefined ? undefined : beats.find((beat) => beat.step === step.id || beat.steps.includes(step.id))
}

/** The story up to step `after`, run: where the work is then, once the stop that tells that step has played. */
function placeAfter(graph: FactoryGraph, base: Scenario, after: number, opts: SimulateOptions = {}): { at: StationId[]; run: FactoryRun; reader: RunReader; beats: readonly Beat[] } {
  const cut = cutAfter(base, after)
  const run = simulate(graph, cut, opts)
  const reader = readRun(run, graph)
  const beats = reader.beats()
  const beat = beatOf(beats, cut.steps[after]) ?? beats[beats.length - 1]
  const at = after >= 0 && beat ? whereIsTheWork(run, reader, leadCase(run), beat) : []
  return { at, run, reader, beats }
}

const names = (ways: readonly RecordingWay[]): string[] => ways.map((way) => `${way.kind} ${way.role} ${way.label}`)
const edges = (ways: readonly RecordingWay[]): string[] => ways.map((way) => way.hops.map((hops) => hops.map((hop) => (hop.back ? `<${hop.edge}` : hop.edge)).join('+')).join(' > '))

/* -------------------------------------------------------------------- the list of steps */

describe('the list of steps', () => {
  const step = (id: string, edge?: string): ScenarioStep => ({ id, hops: edge ? [{ edge }] : [], say: id })
  const base = scenario({ steps: [step('a', 'e1'), step('b'), step('c', 'e2')] })
  const ids = (one: Scenario): string => one.steps.map((s) => s.id).join('')

  it('puts steps in after a step, before the first, and at the end', () => {
    const x = [step('x', 'e9'), step('y')]
    expect(ids(insertSteps(base, 0, x))).toBe('axybc')
    expect(ids(insertSteps(base, -1, x))).toBe('xyabc')
    expect(ids(insertSteps(base, 2, x))).toBe('abcxy')
    expect(ids(insertSteps(base, 99, x))).toBe('abcxy')
    expect(ids(insertSteps(base, -7, x))).toBe('xyabc')
    expect(insertSteps(base, 1, [])).toBe(base)
    expect(ids(base)).toBe('abc')
  })

  it('removes, moves and cuts without touching what it was given', () => {
    expect(ids(removeSteps(base, ['b', 'nobody']))).toBe('ac')
    expect(removeSteps(base, ['nobody'])).toBe(base)
    expect(ids(moveStep(base, 'b', -1))).toBe('bac')
    expect(ids(moveStep(base, 'b', 1))).toBe('acb')
    expect(moveStep(base, 'a', -1)).toBe(base)
    expect(moveStep(base, 'c', 1)).toBe(base)
    expect(moveStep(base, 'nobody', 1)).toBe(base)
    expect(ids(cutAfter(base, 0))).toBe('a')
    expect(ids(cutAfter(base, -1))).toBe('')
    expect(cutAfter(base, 2)).toBe(base)
    expect(cutAfter(base, 50)).toBe(base)
    expect(ids(base)).toBe('abc')
  })

  it('makes a caption with nothing moving, and one step for each hop of a way', () => {
    const note = noteStep({ node: 'n1', diagram: 'd1' }, 'Look here.')
    expect(note).toMatchObject({ hops: [], say: 'Look here.', at: { node: 'n1', diagram: 'd1' } })
    expect(noteStep()).toMatchObject({ hops: [], say: '' })
    expect(noteStep().at).toBeUndefined()
    const way: RecordingWay = { hops: [[{ edge: 'e1' }], [{ edge: 'e2', diagram: 'd' }]], to: { node: 'n' }, role: 'flow', on: '', kind: 'route', label: '' }
    const made = stepsFor(way)
    expect(made.map((s) => s.hops)).toEqual([[{ edge: 'e1' }], [{ edge: 'e2', diagram: 'd' }]])
    expect(made.every((s) => s.say === '' && /^st_/.test(s.id))).toBe(true)
    expect(new Set([...made, ...stepsFor(way), note].map((s) => s.id)).size).toBe(5)
    made[0].hops[0].edge = 'changed'
    expect(way.hops[0][0].edge).toBe('e1')
  })

  it('finds the steps a beat shows: the one it names, those the engine folds into it, none for a path the work finds', () => {
    const beat: Beat = { index: 0, steps: [], title: '', say: '', start: 0, end: 0, scope: '', nodes: [], edges: [], moves: [] }
    expect(stepsOf(base, { ...beat, step: 'c' }).map((s) => s.id)).toEqual(['c'])
    expect(stepsOf(base, { ...beat, step: 'c', steps: ['c', 'a'] } as Beat).map((s) => s.id)).toEqual(['a', 'c'])
    expect(stepsOf(base, beat)).toEqual([])
    expect(stepsOf(base, { ...beat, step: 'gone' })).toEqual([])
    expect(stepsOf(scenario(), { ...beat, step: 'a' })).toEqual([])
  })

  it('puts one step in where several go', () => {
    expect(ids(insertStep(base, 0, step('x')))).toBe('axbc')
    expect(ids(insertStep(base, -1, step('x')))).toBe('xabc')
    expect(ids(insertStep(base, 99, step('x')))).toBe('abcx')
    expect(ids(base)).toBe('abc')
  })

  describe('the name of the lead is on its start', () => {
    const ticket = (): Told => STORIES['ticket to pull request (engine case)']()

    it('reads the start, and for a story written before the start carried it, its first hop', () => {
      expect(workName(base)).toBe('')
      expect(workName(scenario({ starts: [{ at: { node: 'ticket' }, when: 0, label: '  Dark mode ' }], steps: [step('a', 'e1')] }))).toBe('Dark mode')
      const before = scenario({ steps: [step('n'), { id: 'a', hops: [{ edge: 'e1', label: 'Fix the login timeout' }], say: '' }] })
      expect(workName(before)).toBe('Fix the login timeout')
      // The start says it first.
      expect(workName({ ...before, starts: [{ at: { node: 'ticket' }, when: 0, label: 'Dark mode' }] })).toBe('Dark mode')
      expect(workName({ ...before, starts: [{ at: { node: 'ticket' }, when: 0 }] })).toBe('Fix the login timeout')
    })

    it('writes the name on the start a scenario lists, and takes it away', () => {
      const start = { at: { node: 'ticket' }, when: 0, label: 'Dark mode' }
      const withStart = scenario({ starts: [start, { at: { node: 'agent' }, when: 60 }], steps: [step('a', 'e1')] })
      const renamed = withWorkName(withStart, '  Light   mode ')
      expect(workName(renamed)).toBe('Light mode')
      expect(renamed.starts).toEqual([{ at: { node: 'ticket' }, when: 0, label: 'Light mode' }, { at: { node: 'agent' }, when: 60 }])
      expect(renamed.steps).toBe(withStart.steps)
      expect(start.label).toBe('Dark mode')
      expect(withWorkName(renamed, 'Light mode')).toBe(renamed)
      const bare = withWorkName(renamed, '')
      expect(workName(bare)).toBe('')
      expect(bare.starts[0]).toEqual({ at: { node: 'ticket' }, when: 0 })
      // A start with no name yet takes it, with or without a graph.
      expect(withWorkName(bare, 'Acme').starts[0]).toEqual({ at: { node: 'ticket' }, when: 0, label: 'Acme' })
      // A name is one line of what a file keeps for it.
      expect(workName(withWorkName(bare, 'x'.repeat(200))).length).toBe(80)
    })

    it('a scenario that lists no start gets the lead where the engine starts it anyway: the same run', () => {
      const { graph, scenario: story } = ticket()
      // No steps: the first entry.
      const empty = scenario()
      const named = withWorkName(empty, 'Fix the login timeout', graph)
      expect(named.starts).toEqual([{ at: { node: 'ticket' }, when: 0, label: 'Fix the login timeout' }])
      expect(named.steps).toEqual([])
      expect(workName(named)).toBe('Fix the login timeout')
      // A told story: the shape its first step that moves leaves, whatever comes before it.
      const late = insertSteps(cutAfter({ ...story, steps: story.steps.slice(5) }, 3), -1, [noteStep()])
      expect(late.steps[1].hops[0].edge).toBe('e7')
      expect(withWorkName(late, 'Acme', graph).starts).toEqual([{ at: { node: 'agent' }, when: 0, label: 'Acme' }])
      // The run is the same, to the span: where, when, how long, what it cost.
      for (const one of [empty, story, late]) {
        const plain = simulate(graph, one)
        const withName = simulate(graph, withWorkName(one, 'Acme', graph))
        expect(withName.spans.map((span) => [span.kind, span.at, span.start, span.end, span.outcome])).toEqual(plain.spans.map((span) => [span.kind, span.at, span.start, span.end, span.outcome]))
        expect(withName.totals.cost).toBe(plain.totals.cost)
        expect(withName.ended).toBe(plain.ended)
        // And the lead's part of it is too.
        expect(simulate(graph, withWorkName(one, 'Acme', graph), { part: 'lead' }).spans.length).toBe(simulate(graph, one, { part: 'lead' }).spans.length)
      }
    })

    it('takes the name off the first hop once the start carries it: one place, and the engine would call the work by the hop again', () => {
      const { graph, scenario: story } = ticket()
      const before = { ...story, steps: [{ ...story.steps[0], hops: [{ edge: 'e1', label: 'Fix the login timeout' }] }, ...story.steps.slice(1)] }
      expect(workName(before)).toBe('Fix the login timeout')
      const renamed = withWorkName(before, 'Dark mode', graph)
      expect(renamed.starts).toEqual([{ at: { node: 'ticket' }, when: 0, label: 'Dark mode' }])
      expect(renamed.steps[0].hops).toEqual([{ edge: 'e1' }])
      expect(before.steps[0].hops[0].label).toBe('Fix the login timeout')
      expect(workName(renamed)).toBe('Dark mode')
      // Taking the name away takes it from both.
      const bare = withWorkName(before, '', graph)
      expect(workName(bare)).toBe('')
      expect(bare.starts).toEqual([])
      expect(bare.steps[0].hops).toEqual([{ edge: 'e1' }])
    })

    it('a tour has no lead: nothing changes, and no start is listed that would send work', () => {
      const { graph } = ticket()
      const tour = scenario({ steps: [noteStep({ node: 'agent' }, 'This is the agent.'), noteStep({ node: 'ci' }, 'And this checks its work.')] })
      expect(isTour(tour)).toBe(true)
      expect(withWorkName(tour, 'Acme', graph)).toBe(tour)
      expect(withWorkName(tour, 'Acme')).toBe(tour)
      expect(simulate(graph, tour, { part: 'lead' }).items).toEqual([])
    })

    it('with no graph to say where the lead starts, a story is named where stories written before have it, and a scenario with no step that moves stays as it is', () => {
      const named = withWorkName(base, '  Fix the   login timeout ')
      expect(workName(named)).toBe('Fix the login timeout')
      expect(named.starts).toEqual([])
      expect(named.steps[0].hops[0]).toEqual({ edge: 'e1', label: 'Fix the login timeout' })
      expect(base.steps[0].hops[0]).toEqual({ edge: 'e1' })
      expect(withWorkName(named, 'Fix the login timeout')).toBe(named)
      expect(workName(withWorkName(named, ''))).toBe('')
      expect(withWorkName(named, '').steps[0].hops[0]).toEqual({ edge: 'e1' })
      const empty = scenario({ steps: [] })
      expect(withWorkName(empty, 'Acme')).toBe(empty)
      // A factory with no entry sends nothing: there is nowhere to list the lead.
      const nowhere = readFactory(factoryDoc([{ id: 'zone', kind: 'zone' }], []))
      expect(withWorkName(empty, 'Acme', nowhere)).toBe(empty)
      // The engine carries a name on the first hop: the work of the run is called that.
      const { graph, scenario: story } = ticket()
      expect(simulate(graph, withWorkName(story, 'Fix the login timeout')).items[0].label).toBe('Fix the login timeout')
    })
  })

  it('names the piece of work a story follows', () => {
    const { graph, scenario: story } = STORIES['ticket to pull request (engine case)']()
    const run = simulate(graph, story)
    expect(leadCase(run)).toBe(run.items.find((item) => item.parent === null)?.case)
    expect(leadCase({ ...run, items: [] })).toBe(-1)
  })

  it('counts the steps a hand-off put in would strand', () => {
    const { graph, scenario: story } = STORIES['ticket to pull request (engine case)']()
    expect(followers(graph, story, -1)).toBe(14)
    expect(followers(graph, story, 5)).toBe(8)
    expect(followers(graph, story, 13)).toBe(0)
    const withNotes = insertSteps(story, 7, [noteStep(), { id: 'gone', hops: [{ edge: 'no-such-connector' }], say: '' }, { id: 'uses', hops: [{ edge: 'e3' }], say: '' }])
    expect(followers(graph, withNotes, 5)).toBe(8)
    expect(followers(graph, scenario(), 0)).toBe(0)
  })
})

/* --------------------------------------------------------------------- where the work is */

describe('where the work is', () => {
  it.each(Object.keys(STORIES))('%s: after every step, read from the stop or from the whole run', (name) => {
    const { graph, scenario: story } = STORIES[name]()
    const whole = simulate(graph, story)
    const reader = readRun(whole, graph)
    const beats = reader.beats()
    // A stop for each step, less the steps with no caption of their own, which the engine tells in the stop before (4.6).
    expect(beats.length).toBeLessThanOrEqual(story.steps.length)
    expect(beats.length).toBeGreaterThanOrEqual(story.steps.filter((one) => one.say.trim() !== '').length)
    story.steps.forEach((step, k) => {
      const cut = placeAfter(graph, story, k)
      // Where the hops of the story so far end. A call leaves the work where it is, and so does whoever picks a call up.
      const expected = new Set<StationId>()
      const moves = (one: ScenarioStep): boolean => linksOf(graph, one.hops[0])[0].role === 'flow' && graph.stations.get(linksOf(graph, one.hops[0])[0].from)?.role !== 'wait'
      const last = [...story.steps.slice(0, k + 1)].reverse().find(moves) as ScenarioStep
      for (const hop of last.hops) expected.add(linksOf(graph, hop)[0].to)
      if (name.startsWith('a split')) {
        // The parts that have not moved on yet are still where the split sent them.
        const split = toldSplitSteps[2].hops.map((hop) => linksOf(graph, hop)[0].to)
        const joined = toldSplitSteps[3].hops.map((hop) => linksOf(graph, hop)[0].to)
        if (k === 2) split.forEach((id) => expected.add(id))
        if (k === 3) joined.forEach((id) => expected.add(id))
      }
      expect(new Set(cut.at), `after step ${k + 1} (${step.id})`).toEqual(expected)
      // The same from the run of the whole story, at that stop: two steps on one moment are told apart.
      // (A stop that also tells the step after this one has that step happen in it too.)
      const stop = beatOf(beats, step) as Beat
      expect(stop, `the stop of step ${k + 1}`).toBeDefined()
      const lastTold = story.steps.findLastIndex((one) => stop.step === one.id || stop.steps.includes(one.id))
      if (lastTold === k) expect(new Set(whereIsTheWork(whole, reader, leadCase(whole), stop)), `whole run, step ${k + 1}`).toEqual(expected)
      // And, the story ending there, once everything has happened.
      expect(new Set(whereIsTheWork(cut.run, cut.reader, leadCase(cut.run), Infinity)), `cut run, step ${k + 1}`).toEqual(expected)
      expect(new Set(whereIsTheWork(cut.run, cut.reader, leadCase(cut.run), cut.run.ended))).toEqual(expected)
    })
  })

  it('says nowhere before the work has begun, for a case that is not there, and for a moment that is not a number', () => {
    const { graph, scenario: story } = STORIES['ticket to pull request (engine case)']()
    const run = simulate(graph, story)
    const reader = readRun(run, graph)
    expect(whereIsTheWork(run, reader, leadCase(run), -1)).toEqual([])
    expect(whereIsTheWork(run, reader, 987, Infinity)).toEqual([])
    expect(whereIsTheWork(run, reader, leadCase(run), Number.NaN)).toEqual([])
    expect(whereIsTheWork(run, reader, -1, 0)).toEqual([])
  })

  it('reads a hop by where the work rests next when there is no graph to ask', () => {
    const { graph, scenario: story } = STORIES['ticket to pull request (engine case)']()
    const run = simulate(graph, story)
    const real = readRun(run, graph)
    const bare: RunReader = { ...real, caseOf: (id) => real.caseOf(id), beats: (opts) => real.beats(opts) } as RunReader
    const beats = real.beats()
    expect(whereIsTheWork(run, bare, leadCase(run), beats[0])).toEqual(['agent'])
    expect(whereIsTheWork(run, bare, leadCase(run), beats[6], graph)).toEqual(['ci'])
  })

  it('leaves out work that is stuck for good, and work that became part of other work', () => {
    // The shape after the first never opens: the work waits in its line for ever.
    const shapes: ShapeSpec[] = [{ id: 'in', role: 'source', makes: 'task' }, { id: 'shut', hours: 'closed', workers: 1 }, { id: 'out' }]
    const connectors: ConnectorSpec[] = [{ id: 'a', from: 'in', to: 'shut' }, { id: 'b', from: 'shut', to: 'out' }]
    const graph = readFactory(factoryDoc(shapes, connectors))
    const story = scenario({ steps: [{ id: 's1', hops: [{ edge: 'a' }], say: '' }] })
    const run = simulate(graph, story)
    const reader = readRun(run, graph)
    expect(run.stopped).not.toBe('finished')
    expect(whereIsTheWork(run, reader, leadCase(run), reader.beats()[0])).toEqual([])
    expect(recordingWays(graph, story, 0, whereIsTheWork(run, reader, leadCase(run), reader.beats()[0]))).toEqual([])
    // What it would have offered is what the engine refuses.
    const forced = recordingWays(graph, story, 0, ['shut'])
    expect(edges(forced)).toContain('b')
    expect(take(graph, story, 0, forced[0]).refused.length).toBeGreaterThan(0)
  })

  it('finds the work inside a shape with a diagram, at the inner shape it rests at', () => {
    const { graph, story } = doorway()
    // Told inside (step 3 names a connector of the inner diagram), the work is at the inner shape the story left it at.
    expect(placeAfter(graph, story, 2).at).toEqual(['team/write'])
    expect(placeAfter(graph, story, 4).at).toEqual(['ship'])
  })

  it('a story that stays outside a shape has the work where it came in, though it ran the inside by itself (T7)', () => {
    const { graph, story } = doorway()
    // The story stops at the door: the engine runs the inside by itself, and the record has the work at the end of it.
    const cut = placeAfter(graph, story, 1)
    const inside = cut.run.spans.filter((span) => span.kind === 'move' && span.at.startsWith('team/')).map((span) => [span.at, span.step])
    expect(inside.length).toBeGreaterThan(1)
    // What ran by itself carries the step that brought the work to the door, which names none of those connectors.
    expect(inside.every(([, step]) => step === 'd2')).toBe(true)
    expect(cut.run.spans.filter((span) => span.kind === 'work' && span.at.startsWith('team/')).map((span) => span.at)).toContain('team/check')
    // The story is still at the shape: the work is said to be at the way in, from a stop and from the whole run.
    expect(cut.at).toEqual(['team/intake'])
    expect(whereIsTheWork(cut.run, cut.reader, leadCase(cut.run), Infinity)).toEqual(['team/intake'])
    expect(whereIsTheWork(cut.run, cut.reader, leadCase(cut.run), Infinity, graph)).toEqual(['team/intake'])
    // A story that goes on past the shape without a step inside has the work where its last hop ends.
    const past = scenario({ steps: [story.steps[0], story.steps[1], story.steps[4]] })
    expect(placeAfter(graph, past, 2).at).toEqual(['ship'])
    expect(placeAfter(graph, past, 1).at).toEqual(['team/intake'])
  })

  it('in a run no story tells, the work inside a shape is where the record has it', () => {
    const { graph } = doorway()
    const run = simulate(graph, scenario({}), { part: 'lead' })
    const reader = readRun(run, graph)
    // The stop of the hop from Write to Check, inside the team: the work is at Check, not at the way in.
    const stop = reader.beats().find((beat) => beat.moves.some((id) => run.spans[id].at === 'team/i2'))
    expect(stop).toBeDefined()
    expect(whereIsTheWork(run, reader, leadCase(run), stop as Beat, graph)).toEqual(['team/check'])
  })
})

/* ------------------------------------------------------------------------------ ways on */

/** A line with a shape that has a diagram inside: in > desk > team (intake > write > check, write asks a model) > ship. */
function doorway(): { doc: ArchDocument; graph: FactoryGraph; story: Scenario } {
  const doc = factoryDoc(
    [
      { id: 'in', role: 'source', makes: 'request' },
      { id: 'desk', takes: 60 },
      { id: 'team', takes: 600, inside: 'inner', workers: 1 },
      { id: 'ship', takes: 30 },
      { id: 'log', takes: 1 },
    ],
    [
      { id: 'o1', from: 'in', to: 'desk' },
      { id: 'o2', from: 'desk', to: 'team' },
      { id: 'o3', from: 'team', to: 'ship' },
      { id: 'o4', from: 'team', to: 'log', role: 'call' },
    ],
    {
      inner: {
        shapes: [
          { id: 'intake', role: 'source', makes: 'task' },
          { id: 'write', takes: 300 },
          { id: 'check', takes: 60, outcomes: { passed: 0.8, failed: 0.2 } },
          { id: 'model', takes: 5 },
        ],
        connectors: [
          { id: 'i1', from: 'intake', to: 'write' },
          { id: 'i2', from: 'write', to: 'check' },
          { id: 'i3', from: 'check', to: 'write', on: 'failed' },
          { id: 'i4', from: 'write', to: 'model', role: 'call' },
        ],
      },
    },
  )
  const story = scenario({
    steps: [
      { id: 'd1', hops: [{ edge: 'o1' }], say: '' },
      { id: 'd2', hops: [{ edge: 'o2' }], say: '' },
      { id: 'd3', hops: [{ edge: 'i1', diagram: 'inner' }], say: '' },
      { id: 'd4', hops: [{ edge: 'i4', diagram: 'inner' }], say: '' },
      { id: 'd5', hops: [{ edge: 'o3' }], say: '' },
    ],
  })
  return { doc, graph: readFactory(doc), story }
}

describe('ways on', () => {
  const ticket = STORIES['ticket to pull request (engine case)']
  const split = STORIES['a split, a join and an ask (engine case)']

  it('at a hand-off: the hand-offs out of the shape, its calls, the ways back, a new piece of work, in that order', () => {
    const { graph, scenario: story } = ticket()
    const ways = recordingWays(graph, story, 0, placeAfter(graph, story, 0).at)
    expect(names(ways)).toEqual([
      'next flow pr',
      'next flow reviewer, on gave up',
      'next call conversation',
      'next call gateway',
      'next call tools',
      'back flow ticket',
      'back flow ci',
      'back flow reviewerAgent',
      'back flow reviewer',
      'newWork flow agent, from ticket',
    ])
    expect(edges(ways)).toEqual(['e7', 'e16', 'e2', 'e4', 'e6', '<e1', '<e10', '<e12', '<e14', 'e1'])
    expect(ways[1]).toMatchObject({ on: 'gaveUp', to: { node: 'reviewer' }, role: 'flow', hops: [[{ edge: 'e16' }]] })
    // Never what the shape uses.
    expect(edges(ways)).not.toContain('e3')
  })

  it('at a gate: one way on for each outcome, each naming the outcome it asks for', () => {
    const { graph, scenario: story } = ticket()
    const ways = recordingWays(graph, story, 6, placeAfter(graph, story, 6).at)
    expect(names(ways).slice(0, 2)).toEqual(['next flow reviewerAgent, on passed', 'next flow agent, on failed'])
    expect(ways.slice(0, 2).map((way) => way.on)).toEqual(['passed', 'failed'])
  })

  it('after a call: the shape still makes its other calls, and the shape it called can make its own', () => {
    const { graph, scenario: story } = ticket()
    // Step 3: the agent asks the gateway.
    const ways = recordingWays(graph, story, 2, placeAfter(graph, story, 2).at)
    expect(names(ways).slice(0, 6)).toEqual([
      'next flow pr',
      'next flow reviewer, on gave up',
      'next call conversation',
      'next call gateway',
      'next call tools',
      'nested call model, from gateway',
    ])
    // Step 4: the gateway asks the model. The model calls nothing; the gateway is still serving the agent.
    const deeper = recordingWays(graph, story, 3, placeAfter(graph, story, 3).at)
    expect(names(deeper).filter((name) => name.startsWith('nested'))).toEqual(['nested call model, from gateway'])
    // Step 5: the agent uses its tools. The call to the gateway is over: nothing leads on from the gateway.
    const over = recordingWays(graph, story, 4, placeAfter(graph, story, 4).at)
    expect(names(over).filter((name) => name.startsWith('nested'))).toEqual([])
  })

  it('a call waiting in an inbox: someone picks it up, and then that shape is the one serving', () => {
    const { graph, scenario: story } = split()
    // Step 6: the release step asks the owner, and the call waits in the inbox.
    const ways = recordingWays(graph, story, 5, placeAfter(graph, story, 5).at)
    expect(names(ways)).toEqual(['next flow production', 'next call inbox', 'nested flow owner, from inbox', 'back flow router', 'back flow router', 'newWork flow builder, from issue'])
    expect(ways[2]).toMatchObject({ role: 'flow', kind: 'nested', hops: [[{ edge: 'h' }]], to: { node: 'owner' } })
    // Step 7: the owner picks it up. Nothing waits in the inbox any more.
    const after = recordingWays(graph, story, 6, placeAfter(graph, story, 6).at)
    expect(names(after).filter((name) => name.startsWith('nested'))).toEqual([])
  })

  it('split work: the ways on of every part, and the parts that come together', () => {
    const { graph, scenario: story } = split()
    const { at } = placeAfter(graph, story, 2)
    expect(at.sort()).toEqual(['correctness', 'security', 'tests'])
    const ways = recordingWays(graph, story, 2, at)
    expect(edges(ways).filter((edge) => !edge.startsWith('<') && edge !== 'a').sort()).toEqual(['d1', 'd1x', 'd2', 'd3'])
  })

  it("split work inside a shape's diagram: every part's hand-off, its call and the ways back inside, and a new piece of work", () => {
    const d = startDiagram('A split inside')
    d.layer('l', { name: 'Layer', color: '#8fb4ff' })
    d.shape('l', 'ask', { concept: 'chat-message', at: [0, 0] })
    d.shape('l', 'pod', { concept: 'agent', label: 'Pod', at: [240, 0] })
    d.shape('l', 'prod', { concept: 'production', at: [480, 0] })
    d.link('ask', 'pod', handOff)
    d.link('pod', 'prod', handOff)
    const inner = d.diagram('in_pod', 'Inside the pod')
    inner.layer('w', { name: 'Work', color: '#b5e8c3' })
    inner.shape('w', 'intake', { concept: 'agent-handoff', label: 'Intake', at: [0, 0] })
    inner.shape('w', 'fan', { concept: 'pull-request', label: 'Fan out', at: [240, 0], factory: { sends: 'all' } })
    inner.shape('w', 'x', { concept: 'reviewer-agent', label: 'Tool X', at: [480, -240] })
    inner.shape('w', 'y', { concept: 'reviewer-agent', label: 'Tool Y', at: [480, 240] })
    inner.shape('w', 'gw', { concept: 'llm-gateway', label: 'Gateway', at: [720, -240] })
    inner.shape('w', 'join', { concept: 'join', at: [720, 0] })
    inner.shape('w', 'out', { concept: 'agent-step', label: 'Write up', at: [960, 0] })
    inner.link('intake', 'fan', handOff)
    inner.link('fan', 'x', handOff)
    inner.link('fan', 'y', handOff)
    inner.link('x', 'gw', call)
    inner.link('x', 'join', handOff)
    inner.link('y', 'join', handOff)
    inner.link('join', 'out', handOff)
    d.explode('pod', 'in_pod')
    const graph = readFactory(d.build())
    const inside = (id: string, ...keys: string[]): ScenarioStep => ({ id, hops: keys.map((key) => ({ edge: `e_in_pod_${key}`, diagram: 'g_in_pod' })), say: '' })
    const story = scenario({ steps: [{ id: 'p1', hops: [{ edge: 'e_ask_to_pod' }], say: '' }, inside('p2', 'intake_to_fan'), inside('p3', 'fan_to_x', 'fan_to_y')] })
    const { at } = placeAfter(graph, story, 2)
    expect([...at].sort()).toEqual(['n_pod/n_in_pod_x', 'n_pod/n_in_pod_y'])
    const ways = recordingWays(graph, story, 2, at)
    // Recording goes on inside the shape after the split: in the order of rule 4, and the hops carry the diagram.
    expect(edges(ways)).toEqual(['e_in_pod_x_to_join', 'e_in_pod_y_to_join', 'e_pod_to_prod', 'e_in_pod_x_to_gw', '<e_in_pod_fan_to_x', '<e_in_pod_fan_to_y', '<e_ask_to_pod', 'e_ask_to_pod'])
    expect(ways.map((way) => way.kind)).toEqual(['next', 'next', 'next', 'next', 'back', 'back', 'back', 'newWork'])
    expect(ways.filter((way) => way.hops[0][0].edge.startsWith('e_in_pod_')).every((way) => way.hops[0][0].diagram === 'g_in_pod')).toBe(true)
    for (const way of ways) {
      const taken = take(graph, story, 2, way)
      expect(taken.refused, `${way.kind} ${way.label}`).toEqual([])
      expect(taken.travelled, `${way.kind} ${way.label} is travelled`).toBe(true)
    }
  })

  it('after a split and a join earlier in the story, a call on a second visit to a shape is still offered', () => {
    const graph = readFactory(
      factoryDoc(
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
      ),
    )
    const step = (id: string, ...ids: string[]): ScenarioStep => ({ id, hops: ids.map((edge) => ({ edge })), say: '' })
    const lap = [step('1', 'e1'), step('2', 'e2', 'e3'), step('3', 'e4', 'e5'), step('4', 'e6')]
    // The parts have come together: one piece of told work is about, on its first visit to d and on its second.
    for (const steps of [lap, [...lap, step('5', 'e8'), step('6', 'e9')], [...lap, step('4b', 'e7'), step('5', 'e8'), step('6', 'e9')]]) {
      const story = scenario({ steps })
      const k = steps.length - 1
      const { at } = placeAfter(graph, story, k)
      expect(at).toEqual(['d'])
      const ways = recordingWays(graph, story, k, at)
      expect(edges(ways), `after ${steps.length} steps`).toContain('e7')
      for (const way of ways) {
        const taken = take(graph, story, k, way)
        expect(taken.refused, `after ${steps.length} steps: ${way.kind} ${way.label}`).toEqual([])
        expect(taken.travelled, `after ${steps.length} steps: ${way.kind} ${way.label} is travelled`).toBe(true)
      }
    }
  })

  it('a shape with laps inside a diagram three shapes open: its call is offered behind the third door too', () => {
    const doc = factoryDoc(
      [{ id: 'in', role: 'source' }, { id: 'first', inside: 'inner' }, { id: 'second', inside: 'inner' }, { id: 'third', inside: 'inner' }, { id: 'out' }],
      [
        { id: 'o1', from: 'in', to: 'first' },
        { id: 'o2', from: 'first', to: 'second' },
        { id: 'o3', from: 'second', to: 'third' },
        { id: 'o4', from: 'third', to: 'out' },
      ],
      {
        inner: {
          shapes: [{ id: 'a', role: 'source' }, { id: 'loop', takes: 10, laps: 2 }, { id: 'model', takes: 2 }],
          connectors: [
            { id: 'i1', from: 'a', to: 'loop' },
            { id: 'i2', from: 'loop', to: 'model', role: 'call' },
          ],
        },
      },
    )
    const graph = readFactory(doc)
    const main = (id: string, edge: string): ScenarioStep => ({ id, hops: [{ edge }], say: '' })
    const inside = (id: string): ScenarioStep => ({ id, hops: [{ edge: 'i1', diagram: 'inner' }], say: '' })
    // The step inside names the connector behind all three doors; the work has come to each copy of the loop once.
    const story = scenario({ steps: [main('1', 'o1'), inside('2'), main('3', 'o2'), inside('4'), main('5', 'o3'), inside('6')] })
    expect(checkScenario(graph, story)).toEqual([])
    for (const k of [1, 3, 5]) {
      const { at } = placeAfter(graph, story, k)
      const ways = recordingWays(graph, story, k, at)
      expect(edges(ways), `after step ${k + 1} at ${at.join(' and ')}`).toContain('i2')
      for (const way of ways) {
        const taken = take(graph, story, k, way)
        expect(taken.refused, `after step ${k + 1}: ${way.kind} ${way.label}`).toEqual([])
        expect(taken.travelled, `after step ${k + 1}: ${way.kind} ${way.label} is travelled`).toBe(true)
      }
    }
  })

  it('a shape with a diagram inside: its own hand-offs, then the connectors out of the shape the work goes in at', () => {
    const { graph, story } = doorway()
    // Step 2 brings the work to the team: it has gone in, and stands at the way in.
    const { at } = placeAfter(graph, story, 1)
    const ways = recordingWays(graph, story, 1, at)
    expect(names(ways)).toEqual(['next flow ship', 'inside flow write', 'back flow desk', 'newWork flow desk, from in'])
    expect(ways[1]).toMatchObject({ hops: [[{ edge: 'i1', diagram: 'inner' }]], to: { node: 'write', diagram: 'inner' }, kind: 'inside' })
    // The hand-off that arrives at the shape, against its arrow, takes the work out of it: offered from inside, and it happens.
    expect(ways[2]).toMatchObject({ hops: [[{ edge: 'o2', back: true }]], to: { node: 'desk' }, kind: 'back' })
    for (const way of ways) expect(take(graph, story, 1, way), way.label).toMatchObject({ refused: [], travelled: true })
    // The same when all that is known is that the work is at the shape.
    expect(names(recordingWays(graph, story, 1, ['team']))).toEqual(names(ways))
    // Its own call is not offered: what runs is its inside.
    expect(edges(recordingWays(graph, story, 1, ['team']))).not.toContain('o4')
    // Inside: the hand-offs and calls of the inner shape, and the way out of the shape it is inside.
    const inner = recordingWays(graph, story, 2, placeAfter(graph, story, 2).at)
    expect(names(inner)).toEqual(['next flow check', 'next flow ship', 'next call model', 'back flow intake', 'back flow check', 'back flow desk', 'newWork flow desk, from in'])
    expect(inner[0].hops[0][0]).toEqual({ edge: 'i2', diagram: 'inner' })
    expect(inner[1].hops[0][0]).toEqual({ edge: 'o3' })
    for (const way of inner) expect(take(graph, story, 2, way), way.label).toMatchObject({ refused: [], travelled: true })
  })

  it('a shape with several ways in: none is offered from outside, the one the work went in at from the run', () => {
    const doc = factoryDoc(
      [{ id: 'in', role: 'source', makes: 'request' }, { id: 'team', inside: 'inner' }, { id: 'out' }],
      [{ id: 'o1', from: 'in', to: 'team' }, { id: 'o2', from: 'team', to: 'out' }],
      {
        inner: {
          shapes: [{ id: 'tasks', role: 'source', makes: 'task' }, { id: 'requests', role: 'source', makes: 'request', z: 200 }, { id: 'a' }, { id: 'b', z: 200 }],
          connectors: [{ id: 'i1', from: 'tasks', to: 'a' }, { id: 'i2', from: 'requests', to: 'b' }],
        },
      },
    )
    const graph = readFactory(doc)
    const story = scenario({ steps: [{ id: 's1', hops: [{ edge: 'o1' }], say: '' }] })
    expect(graph.stations.get('team')?.inner?.entries.length).toBe(2)
    expect(names(recordingWays(graph, story, 0, ['team'])).filter((name) => name.startsWith('inside'))).toEqual([])
    // T7: the story stops at the door and the inside runs by itself. The record says which way in the work
    // took, and that is where the story has it: its first connector is the way inside.
    const { at } = placeAfter(graph, story, 0)
    expect(at).toEqual(['team/requests'])
    // The same from wherever in there the record has the work: only that way in leads to it.
    expect(names(recordingWays(graph, story, 0, ['team/b']))).toEqual(['next flow out', 'inside flow b', 'back flow in', 'newWork flow team, from in'])
    const ways = recordingWays(graph, story, 0, at)
    expect(names(ways)).toEqual(['next flow out', 'inside flow b', 'back flow in', 'newWork flow team, from in'])
    for (const way of ways) expect(take(graph, story, 0, way)).toMatchObject({ refused: [], travelled: true })
  })

  it('two shapes that open one diagram: after passing through the first, a step inside the second is offered exactly when the engine takes it', () => {
    const doc = factoryDoc(
      [{ id: 'in', role: 'source' }, { id: 'first', inside: 'inner' }, { id: 'second', inside: 'inner' }, { id: 'out' }],
      [{ id: 'o1', from: 'in', to: 'first' }, { id: 'o2', from: 'first', to: 'second' }, { id: 'o3', from: 'second', to: 'out' }],
      { inner: { shapes: [{ id: 'a', role: 'source' }, { id: 'b', takes: 10 }], connectors: [{ id: 'i1', from: 'a', to: 'b' }] } },
    )
    const graph = readFactory(doc)
    const story = scenario({ steps: [{ id: 's1', hops: [{ edge: 'o1' }], say: '' }, { id: 's2', hops: [{ edge: 'o2' }], say: '' }] })
    // In the first shape the step inside is offered, and happens.
    const inFirst = recordingWays(graph, story, 0, placeAfter(graph, story, 0).at)
    expect(names(inFirst)).toEqual(['next flow second', 'inside flow b', 'back flow in', 'newWork flow first, from in'])
    for (const way of inFirst) expect(take(graph, story, 0, way)).toMatchObject({ refused: [], travelled: true })
    // In the second the engine has the say: it has told such a step in the first shape, which the story left
    // without a step inside, and passed over the step that left it. The way is tried on the engine, not guessed.
    // (T7: the inside of the second ran by itself, and the story has the work at its way in.)
    const { at } = placeAfter(graph, story, 1)
    expect(at).toEqual(['second/a'])
    const inSecond = recordingWays(graph, story, 1, at)
    for (const way of inSecond) expect(take(graph, story, 1, way)).toMatchObject({ refused: [], travelled: true })
    const forced: RecordingWay = { hops: [[{ edge: 'i1', diagram: 'inner' }]], to: { node: 'b', diagram: 'inner' }, role: 'flow', on: '', kind: 'inside', label: '' }
    const taken = take(graph, story, 1, forced)
    const engineTakesIt = taken.refused.length === 0 && taken.travelled
    expect(names(inSecond)).toEqual(
      engineTakesIt ? ['next flow out', 'inside flow b', 'back flow first', 'newWork flow first, from in'] : ['next flow out', 'back flow first', 'newWork flow first, from in'],
    )
  })

  it('two shapes that open one diagram: a step told inside the first does not hide the way into the second', () => {
    const doc = factoryDoc(
      [{ id: 'in', role: 'source' }, { id: 'first', inside: 'inner' }, { id: 'second', inside: 'inner' }, { id: 'out' }],
      [{ id: 'o1', from: 'in', to: 'first' }, { id: 'o2', from: 'first', to: 'second' }, { id: 'o3', from: 'second', to: 'out' }],
      { inner: { shapes: [{ id: 'a', role: 'source' }, { id: 'b', takes: 10 }, { id: 'c', takes: 10 }], connectors: [{ id: 'i1', from: 'a', to: 'b' }, { id: 'i2', from: 'b', to: 'c' }] } },
    )
    const graph = readFactory(doc)
    const step = (id: string, edge: string, diagram?: string): ScenarioStep => ({ id, hops: [diagram ? { edge, diagram } : { edge }], say: '' })
    // One step inside the first shape (a to b), then on to the second: the first was left from b, not from its way in.
    // The step inside was told behind the first door, where the work was then, whatever door the work is behind now.
    for (const inside of [[step('s2', 'i1', 'inner')], [step('s2', 'i1', 'inner'), step('s3', 'i2', 'inner')]]) {
      const story = scenario({ steps: [step('s1', 'o1'), ...inside, step('s9', 'o2')] })
      const k = story.steps.length - 1
      // (T7: the story stops at the second door, so its inside runs by itself, and the story has the work at its way in.)
      const { at } = placeAfter(graph, story, k)
      expect(at).toEqual(['second/a'])
      const ways = recordingWays(graph, story, k, at)
      expect(names(ways)).toEqual(['next flow out', 'inside flow b', 'back flow first', 'newWork flow first, from in'])
      expect(ways[1].hops).toEqual([[{ edge: 'i1', diagram: 'inner' }]])
      for (const way of ways) expect(take(graph, story, k, way), way.label).toMatchObject({ refused: [], travelled: true })
      // The same when all that is known is the door the work is at.
      expect(names(recordingWays(graph, story, k, ['second']))).toEqual(names(ways))
      // And going on from inside the second: whatever is offered there happens too.
      const further = take(graph, story, k, ways[1]).scenario
      for (const way of recordingWays(graph, further, k + 1, placeAfter(graph, further, k + 1).at)) {
        expect(take(graph, further, k + 1, way), `inside the second: ${way.label}`).toMatchObject({ refused: [], travelled: true })
      }
    }
  })

  it('before the first step: the work is where the scenario starts it, whatever the run says', () => {
    const { graph } = ticket()
    const fresh = scenario({ starts: [{ at: { node: 'ticket' }, when: 0 }] })
    expect(names(recordingWays(graph, fresh, -1, ['production']))).toEqual(['next flow agent'])
    // With no start said, a story may open at any source.
    expect(names(recordingWays(graph, scenario(), -1, []))).toEqual(['newWork flow agent, from ticket'])
    // A source the work came in at sends it on at once: it makes no calls.
    const doc = factoryDoc(
      [{ id: 'in', role: 'source' }, { id: 'tool' }, { id: 'next' }],
      [{ id: 'c', from: 'in', to: 'tool', role: 'call' }, { id: 'f', from: 'in', to: 'next' }],
    )
    const small = readFactory(doc)
    const atSource = scenario({ starts: [{ at: { node: 'in' }, when: 0 }] })
    expect(edges(recordingWays(small, atSource, -1, []))).toEqual(['f'])
    expect(take(small, atSource, -1, { ...recordingWays(small, atSource, -1, [])[0], hops: [[{ edge: 'c' }]] }).refused.length).toBe(1)
  })

  it('offers no more calls out of a shape whose visit an answer has ended', () => {
    // The agent asks a gate; the gate says "passed", and the agent has a hand-off for that: its visit ends there.
    const doc = factoryDoc(
      [
        { id: 'in', role: 'source' },
        { id: 'agent', takes: 60 },
        { id: 'gate', takes: 5, outcomes: { passed: 0.9, failed: 0.1 } },
        { id: 'tool', takes: 1 },
        { id: 'done' },
        { id: 'redo' },
      ],
      [
        { id: 'a', from: 'in', to: 'agent' },
        { id: 'g', from: 'agent', to: 'gate', role: 'call' },
        { id: 't', from: 'agent', to: 'tool', role: 'call' },
        { id: 'p', from: 'agent', to: 'done', on: 'passed' },
        { id: 'f', from: 'agent', to: 'redo', on: 'failed' },
      ],
    )
    const graph = readFactory(doc)
    const before = scenario({ steps: [{ id: 's1', hops: [{ edge: 'a' }], say: '' }] })
    expect(edges(recordingWays(graph, before, 0, ['agent'])).slice(0, 4)).toEqual(['p', 'f', 'g', 't'])
    const asked = insertSteps(before, 0, [{ id: 's2', hops: [{ edge: 'g' }], say: '' }])
    const ways = recordingWays(graph, asked, 1, ['agent'])
    expect(edges(ways).slice(0, 2)).toEqual(['p', 'f'])
    expect(edges(ways)).not.toContain('t')
    expect(edges(ways)).not.toContain('g')
    // The engine agrees: the call to the tool, told after the gate's answer, cannot happen.
    const forced: RecordingWay = { hops: [[{ edge: 't' }]], to: { node: 'tool' }, role: 'call', on: '', kind: 'next', label: '' }
    expect(take(graph, asked, 1, forced).refused.length).toBe(1)
    // The tool first, the gate after it: both happen.
    const toolFirst = insertSteps(before, 0, [{ id: 's2', hops: [{ edge: 't' }], say: '' }])
    expect(edges(recordingWays(graph, toolFirst, 1, ['agent']))).toContain('g')
  })

  it('never offers a relation, what a shape uses, or anything out of a shape that takes no part', () => {
    const doc = factoryDoc(
      [{ id: 'in', role: 'source' }, { id: 'a' }, { id: 'pool', workers: 2 }, { id: 'note', role: 'none' }, { id: 'b' }],
      [
        { id: 'f', from: 'in', to: 'a' },
        { id: 'u', from: 'a', to: 'pool', role: 'uses' },
        { id: 'r', from: 'a', to: 'b', role: 'link' },
        { id: 'n', from: 'a', to: 'note' },
        { id: 'g', from: 'a', to: 'b' },
      ],
    )
    const graph = readFactory(doc)
    const story = scenario({ steps: [{ id: 's1', hops: [{ edge: 'f' }], say: '' }] })
    expect(edges(recordingWays(graph, story, 0, ['a']))).toEqual(['g', '<f', 'f'])
    expect(recordingWays(graph, story, 0, ['note'])).toEqual([])
    expect(recordingWays(graph, story, 0, ['no-such-shape'])).toEqual([])
  })
})

/* ------------------------------------------------------------------------ further away */

describe('the shortest chain to a shape further away', () => {
  /** in > a > b > c > far, a shorter way a > x > far, and a second one as short: a > y > far. */
  const grid = (): FactoryGraph =>
    readFactory(
      factoryDoc(
        [{ id: 'in', role: 'source' }, { id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'x', label: 'Slack' }, { id: 'y', label: 'Mail' }, { id: 'far' }, { id: 'island' }],
        [
          { id: 'e1', from: 'in', to: 'a' },
          { id: 'e2', from: 'a', to: 'b' },
          { id: 'e3', from: 'b', to: 'c' },
          { id: 'e4', from: 'c', to: 'far' },
          { id: 'e5', from: 'a', to: 'x' },
          { id: 'e6', from: 'x', to: 'far', on: 'done' },
          { id: 'e7', from: 'a', to: 'y' },
          { id: 'e8', from: 'y', to: 'far' },
          { id: 'e9', from: 'a', to: 'island', role: 'call' },
        ],
      ),
    )

  it('finds the shortest, and both when two are equally short, the one drawn first first', () => {
    const graph = grid()
    const routes = routesTo(graph, 'a', 'far')
    expect(edges(routes)).toEqual(['e5 > e6', 'e7 > e8'])
    expect(routes.map((route) => route.label)).toEqual(['through Slack', 'through Mail'])
    expect(routes[0]).toMatchObject({ kind: 'route', role: 'flow', to: { node: 'far' }, on: '' })
    expect(routes[0].hops).toEqual([[{ edge: 'e5' }], [{ edge: 'e6' }]])
    expect(edges(routesTo(graph, 'in', 'far'))).toEqual(['e1 > e5 > e6', 'e1 > e7 > e8'])
    expect(routesTo(graph, 'in', 'far')[0].label).toBe('through a and Slack')
    expect(edges(routesTo(graph, 'in', 'c'))).toEqual(['e1 > e2 > e3'])
    expect(routesTo(graph, 'in', 'c')[0].label).toBe('through a and b')
  })

  it('says one hop is one hop, and nothing when no chain of hand-offs leads there', () => {
    const graph = grid()
    expect(routesTo(graph, 'a', 'b').map((route) => route.label)).toEqual(['b'])
    expect(routesTo(graph, 'far', 'a')).toEqual([])
    expect(routesTo(graph, 'a', 'island')).toEqual([])
    expect(routesTo(graph, 'a', 'a')).toEqual([])
    expect(routesTo(graph, 'a', 'nobody')).toEqual([])
    expect(routesTo(graph, 'nobody', 'a')).toEqual([])
  })

  it('names what a long chain goes through: the first two shapes and how many more', () => {
    const shapes: ShapeSpec[] = [{ id: 'in', role: 'source' }]
    const connectors: ConnectorSpec[] = []
    for (let i = 1; i <= 11; i++) {
      shapes.push({ id: `s${i}`, label: i === 1 ? 'AWS context' : i === 2 ? 'LLM gateway' : `Step ${i}` })
      connectors.push({ id: `c${i}`, from: i === 1 ? 'in' : `s${i - 1}`, to: `s${i}` })
    }
    const graph = readFactory(factoryDoc(shapes, connectors))
    const [route] = routesTo(graph, 'in', 's10')
    expect(route.hops.length).toBe(10)
    expect(route.label).toBe('through AWS context, LLM gateway and 7 more')
    expect(routesTo(graph, 'in', 's4')[0].label).toBe('through AWS context, LLM gateway and Step 3')
  })

  it('leads through no shape that work never leaves: one that never opens, a batch one piece of work cannot fill', () => {
    const doc = factoryDoc(
      [
        { id: 'in', role: 'source' },
        { id: 'a' },
        { id: 'batch', role: 'wait', gathers: 5 },
        { id: 'shut', hours: 'closed', workers: 1 },
        { id: 'far' },
        { id: 'far2' },
        { id: 'slow' },
        { id: 'line', role: 'wait' },
      ],
      [
        { id: 'f1', from: 'in', to: 'a' },
        { id: 'f2', from: 'a', to: 'batch' },
        { id: 'f3', from: 'batch', to: 'far' },
        { id: 'f4', from: 'a', to: 'shut' },
        { id: 'f5', from: 'shut', to: 'far2' },
        { id: 'f6', from: 'a', to: 'slow' },
        { id: 'f7', from: 'slow', to: 'far' },
        { id: 'f8', from: 'a', to: 'line' },
        { id: 'f9', from: 'line', to: 'shut' },
      ],
    )
    const graph = readFactory(doc)
    const story = scenario({ steps: [{ id: 's1', hops: [{ edge: 'f1' }], say: '' }] })
    // The batch is as near as the slow way round, and the engine ends the story in it: only the way round is a chain.
    expect(edges(routesTo(graph, 'a', 'far'))).toEqual(['f6 > f7'])
    // Nothing leads on from a shape that never opens.
    expect(routesTo(graph, 'a', 'far2')).toEqual([])
    // Such a shape can be where a chain ends, but not from a waiting place, which keeps the work from it (R6).
    expect(edges(routesTo(graph, 'a', 'batch'))).toEqual(['f2'])
    expect(edges(routesTo(graph, 'a', 'shut'))).toEqual(['f4'])
    expect(routesTo(graph, 'line', 'shut')).toEqual([])
    // The engine agrees with each of them.
    for (const to of ['far', 'batch', 'shut']) {
      for (const route of routesTo(graph, 'a', to)) expect(take(graph, story, 0, route), `to ${to}`).toMatchObject({ refused: [], travelled: true })
    }
    const through = (first: string, second: string): RecordingWay => ({ hops: [[{ edge: first }], [{ edge: second }]], to: { node: 'far' }, role: 'flow', on: '', kind: 'route', label: '' })
    expect(take(graph, story, 0, through('f2', 'f3')).refused.length).toBeGreaterThan(0)
    expect(take(graph, story, 0, through('f4', 'f5')).refused.length).toBeGreaterThan(0)
  })

  it('stays within one diagram', () => {
    const { graph } = doorway()
    expect(edges(routesTo(graph, 'team/intake', 'team/check'))).toEqual(['i1 > i2'])
    expect(routesTo(graph, 'team/intake', 'team/check')[0].hops[0][0]).toEqual({ edge: 'i1', diagram: 'inner' })
    expect(routesTo(graph, 'desk', 'team/write')).toEqual([])
    expect(routesTo(graph, 'team/write', 'ship')).toEqual([])
  })

  it.each(Object.keys(STORIES))('%s: every chain it finds from where the work is, taken, happens', (name) => {
    const { graph, scenario: story } = STORIES[name]()
    let tried = 0
    for (let k = 0; k < story.steps.length; k += 3) {
      const { at } = placeAfter(graph, story, k)
      for (const from of at) {
        for (const station of graph.stations.values()) {
          for (const route of routesTo(graph, from, station.id)) {
            const taken = take(graph, story, k, route)
            expect(taken, `after step ${k + 1}, ${from} to ${station.id}: ${route.label}`).toMatchObject({ refused: [], travelled: true })
            tried++
          }
        }
      }
    }
    expect(tried).toBeGreaterThan(10)
  })
})

/* ---------------------------------------------------------------------- the condition */

describe('the condition: nothing is offered that the engine refuses', () => {
  it.each(Object.keys(STORIES))('%s: every way on, after every step, taken, happens', (name) => {
    const { graph, scenario: story } = STORIES[name]()
    let offered = 0
    for (let k = -1; k < story.steps.length; k++) {
      const { at } = placeAfter(graph, story, k)
      const ways = recordingWays(graph, story, k, at)
      if (k >= 0) expect(ways.length, `after step ${k + 1}`).toBeGreaterThan(0)
      for (const way of ways) {
        const taken = take(graph, story, k, way)
        expect(taken.refused, `after step ${k + 1}: ${way.kind} ${way.label}`).toEqual([])
        expect(taken.travelled, `after step ${k + 1}: ${way.kind} ${way.label} is travelled`).toBe(true)
        offered++
      }
      // What the story really does next is among them.
      const next = story.steps[k + 1]
      if (next && k >= 0) expect(edges(ways), `the story's own step ${k + 2}`).toContain(next.hops.map((hop) => hop.edge).join('+').split('+')[0])
    }
    expect(offered).toBeGreaterThan(story.steps.length * 3)
  })

  // One test a story, each with its own time. The walks ask the engine for the lead alone, as the recording of a
  // story does: what they read of a run (where the work is, whether a step was travelled) is about the lead, and
  // the test above runs the whole scenario. Alone the three take about 13 s.
  it.each(Object.keys(STORIES))('%s: holds on four walks of forty random steps, taking whatever is offered', { timeout: 240_000 }, (name) => {
    const { graph, scenario: base } = STORIES[name]()
    const lead: SimulateOptions = { part: 'lead' }
    let seed = 7
    const random = (): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return seed / 0x7fffffff
    }
    let tried = 0
    for (let walk = 0; walk < 4; walk++) {
      let story: Scenario = { ...base, steps: [] }
      for (let n = 0; n < 40; n++) {
        const k = story.steps.length - 1
        const { at } = placeAfter(graph, story, k, lead)
        const ways = recordingWays(graph, story, k, at)
        if (ways.length === 0) break
        // The story with each way taken: the walk goes on from the one it draws.
        const stories: Scenario[] = []
        for (const way of ways) {
          const taken = take(graph, story, k, way, lead)
          expect(taken.refused, `${name}, walk ${walk}, step ${n + 1}: ${way.kind} ${way.label} after ${story.steps.map((s) => s.hops[0]?.edge).join(',')}`).toEqual([])
          expect(taken.travelled, `${name}, walk ${walk}, step ${n + 1}: ${way.kind} ${way.label} is travelled`).toBe(true)
          tried++
          stories.push(taken.scenario)
        }
        story = stories[Math.floor(random() * ways.length)]
      }
    }
    // The walks get somewhere: more ways were tried than a walk has steps.
    expect(tried).toBeGreaterThan(40)
  })
})

/* ------------------------------------------------------------------ a path kept as steps */

/** The shapes each piece of the work visited, in order: the work itself first, then its parts. */
function visits(graph: FactoryGraph, run: FactoryRun): string[] {
  const reader = readRun(run, graph)
  const { items, spans } = reader.caseOf(leadCase(run))
  return items
    .filter((item) => !item.call)
    .map((item) =>
      spans
        .filter((span) => span.item === item.id && span.kind === 'move')
        .map((span) => {
          const link = graph.links.get(span.at) as Link
          return span.back ? link.from : link.to
        })
        .join(' > '),
    )
}

/** One piece of work from the first entry: what the lead of any scenario with nothing listed is (the built-in scenario is the day's stream). */
const ONE: Scenario = scenario({ id: 'one', name: 'One piece of work' })

describe('a path kept as steps', () => {
  const one = ONE

  it.each(Object.keys(STORIES))('%s: "One piece of work", kept and told again, goes where the automatic walk went', (name) => {
    const { graph } = STORIES[name]()
    const run = simulate(graph, one)
    const reader = readRun(run, graph)
    const steps = pathAsSteps(graph, run, reader, { inside: true })
    expect(steps.length).toBeGreaterThan(3)
    expect(new Set(steps.map((step) => step.id)).size).toBe(steps.length)
    const kept: Scenario = { ...one, id: 'kept', steps }
    expect(checkScenario(graph, kept)).toEqual([])
    const again = simulate(graph, kept)
    expect(visits(graph, again)).toEqual(visits(graph, run))
    expect(steps.every((step) => travelled(graph, again, step))).toBe(true)
    // Every call is told once for a visit, however often the visit makes it.
    const calls = steps.filter((step) => linksOf(graph, step.hops[0])[0].role === 'call').map((step) => step.hops[0].edge)
    expect(new Set(calls).size).toBe(calls.length)
  })

  it('tells each hand-off, then the first call along each connector, a nested call after the call that makes it', () => {
    const { graph } = STORIES['ticket to pull request (engine case)']()
    const run = simulate(graph, one)
    const reader = readRun(run, graph)
    const steps = pathAsSteps(graph, run, reader, { inside: true })
    expect(steps.map((step) => step.hops.map((hop) => hop.edge).join('+'))).toEqual(['e1', 'e2', 'e4', 'e5', 'e6', 'e7', 'e8', 'e9', 'e11', 'e13', 'e15'])
    expect(steps.every((step) => step.say === '')).toBe(true)
  })

  it('keeps a split as one step, the work itself first, and the parts that come together as one', () => {
    const { graph } = STORIES['a split, a join and an ask (engine case)']()
    const run = simulate(graph, one)
    const reader = readRun(run, graph)
    const steps = pathAsSteps(graph, run, reader, { inside: true })
    const hops = steps.map((step) => step.hops.map((hop) => hop.edge).join('+'))
    expect(hops.slice(0, 3)).toEqual(['a', 'b', 'c1+c2+c3'])
    expect(hops[3].split('+').sort()).toEqual(['d1', 'd2', 'd3'])
    // The release step asks the owner through the inbox, and someone picks the call up.
    expect(hops.slice(4)).toEqual(['e', 'g', 'h', 'i'])
  })

  it('tells the writer of the captions what each step is', () => {
    const { graph } = STORIES['ticket to pull request (engine case)']()
    const run = simulate(graph, one)
    const reader = readRun(run, graph)
    const seen: Array<{ hops: StepHop[]; context: StepContext }> = []
    const steps = pathAsSteps(graph, run, reader, {
      inside: true,
      describe: (hops, context) => {
        seen.push({ hops, context })
        return `Step ${seen.length}: ${hops[0].edge}`
      },
    })
    expect(steps.map((step) => step.say)).toEqual(seen.map((one, index) => `Step ${index + 1}: ${one.hops[0].edge}`))
    const by = (edge: string): StepContext => (seen.find((one) => one.hops[0].edge === edge) as { context: StepContext }).context
    expect(by('e1')).toEqual({ before: 'task', after: 'task', first: true })
    // The gateway passes on the call the agent made: the step before was a call into the shape this one leaves.
    expect(by('e4')).toEqual({ before: 'model-call', after: 'model-call' })
    expect(by('e5')).toEqual({ before: 'model-call', after: 'model-call', passedOn: true })
    expect(by('e6')).toEqual({ before: 'tool-call', after: 'tool-call' })
    // The record says when the work became a pull request. The shape that makes one takes no time, so the hop into it
    // and the hop out of it fall on that instant: the first of them is the one the tile turns on, and the one told
    // (4.3: "Bedrock hands it on to Pull request, as a pull request.").
    const lead = run.items[0]
    const turned = lead.kinds.find(([, kind]) => kind === 'pull-request')?.[0]
    const hopsThen = run.spans.filter((span) => span.kind === 'move' && span.item === lead.id && span.start === turned).map((span) => span.at)
    expect(hopsThen).toEqual(['e7', 'e8'])
    expect(by('e7')).toEqual({ before: 'task', after: 'pull-request' })
    expect(by('e8')).toEqual({ before: 'pull-request', after: 'pull-request' })
  })

  it('says when the work has been at a shape, and which shape a step is the first inside', () => {
    const { graph } = doorway()
    // The check fails once: the work goes back to the writer, which it has been at.
    const loop = scenario({
      steps: [
        { id: 'd1', hops: [{ edge: 'o1' }], say: '' },
        { id: 'd2', hops: [{ edge: 'o2' }], say: '' },
        { id: 'd3', hops: [{ edge: 'i1', diagram: 'inner' }], say: '' },
        { id: 'd4', hops: [{ edge: 'i2', diagram: 'inner' }], say: '' },
        { id: 'd5', hops: [{ edge: 'i3', diagram: 'inner' }], say: '' },
        { id: 'd6', hops: [{ edge: 'o3' }], say: '' },
      ],
    })
    const run = simulate(graph, loop)
    const reader = readRun(run, graph)
    const seen: StepContext[] = []
    const steps = pathAsSteps(graph, run, reader, {
      inside: true,
      describe: (_hops, context) => {
        seen.push(context)
        return ''
      },
    })
    // T3 (4.6): the told visits of the writer make its call to the model though no step names it, so the kept path tells it, once a visit.
    expect(steps.map((step) => step.hops[0])).toEqual([
      { edge: 'o1' },
      { edge: 'o2' },
      { edge: 'i1', diagram: 'inner' },
      { edge: 'i4', diagram: 'inner' },
      { edge: 'i2', diagram: 'inner' },
      { edge: 'i3', diagram: 'inner' },
      { edge: 'i4', diagram: 'inner' },
      { edge: 'o3' },
    ])
    expect(seen.map((context) => context.inside)).toEqual([undefined, undefined, 'team', undefined, undefined, undefined, undefined, undefined])
    expect(seen.map((context) => context.been ?? false)).toEqual([false, false, false, false, false, true, false, false])
    // The request becomes a task as it goes in: the hop to the door and the first hop inside fall on one instant, and the first of them tells it.
    const handOffs = seen.filter((_context, index) => steps[index].hops[0].edge !== 'i4')
    expect(handOffs.map((context) => `${context.before} > ${context.after}`).slice(0, 4)).toEqual(['request > request', 'request > task', 'task > task', 'task > task'])
  })

  it('keeps the path of a shape with a diagram inside, and it tells', () => {
    const { graph } = doorway()
    const run = simulate(graph, one)
    const reader = readRun(run, graph)
    const steps = pathAsSteps(graph, run, reader, { inside: true })
    expect(steps.map((step) => step.hops[0].edge)).toEqual(['o1', 'o2', 'i1', 'i4', 'i2', 'o3'])
    const kept: Scenario = { ...one, id: 'kept', steps }
    expect(checkScenario(graph, kept)).toEqual([])
    expect(visits(graph, simulate(graph, kept))).toEqual(visits(graph, run))
  })

  it('keeps the path through two shapes that open one diagram, calls and nested calls inside, and it tells', () => {
    const inner = {
      shapes: [{ id: 'a', role: 'source' as const }, { id: 'loop', takes: 10 }, { id: 'gw', takes: 1 }, { id: 'model', takes: 2 }, { id: 'mem', takes: 1 }, { id: 'done', takes: 1 }],
      connectors: [
        { id: 'i1', from: 'a', to: 'loop' },
        { id: 'i2', from: 'loop', to: 'gw', role: 'call' as const },
        { id: 'i3', from: 'gw', to: 'model', role: 'call' as const },
        { id: 'i4', from: 'loop', to: 'mem', role: 'call' as const },
        { id: 'i5', from: 'loop', to: 'done' },
      ],
    }
    const doc = factoryDoc(
      [{ id: 'in', role: 'source' }, { id: 'first', inside: 'inner' }, { id: 'second', inside: 'inner' }, { id: 'out' }],
      [{ id: 'o1', from: 'in', to: 'first' }, { id: 'o2', from: 'first', to: 'second' }, { id: 'o3', from: 'second', to: 'out' }],
      { inner },
    )
    const graph = readFactory(doc)
    const run = simulate(graph, one)
    const reader = readRun(run, graph)
    const steps = pathAsSteps(graph, run, reader, { inside: true })
    const kept: Scenario = { ...one, id: 'kept', steps }
    // A step inside names the connector behind both doors: the story must hold for the engine all the same.
    expect(checkScenario(graph, kept)).toEqual([])
    const again = simulate(graph, kept)
    expect(visits(graph, again)).toEqual(visits(graph, run))
    expect(steps.every((step) => travelled(graph, again, step))).toBe(true)
    const hops = steps.map((step) => step.hops[0].edge)
    // Every hand-off of both passes, and what the loop asks in each.
    expect(hops.filter((edge) => edge !== 'i3')).toEqual(['o1', 'i1', 'i2', 'i4', 'i5', 'o2', 'i1', 'i2', 'i4', 'i5', 'o3'])
    expect(steps.filter((step) => step.hops[0].diagram === 'inner').length).toBe(steps.length - 3)
    // "The gateway passes it on" comes straight after the call that makes it, behind the first door at least.
    expect(hops.slice(2, 4)).toEqual(['i2', 'i3'])
  })

  it('a call that goes into a shape with a diagram and round inside it: every hand-off of the call is told, and it tells', () => {
    const doc = factoryDoc(
      [{ id: 's', role: 'source', makes: 'request' }, { id: 'a', takes: 30 }, { id: 'd', inside: 'inner' }, { id: 'z' }],
      [
        { id: 'o1', from: 's', to: 'a' },
        { id: 'o2', from: 'a', to: 'd', role: 'call' },
        { id: 'o3', from: 'a', to: 'z' },
      ],
      {
        inner: {
          shapes: [{ id: 'in', role: 'source', makes: 'task' }, { id: 'p', takes: 5 }, { id: 'm', takes: 5 }, { id: 'n', takes: 5 }],
          connectors: [
            { id: 'i0', from: 'in', to: 'p' },
            { id: 'i1', from: 'p', to: 'm' },
            { id: 'i2', from: 'm', to: 'in' },
            { id: 'i3', from: 'p', to: 'n' },
          ],
        },
      },
    )
    const graph = readFactory(doc)
    const run = simulate(graph, one)
    const reader = readRun(run, graph)
    const steps = pathAsSteps(graph, run, reader, { inside: true })
    // The call travels the way in twice: both are told, or the engine could not tell the hop after the second.
    const walked = run.spans.filter((span) => span.kind === 'move' && !span.back).map((span) => (graph.links.get(span.at) as Link).edgeId)
    expect(walked.filter((edge) => edge === 'i0').length).toBe(2)
    expect(steps.map((step) => step.hops[0].edge)).toEqual(walked)
    const kept: Scenario = { ...one, id: 'kept', steps }
    expect(checkScenario(graph, kept)).toEqual([])
    const again = simulate(graph, kept)
    expect(visits(graph, again)).toEqual(visits(graph, run))
    expect(steps.every((step) => travelled(graph, again, step))).toBe(true)
  })

  it('says "inside" once for a diagram: coming back out of a diagram deeper inside is not coming in again', () => {
    const doc = factoryDoc(
      [{ id: 's', role: 'source', makes: 'request' }, { id: 'A', label: 'Outer agent', inside: 'da' }, { id: 'z' }],
      [
        { id: 'o1', from: 's', to: 'A' },
        { id: 'o2', from: 'A', to: 'z' },
      ],
      {
        da: {
          shapes: [{ id: 'in', role: 'source', makes: 'task' }, { id: 'B', label: 'Inner agent', inside: 'db' }, { id: 'ev', label: 'Evaluator', takes: 5 }, { id: 'fin', takes: 5 }],
          connectors: [
            { id: 'a0', from: 'in', to: 'B' },
            { id: 'a1', from: 'B', to: 'ev' },
            { id: 'a2', from: 'ev', to: 'fin' },
          ],
        },
        db: {
          shapes: [{ id: 'in2', role: 'source', makes: 'task' }, { id: 'w', takes: 5 }, { id: 'w2', takes: 5 }],
          connectors: [
            { id: 'b0', from: 'in2', to: 'w' },
            { id: 'b1', from: 'w', to: 'w2' },
          ],
        },
      },
    )
    const graph = readFactory(doc)
    const run = simulate(graph, one)
    const reader = readRun(run, graph)
    const seen: Array<string | undefined> = []
    const steps = pathAsSteps(graph, run, reader, {
      inside: true,
      describe: (_hops, context) => {
        seen.push(context.inside)
        return ''
      },
    })
    expect(steps.map((step) => step.hops[0].edge)).toEqual(['o1', 'a0', 'b0', 'b1', 'a1', 'a2', 'o2'])
    expect(seen).toEqual([undefined, 'Outer agent', 'Inner agent', undefined, undefined, undefined, undefined])
  })

  it.each(['ticket to pull request (engine case)', 'Ticket to merged pull request (the example)', 'drawn with the builder'])('%s: a kept hand-off says what the stage said for it', (name) => {
    const { doc, graph } = name === 'drawn with the builder' ? drawnFactory() : STORIES[name]()
    const run = simulate(graph, one)
    const reader = readRun(run, graph)
    const beats = reader.beats()
    const steps = pathAsSteps(graph, run, reader, { inside: true, describe: (hops, context) => describeStep(doc, graph, hops, context) })
    // The nth beat along a connector is shown by the nth kept step along it.
    const along = new Map<string, number>()
    let compared = 0
    let turns = 0
    for (const beat of beats) {
      const edge = beat.edges[0]
      if (edge === undefined) continue
      const nth = (along.get(edge) ?? 0) + 1
      along.set(edge, nth)
      const step = steps.filter((one) => one.hops.some((hop) => hop.edge === edge))[nth - 1]
      expect(step, `beat ${beat.index + 1} along ${edge}`).toBeDefined()
      // A split and a join are one kept step each (the work's own hop first, as the engine tells it), where the stage has a stop for each part: other words.
      if (step.hops.length > 1) continue
      const stage = captionFor(doc, graph, run, one, beat, { reader, beats }).text
      expect(step.say, `beat ${beat.index + 1} along ${edge}`).toBe(stage)
      compared++
      if (/, as an? /.test(stage)) turns++
    }
    expect(compared).toBeGreaterThan(beats.length / 2)
    // Each of them has the work become something else on a hop: the kept sentence tells it on the hop the tile turned on.
    expect(turns).toBeGreaterThan(0)
  })

  it('keeps the paths of the factories made by chance that a call inside a diagram, or a call handed on to where the work is, once broke', () => {
    // 97 and 3102: a call goes round inside a diagram. 3290: a call goes several ways at once inside one.
    // 1770: a call is handed on from a source to the shape the work is at, and would take the work's next hand-off.
    for (const seed of [97, 1770, 3102, 3290]) {
      const { graph } = chanceFactory(seeded(seed))
      const run = simulate(graph, one)
      const reader = readRun(run, graph)
      const steps = pathAsSteps(graph, run, reader, { inside: true })
      const kept: Scenario = { ...one, id: 'kept', steps }
      expect(checkScenario(graph, kept).filter((problem) => problem.code === 'stepCannotHappen' || problem.code === 'stepWithoutConnector'), `factory ${seed}`).toEqual([])
      expect(visits(graph, simulate(graph, kept)), `factory ${seed}`).toEqual(visits(graph, run))
    }
  })

  it('has nothing to keep of a run in which nothing moved', () => {
    const doc = factoryDoc([{ id: 'alone', role: 'source' }], [])
    const graph = readFactory(doc)
    const run = simulate(graph, one)
    const reader = readRun(run, graph)
    expect(pathAsSteps(graph, run, reader, { inside: true })).toEqual([])
    expect(pathAsSteps(graph, run, reader)).toEqual([])
  })

  describe('kept from outside the shapes, as the walker keeps it unless it is asked to go inside', () => {
    const edgesOf = (steps: readonly ScenarioStep[]): string[] => steps.map((step) => step.hops.map((hop) => (hop.diagram ? `${hop.diagram}:` : '') + hop.edge).join('+'))

    it('writes no step for a hop in a diagram inside a shape: the stay inside is the one visit of the shape that holds it', () => {
      const { graph } = doorway()
      const run = simulate(graph, one)
      const reader = readRun(run, graph)
      const seen: StepContext[] = []
      const steps = pathAsSteps(graph, run, reader, {
        describe: (_hops, context) => {
          seen.push(context)
          return ''
        },
      })
      expect(edgesOf(steps)).toEqual(['o1', 'o2', 'o3'])
      expect(steps.every((step) => step.hops.every((hop) => hop.diagram === undefined))).toBe(true)
      expect(seen.map((context) => context.inside)).toEqual([undefined, undefined, undefined])
      // The request becomes a task as it goes in: the hop to the door falls on that instant and tells it.
      expect(seen.map((context) => `${context.before} > ${context.after}`)).toEqual(['request > request', 'request > task', 'task > task'])
      expect(seen[0].first).toBe(true)
      // The way inside is still there, behind its argument.
      expect(edgesOf(pathAsSteps(graph, run, reader, { inside: true }))).toEqual(['o1', 'o2', 'inner:i1', 'inner:i4', 'inner:i2', 'o3'])
    })

    it('says what the work became inside a shape on the hop that brings it out', () => {
      const doc = factoryDoc(
        [{ id: 's', role: 'source', makes: 'task' }, { id: 'door', label: 'Coding agent', inside: 'inner' }, { id: 'ci', label: 'CI pipeline', takes: 60 }],
        [
          { id: 'o1', from: 's', to: 'door' },
          { id: 'o2', from: 'door', to: 'ci' },
        ],
        {
          inner: {
            shapes: [{ id: 'in', role: 'source', makes: 'task' }, { id: 'write', takes: 300, makes: 'pull-request' }, { id: 'check', takes: 60 }],
            connectors: [
              { id: 'i1', from: 'in', to: 'write' },
              { id: 'i2', from: 'write', to: 'check' },
            ],
          },
        },
      )
      const graph = readFactory(doc)
      const run = simulate(graph, one)
      const reader = readRun(run, graph)
      const kinds = (inside: boolean): string[] => {
        const seen: string[] = []
        pathAsSteps(graph, run, reader, {
          inside,
          describe: (hops, context) => {
            seen.push(`${hops[0].edge}: ${context.before} > ${context.after}`)
            return ''
          },
        })
        return seen
      }
      expect(kinds(true)).toEqual(['o1: task > task', 'i1: task > task', 'i2: task > pull-request', 'o2: pull-request > pull-request'])
      expect(kinds(false)).toEqual(['o1: task > task', 'o2: task > pull-request'])
      const said = pathAsSteps(graph, run, reader, { describe: (hops, context) => describeStep(doc, graph, hops, context) }).map((step) => step.say)
      expect(said[1]).toBe('Coding agent hands it on to CI pipeline, as a pull request.')
    })

    it('tells a call into a shape with a diagram inside, and nothing of what the call does in there', () => {
      const doc = factoryDoc(
        [{ id: 's', role: 'source', makes: 'request' }, { id: 'a', takes: 30 }, { id: 'd', inside: 'inner' }, { id: 'z' }],
        [
          { id: 'o1', from: 's', to: 'a' },
          { id: 'o2', from: 'a', to: 'd', role: 'call' },
          { id: 'o3', from: 'a', to: 'z' },
        ],
        {
          inner: {
            shapes: [{ id: 'in', role: 'source', makes: 'task' }, { id: 'p', takes: 5 }, { id: 'm', takes: 5 }, { id: 'n', takes: 5 }],
            connectors: [
              { id: 'i0', from: 'in', to: 'p' },
              { id: 'i1', from: 'p', to: 'm' },
              { id: 'i2', from: 'm', to: 'in' },
              { id: 'i3', from: 'p', to: 'n' },
            ],
          },
        },
      )
      const graph = readFactory(doc)
      const run = simulate(graph, one)
      const reader = readRun(run, graph)
      expect(edgesOf(pathAsSteps(graph, run, reader))).toEqual(['o1', 'o2', 'o3'])
      expect(edgesOf(pathAsSteps(graph, run, reader, { inside: true })).length).toBeGreaterThan(3)
    })

    it('on the engine\'s fixture "a doorway": no step names an inner connector, and the engine takes every step', () => {
      const spec = doorwayCase()
      const doc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
      const graph = readFactory(doc)
      const run = simulate(graph, one)
      const reader = readRun(run, graph)
      const steps = pathAsSteps(graph, run, reader)
      expect(edgesOf(steps)).toEqual(['d1', 'd2', 'd3'])
      expect(checkScenario(graph, { ...one, id: 'kept', steps })).toEqual([])
    })
  })

  it('keeps the path of the piece of work it is asked for: the lead when nobody says, the one the reader marks', () => {
    const { graph: line } = STORIES['ticket to pull request (engine case)']()
    const day = simulate(line, scenario({ load: 'stream', clock: { lasts: 3600 } }))
    const dayReader = readRun(day, line)
    const lead = dayReader.cases().find((one) => one.lead)
    expect(lead).toBeDefined()
    const edgesOf = (steps: readonly ScenarioStep[]): string[] => steps.map((step) => step.hops[0].edge)
    expect(edgesOf(pathAsSteps(line, day, dayReader))).toEqual(edgesOf(pathAsSteps(line, day, dayReader, { caseId: lead?.case })))
    // The second piece of work of the stream: its own hand-offs, from where it entered.
    const second = day.items.filter((item) => item.parent === null)[1]
    expect(second).toBeDefined()
    const itsSteps = pathAsSteps(line, day, dayReader, { caseId: second.case })
    expect(itsSteps.length).toBeGreaterThan(0)
    expect(itsSteps[0].hops).toEqual([{ edge: 'e1' }])
    // A piece of work the run does not have, and a number that is none, have no path.
    expect(pathAsSteps(line, day, dayReader, { caseId: 98765 })).toEqual([])
    expect(edgesOf(pathAsSteps(line, day, dayReader, { caseId: Number.NaN }))).toEqual(edgesOf(pathAsSteps(line, day, dayReader)))
  })
})

/* ------------------------------------------------- one answer: the engine's ways on, and recording's */

describe("one answer: each way the engine's waysOn offers is among recording's, and recording's plain ways are the engine's", () => {
  const hopKey = (hop: StepHop): string => `${hop.diagram ?? ''}|${hop.edge}|${hop.back ? 'back' : ''}`
  const names = ['ticket to pull request (engine case)', 'a split, a join and an ask (engine case)']

  // The engine's `waysOn` is real (src/factory/engine/ways.ts, Story's part 1): nothing is skipped here.
  it.each(names)('%s: after every told step', (name) => {
    const { graph, scenario: story } = STORIES[name]()
    let compared = 0
    // The engine counts steps (0: before the first); recording counts places (-1: before the first).
    for (let k = 0; k <= story.steps.length; k++) {
      const mine = recordingWays(graph, story, k - 1, placeAfter(graph, story, k - 1).at)
      const theirs = waysOn(graph, story, k)
      const mineKeys = mine.filter((way) => way.hops.length === 1 && way.hops[0].length === 1).map((way) => hopKey(way.hops[0][0]))
      const theirKeys = theirs.map((way) => hopKey(way.hop))
      for (const way of theirs) expect(mineKeys, `after ${k} steps: the engine's ${way.kind} ${way.label}`).toContain(hopKey(way.hop))
      for (const way of mine) {
        if (way.kind !== 'next' && way.kind !== 'nested' && way.kind !== 'newWork') continue
        expect(theirKeys, `after ${k} steps: recording's ${way.kind} ${way.label}`).toContain(hopKey(way.hops[0][0]))
        compared++
      }
    }
    expect(compared).toBeGreaterThan(story.steps.length)
  })

  /**
   * The same on what ships. `recordingWays` still judges its plain ways itself and the engine's `waysOn` judges
   * them again (the brief's "with time left": the judging is written twice), so the two are held together on every
   * told scenario a person meets, after every step, with the work where recording has it.
   */
  const SHIPPED: Record<string, () => ArchDocument> = {
    'Agent platform 2027': agentPlatform,
    'Ticket to merged pull request': ticketToPullRequest,
    'The review bottleneck': reviewBottleneck,
    'Emails, filtered': emailsFiltered,
    'An alarm at night': alarmAtNight,
    'AI software factory': aiSoftwareFactory,
  }

  it.each(Object.keys(SHIPPED))('%s: every told scenario it ships with, after every step', (name) => {
    const doc = SHIPPED[name]()
    const graph = readFactory(doc)
    let stories = 0
    let compared = 0
    for (const story of scenariosOf(doc)) {
      if (isTour(story) || story.steps.length === 0) continue
      stories++
      for (let k = 0; k <= story.steps.length; k++) {
        const cut = cutAfter(story, k - 1)
        const run = simulate(graph, cut, { part: 'lead' })
        const reader = readRun(run, graph)
        const beats = reader.beats()
        const beat = beatOf(beats, cut.steps[k - 1]) ?? beats[beats.length - 1]
        const at = k > 0 && beat ? whereIsTheWork(run, reader, leadCase(run), beat, graph) : []
        const mine = recordingWays(graph, story, k - 1, at)
        const theirs = waysOn(graph, story, k)
        const mineKeys = mine.filter((way) => way.hops.length === 1 && way.hops[0].length === 1).map((way) => hopKey(way.hops[0][0]))
        const theirKeys = theirs.map((way) => hopKey(way.hop))
        for (const way of theirs) expect(mineKeys, `${story.name}, after ${k} steps: the engine's ${way.kind} ${way.label}`).toContain(hopKey(way.hop))
        for (const way of mine) {
          if (way.kind !== 'next' && way.kind !== 'nested' && way.kind !== 'newWork') continue
          expect(theirKeys, `${story.name}, after ${k} steps: recording's ${way.kind} ${way.label}`).toContain(hopKey(way.hops[0][0]))
          compared++
        }
      }
    }
    expect(stories).toBeGreaterThan(0)
    expect(compared).toBeGreaterThan(stories)
  })
})

/* --------------------------------------------------- a factory drawn with the samples' builder */

const INSIDE_TEAM = 'g_inside_team'

/**
 * A factory drawn the way an example is: the samples' builder, the catalogue's concepts and their defaults.
 *
 *   chat > agent > ci >(passed) pr > [correct, secure, tests] > join > team (inside: intake > write > check) > release > prod
 *          agent ..> gateway ..> model     ci >(failed) agent     write ..> notes     release ..> inbox > approver
 *
 * and its story of 17 steps: a call, a nested call, a lap, a split, a join, three steps inside a shape, a call
 * that waits in an inbox and is picked up.
 */
function drawnFactory(): Told {
  const d = startDiagram('Drawn factory')
  d.layer('line', { name: 'The line', color: '#8fb4ff' })
  d.shape('line', 'chat', { concept: 'chat-message', at: [0, 0] })
  d.shape('line', 'agent', { concept: 'ephemeral-agent', label: 'Coding agent', at: [240, 0] })
  d.shape('line', 'computers', { concept: 'computer', label: 'Cloud computers', at: [240, -240] })
  d.shape('line', 'gateway', { concept: 'llm-gateway', at: [240, 240] })
  d.shape('line', 'model', { concept: 'bedrock', at: [480, 240] })
  d.shape('line', 'ci', { concept: 'ci-pipeline', at: [480, 0] })
  d.shape('line', 'pr', { concept: 'pull-request', at: [720, 0], factory: { sends: 'all' } })
  d.shape('line', 'correct', { concept: 'reviewer-agent', label: 'Correctness', at: [960, -240] })
  d.shape('line', 'secure', { concept: 'reviewer-agent', label: 'Security', at: [960, 0] })
  d.shape('line', 'tests', { concept: 'reviewer-agent', label: 'Tests', at: [960, 240] })
  d.shape('line', 'join', { concept: 'join', at: [1200, 0] })
  d.shape('line', 'team', { concept: 'agent', label: 'Release team', at: [1440, 0] })
  d.shape('line', 'release', { concept: 'code-step', label: 'Release step', at: [1680, 0] })
  d.shape('line', 'inbox', { concept: 'inbox', at: [1680, -240] })
  d.shape('line', 'approver', { concept: 'approval-gate', label: 'Approver', at: [1920, -240] })
  d.shape('line', 'prod', { concept: 'production', at: [1920, 0] })
  d.shape('line', 'owner', { concept: 'domain-owner', label: 'Owner', at: [2160, 0] })
  d.link('chat', 'agent', handOff)
  d.link('agent', 'gateway', linkSpec(call, { factory: { times: 8 } }))
  d.link('gateway', 'model', call)
  d.link('agent', 'computers', uses)
  d.link('agent', 'ci', handOff)
  d.link('ci', 'pr', on('passed'))
  d.link('ci', 'agent', on('failed', 'warn'))
  d.link('pr', 'correct', handOff)
  d.link('pr', 'secure', handOff)
  d.link('pr', 'tests', handOff)
  d.link('correct', 'join', handOff)
  d.link('secure', 'join', handOff)
  d.link('tests', 'join', handOff)
  d.link('join', 'team', handOff)
  d.link('team', 'release', handOff)
  d.link('release', 'inbox', call)
  d.link('inbox', 'approver', handOff)
  d.link('release', 'prod', handOff)
  d.link('owner', 'prod', relation)
  const inner = d.diagram('inside_team', 'Inside the release team')
  inner.layer('work', { name: 'Work', color: '#b5e8c3' })
  inner.shape('work', 'intake', { concept: 'agent-handoff', label: 'Intake', at: [0, 0] })
  inner.shape('work', 'write', { concept: 'agent-step', label: 'Write notes', at: [240, 0] })
  inner.shape('work', 'check', { concept: 'evaluator', label: 'Check', at: [480, 0] })
  inner.shape('work', 'notes', { concept: 'long-term-memory', label: 'Notes', at: [240, 240] })
  inner.link('intake', 'write', handOff)
  inner.link('write', 'check', handOff)
  inner.link('write', 'notes', call)
  d.explode('team', 'inside_team')
  const doc = d.build()

  const step = (id: string, ...hops: string[]): ScenarioStep => ({
    id,
    hops: hops.map((hop) => (hop.startsWith('inside:') ? { edge: `e_inside_team_${hop.slice(7)}`, diagram: INSIDE_TEAM } : { edge: `e_${hop}` })),
    say: '',
  })
  const steps = [
    step('k1', 'chat_to_agent'),
    step('k2', 'agent_to_gateway'),
    step('k3', 'gateway_to_model'),
    step('k4', 'agent_to_ci'),
    step('k5', 'ci_to_agent'),
    step('k6', 'agent_to_ci'),
    step('k7', 'ci_to_pr'),
    step('k8', 'pr_to_correct', 'pr_to_secure', 'pr_to_tests'),
    step('k9', 'correct_to_join', 'secure_to_join', 'tests_to_join'),
    step('k10', 'join_to_team'),
    step('k11', 'inside:intake_to_write'),
    step('k12', 'inside:write_to_notes'),
    step('k13', 'inside:write_to_check'),
    step('k14', 'team_to_release'),
    step('k15', 'release_to_inbox'),
    step('k16', 'inbox_to_approver'),
    step('k17', 'release_to_prod'),
  ]
  return { doc, graph: readFactory(doc), scenario: scenario({ steps }) }
}

describe("on a factory drawn with the samples' builder", () => {
  /** A way as its kind and its first hop, without the builder's prefixes. */
  const brief = (ways: readonly RecordingWay[]): string[] => ways.map((way) => `${way.kind} ${way.hops[0].map((hop) => (hop.back ? '<' : '') + hop.edge.replace(/^e_(inside_team_)?/, '')).join('+')}`)
  const waysAfter = (graph: FactoryGraph, story: Scenario, k: number): RecordingWay[] => recordingWays(graph, story, k, placeAfter(graph, story, k).at)

  it('its story is one the engine tells', () => {
    const { graph, scenario: story } = drawnFactory()
    expect(checkScenario(graph, story)).toEqual([])
  })

  it('lists the ways on in the order of rule 4: at a call and a nested call, a gate, a split, a shape with a diagram, an inbox', () => {
    const { graph, scenario: story } = drawnFactory()
    // At the agent: its hand-off, its call, then against the arrows that arrive, then new work.
    expect(brief(waysAfter(graph, story, 0))).toEqual(['next agent_to_ci', 'next agent_to_gateway', 'back <chat_to_agent', 'back <ci_to_agent', 'newWork chat_to_agent'])
    // It has asked the gateway: the gateway's own call comes after the agent's.
    expect(brief(waysAfter(graph, story, 1)).slice(0, 3)).toEqual(['next agent_to_ci', 'next agent_to_gateway', 'nested gateway_to_model'])
    // The gate: the way on for passed, the way back for failed.
    expect(brief(waysAfter(graph, story, 3))).toEqual(['next ci_to_pr', 'next ci_to_agent', 'back <agent_to_ci', 'newWork chat_to_agent'])
    expect(waysAfter(graph, story, 3).map((way) => way.on)).toEqual(['passed', 'failed', '', ''])
    // The split, and its three parts.
    expect(brief(waysAfter(graph, story, 6)).slice(0, 3)).toEqual(['next pr_to_correct', 'next pr_to_secure', 'next pr_to_tests'])
    expect(brief(waysAfter(graph, story, 7)).slice(0, 3)).toEqual(['next correct_to_join', 'next secure_to_join', 'next tests_to_join'])
    // The team: out of it, into it, and back along the hand-off that brought the work, from the way in and from further inside.
    expect(brief(waysAfter(graph, story, 9))).toEqual(['next team_to_release', 'inside intake_to_write', 'back <join_to_team', 'newWork chat_to_agent'])
    expect(brief(waysAfter(graph, story, 10))).toEqual(['next write_to_check', 'next team_to_release', 'next write_to_notes', 'back <intake_to_write', 'back <join_to_team', 'newWork chat_to_agent'])
    expect(brief(waysAfter(graph, story, 12))).toEqual(['next team_to_release', 'back <write_to_check', 'back <join_to_team', 'newWork chat_to_agent'])
    // The release step has asked the inbox: someone picks the call up.
    expect(brief(waysAfter(graph, story, 14))).toEqual(['next release_to_prod', 'next release_to_inbox', 'nested inbox_to_approver', 'back <team_to_release', 'newWork chat_to_agent'])
    // No relation and nothing a shape uses is ever a way on.
    for (let k = -1; k < story.steps.length; k++) {
      const all = brief(waysAfter(graph, story, k)).join(' ')
      expect(all).not.toContain('owner_to_prod')
      expect(all).not.toContain('agent_to_computers')
    }
  })

  it('every way on, after every step of its story, taken, happens; and every chain from where the work is', () => {
    const { graph, scenario: story } = drawnFactory()
    let offered = 0
    for (let k = -1; k < story.steps.length; k++) {
      const { at } = placeAfter(graph, story, k)
      for (const way of recordingWays(graph, story, k, at)) {
        expect(take(graph, story, k, way), `after step ${k + 1}: ${way.kind} ${way.label}`).toMatchObject({ refused: [], travelled: true })
        offered++
      }
      if (at.length !== 1) continue
      const first = new Set(recordingWays(graph, story, k, at).filter((way) => way.kind === 'next' && way.role === 'flow').map((way) => way.hops[0][0].edge))
      for (const station of graph.stations.values()) {
        for (const route of routesTo(graph, at[0], station.id)) {
          // A chain holds when its first hop is a way on.
          if (!first.has(route.hops[0][0].edge)) continue
          expect(take(graph, story, k, route), `after step ${k + 1}, to ${station.id}: ${route.label}`).toMatchObject({ refused: [], travelled: true })
        }
      }
    }
    expect(offered).toBeGreaterThan(60)
  })

  it('the path its work finds, kept and told again, goes where the walk went', () => {
    const { graph } = drawnFactory()
    const one = ONE
    const run = simulate(graph, one)
    const reader = readRun(run, graph)
    const steps = pathAsSteps(graph, run, reader, { inside: true })
    const kept: Scenario = { ...one, id: 'kept', steps }
    expect(checkScenario(graph, kept)).toEqual([])
    const again = simulate(graph, kept)
    expect(visits(graph, again)).toEqual(visits(graph, run))
    expect(steps.every((step) => travelled(graph, again, step))).toBe(true)
    // The split is one step of three hops, and the steps inside the team carry its diagram.
    expect(steps.some((step) => step.hops.length === 3)).toBe(true)
    expect(steps.filter((step) => step.hops[0].diagram === INSIDE_TEAM).length).toBeGreaterThan(1)
  })
})

/* ------------------------------------------------- what a function is given that it should not be */

describe('given a scenario with no steps, a step whose connector is gone, and a stream', () => {
  const { graph, scenario: story } = STORIES['ticket to pull request (engine case)']()
  const empty = scenario()
  const broken = insertSteps(story, 2, [{ id: 'gone', hops: [{ edge: 'no-such-connector' }], say: 'It was here.' }])
  const stream = scenario({ load: 'stream', clock: { lasts: 3600 } })

  it('edits the list all the same', () => {
    for (const one of [empty, broken, stream]) {
      expect(insertSteps(one, 0, [noteStep()]).steps.length).toBe(one.steps.length + 1)
      expect(removeSteps(one, ['gone']).steps.some((step) => step.id === 'gone')).toBe(false)
      expect(cutAfter(one, -1).steps).toEqual([])
      expect(moveStep(one, 'gone', -1).steps.length).toBe(one.steps.length)
      expect(typeof workName(one)).toBe('string')
      expect(followers(graph, one, -1)).toBe(one === broken ? 14 : 0)
    }
  })

  it('a step whose connector is gone is a caption to the story: what follows it is offered as before', () => {
    const run = simulate(graph, broken)
    const reader = readRun(run, graph)
    const beats = reader.beats()
    expect(whereIsTheWork(run, reader, leadCase(run), beats[3])).toEqual(['agent'])
    const before = recordingWays(graph, story, 2, ['agent'])
    const after = recordingWays(graph, broken, 3, ['agent'])
    expect(edges(after)).toEqual(edges(before))
    for (const way of after) {
      const next = insertSteps(cutAfter(broken, 3), 3, stepsFor(way))
      expect(checkScenario(graph, next).filter((problem) => problem.code === 'stepCannotHappen')).toEqual([])
    }
    expect(stepsOf(broken, beats[3]).map((step) => step.id)).toEqual(['gone'])
  })

  it('a scenario with no steps: the path the work finds, and the ways on from wherever the caller says it is', () => {
    const run = simulate(graph, empty)
    const reader = readRun(run, graph)
    const beats = reader.beats()
    expect(beats.length).toBeGreaterThan(0)
    expect(stepsOf(empty, beats[0])).toEqual([])
    // After the first stop of the automatic walk the work is at the agent.
    expect(whereIsTheWork(run, reader, leadCase(run), beats[0])).toEqual(['agent'])
    expect(whereIsTheWork(run, reader, leadCase(run), Infinity)).toEqual(['production'])
    for (const way of recordingWays(graph, empty, -1, ['agent'])) expect(take(graph, empty, -1, way)).toMatchObject({ refused: [], travelled: true })
    expect(recordingWays(graph, empty, 5, ['agent']).length).toBeGreaterThan(0)
  })

  it('a stream: the first piece of work is the lead, and its path can be kept', () => {
    const run = simulate(graph, stream)
    const reader = readRun(run, graph)
    expect(leadCase(run)).toBe(0)
    expect(Array.isArray(whereIsTheWork(run, reader, leadCase(run), 600))).toBe(true)
    const steps = pathAsSteps(graph, run, reader, { inside: true })
    expect(steps.length).toBeGreaterThan(0)
    expect(steps[0].hops).toEqual([{ edge: 'e1' }])
    expect(recordingWays(graph, stream, -1, ['agent']).length).toBeGreaterThan(0)
    expect(routesTo(graph, 'ticket', 'production').length).toBe(1)
  })
})

/* ------------------------------------------------------------- the condition, on factories nobody drew */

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
function chanceFactory(random: () => number): { doc: ArchDocument; graph: FactoryGraph } {
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)]
  const chance = (share: number): boolean => random() < share
  const outcomes: Array<Record<string, number>> = [{ passed: 0.8, failed: 0.2 }, { approved: 0.7, changed: 0.2, rejected: 0.1 }, { failed: 0.6, passed: 0.4 }, { kept: 0.5, dropped: 0.5 }]
  const make = (prefix: string, count: number, withDoor: boolean): { shapes: ShapeSpec[]; connectors: ConnectorSpec[] } => {
    const shapes: ShapeSpec[] = []
    const connectors: ConnectorSpec[] = []
    for (let i = 0; i < count; i++) {
      const id = `${prefix}${i}`
      const shape: ShapeSpec = { id, x: (i % 4) * 200, z: Math.floor(i / 4) * 200, takes: pick([0, 0, 30, 600]) }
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
  const doc = factoryDoc(main.shapes, main.connectors, door ? { inner: make('i', 3 + Math.floor(random() * 3), false) } : {})
  return { doc, graph: readFactory(doc) }
}

describe('the condition, on factories made by chance', () => {
  // More with STORY_FACTORIES=1000 (the engine as it stood on 23 November at 12:30, with T7 and T3 as changed): the
  // walks hold on all of them; of the paths kept WITH their steps inside shapes one does not (factory 891: a step
  // inside the second of two stays in a shape). The product keeps a path from outside the shapes (9.6), and that
  // path of factory 891 the engine takes whole; a story inside a shape is the wave after's (15.4, item 11).
  const FACTORIES = Number(process.env.STORY_FACTORIES ?? 200)

  it('factory 614: a part the inside of a shape made while it ran by itself is not the story\'s once the work has gone on from the shape (T7)', () => {
    const { graph } = chanceFactory(seeded(614))
    const entry = graph.stations.get(graph.entries[0]) as { nodeId: string }
    // Against me8 into the shape with a diagram inside (it splits in there, by itself), and along me8 out of it again.
    const story = scenario({
      starts: [{ at: { node: entry.nodeId }, when: 0 }],
      steps: [
        { id: 'a', hops: [{ edge: 'me8', back: true }], say: '' },
        { id: 'b', hops: [{ edge: 'me8' }], say: '' },
      ],
    })
    const { at, run } = placeAfter(graph, story, 1)
    // The record has a part of the work still inside the shape, made by the split in there.
    const left = run.items.filter((item) => item.parent !== null && !item.call).map((item) => run.spans.filter((span) => span.item === item.id).map((span) => span.at))
    expect(left.length).toBe(1)
    expect(left[0].every((place) => place.startsWith('m2/'))).toBe(true)
    // The story has the work where its last step took it, and whatever is offered from there happens.
    expect(at).toEqual(['m0'])
    const ways = recordingWays(graph, story, 1, at)
    expect(ways.length).toBeGreaterThan(0)
    for (const way of ways) expect(take(graph, story, 1, way), `${way.kind} ${edges([way])[0]}`).toMatchObject({ refused: [], travelled: true })
    // While the work is still at the shape, the story has it at the way in, the part with it.
    expect(placeAfter(graph, story, 0).at).toEqual(['m2/i0'])
  })

  it(`holds for every way on, on walks through ${FACTORIES} factories`, () => {
    let offered = 0
    let inside = 0
    let nested = 0
    for (let seed = 1; seed <= FACTORIES; seed++) {
      const random = seeded(seed)
      const { graph } = chanceFactory(random)
      const entry = graph.entries[0]
      if (entry === undefined) continue
      const station = graph.stations.get(entry) as { nodeId: string }
      // One walk from a start the scenario says, one that opens wherever its first hop does.
      for (const starts of [[{ at: { node: station.nodeId }, when: 0 }], []]) {
        let story = scenario({ starts })
        for (let n = 0; n < 9; n++) {
          const k = story.steps.length - 1
          const { at } = placeAfter(graph, story, k)
          const ways = recordingWays(graph, story, k, at)
          if (ways.length === 0) break
          // The story with each way taken: the walk goes on from the one it draws.
          const stories: Scenario[] = []
          for (const way of ways) {
            const taken = take(graph, story, k, way)
            const where = `factory ${seed}, ${starts.length > 0 ? 'started' : 'open'}, after [${story.steps.map((s) => s.hops.map((hop) => (hop.back ? '<' : '') + hop.edge).join('+')).join(', ')}] at ${at.join(' and ')}: ${way.kind} ${way.role} ${edges([way])[0]}`
            expect(taken.refused, where).toEqual([])
            expect(taken.travelled, `${where} is travelled`).toBe(true)
            offered++
            if (way.kind === 'inside') inside++
            if (way.kind === 'nested') nested++
            stories.push(taken.scenario)
          }
          story = stories[Math.floor(random() * ways.length)]
        }
      }
    }
    // The walks reach what they are there to try.
    expect(offered).toBeGreaterThan(FACTORIES * 20)
    expect(inside).toBeGreaterThan(0)
    expect(nested).toBeGreaterThan(0)
  }, 120_000)

  it(`holds for every path kept as steps, in ${FACTORIES} factories`, () => {
    let kept = 0
    let split = 0
    let inside = 0
    for (let seed = 1; seed <= FACTORIES; seed++) {
      const { graph } = chanceFactory(seeded(seed))
      const one = ONE
      const run = simulate(graph, one)
      if (run.stopped !== 'finished') continue
      const reader = readRun(run, graph)
      const steps = pathAsSteps(graph, run, reader, { inside: true })
      if (steps.length === 0) continue
      // Lines, loops, gates, calls and waiting places, and also split work and work or a call that goes into a diagram.
      const work = reader.caseOf(leadCase(run))
      if (work.items.filter((item) => !item.call).length > 1) split++
      if (work.spans.some((span) => span.at.includes('/'))) inside++
      const story: Scenario = { ...one, id: 'kept', steps }
      const refused = checkScenario(graph, story).filter((problem) => problem.code === 'stepCannotHappen' || problem.code === 'stepWithoutConnector')
      expect(refused.map((problem) => problem.say), `factory ${seed}: ${steps.map((step) => step.hops.map((hop) => hop.edge).join('+')).join(', ')}`).toEqual([])
      kept++
    }
    expect(kept).toBeGreaterThan(FACTORIES / 3)
    // The paths reach what they are there to try.
    expect(split).toBeGreaterThan(0)
    expect(inside).toBeGreaterThan(0)
  }, 120_000)
})
