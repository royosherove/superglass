import { describe, expect, it } from 'vitest'
import { scenariosOf } from '../../model/factory'
import type { ArchDocument, EdgeRef, FactoryRun, ID, NodeRef, Scenario, ScenarioStep, StationId, StepHop } from '../../model/types'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { checkScenario, readFactory, readRun, simulate } from '../engine'
import type { FactoryGraph } from '../engine'
import { ticketToPr, toldSplit, toldSplitSteps, toldTicketSteps } from '../engine/testcases'
import { factoryDoc, scenario } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import { CHAIN_AT_ONCE, clickOn, questionOf, setsOutFrom, taking } from './clicks'
import type { Click } from './clicks'
import { cutAfter, insertSteps, leadCase, stepsFor, stepsOf, whereIsTheWork } from './path'
import type { RecordingWay } from './path'

/* ----------------------------------------------------------------- what the tests stand on */

/**
 * A small factory with one of everything a click can meet:
 *
 *   trigger > agent > gate > ship                 the line; gate passes to ship, or sends back to agent on failed
 *   gate > ship twice                             on passed and on changed: two connectors to one shape
 *   agent > gateway > model                       a call, and the call it makes
 *   agent - computers                             uses; agent . board: a relation
 *   agent > left > meet, agent > right > meet     two chains just as short
 *   ship > f1 > f2 > f3 > f4 > f5 > f6 > f7       six hops from ship to f6, seven to f7
 *   alarm > ship                                  a second source
 *   island                                        nothing leads there; park: a zone
 *   agent > door > after > twin                   door and twin have the same diagram inside: in > check > out
 */
const SHAPES: ShapeSpec[] = [
  { id: 'trigger', role: 'source', by: 'system', makes: 'request', label: 'Trigger' },
  { id: 'agent', by: 'agent', takes: 600, label: 'Agent' },
  { id: 'gate', by: 'code', takes: 60, outcomes: { passed: 0.8, failed: 0.1, changed: 0.1 }, label: 'Gate' },
  { id: 'ship', by: 'system', takes: 5, label: 'Ship' },
  { id: 'gateway', by: 'system', takes: 0.05, label: 'Gateway' },
  { id: 'model', by: 'system', takes: 6, label: 'Model' },
  { id: 'computers', by: 'system', workers: 4, label: 'Computers' },
  { id: 'board', by: 'system', label: 'Board' },
  { id: 'left', by: 'code', takes: 1, label: 'Left' },
  { id: 'right', by: 'code', takes: 1, label: 'Right' },
  { id: 'meet', by: 'code', takes: 1, label: 'Meet' },
  ...[1, 2, 3, 4, 5, 6, 7].map((n): ShapeSpec => ({ id: `f${n}`, by: 'code', takes: 1, label: `Far ${n}` })),
  { id: 'alarm', role: 'source', by: 'system', makes: 'incident', label: 'Alarm' },
  { id: 'island', by: 'code', takes: 1, label: 'Island' },
  { id: 'park', kind: 'zone', label: 'Park', x: 5000, z: 5000 },
  { id: 'door', by: 'agent', takes: 60, inside: 'in', label: 'Door' },
  { id: 'after', by: 'code', takes: 1, label: 'After' },
  { id: 'twin', by: 'agent', takes: 60, inside: 'in', label: 'Twin' },
]

const CONNECTORS: ConnectorSpec[] = [
  { id: 'e1', from: 'trigger', to: 'agent' },
  { id: 'e2', from: 'agent', to: 'gate' },
  { id: 'e3', from: 'gate', to: 'ship', on: 'passed' },
  { id: 'e4', from: 'gate', to: 'agent', on: 'failed' },
  { id: 'e5', from: 'gate', to: 'ship', on: 'changed' },
  { id: 'c1', from: 'agent', to: 'gateway', role: 'call', carries: 'model-call' },
  { id: 'c2', from: 'gateway', to: 'model', role: 'call', carries: 'model-call' },
  { id: 'u1', from: 'agent', to: 'computers', role: 'uses' },
  { id: 'r1', from: 'agent', to: 'board', role: 'link' },
  { id: 'l1', from: 'agent', to: 'left' },
  { id: 'l2', from: 'left', to: 'meet' },
  { id: 'r2', from: 'agent', to: 'right' },
  { id: 'r3', from: 'right', to: 'meet' },
  { id: 'g0', from: 'ship', to: 'f1' },
  ...[1, 2, 3, 4, 5, 6].map((n): ConnectorSpec => ({ id: `g${n}`, from: `f${n}`, to: `f${n + 1}` })),
  { id: 'a1', from: 'alarm', to: 'ship' },
  { id: 'd1', from: 'agent', to: 'door' },
  { id: 'd2', from: 'door', to: 'after' },
  { id: 'd3', from: 'after', to: 'twin' },
]

const INNER = {
  in: {
    shapes: [
      { id: 'in', role: 'source' as const, by: 'system' as const, makes: 'request', label: 'In' },
      { id: 'check', by: 'code' as const, takes: 5, label: 'Check' },
      { id: 'out', by: 'code' as const, takes: 5, label: 'Out' },
    ],
    connectors: [
      { id: 'i1', from: 'in', to: 'check' },
      { id: 'i2', from: 'check', to: 'out' },
    ],
  },
}

const DOC = factoryDoc(SHAPES, CONNECTORS, INNER)
const GRAPH = readFactory(DOC)

const step = (id: ID, ...hops: StepHop[]): ScenarioStep => ({ id, hops, say: id })
const story = (...steps: ScenarioStep[]): Scenario => scenario({ starts: [{ at: { node: 'trigger' }, when: 0 }], steps })

/** Where the work is once step `after` of a story has played, read from a run of it. */
function placeOf(graph: FactoryGraph, told: Scenario, after: number): StationId[] {
  if (after < 0) return []
  const run = simulate(graph, told)
  const reader = readRun(run, graph)
  const beat = reader.beats().find((one) => stepsOf(told, one).some((shown) => shown.id === told.steps[after].id))
  return beat ? whereIsTheWork(run, reader, leadCase(run), beat, graph) : []
}

/** A click at the end of a story: on the step that is its last. */
function clickAtEnd(told: Scenario, target: NodeRef | EdgeRef): Click {
  const after = told.steps.length - 1
  return clickOn(GRAPH, told, after, after < 0 ? ['trigger'] : placeOf(GRAPH, told, after), target)
}

const edgesOf = (way: RecordingWay): string => way.hops.map((hops) => hops.map((hop) => `${hop.back ? '<' : ''}${hop.diagram ? `${hop.diagram}:` : ''}${hop.edge}`).join('+')).join(' > ')

function added(click: Click): RecordingWay {
  if (click.do !== 'add') throw new Error(`not an add: ${JSON.stringify(click)}`)
  return click.way
}

/** The steps the engine passes over in a story: by what `checkScenario` says. */
function refusedIn(graph: FactoryGraph, told: Scenario): string[] {
  return checkScenario(graph, told)
    .filter((problem) => problem.code === 'stepCannotHappen' || problem.code === 'stepWithoutConnector')
    .map((problem) => ('scenario' in problem.at ? (problem.at.step ?? '') : ''))
}

/** True when the run has the work travel every hop of the step because of that step. */
function travelled(graph: FactoryGraph, run: FactoryRun, one: ScenarioStep): boolean {
  return one.hops.every((hop) => {
    const ids = new Set([...graph.links.values()].filter((link) => link.edgeId === hop.edge && (link.diagram ?? undefined) === hop.diagram).map((link) => link.id))
    return run.spans.some((span) => span.kind === 'move' && span.step === one.id && ids.has(span.at) && !!span.back === !!hop.back)
  })
}

const AT_AGENT = story(step('s1', { edge: 'e1' }))
const AT_GATE = story(step('s1', { edge: 'e1' }), step('s2', { edge: 'e2' }))
const AT_SHIP = story(step('s1', { edge: 'e1' }), step('s2', { edge: 'e2' }), step('s3', { edge: 'e3' }))

/* ------------------------------------------------------------------------- the rules */

describe('what a click adds', () => {
  it('rule 3: with no start and no step, the first click says where the work starts', () => {
    const blank = scenario()
    expect(clickOn(GRAPH, blank, -1, [], { node: 'trigger' })).toEqual({ do: 'start', at: { node: 'trigger' } })
    expect(clickOn(GRAPH, blank, -1, [], { node: 'agent' })).toEqual({ do: 'start', at: { node: 'agent' } })
    // A connector cannot say where the work starts, and a zone takes no part.
    expect(clickOn(GRAPH, blank, -1, [], { edge: 'e1' })).toEqual({ do: 'say', text: 'Click the shape the work starts at first.' })
    expect(clickOn(GRAPH, blank, -1, [], { node: 'park' })).toEqual({ do: 'say', text: 'Park takes no part in a run, so the work cannot go there.' })
  })

  it('rule 3, then rule 4: once the start is said, the next click is the first step', () => {
    const started = story()
    const click = clickOn(GRAPH, started, -1, ['trigger'], { node: 'agent' })
    expect(edgesOf(added(click))).toBe('e1')
    // The shape the work starts at, clicked again, is a caption about it.
    expect(clickOn(GRAPH, started, -1, ['trigger'], { node: 'trigger' })).toEqual({ do: 'note', at: { node: 'trigger' } })
  })

  it('rule 4: one connector away is one step along it, a hand-off or a call', () => {
    const toGate = added(clickAtEnd(AT_AGENT, { node: 'gate' }))
    expect([edgesOf(toGate), toGate.role, toGate.kind]).toEqual(['e2', 'flow', 'next'])
    const toGateway = added(clickAtEnd(AT_AGENT, { node: 'gateway' }))
    expect([edgesOf(toGateway), toGateway.role]).toEqual(['c1', 'call'])
    // The call the last step made goes on to the model (a nested call).
    const asked = story(...AT_AGENT.steps, step('s2', { edge: 'c1' }))
    const toModel = added(clickAtEnd(asked, { node: 'model' }))
    expect([edgesOf(toModel), toModel.role, toModel.kind]).toEqual(['c2', 'call', 'nested'])
  })

  it('rule 4: against an arrow only when nothing else leads to the shape', () => {
    // From the agent the trigger is reached only against e1.
    const back = added(clickAtEnd(AT_AGENT, { node: 'trigger' }))
    expect([edgesOf(back), back.kind]).toEqual(['<e1', 'back'])
    // From the gate the agent is reached along e4 (on failed): the way against e2 is not asked about.
    const sentBack = added(clickAtEnd(AT_GATE, { node: 'agent' }))
    expect([edgesOf(sentBack), sentBack.on]).toEqual(['e4', 'failed'])
  })

  it('rule 4: a chain of hand-offs that leads to the shape goes before a hand-off taken against its arrow', () => {
    // ticket > coder > pr > ci, and ci sends failed work back to the coder: from the coder, CI is two hand-offs on.
    const doc = factoryDoc(
      [
        { id: 'ticket', role: 'source', by: 'system', makes: 'task', label: 'Ticket' },
        { id: 'coder', by: 'agent', takes: 600, label: 'Coder' },
        { id: 'pr', by: 'system', takes: 0, makes: 'pull-request', label: 'Pull request' },
        { id: 'ci', by: 'code', takes: 60, outcomes: { passed: 0.8, failed: 0.2 }, label: 'CI' },
        { id: 'merge', by: 'system', takes: 5, label: 'Merge' },
      ],
      [
        { id: 't1', from: 'ticket', to: 'coder' },
        { id: 't2', from: 'coder', to: 'pr' },
        { id: 't3', from: 'pr', to: 'ci' },
        { id: 't4', from: 'ci', to: 'coder', on: 'failed' },
        { id: 't5', from: 'ci', to: 'merge', on: 'passed' },
      ],
    )
    const graph = readFactory(doc)
    const atCoder = scenario({ starts: [{ at: { node: 'ticket' }, when: 0 }], steps: [step('s1', { edge: 't1' })] })
    const at = placeOf(graph, atCoder, 0)
    expect(at).toEqual(['coder'])
    // The connector from CI arrives at the coder, so CI is one hop away against its arrow; the chain is what is meant.
    const chain = added(clickOn(graph, atCoder, 0, at, { node: 'ci' }))
    expect([edgesOf(chain), chain.kind, chain.label]).toEqual(['t2 > t3', 'route', 'through Pull request'])
    expect(refusedIn(graph, insertSteps(atCoder, 0, stepsFor(chain)))).toEqual([])
    // Where no chain leads forward, the hop against the arrow is still what a click takes.
    const back = added(clickOn(graph, atCoder, 0, at, { node: 'ticket' }))
    expect([edgesOf(back), back.kind]).toEqual(['<t1', 'back'])
  })

  it('rule 5: several connectors to one shape ask which', () => {
    const click = clickAtEnd(AT_GATE, { node: 'ship' })
    expect(click.do).toBe('ask')
    if (click.do !== 'ask' || click.asking.kind !== 'which') throw new Error('expected "Which way?"')
    expect(click.asking.ways.map(edgesOf)).toEqual(['e3', 'e5'])
    expect(click.asking.ways.map((way) => way.on)).toEqual(['passed', 'changed'])
    expect(questionOf(GRAPH, click.asking)).toBe('Which way?')
  })

  it('rule 6: further away is the shortest chain, one step for each hop', () => {
    // Trigger to gate: through the agent.
    const started = story()
    const chain = added(clickOn(GRAPH, started, -1, ['trigger'], { node: 'gate' }))
    expect([edgesOf(chain), chain.kind, chain.label]).toEqual(['e1 > e2', 'route', 'through Agent'])
    expect(stepsFor(chain).map((one) => one.hops.map((hop) => hop.edge))).toEqual([['e1'], ['e2']])
  })

  it('rule 6: of two chains just as short the one drawn first is taken, and the other is named', () => {
    const click = clickAtEnd(AT_AGENT, { node: 'meet' })
    expect(edgesOf(added(click))).toBe('l1 > l2')
    expect(click.do === 'add' && click.other ? [edgesOf(click.other), click.other.label] : null).toEqual(['r2 > r3', 'through Right'])
  })

  it('rule 6: six hops are added at once, seven are offered', () => {
    expect(CHAIN_AT_ONCE).toBe(6)
    const six = added(clickAtEnd(AT_SHIP, { node: 'f6' }))
    expect(six.hops.length).toBe(6)
    const seven = clickAtEnd(AT_SHIP, { node: 'f7' })
    if (seven.do !== 'ask' || seven.asking.kind !== 'far') throw new Error('expected an offer')
    expect(seven.asking.way.hops.length).toBe(7)
    expect(questionOf(GRAPH, seven.asking)).toBe('Far 7 is 7 steps away, through Far 1, Far 2 and 4 more.')
    expect(setsOutFrom(GRAPH, seven.asking.way)).toEqual({ node: 'ship' })
  })

  it('rule 7: where no connector leads, it offers to draw one', () => {
    const click = clickAtEnd(AT_AGENT, { node: 'island' })
    expect(click).toEqual({ do: 'ask', asking: { kind: 'connect', from: { node: 'agent' }, to: { node: 'island' } } })
    if (click.do === 'ask') expect(questionOf(GRAPH, click.asking)).toBe('No connector leads from Agent to Island.')
    // A relation and "uses" lead nowhere either.
    expect(clickAtEnd(AT_AGENT, { node: 'board' })).toMatchObject({ do: 'ask', asking: { kind: 'connect' } })
    expect(clickAtEnd(AT_AGENT, { node: 'computers' })).toMatchObject({ do: 'ask', asking: { kind: 'connect' } })
  })

  it('rule 8: a connector adds its hop when it starts where the work is', () => {
    expect(edgesOf(added(clickAtEnd(AT_AGENT, { edge: 'e2' })))).toBe('e2')
    expect(edgesOf(added(clickAtEnd(AT_AGENT, { edge: 'c1' })))).toBe('c1')
    expect(clickAtEnd(AT_AGENT, { edge: 'e3' })).toEqual({ do: 'say', text: 'The work is at Agent. This connector starts at Gate.' })
    // One that ends where the work is does not start there.
    expect(clickAtEnd(AT_GATE, { edge: 'e2' })).toEqual({ do: 'say', text: 'The work is at Gate. This connector starts at Agent.' })
    expect(clickAtEnd(AT_AGENT, { edge: 'r1' })).toEqual({ do: 'say', text: 'Nothing travels along this connector: it is a relation.' })
    expect(clickAtEnd(AT_AGENT, { edge: 'u1' })).toEqual({ do: 'say', text: 'Nothing travels along this connector: it says what a shape uses.' })
    expect(clickAtEnd(AT_AGENT, { edge: 'nothing' }).do).toBe('say')
  })

  it('rule 8: a connector out of a source no told work is at sends a second piece of work', () => {
    const second = added(clickAtEnd(AT_AGENT, { edge: 'a1' }))
    expect([edgesOf(second), second.kind]).toEqual(['a1', 'newWork'])
    // The source the story started at is free again once the work has left it.
    const again = added(clickAtEnd(AT_AGENT, { edge: 'e1' }))
    expect([edgesOf(again), again.kind, again.label]).toEqual(['e1', 'newWork', 'Agent, from Trigger'])
    // The shape it leads to, clicked, is not that: the lead has no way to Ship in one step, so it goes by the gate.
    const click = clickAtEnd(AT_AGENT, { node: 'ship' })
    expect(click.do === 'add' ? click.way.kind : click.do).not.toBe('newWork')
  })

  it('rule 9: the shape the work is at is a caption with nothing moving', () => {
    expect(clickAtEnd(AT_AGENT, { node: 'agent' })).toEqual({ do: 'note', at: { node: 'agent' } })
    expect(clickAtEnd(AT_GATE, { node: 'gate' })).toEqual({ do: 'note', at: { node: 'gate' } })
  })

  it('rule 11: inside a shape the hops carry its diagram', () => {
    const atDoor = story(...AT_AGENT.steps, step('s2', { edge: 'd1' }))
    const at = placeOf(GRAPH, atDoor, 1)
    // Into the diagram: the first step is out of the shape the work goes in at.
    const first = added(clickOn(GRAPH, atDoor, 1, at, { node: 'check', diagram: 'in' }))
    expect([edgesOf(first), first.kind, first.to]).toEqual(['in:i1', 'inside', { node: 'check', diagram: 'in' }])
    // Two connectors in: a chain, every hop of it inside.
    const deep = added(clickOn(GRAPH, atDoor, 1, at, { node: 'out', diagram: 'in' }))
    expect(edgesOf(deep)).toBe('in:i1 > in:i2')
    // The work rests at the shape it came in at: a click there, or on the shape whose diagram it is, is a caption.
    expect(at).toEqual(['door/in'])
    expect(clickOn(GRAPH, atDoor, 1, at, { node: 'in', diagram: 'in' })).toEqual({ do: 'note', at: { node: 'in', diagram: 'in' } })
    expect(clickOn(GRAPH, atDoor, 1, at, { node: 'door' })).toEqual({ do: 'note', at: { node: 'door' } })
    // Work still waiting at the door itself comes in at the inner entry: a click there says so.
    expect(clickOn(GRAPH, atDoor, 1, ['door'], { node: 'in', diagram: 'in' })).toEqual({ do: 'say', text: 'The work comes in at In. Click the shape it goes to next.' })
    // From outside, a shape past the door is reached through it.
    expect(edgesOf(added(clickOn(GRAPH, atDoor, 1, at, { node: 'after' })))).toBe('d2')
    // Once inside, the next click outside is a hop out of the shape.
    const inside = story(...atDoor.steps, step('s3', { edge: 'i1', diagram: 'in' }))
    const out = added(clickOn(GRAPH, inside, 2, placeOf(GRAPH, inside, 2), { node: 'after' }))
    expect([edgesOf(out), out.to]).toEqual(['d2', { node: 'after' }])
  })

  it('rule 11: a diagram that is inside two shapes has a copy in each, and a step inside is told in the one the work is in', () => {
    // Through Door (which has the diagram too, and no step inside it) to Twin, then into Twin: the design's walk 1, step 7.
    const atTwin = story(...AT_AGENT.steps, step('s2', { edge: 'd1' }), step('s3', { edge: 'd2' }), step('s4', { edge: 'd3' }))
    const at = placeOf(GRAPH, atTwin, 3)
    expect(at).toEqual(['twin/in'])
    const first = added(clickOn(GRAPH, atTwin, 3, at, { node: 'check', diagram: 'in' }))
    expect([edgesOf(first), first.kind, first.to]).toEqual(['in:i1', 'inside', { node: 'check', diagram: 'in' }])
    // The engine takes it, in Twin's copy of the diagram and not in Door's, and passes over nothing.
    const fresh = stepsFor(first)
    const inside = insertSteps(atTwin, 3, fresh)
    expect(refusedIn(GRAPH, inside)).toEqual([])
    const moves = simulate(GRAPH, inside)
      .spans.filter((span) => span.kind === 'move' && span.step === fresh[0].id)
      .map((span) => span.at)
    expect(moves).toEqual(['twin/i1'])
    // Two connectors in is a chain there too, and the next click outside is a hop out of Twin: nothing leads on, so it offers to draw one.
    expect(edgesOf(added(clickOn(GRAPH, atTwin, 3, at, { node: 'out', diagram: 'in' })))).toBe('in:i1 > in:i2')
    expect(clickOn(GRAPH, inside, 4, placeOf(GRAPH, inside, 4), { node: 'island' })).toEqual({ do: 'ask', asking: { kind: 'connect', from: { node: 'twin' }, to: { node: 'island' } } })
  })

  it('rule 8: where the work is, is said by the shape seen in the diagram that was clicked', () => {
    // The work rests at the way in of the diagram inside Door. On the main diagram that is "at Door".
    const atDoor = story(...AT_AGENT.steps, step('s2', { edge: 'd1' }))
    const at = placeOf(GRAPH, atDoor, 1)
    expect(at).toEqual(['door/in'])
    expect(clickOn(GRAPH, atDoor, 1, at, { edge: 'e3' })).toEqual({ do: 'say', text: 'The work is at Door. This connector starts at Gate.' })
    // In the diagram inside Door it is at the shape it came in at.
    expect(clickOn(GRAPH, atDoor, 1, at, { edge: 'i2', diagram: 'in' })).toEqual({ do: 'say', text: 'The work is at In. This connector starts at Check.' })
  })

  it('rule 11: a click in a diagram the work is not in says where the work is', () => {
    expect(clickAtEnd(AT_GATE, { node: 'check', diagram: 'in' })).toEqual({ do: 'say', text: 'The work is at Gate, which is not in this diagram.' })
  })

  it('rule 12: in the middle of a story a call and a caption go in as they are, a hand-off asks first', () => {
    const at = placeOf(GRAPH, AT_SHIP, 0)
    expect(at).toEqual(['agent'])
    expect(edgesOf(added(clickOn(GRAPH, AT_SHIP, 0, at, { node: 'gateway' })))).toBe('c1')
    expect(clickOn(GRAPH, AT_SHIP, 0, at, { node: 'agent' })).toEqual({ do: 'note', at: { node: 'agent' } })
    const handOff = clickOn(GRAPH, AT_SHIP, 0, at, { node: 'left' })
    if (handOff.do !== 'ask' || handOff.asking.kind !== 'replace') throw new Error('expected "Replace them?"')
    expect([edgesOf(handOff.asking.way), handOff.asking.lost]).toEqual(['l1', 2])
    expect(questionOf(GRAPH, handOff.asking)).toBe('The 2 steps after this one no longer follow. Replace them?')
    expect(questionOf(GRAPH, { ...handOff.asking, lost: 1 })).toBe('The step after this one no longer follows. Replace it?')
    // A chain is a hand-off too, and so is the connector itself.
    expect(clickOn(GRAPH, AT_SHIP, 0, at, { node: 'meet' })).toMatchObject({ do: 'ask', asking: { kind: 'replace', lost: 2 } })
    expect(clickOn(GRAPH, AT_SHIP, 0, at, { edge: 'l1' })).toMatchObject({ do: 'ask', asking: { kind: 'replace', lost: 2 } })
    // Only captions after it: nothing is left behind, so nothing is asked.
    const captioned = story(...AT_AGENT.steps, { id: 'n', hops: [], say: 'A word.' })
    expect(edgesOf(added(clickOn(GRAPH, captioned, 0, placeOf(GRAPH, captioned, 0), { node: 'gate' })))).toBe('e2')
  })

  it('says why a shape that takes no part, or that no work can reach, adds nothing', () => {
    expect(clickAtEnd(AT_AGENT, { node: 'park' })).toEqual({ do: 'say', text: 'Park takes no part in a run, so the work cannot go there.' })
    expect(clickAtEnd(AT_AGENT, { node: 'nobody' }).do).toBe('say')
    // Work that is nowhere has nowhere to go on from.
    expect(clickOn(GRAPH, AT_AGENT, 0, [], { node: 'gate' })).toEqual({
      do: 'say',
      text: 'The work is nowhere at this point of the story, so there is nowhere to go on from.',
    })
  })

  it('where a connector leads but the story cannot take it, it says so and does not offer a second one', () => {
    // A source makes no calls on work that starts at it: the call to Model is there, and is not a way on.
    const graph = readFactory(
      factoryDoc(
        [
          { id: 'source', role: 'source', by: 'system', makes: 'request', label: 'Source' },
          { id: 'model', by: 'system', takes: 6, label: 'Model' },
          { id: 'next', by: 'code', takes: 1, label: 'Next' },
        ],
        [
          { id: 'c', from: 'source', to: 'model', role: 'call', carries: 'model-call' },
          { id: 'f', from: 'source', to: 'next' },
        ],
      ),
    )
    const started = scenario({ starts: [{ at: { node: 'source' }, when: 0 }] })
    expect(clickOn(graph, started, -1, ['source'], { node: 'model' })).toEqual({ do: 'say', text: 'The work cannot go that way from here. Nothing was added.' })
    expect(edgesOf(added(clickOn(graph, started, -1, ['source'], { node: 'next' })))).toBe('f')
  })

  it('never adds a step the engine would pass over', () => {
    // A way made up by hand, along a connector that starts where the work is not.
    const made: RecordingWay = { hops: [[{ edge: 'e3' }]], to: { node: 'ship' }, role: 'flow', on: 'passed', kind: 'next', label: 'Ship' }
    expect(taking(GRAPH, AT_AGENT, 0, made)).toEqual({ do: 'say', text: 'The work cannot go that way from here. Nothing was added.' })
  })
})

/* --------------------------------------------------------------------- the condition */

interface Told {
  doc: ArchDocument
  graph: FactoryGraph
  scenario: Scenario
}

const told = (doc: ArchDocument, steps: readonly ScenarioStep[]): Told => ({ doc, graph: readFactory(doc), scenario: scenario({ steps: [...steps] }) })

/** The engine's two told cases and the story an example ships with, and the small factory above told into its door. */
const STORIES: Record<string, () => Told> = {
  'ticket to pull request (engine case)': () => told(factoryDoc(ticketToPr().shapes, ticketToPr().connectors), toldTicketSteps),
  'a split, a join and an ask (engine case)': () => told(factoryDoc(toldSplit().shapes, toldSplit().connectors), toldSplitSteps),
  'Ticket to merged pull request (the example)': () => {
    const doc = ticketToPullRequest()
    const shipped = scenariosOf(doc).find((one) => one.steps.length > 0) as Scenario
    return { doc, graph: readFactory(doc), scenario: shipped }
  },
  'the small factory, through its door': () => ({
    doc: DOC,
    graph: GRAPH,
    scenario: story(
      step('s1', { edge: 'e1' }),
      step('s2', { edge: 'c1' }),
      step('s3', { edge: 'd1' }),
      step('s4', { edge: 'i1', diagram: 'in' }),
      step('s5', { edge: 'i2', diagram: 'in' }),
      step('s6', { edge: 'd2' }),
    ),
  }),
}

/** Every shape and every connector of a factory, as a click names them. */
function targetsOf(graph: FactoryGraph): Array<NodeRef | EdgeRef> {
  const seen = new Set<string>()
  const out: Array<NodeRef | EdgeRef> = []
  for (const station of graph.stations.values()) {
    const key = `n|${station.diagram ?? ''}|${station.nodeId}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(station.diagram ? { node: station.nodeId, diagram: station.diagram } : { node: station.nodeId })
  }
  for (const link of graph.links.values()) {
    const key = `e|${link.diagram ?? ''}|${link.edgeId}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(link.diagram ? { edge: link.edgeId, diagram: link.diagram } : { edge: link.edgeId })
  }
  return out
}

describe('the condition: what a click adds, the engine takes', () => {
  for (const [name, make] of Object.entries(STORIES)) {
    it(`${name}: at the end of the story so far, on every step`, () => {
      const { graph, scenario: whole } = make()
      let adds = 0
      for (let after = 0; after < whole.steps.length; after++) {
        const sofar = cutAfter(whole, after)
        const at = placeOf(graph, sofar, after)
        for (const target of targetsOf(graph)) {
          const click = clickOn(graph, sofar, after, at, target)
          if (click.do !== 'add') continue
          adds++
          const fresh = stepsFor(click.way)
          const next = insertSteps(sofar, after, fresh)
          const where = `after step ${after + 1}, ${JSON.stringify(target)}`
          expect(refusedIn(graph, next), where).toEqual(refusedIn(graph, sofar))
          const run = simulate(graph, next)
          expect(fresh.every((one) => travelled(graph, run, one)), where).toBe(true)
        }
      }
      expect(adds).toBeGreaterThan(whole.steps.length)
    })

    it(`${name}: in the middle of the story, on every step`, () => {
      const { graph, scenario: whole } = make()
      const before = refusedIn(graph, whole)
      let adds = 0
      let asks = 0
      for (let after = 0; after < whole.steps.length - 1; after++) {
        const at = placeOf(graph, whole, after)
        for (const target of targetsOf(graph)) {
          const click = clickOn(graph, whole, after, at, target)
          const where = `after step ${after + 1}, ${JSON.stringify(target)}`
          if (click.do === 'add') {
            adds++
            // Put in as it is: no step of the story is left behind by it.
            expect(refusedIn(graph, insertSteps(whole, after, stepsFor(click.way))), where).toEqual(before)
          } else if (click.do === 'ask' && click.asking.kind === 'replace') {
            asks++
            // Replaced: the steps after go, and what is added is taken.
            const sofar = cutAfter(whole, after)
            const again = taking(graph, sofar, after, click.asking.way)
            expect(again.do, where).toBe('add')
            expect(refusedIn(graph, insertSteps(sofar, after, stepsFor(click.asking.way))), where).toEqual(refusedIn(graph, sofar))
          }
        }
      }
      expect(adds + asks).toBeGreaterThan(0)
    })
  }
})
