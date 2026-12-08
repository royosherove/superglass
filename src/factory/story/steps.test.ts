import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import { contentOf, subDiagramsOf, trailOf } from '../../model/diagrams'
import { createScenario, outcomeTone, scenariosOf } from '../../model/factory'
import type { ArchDocument, DiagramFrame, EdgeFactory, FactoryRun, ID, LinkRole, NodeFactory, Scenario, ScenarioStep, ShapeKind, StepHop, SubDiagram } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { alarmAtNight } from '../../samples/factory/alarmAtNight'
import { emailsFiltered } from '../../samples/factory/emailsFiltered'
import { lineToFinish } from '../../samples/factory/lineToFinish'
import { reviewBottleneck } from '../../samples/factory/reviewBottleneck'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { aiSoftwareFactory } from '../../samples/softwareFactory'
import { adviseFactory } from '../advice/advice'
import { gapsDoc } from '../advice/testkit'
import { checkScenario, readFactory, readRun, simulate, waysOn } from '../engine'
import type { FactoryGraph, Link, Station, WayOn } from '../engine'
import { doorway, lineWithReviewer, ticketToPr, toldSplit, toldSplitSteps, toldTicketSteps } from '../engine/testcases'
import type { CaseSpec } from '../engine/testcases'
import { factoryDoc, scenario } from '../engine/testkit'
import { describeStep } from './captions'
import { cutAfter, leadCase, pathAsSteps } from './path'
import { insertStep, insertSteps, moveStep, removeSteps, stepAlong, stepFor, stepsFromRun, stepsFromSelection } from './steps'

/**
 * From a path to steps (docs/design/ai-factory-spec.md, 9.6): the path a run took, a way on, and the selection,
 * each as steps a person can edit, with a sentence for a caption. The runs are the engine's, on its fixtures
 * (testcases.ts) and on the examples that ship.
 */

/* --------------------------------------------------------------- what the tests stand on */

const drawn = (spec: CaseSpec): { doc: ArchDocument; graph: FactoryGraph } => {
  const doc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
  return { doc, graph: readFactory(doc) }
}

/** One piece of work from the first entry: what the lead of a scenario that lists nothing is. */
const ONE: Scenario = scenario({ id: 'one', name: 'One piece of work' })

/** The steps of a scenario the engine passes over, or that name no connector work travels. */
function refused(graph: FactoryGraph, story: Scenario): string[] {
  return checkScenario(graph, story)
    .filter((problem) => problem.code === 'stepCannotHappen' || problem.code === 'stepWithoutConnector')
    .map((problem) => problem.say)
}

/** The shapes each piece of the work visited, in order: the work itself first, then its parts. Outside shapes only. */
function visits(graph: FactoryGraph, run: FactoryRun): string[] {
  const reader = readRun(run, graph)
  const { items, spans } = reader.caseOf(leadCase(run))
  return items
    .filter((item) => !item.call)
    .map((item) =>
      spans
        .filter((span) => span.item === item.id && span.kind === 'move' && (graph.links.get(span.at) as Link).diagram === null)
        .map((span) => {
          const link = graph.links.get(span.at) as Link
          return span.back ? link.from : link.to
        })
        .join(' > '),
    )
    .filter((walk) => walk !== '')
}

/** The examples that ship, by the names the tests print. */
const EXAMPLES: Record<string, () => ArchDocument> = {
  'Agent platform 2027': agentPlatform,
  'Ticket to merged pull request': ticketToPullRequest,
  'The review bottleneck': reviewBottleneck,
  'Emails, filtered': emailsFiltered,
  'An alarm at night': alarmAtNight,
  'A line to finish': lineToFinish,
  'AI software factory': aiSoftwareFactory,
}

const edgesOf = (steps: readonly ScenarioStep[]): string[] => steps.map((step) => step.hops.map((hop) => (hop.diagram ? `${hop.diagram}:` : '') + hop.edge).join('+'))

/* ------------------------------------------------------------------------ from a run */

describe('stepsFromRun: the path one piece of work took, as steps', () => {
  const FIXTURES: Record<string, () => CaseSpec> = { 'ticket to pull request': ticketToPr, 'a split, a join and an ask': toldSplit, 'a doorway': doorway }

  it.each(Object.keys(FIXTURES))('%s: the lead\'s path, kept, is a story the engine takes whole, and told again the work goes where it went', (name) => {
    const { doc, graph } = drawn(FIXTURES[name]())
    const run = simulate(graph, ONE, { part: 'lead' })
    const reader = readRun(run, graph)
    const steps = stepsFromRun(doc, graph, run, reader)
    expect(steps.length).toBeGreaterThan(2)
    expect(new Set(steps.map((step) => step.id)).size).toBe(steps.length)
    // Every step has its sentence, and none names a connector of a diagram inside a shape.
    expect(steps.every((step) => step.say.trim().endsWith('.'))).toBe(true)
    expect(steps.every((step) => step.hops.every((hop) => hop.diagram === undefined))).toBe(true)
    const kept: Scenario = { ...ONE, id: 'kept', steps }
    expect(checkScenario(graph, kept)).toEqual([])
    // The work visits the same shapes outside, in the same order.
    const again = simulate(graph, kept, { part: 'lead' })
    expect(visits(graph, again)).toEqual(visits(graph, run))
    // And the story's time and sums are the path's (9.6): a told visit makes every call (T3), and what the story
    // does not tell inside a shape runs by itself (T7).
    expect(again.ended).toBeCloseTo(run.ended, 6)
    expect(again.totals.cost).toBeCloseTo(run.totals.cost, 6)
    expect(again.totals.tokens).toBe(run.totals.tokens)
  })

  it('tells each hand-off, then the first call along each connector the visit makes, a nested call after the call that makes it', () => {
    const { doc, graph } = drawn(ticketToPr())
    const run = simulate(graph, ONE, { part: 'lead' })
    const steps = stepsFromRun(doc, graph, run, readRun(run, graph))
    expect(edgesOf(steps)).toEqual(['e1', 'e2', 'e4', 'e5', 'e6', 'e7', 'e8', 'e9', 'e11', 'e13', 'e15'])
  })

  it('keeps a split as one step and the parts that come together as one', () => {
    const { doc, graph } = drawn(toldSplit())
    const run = simulate(graph, ONE, { part: 'lead' })
    const hops = edgesOf(stepsFromRun(doc, graph, run, readRun(run, graph)))
    expect(hops.slice(0, 3)).toEqual(['a', 'b', 'c1+c2+c3'])
    expect(hops[3].split('+').sort()).toEqual(['d1', 'd2', 'd3'])
  })

  it('stays outside the shapes: on "a doorway" no step names an inner connector, though the work went through both', () => {
    const { doc, graph } = drawn(doorway())
    const run = simulate(graph, ONE, { part: 'lead' })
    const reader = readRun(run, graph)
    expect(run.spans.some((span) => span.kind === 'move' && (graph.links.get(span.at) as Link).diagram !== null)).toBe(true)
    const steps = stepsFromRun(doc, graph, run, reader)
    expect(edgesOf(steps)).toEqual(['d1', 'd2', 'd3'])
    // The walker's way inside is in path.ts, behind its argument.
    expect(edgesOf(pathAsSteps(graph, run, reader, { inside: true })).some((edge) => edge.startsWith('in:'))).toBe(true)
  })

  it('writes the sentences of 9.6 with the names as drawn and the kinds of the record', () => {
    const { doc, graph } = drawn(lineWithReviewer())
    const run = simulate(graph, ONE, { part: 'lead' })
    const steps = stepsFromRun(doc, graph, run, readRun(run, graph))
    expect(edgesOf(steps)).toEqual(['toAgent', 'askModel', 'toReviewer', 'toMerged'])
    expect(steps.map((step) => step.say)).toEqual([
      describeStep(doc, graph, [{ edge: 'toAgent' }], { before: 'task', after: 'task', first: true }),
      describeStep(doc, graph, [{ edge: 'askModel' }], { before: 'model-call', after: 'model-call' }),
      describeStep(doc, graph, [{ edge: 'toReviewer' }], { before: 'task', after: 'pull-request' }),
      describeStep(doc, graph, [{ edge: 'toMerged' }], { before: 'pull-request', after: 'pull-request' }),
    ])
    expect(steps[0].say).toBe('A task comes in at Tickets and goes to Coding agent.')
    expect(steps[2].say).toBe('Coding agent hands it on to Reviewer, as a pull request.')
  })

  it('is the lead\'s path when no piece of work is named, and any other piece of work\'s when one is', () => {
    const { doc, graph } = drawn(ticketToPr())
    const day = simulate(graph, scenario({ load: 'stream', clock: { lasts: 2 * 3600 } }))
    const reader = readRun(day, graph)
    const cases = reader.cases()
    expect(cases.length).toBeGreaterThan(2)
    const lead = cases.find((one) => one.lead)
    expect(lead).toBeDefined()
    const ofLead = stepsFromRun(doc, graph, day, reader)
    expect(edgesOf(ofLead)).toEqual(edgesOf(stepsFromRun(doc, graph, day, reader, lead?.case)))
    expect(ofLead[0].hops).toEqual([{ edge: 'e1' }])
    // Another piece of work: its own hand-offs, in its own order.
    const other = cases.find((one) => !one.lead && one.fate !== 'open')
    expect(other).toBeDefined()
    const ofOther = stepsFromRun(doc, graph, day, reader, other?.case)
    const itsMoves = reader
      .caseOf(other?.case as number)
      .spans.filter((span) => span.kind === 'move' && span.item === reader.caseOf(other?.case as number).items[0].id && !span.back)
      .map((span) => (graph.links.get(span.at) as Link).edgeId)
    expect(edgesOf(ofOther).filter((edge) => itsMoves.includes(edge)).length).toBeGreaterThanOrEqual(new Set(itsMoves).size)
    // A piece of work that is not in the run has no path.
    expect(stepsFromRun(doc, graph, day, reader, 98765)).toEqual([])
  })

  it('says that work comes in only of the first hop out of a source (9.6, the first row): a path that begins at any other shape tells the hop it is', () => {
    const { doc, graph } = drawn(ticketToPr())
    const keep = (story: Scenario): ScenarioStep[] => {
      const run = simulate(graph, story, { part: 'lead' })
      return stepsFromRun(doc, graph, run, readRun(run, graph))
    }
    expect(keep(ONE)[0].say).toBe('A task comes in at ticket and goes to agent.')
    // One piece of work that starts at CI: its first hop is taken on an outcome, and the sentence says which.
    const fromCi = keep(scenario({ id: 'from-ci', starts: [{ at: { node: 'ci' }, when: 0 }] }))
    expect(['e9', 'e10']).toContain(fromCi[0].hops[0].edge)
    expect(fromCi[0].say).toMatch(fromCi[0].hops[0].edge === 'e9' ? /^Passed at ci\. The task goes on to reviewerAgent\.$/ : /^Failed at ci\. The task goes to agent\.$/)
    expect(fromCi.filter((step) => step.say.includes('comes in at'))).toEqual([])
    // One that starts at the agent: the agent works on it, asks what it asks and hands it on. Nothing comes in there.
    const fromAgent = keep(scenario({ id: 'from-agent', starts: [{ at: { node: 'agent' }, when: 0 }] }))
    expect(fromAgent.filter((step) => step.say.includes('comes in at'))).toEqual([])
    expect(fromAgent.map((step) => step.say)).toContain('agent hands it on to pr, as a pull request.')
  })

  it('has nothing to keep of a tour, which sends nothing', () => {
    const { doc, graph } = drawn(ticketToPr())
    const tour = scenario({ steps: [{ id: 'n1', hops: [], say: 'This is the agent.', at: { node: 'agent' } }] })
    const run = simulate(graph, tour, { part: 'lead' })
    expect(stepsFromRun(doc, graph, run, readRun(run, graph))).toEqual([])
  })

  it.each(Object.keys(EXAMPLES))('%s: the lead of its first scenario, kept, has no step that cannot happen and none inside a shape', (name) => {
    const doc = EXAMPLES[name]()
    const graph = readFactory(doc)
    const first = scenariosOf(doc)[0]
    const run = simulate(graph, first, { part: 'lead' })
    const reader = readRun(run, graph)
    const steps = stepsFromRun(doc, graph, run, reader)
    expect(steps.every((step) => step.hops.every((hop) => hop.diagram === undefined)), 'no step inside a shape').toBe(true)
    expect(steps.every((step) => step.say.trim() !== ''), 'every step has its sentence').toBe(true)
    // A tour has no lead, and a factory with nothing to send has no path: nothing to keep.
    if (run.items.length === 0) expect(steps).toEqual([])
    else expect(steps.length).toBeGreaterThan(0)
    const kept: Scenario = { ...first, id: 'kept', load: 'one', starts: first.starts.slice(0, 1), steps }
    expect(refused(graph, kept)).toEqual([])
    // Told again it takes the time and costs the sum of the path (9.6; T3 and T7 of 4.6), also where the path went
    // through shapes with a diagram inside ("AI software factory": 84 hops inside, none of them a step).
    if (run.items.length === 0) return
    const again = simulate(graph, kept, { part: 'lead' })
    expect(again.ended, 'the time').toBeCloseTo(run.ended, 6)
    expect(again.totals.cost, 'the sum').toBeCloseTo(run.totals.cost, 6)
    expect(again.totals.tokens, 'the tokens').toBe(run.totals.tokens)
  })
})

/* --------------------------------------------------------------------- from a way on */

describe('stepFor and stepAlong: the step that takes a way on', () => {
  const { doc, graph } = drawn(ticketToPr())
  const way = (edge: string, kind: WayOn['kind'] = 'next'): WayOn => {
    const link = graph.links.get(edge) as Link
    return { hop: { edge }, to: { node: link.to }, role: link.role, on: link.on, kind, label: link.to }
  }
  const say = (edge: string, kind: WayOn['kind'] = 'next'): string => stepFor(doc, graph, way(edge, kind)).say

  it('is one step along the way\'s hop, with an id of its own and a hop of its own', () => {
    const asked = way('e7')
    const first = stepFor(doc, graph, asked)
    const second = stepFor(doc, graph, asked)
    expect(first.hops).toEqual([{ edge: 'e7' }])
    expect(first.id).toMatch(/^st_/)
    expect(first.id).not.toBe(second.id)
    first.hops[0].edge = 'changed'
    expect(asked.hop.edge).toBe('e7')
    expect(Object.keys(first).sort()).toEqual(['hops', 'id', 'say'])
  })

  it('reads the kinds from the drawing: what the work came as, and what the hop makes of it', () => {
    // The work is what the nearest shape upstream makes; nothing changes on this hop.
    expect(say('e9')).toBe(describeStep(doc, graph, [{ edge: 'e9' }], { before: 'pull-request', after: 'pull-request' }))
    expect(say('e9')).toBe('Passed at ci. The pull request goes on to reviewerAgent.')
    // Work goes straight through the shape that makes a pull request: the hop that brings it there shows it.
    expect(say('e7')).toBe('agent hands it on to pr, as a pull request.')
    expect(say('e8')).toBe('pr hands the pull request to ci.')
    // A bad outcome leads back to a shape the work has been at: hand-offs lead from there to here.
    expect(say('e10')).toBe('Failed at ci. The pull request goes back to agent.')
    expect(say('e13')).toBe('Approved at reviewer. The pull request goes on to merge.')
  })

  it('a call is called by what its connector carries; a way out of a shape the last step called passes the call on', () => {
    expect(say('e4')).toBe(describeStep(doc, graph, [{ edge: 'e4' }], { before: 'model-call', after: 'model-call' }))
    expect(say('e4')).toBe('agent asks a model, through gateway.')
    expect(say('e5', 'nested')).toBe(describeStep(doc, graph, [{ edge: 'e5' }], { before: 'model-call', after: 'model-call', passedOn: true }))
    expect(say('e5', 'nested')).toBe('gateway passes the call on to model.')
    expect(say('e2')).toBe('agent posts to conversation.')
  })

  it('new work from a source comes in; a call that waits is picked up', () => {
    expect(say('e1', 'newWork')).toBe('A task comes in at ticket and goes to agent.')
    const split = drawn(toldSplit())
    const pickUp: WayOn = { hop: { edge: 'h' }, to: { node: 'owner' }, role: 'flow', on: '', kind: 'pickUp', label: 'owner' }
    expect(stepFor(split.doc, split.graph, pickUp).say).toBe('owner picks it up from inbox.')
  })

  it("the lead's own hand-off out of a source is the first hop out of a source (9.6, the first row)", () => {
    // Before the first step the lead stands at its source, which it leaves once: the engine offers that hop as a way of kind `next`.
    const offered = waysOn(graph, ONE, 0).find((one) => one.kind === 'next' && one.role === 'flow') as WayOn
    expect(offered.hop).toEqual({ edge: 'e1' })
    expect(stepFor(doc, graph, offered).say).toBe('A task comes in at ticket and goes to agent.')
    expect(say('e1')).toBe(say('e1', 'newWork'))
    // It is what keeping the lead's path says of the same hop.
    const run = simulate(graph, ONE, { part: 'lead' })
    expect(stepFor(doc, graph, offered).say).toBe(stepsFromRun(doc, graph, run, readRun(run, graph))[0].say)
    // A caller that knows the hop is not the first says so.
    expect(stepAlong(doc, graph, way('e1'), { first: false }).say).toBe('ticket hands the task to agent.')
    // And the first step of a story that starts at a shape that is no source is told as the hop it is.
    expect(stepAlong(doc, graph, way('e9'), { first: true }).say).toBe('Passed at ci. The pull request goes on to reviewerAgent.')
    expect(stepAlong(doc, graph, way('e7'), { first: true }).say).toBe('agent hands it on to pr, as a pull request.')
  })

  it('"goes back to" is read from the way of work that goes well, not from a way back in the drawing (9.6, the fifth row)', () => {
    // The agent gives up and the work goes to the reviewer. The reviewer sends work back to the agent, but work
    // that stands at the agent need not have been at the reviewer: "goes to".
    expect(say('e16')).toBe('Gave up at agent. The task goes to reviewer.')
    expect(stepAlong(doc, graph, way('e16'), { been: true }).say).toBe('Gave up at agent. The task goes back to reviewer.')
    // Work at CI, at the reviewer agent and at the reviewer has come by the agent: the line leads from it to them.
    expect(say('e10')).toBe('Failed at ci. The pull request goes back to agent.')
    expect(say('e12')).toBe('Sent back with changes at reviewerAgent. The pull request goes back to agent.')
    expect(say('e14')).toBe('Sent back with changes at reviewer. The pull request goes back to agent.')
  })

  it('stepAlong takes what the caller knows in place of the guess', () => {
    // The lead is a pull request already (it came back from CI): nothing changes on the way to the pull request.
    expect(stepAlong(doc, graph, way('e7'), { before: 'pull-request' }).say).toBe('agent hands the pull request to pr.')
    // The first step of a story.
    expect(stepAlong(doc, graph, way('e1'), { first: true }).say).toBe('A task comes in at ticket and goes to agent.')
    // The work has not been at the agent in this story.
    expect(stepAlong(doc, graph, way('e10'), { been: false }).say).toBe('Failed at ci. The pull request goes to agent.')
    // What the lead is says nothing of a call, nor of new work from a source.
    expect(stepAlong(doc, graph, way('e4'), { before: 'pull-request' }).say).toBe(stepFor(doc, graph, way('e4')).say)
    expect(stepAlong(doc, graph, way('e1', 'newWork'), { before: 'pull-request' }).say).toBe('A task comes in at ticket and goes to agent.')
    expect(stepAlong(doc, graph, way('e7'), {}).say).toBe(stepFor(doc, graph, way('e7')).say)
  })

  it('a way whose connector is gone is still a step, with no sentence', () => {
    const gone: WayOn = { hop: { edge: 'no-such-connector' }, to: { node: 'agent' }, role: 'flow', on: '', kind: 'next', label: '' }
    expect(stepFor(doc, graph, gone)).toMatchObject({ hops: [{ edge: 'no-such-connector' }], say: '' })
  })

  it('says of the lead\'s own hand-offs what keeping the path says of them', () => {
    const run = simulate(graph, ONE, { part: 'lead' })
    const kept = stepsFromRun(doc, graph, run, readRun(run, graph))
    let compared = 0
    kept.forEach((step, index) => {
      const link = graph.links.get(step.hops[0].edge) as Link
      if (link.role !== 'flow') return
      expect(stepAlong(doc, graph, way(link.id), index === 0 ? { first: true } : {}).say, link.id).toBe(step.say)
      compared++
    })
    expect(compared).toBeGreaterThan(5)
  })

  it.each([
    ['ticket to pull request', ticketToPr, toldTicketSteps],
    ['a split, a join and an ask', toldSplit, toldSplitSteps],
  ] as const)('%s: each way the engine offers after each told step gives a step with that hop and a caption, which the engine takes', (_name, spec, told) => {
    const made = drawn(spec())
    const story = scenario({ steps: [...told] })
    let taken = 0
    for (let k = 0; k <= story.steps.length; k++) {
      const so = cutAfter(story, k - 1)
      for (const offered of waysOn(made.graph, story, k)) {
        const step = stepFor(made.doc, made.graph, offered)
        expect(step.hops).toEqual([offered.hop])
        expect(step.say.trim(), `after ${k} steps: ${offered.kind} ${offered.label}`).not.toBe('')
        expect(refused(made.graph, insertStep(so, k - 1, step)), `after ${k} steps: ${offered.kind} ${offered.label}`).toEqual([])
        taken++
      }
    }
    // The engine's `waysOn` is real (Story's part 1 wrote it): it offers more ways than the story has steps.
    expect(taken).toBeGreaterThan(story.steps.length)
  })
})

/* ---------------------------------------------------------------- the list of steps */

describe('the edits of a list of steps, by the names 9.10 gives them', () => {
  const step = (id: string): ScenarioStep => ({ id, hops: [], say: id })
  const base = scenario({ steps: [step('a'), step('b'), step('c')] })
  const ids = (one: Scenario): string => one.steps.map((s) => s.id).join('')

  it('insertStep puts one step in after a place, before the first, and at the end', () => {
    expect(ids(insertStep(base, 0, step('x')))).toBe('axbc')
    expect(ids(insertStep(base, -1, step('x')))).toBe('xabc')
    expect(ids(insertStep(base, 2, step('x')))).toBe('abcx')
    expect(ids(insertStep(base, 99, step('x')))).toBe('abcx')
    expect(ids(base)).toBe('abc')
  })

  it('removeSteps, moveStep and insertSteps are the ones of path.ts', () => {
    expect(ids(removeSteps(base, ['b']))).toBe('ac')
    expect(ids(moveStep(base, 'a', 1))).toBe('bac')
    expect(ids(insertSteps(base, 0, [step('x'), step('y')]))).toBe('axybc')
  })
})

/* ------------------------------------------------------------------ from the selection */

interface ShapeSpec {
  id: string
  concept?: string
  kind?: ShapeKind
  label?: string
  inside?: ID
  factory?: Partial<NodeFactory>
}
interface ConnectorSpec {
  from: string
  to: string
  role: LinkRole
  factory?: Partial<EdgeFactory>
}
interface DrawingIn {
  shapes: readonly ShapeSpec[]
  connectors?: readonly ConnectorSpec[]
}

function fill(content: Pick<ArchDocument, 'nodes' | 'edges'>, layerId: ID, input: DrawingIn): void {
  input.shapes.forEach((spec, column) => {
    const node = createNode({
      id: spec.id,
      layerId,
      x: column * 240,
      z: 0,
      ...(spec.concept !== undefined ? { concept: spec.concept } : { kind: spec.kind ?? 'box' }),
      ...(spec.label !== undefined ? { label: spec.label } : {}),
    })
    if (spec.factory) node.factory = { ...spec.factory }
    if (spec.inside) node.explodesTo = spec.inside
    content.nodes[node.id] = node
  })
  for (const spec of input.connectors ?? []) {
    const edge = createEdge({ id: `${spec.from}-${spec.to}`, source: spec.from, target: spec.to })
    edge.factory = { role: spec.role, ...spec.factory }
    content.edges[edge.id] = edge
  }
}

/** A document of concept shapes in a row; connector ids are "from-to", and every role is said. */
function drawing(input: DrawingIn, inner: Record<ID, DrawingIn> = {}): ArchDocument {
  const doc = createDocument('A test factory')
  fill(doc, doc.layers[0].id, input)
  const diagrams: Record<ID, SubDiagram> = {}
  for (const [id, content] of Object.entries(inner)) {
    const layer = createLayer('Inside', 0, `${id}-layer`)
    const sub: SubDiagram = { id, name: `Inside ${id}`, layers: [layer], groundLayerId: layer.id, nodes: {}, edges: {}, views: [] }
    fill(sub, layer.id, content)
    diagrams[id] = sub
  }
  if (Object.keys(diagrams).length > 0) doc.diagrams = diagrams
  return doc
}

/** The document with the diagram inside a shape open, as the document store opens it. */
function enter(doc: ArchDocument, nodeId: ID): ArchDocument {
  const target = doc.nodes[nodeId].explodesTo as ID
  const frame: DiagramFrame = { ...contentOf(doc), diagramId: doc.openDiagramId ?? null, viaNodeId: nodeId }
  return { ...doc, ...contentOf(subDiagramsOf(doc)[target]), openDiagramId: target, trail: [...trailOf(doc), frame] }
}

function make(doc: ArchDocument, nodes: ID[], edges: ID[] = []): { scenario: Scenario; cannotHappen: number } {
  const made = stepsFromSelection(doc, readFactory(doc), { nodes, edges })
  if (!made) throw new Error('no scenario was made')
  return made
}
const hops = (scenario: Scenario): string[] => scenario.steps.map((step) => step.hops.map((hop) => hop.edge).join('+'))

describe('a scenario from Chat message and Production on the factory with gaps', () => {
  const doc = gapsDoc()
  const graph = readFactory(doc)
  const made = make(doc, ['chat', 'prod'])

  it('walks the line between them, a step for each hop', () => {
    expect(hops(made.scenario)).toEqual(['chat-coder', 'coder-pr', 'pr-unit', 'unit-evals', 'evals-deploy', 'deploy-prod'])
    expect(made.scenario.steps.every((step) => step.hops.length === 1)).toBe(true)
  })

  it('is named for its two ends, and is one piece of work on a Monday at nine', () => {
    expect(made.scenario).toMatchObject({
      name: 'Chat message to Production',
      about: 'Told along the selected shapes.',
      load: 'one',
      starts: [{ at: { node: 'chat' }, when: 0 }],
      changes: [],
      expects: [],
      clock: { day: 0, hour: 9, lasts: 0, seed: 1 },
    })
    expect(made.scenario.id).toMatch(/^s_/)
  })

  it("writes every step's sentence from the drawing: what keeping the path of its own run says", () => {
    expect(made.scenario.steps.every((step) => step.say.trim().endsWith('.'))).toBe(true)
    expect(made.scenario.steps[0].say).toBe(describeStep(doc, graph, [{ edge: 'chat-coder' }], { before: 'request', after: 'request', first: true }))
    expect(made.scenario.steps[0].say).toContain('comes in at Chat message and goes to Coding agent')
    expect(made.scenario.steps.every((step) => step.title === undefined && step.at === undefined)).toBe(true)
    expect(new Set(made.scenario.steps.map((step) => step.id)).size).toBe(6)
    // Told, the work goes that way; its path kept again has the same hand-offs in the same words. The call the
    // coding agent makes by itself is made though no step of the walk names it (T3, 4.6), so the kept path tells it.
    const run = simulate(graph, made.scenario, { part: 'lead' })
    const kept = stepsFromRun(doc, graph, run, readRun(run, graph))
    const handOffs = kept.filter((step) => graph.links.get(step.hops[0].edge)?.role === 'flow')
    expect(handOffs.map((step) => step.hops)).toEqual(made.scenario.steps.map((step) => step.hops))
    expect(handOffs.map((step) => step.say)).toEqual(made.scenario.steps.map((step) => step.say))
    expect(kept.filter((step) => !handOffs.includes(step)).map((step) => step.hops[0].edge)).toEqual(['coder-rag'])
  })

  it('can happen on the drawing: the check finds nothing', () => {
    expect(checkScenario(graph, made.scenario)).toEqual([])
    expect(made.cannotHappen).toBe(0)
  })

  it('runs: the work goes that way and ends at Production', () => {
    const run = simulate(graph, made.scenario)
    expect(run.stopped).toBe('finished')
    expect(run.totals).toMatchObject({ started: 1, done: 1, failed: 0, dropped: 0, open: 0 })
    const moves = run.spans.filter((span) => span.kind === 'move')
    expect(moves.filter((span) => graph.links.get(span.at)?.role === 'flow').map((span) => span.at)).toEqual(['chat-coder', 'coder-pr', 'pr-unit', 'unit-evals', 'evals-deploy', 'deploy-prod'])
    // The call the coding agent makes by itself goes out and comes back within its visit, named by no step (T3, 4.6).
    expect(moves.filter((span) => graph.links.get(span.at)?.role !== 'flow').map((span) => span.at)).toEqual(['coder-rag', 'coder-rag'])
    const work = run.spans.filter((span) => span.kind === 'work')
    expect(work[work.length - 1].at).toBe('prod')
  })

  it('starts where work starts, whichever was selected first', () => {
    const other = make(doc, ['prod', 'chat'])
    expect(other.scenario.name).toBe('Chat message to Production')
    expect(hops(other.scenario)).toEqual(hops(made.scenario))
  })

  it('does not change the document or the graph', () => {
    const before = JSON.stringify(doc)
    make(doc, ['chat', 'prod'])
    expect(JSON.stringify(doc)).toBe(before)
    expect(doc.factory).toBeUndefined()
  })
})

describe('the name of a scenario from the selection', () => {
  it('gets a number when the name is taken', () => {
    const doc = gapsDoc()
    doc.factory = { scenarios: [createScenario({ name: 'Chat message to Production' })], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
    expect(make(doc, ['chat', 'prod']).scenario.name).toBe('Chat message to Production 2')
    doc.factory.scenarios.push(createScenario({ name: 'Chat message to Production 2' }))
    expect(make(doc, ['chat', 'prod']).scenario.name).toBe('Chat message to Production 3')
  })

  it('does not take the name of a built-in scenario', () => {
    const doc = drawing({ shapes: [{ id: 'a', concept: 'chat-message', label: 'One piece' }, { id: 'b', concept: 'production', label: 'work' }], connectors: [{ from: 'a', to: 'b', role: 'flow' }] })
    expect(make(doc, ['a', 'b']).scenario.name).toBe('One piece to work')
  })

  it('is one line, and short enough for a file', () => {
    const long = 'A very long name '.repeat(20)
    const doc = drawing({
      shapes: [
        { id: 'a', concept: 'chat-message', label: `Start\n${long}` },
        { id: 'b', concept: 'production', label: long },
      ],
      connectors: [{ from: 'a', to: 'b', role: 'flow' }],
    })
    const name = make(doc, ['a', 'b']).scenario.name
    expect(name).not.toContain('\n')
    expect(name.length).toBeLessThanOrEqual(200)
    expect(name.startsWith('Start A very long name')).toBe(true)
  })
})

describe('one shape selected', () => {
  const doc = gapsDoc()

  it('is one piece of work from that shape, with no steps: the work finds its own way', () => {
    const made = make(doc, ['chat'])
    expect(made.scenario).toMatchObject({ name: 'One request from Chat message', load: 'one', starts: [{ at: { node: 'chat' }, when: 0 }], steps: [] })
    expect(made.cannotHappen).toBe(0)
    const run = simulate(readFactory(doc), made.scenario)
    expect(run.totals.started).toBe(1)
  })

  it('names the kind of work that leaves the shape', () => {
    expect(make(doc, ['coder']).scenario.name).toBe('One task from Coding agent')
    expect(make(doc, ['coder']).scenario.starts).toEqual([{ at: { node: 'coder' }, when: 0 }])
    expect(make(doc, ['product']).scenario.name).toBe('One request from Product')
  })

  it('a connector selected alone is a walk along it', () => {
    const made = make(doc, [], ['pr-unit'])
    expect(made.scenario.name).toBe('Pull request to Unit tests')
    expect(hops(made.scenario)).toEqual(['pr-unit'])
    expect(made.scenario.starts).toEqual([{ at: { node: 'pr' }, when: 0 }])
    expect(made.cannotHappen).toBe(0)
  })
})

describe('a selection that cannot be walked', () => {
  const doc = gapsDoc()

  it('two shapes nothing joins: one piece of work from the first, no steps', () => {
    const made = make(doc, ['monitoring', 'flag'])
    expect(made.scenario).toMatchObject({ name: 'One task from Monitoring', steps: [], starts: [{ at: { node: 'monitoring' }, when: 0 }] })
    expect(made.cannotHappen).toBe(0)
  })

  it('walks as far as the drawing goes, and leaves out what no hand-off reaches', () => {
    const made = make(doc, ['chat', 'monitoring', 'pr'])
    expect(made.scenario.name).toBe('Chat message to Pull request')
    expect(hops(made.scenario)).toEqual(['chat-coder', 'coder-pr'])
  })

  it('against the arrows there is no way: the walk starts where nothing selected hands work to', () => {
    const made = make(doc, ['prod', 'unit'])
    expect(made.scenario.name).toBe('Unit tests to Production')
    expect(hops(made.scenario)).toEqual(['unit-evals', 'evals-deploy', 'deploy-prod'])
  })

  it('is null when nothing selected takes part in a run', () => {
    const graph = readFactory(doc)
    expect(stepsFromSelection(doc, graph, { nodes: [], edges: [] })).toBeNull()
    expect(stepsFromSelection(doc, graph, { nodes: ['gone'], edges: ['gone too'] })).toBeNull()
    // A relation carries no work.
    expect(stepsFromSelection(doc, graph, { nodes: [], edges: ['product-chat'] })).toBeNull()
    const scenery = drawing({ shapes: [{ id: 'note', kind: 'note' }, { id: 'zone', concept: 'sandbox' }, { id: 'agent', concept: 'ephemeral-agent' }] })
    expect(stepsFromSelection(scenery, readFactory(scenery), { nodes: ['note', 'zone'], edges: [] })).toBeNull()
  })
})

describe('where the walk starts: a line selected inside a loop (9.6, "From the selection")', () => {
  const idOf = (doc: ArchDocument, label: string): ID => {
    const node = Object.values(doc.nodes).find((one) => one.label === label)
    if (!node) throw new Error(`no shape is called ${label}`)
    return node.id
  }
  /** The scenario told along the shapes of these names, selected in this order: its name and the connectors it walks. */
  const toldAlong = (doc: ArchDocument, labels: string[]): { name: string; walk: string[]; cannotHappen: number } => {
    const graph = readFactory(doc)
    const made = make(doc, labels.map((label) => idOf(doc, label)))
    const walk = made.scenario.steps.map((step) => {
      const link = graph.links.get(step.hops[0].edge) as Link
      return `${graph.stations.get(link.from)?.label} > ${graph.stations.get(link.to)?.label}`
    })
    return { name: made.scenario.name, walk, cannotHappen: made.cannotHappen }
  }
  const orders = <T>([a, b, c]: readonly T[]): T[][] => [
    [a, b, c],
    [a, c, b],
    [b, a, c],
    [b, c, a],
    [c, a, b],
    [c, b, a],
  ]
  const ticket = ticketToPullRequest()

  it('three shapes of a line out of order: the one no selected shape hands off to starts, whichever was selected first', () => {
    // Round the loop every one of them can get work to every other: the failed and the sent-back work goes round.
    for (const order of orders(['Pull request', 'CI pipeline', 'Reviewer agent'])) {
      expect(toldAlong(ticket, order), order.join(', ')).toEqual({ name: 'Pull request to Reviewer agent', walk: ['Pull request > CI pipeline', 'CI pipeline > Reviewer agent'], cannotHappen: 0 })
    }
  })

  it('a marquee lists the shapes in the order they were drawn: Reviewer, Reviewer agent, Main branch', () => {
    expect(toldAlong(ticket, ['Reviewer', 'Reviewer agent', 'Main branch'])).toEqual({ name: 'Reviewer agent to Main branch', walk: ['Reviewer agent > Reviewer', 'Reviewer > Main branch'], cannotHappen: 0 })
  })

  it('a marquee catches connectors by their labels too: the far end of one does not take the start from a selected shape', () => {
    // As the real app selects with a marquee round those three shapes: the two connectors between them, and the
    // way the coding agent gives up by, whose label lies inside the rectangle though the agent is outside it.
    const graph = readFactory(ticket)
    const between = (from: string, to: string, on = ''): ID => {
      const link = [...graph.links.values()].find((one) => one.role === 'flow' && one.from === idOf(ticket, from) && one.to === idOf(ticket, to) && one.on === on)
      if (!link) throw new Error(`no hand-off from ${from} to ${to}`)
      return link.edgeId
    }
    const nodes = ['Reviewer', 'Reviewer agent', 'Main branch'].map((label) => idOf(ticket, label))
    const edges = [between('Reviewer agent', 'Reviewer'), between('Reviewer', 'Main branch', 'approved'), between('Coding agent', 'Reviewer', 'gaveUp')]
    const made = make(ticket, nodes, edges)
    expect(made.scenario.name).toBe('Reviewer agent to Main branch')
    expect(made.scenario.starts).toEqual([{ at: { node: idOf(ticket, 'Reviewer agent') }, when: 0 }])
    expect(made.scenario.steps.map((step) => step.hops[0].edge)).toEqual([between('Reviewer agent', 'Reviewer'), between('Reviewer', 'Main branch', 'approved')])
    expect(made.cannotHappen).toBe(0)
    // A connector selected with a shape downstream of it still starts the walk where the connector starts.
    const upstream = make(ticket, [idOf(ticket, 'CI pipeline')], [between('Coding agent', 'Pull request')])
    expect(upstream.scenario.name).toBe('Coding agent to CI pipeline')
  })

  it('a way back is no hand-off to a shape: CI sends failed work back to the coding agent, and the line still starts there', () => {
    for (const order of orders(['Coding agent', 'Pull request', 'CI pipeline'])) {
      expect(toldAlong(ticket, order), order.join(', ')).toEqual({ name: 'Coding agent to CI pipeline', walk: ['Coding agent > Pull request', 'Pull request > CI pipeline'], cannotHappen: 0 })
    }
  })

  it('two shapes one hand-off apart start at the one that hands off, in both orders', () => {
    const line = { name: 'Reviewer agent to Reviewer', walk: ['Reviewer agent > Reviewer'], cannotHappen: 0 }
    expect(toldAlong(ticket, ['Reviewer agent', 'Reviewer'])).toEqual(line)
    expect(toldAlong(ticket, ['Reviewer', 'Reviewer agent'])).toEqual(line)
  })

  it('two shapes with an unselected one between: the walk goes through it', () => {
    expect(toldAlong(ticket, ['Coding agent', 'CI pipeline'])).toEqual({ name: 'Coding agent to CI pipeline', walk: ['Coding agent > Pull request', 'Pull request > CI pipeline'], cannotHappen: 0 })
  })

  it('a shape that only serves beside the line does not take the start from it', () => {
    // A computer no connector of a run leads to or from, selected first; before, the scenario was one piece of work from it.
    expect(toldAlong(ticket, ['Cloud computers', 'CI pipeline', 'Pull request'])).toEqual({ name: 'Pull request to CI pipeline', walk: ['Pull request > CI pipeline'], cannotHappen: 0 })
    // A gateway that only the coding agent, which is not selected, asks.
    const withGateway = toldAlong(ticket, ['LLM gateway', 'Reviewer agent', 'CI pipeline', 'Pull request'])
    expect(withGateway.walk.slice(0, 2)).toEqual(['Pull request > CI pipeline', 'CI pipeline > Reviewer agent'])
    expect(withGateway.cannotHappen).toBe(0)
  })

  it('a shape and what it asks, the asked one selected first: the walk starts at the shape that asks', () => {
    // On the reference the tool posts to the conversation, which hands the request to the lead agent: each can get work to the other.
    expect(toldAlong(agentPlatform(), ['Post to conversation', 'Lead agent'])).toEqual({ name: 'Lead agent to Post to conversation', walk: ['Lead agent > Post to conversation'], cannotHappen: 0 })
  })

  it.each(Object.keys(EXAMPLES))('%s: every line of three shapes, in each of the six orders, starts at the shape the letter names', (name) => {
    const doc = EXAMPLES[name]()
    const graph = readFactory(doc)
    const main = [...graph.stations.values()].filter((station) => station.parent === null && station.role !== 'none')
    const handOffs = (from: Station): Link[] => from.flows.map((id) => graph.links.get(id) as Link).filter((link) => graph.stations.get(link.to)?.parent === null)
    const well = (link: Link): boolean => outcomeTone(link.on) !== 'bad' && outcomeTone(link.on) !== 'warn'
    let lines = 0
    let named = 0
    for (const a of main) {
      for (const ab of handOffs(a)) {
        const b = graph.stations.get(ab.to) as Station
        if (!well(ab) || b === a) continue
        for (const bc of handOffs(b)) {
          const c = graph.stations.get(bc.to) as Station
          if (!well(bc) || c === a || c === b) continue
          lines++
          for (const order of orders([a, b, c])) {
            // The letter: "the first selected shape that starts work, else the selected shape no selected shape hands
            // off to". Where every one of the three is handed to (by a way back), it names no one shape.
            const sources = order.filter((station) => station.role === 'source')
            const free = order.filter((station) => !order.some((other) => other !== station && handOffs(other).some((link) => link.to === station.id)))
            if (sources.length === 0 && free.length !== 1) continue
            named++
            const made = stepsFromSelection(doc, graph, { nodes: order.map((station) => station.nodeId), edges: [] })
            expect(made?.scenario.starts[0].at.node, `selected ${order.map((station) => station.label).join(', ')}`).toBe((sources[0] ?? free[0]).nodeId)
            expect(made?.cannotHappen).toBe(0)
          }
        }
      }
    }
    expect(lines).toBeGreaterThan(2)
    expect(named).toBeGreaterThan(12)
  })
})

describe('the walk', () => {
  it('makes the calls to selected shapes first, in the order drawn, then hands the work on', () => {
    const doc = gapsDoc()
    const made = make(doc, ['pr', 'rag', 'coder'])
    expect(made.scenario.name).toBe('Coding agent to Pull request')
    expect(hops(made.scenario)).toEqual(['coder-rag', 'coder-pr'])
    expect(made.scenario.starts).toEqual([{ at: { node: 'coder' }, when: 0 }])
    expect(made.cannotHappen).toBe(0)
    // A call that is not selected is not told.
    expect(hops(make(doc, ['coder', 'pr']).scenario)).toEqual(['coder-pr'])
  })

  it('follows the calls a called shape makes straight after', () => {
    const doc = drawing({
      shapes: [
        { id: 'trigger', concept: 'chat-message' },
        { id: 'agent', concept: 'ephemeral-agent', label: 'Coding agent' },
        { id: 'gateway', concept: 'llm-gateway' },
        { id: 'model', concept: 'bedrock' },
        { id: 'tools', concept: 'tool-gateway' },
      ],
      connectors: [
        { from: 'trigger', to: 'agent', role: 'flow' },
        { from: 'agent', to: 'gateway', role: 'call' },
        { from: 'gateway', to: 'model', role: 'call' },
        { from: 'agent', to: 'tools', role: 'call' },
      ],
    })
    const made = make(doc, ['agent', 'gateway', 'model', 'tools'])
    expect(hops(made.scenario)).toEqual(['agent-gateway', 'gateway-model', 'agent-tools'])
    // No hand-off was walked: it is named for the last shape that was asked.
    expect(made.scenario.name).toBe(`Coding agent to ${doc.nodes.tools.label}`)
    expect(made.cannotHappen).toBe(0)
    const all = make(doc, ['trigger', 'agent', 'gateway', 'model'])
    expect(hops(all.scenario)).toEqual(['trigger-agent', 'agent-gateway', 'gateway-model'])
    // Named for the selected shape the walk came to last.
    expect(all.scenario.name).toBe(`${doc.nodes.trigger.label} to ${doc.nodes.model.label}`)
    expect(all.cannotHappen).toBe(0)
  })

  it('reaches a person behind an inbox the way the work does: by the call that asks', () => {
    const doc = drawing({
      shapes: [
        { id: 'trigger', concept: 'chat-message' },
        { id: 'agent', concept: 'ephemeral-agent', label: 'Coding agent' },
        { id: 'inbox', concept: 'inbox' },
        { id: 'approver', concept: 'reviewer', label: 'Approver' },
        { id: 'prod', concept: 'production' },
      ],
      connectors: [
        { from: 'trigger', to: 'agent', role: 'flow' },
        { from: 'agent', to: 'inbox', role: 'call' },
        { from: 'inbox', to: 'approver', role: 'flow' },
        { from: 'agent', to: 'prod', role: 'flow' },
      ],
    })
    const graph = readFactory(doc)
    const made = make(doc, ['trigger', 'approver'])
    expect(made.scenario.name).toBe('Chat message to Approver')
    expect(hops(made.scenario)).toEqual(['trigger-agent', 'agent-inbox', 'inbox-approver'])
    expect(made.cannotHappen).toBe(0)
    expect(checkScenario(graph, made.scenario)).toEqual([])
    // With the end of the line selected as well, the work goes on from the agent once the person has answered.
    const on = make(doc, ['trigger', 'approver', 'prod'])
    expect(hops(on.scenario)).toEqual(['trigger-agent', 'agent-inbox', 'inbox-approver', 'agent-prod'])
    expect(on.scenario.name).toBe('Chat message to Production')
    expect(on.cannotHappen).toBe(0)
    const run = simulate(graph, on.scenario)
    expect(run.totals).toMatchObject({ started: 1, done: 1 })
    // With the inbox selected too, the call into it is the agent's own, and it is told once.
    expect(hops(make(doc, ['trigger', 'inbox', 'approver', 'prod']).scenario)).toEqual(['trigger-agent', 'agent-inbox', 'inbox-approver', 'agent-prod'])
  })

  const fork = (): ArchDocument =>
    drawing({
      shapes: [
        { id: 'trigger', concept: 'chat-message' },
        { id: 'router', concept: 'risk-router' },
        { id: 'merge', concept: 'merge-queue' },
        { id: 'reviewer', concept: 'reviewer' },
        { id: 'prod', concept: 'production' },
      ],
      connectors: [
        { from: 'trigger', to: 'router', role: 'flow' },
        { from: 'router', to: 'merge', role: 'flow', factory: { on: 'routine' } },
        { from: 'router', to: 'reviewer', role: 'flow', factory: { on: 'risky' } },
        { from: 'merge', to: 'prod', role: 'flow' },
        { from: 'reviewer', to: 'merge', role: 'flow' },
      ],
    })

  it('takes the shortest way to the next selected shape', () => {
    const doc = fork()
    const made = make(doc, ['trigger', 'prod'])
    expect(hops(made.scenario)).toEqual(['trigger-router', 'router-merge', 'merge-prod'])
    expect(made.cannotHappen).toBe(0)
  })

  it('takes the selected connector out of a shape when there is one', () => {
    const doc = fork()
    const made = make(doc, ['trigger', 'prod'], ['router-reviewer'])
    expect(hops(made.scenario)).toEqual(['trigger-router', 'router-reviewer', 'reviewer-merge', 'merge-prod'])
    expect(made.scenario.name).toBe('Chat message to Production')
    expect(made.cannotHappen).toBe(0)
    // The story it tells is the risky way: the run goes through the reviewer.
    const run = simulate(readFactory(doc), made.scenario)
    expect(run.spans.filter((span) => span.kind === 'move').map((span) => span.at)).toEqual(['trigger-router', 'router-reviewer', 'reviewer-merge', 'merge-prod'])
  })

  it('goes to a selected shape it has not come to before any other', () => {
    const doc = fork()
    const made = make(doc, ['trigger', 'reviewer', 'prod'])
    expect(hops(made.scenario)).toEqual(['trigger-router', 'router-reviewer', 'reviewer-merge', 'merge-prod'])
  })

  it('ends, also where the drawing goes round', () => {
    const doc = drawing({
      shapes: [
        { id: 'trigger', concept: 'chat-message' },
        { id: 'agent', concept: 'ephemeral-agent' },
        { id: 'ci', concept: 'ci-pipeline' },
      ],
      connectors: [
        { from: 'trigger', to: 'agent', role: 'flow' },
        { from: 'agent', to: 'ci', role: 'flow' },
        { from: 'ci', to: 'agent', role: 'flow', factory: { on: 'failed' } },
      ],
    })
    const made = make(doc, ['trigger', 'agent', 'ci'], ['ci-agent', 'agent-ci'])
    // Each selected connector is walked once: to the check, back as failed, and no further.
    expect(hops(made.scenario)).toEqual(['trigger-agent', 'agent-ci', 'ci-agent'])
    expect(made.cannotHappen).toBe(0)
  })

  it('holds a scenario to the steps a file holds', () => {
    const shapes: ShapeSpec[] = [{ id: 'n0', concept: 'chat-message' }]
    const connectors: ConnectorSpec[] = []
    for (let i = 1; i <= FACTORY_LIMITS.steps + 20; i++) {
      shapes.push({ id: `n${i}`, concept: 'code-step' })
      connectors.push({ from: `n${i - 1}`, to: `n${i}`, role: 'flow' })
    }
    const doc = drawing({ shapes, connectors })
    const made = make(doc, ['n0', `n${FACTORY_LIMITS.steps + 20}`])
    expect(made.scenario.steps).toHaveLength(FACTORY_LIMITS.steps)
    // Cut short of the selected end, it is named for the shape the walk came to last, not for its start twice.
    expect(made.scenario.name).toBe(`Chat message to ${doc.nodes[`n${FACTORY_LIMITS.steps}`].label}`)
  })
})

describe('a selected connector further along the way', () => {
  /** The fork two hand-offs from the start: an agent stands between the trigger and the router. */
  const far = (): ArchDocument =>
    drawing({
      shapes: [
        { id: 'trigger', concept: 'chat-message' },
        { id: 'agent', concept: 'ephemeral-agent' },
        { id: 'router', concept: 'risk-router' },
        { id: 'merge', concept: 'merge-queue' },
        { id: 'reviewer', concept: 'reviewer' },
        { id: 'prod', concept: 'production' },
      ],
      connectors: [
        { from: 'trigger', to: 'agent', role: 'flow' },
        { from: 'agent', to: 'router', role: 'flow' },
        { from: 'router', to: 'merge', role: 'flow', factory: { on: 'routine' } },
        { from: 'router', to: 'reviewer', role: 'flow', factory: { on: 'risky' } },
        { from: 'reviewer', to: 'merge', role: 'flow' },
        { from: 'merge', to: 'prod', role: 'flow' },
      ],
    })
  const risky = ['trigger-agent', 'agent-router', 'router-reviewer', 'reviewer-merge', 'merge-prod']

  it('is travelled where the walk passes the shape it leaves, however far from the start', () => {
    const doc = far()
    const made = make(doc, ['trigger', 'prod'], ['router-reviewer'])
    expect(hops(made.scenario)).toEqual(risky)
    expect(made.scenario.name).toBe('Chat message to Production')
    expect(made.cannotHappen).toBe(0)
    const run = simulate(readFactory(doc), made.scenario)
    expect(run.spans.filter((span) => span.kind === 'move').map((span) => span.at)).toEqual(risky)
    // Whichever shape was selected first.
    expect(hops(make(doc, ['prod', 'trigger'], ['router-reviewer']).scenario)).toEqual(risky)
  })

  it('without it the walk goes the shortest way', () => {
    expect(hops(make(far(), ['trigger', 'prod']).scenario)).toEqual(['trigger-agent', 'agent-router', 'router-merge', 'merge-prod'])
  })

  it('a selected shape beside the way is visited where the way passes the hand-off to it', () => {
    expect(hops(make(far(), ['trigger', 'prod', 'reviewer']).scenario)).toEqual(risky)
  })

  it('the way of failed work is told when its connector is selected, and the work then goes on', () => {
    const doc = drawing({
      shapes: [
        { id: 'ticket', concept: 'new-ticket' },
        { id: 'coder', concept: 'ephemeral-agent' },
        { id: 'ci', concept: 'ci-pipeline' },
        { id: 'fixer', concept: 'ci-fixer-agent' },
        { id: 'reviewer', concept: 'reviewer' },
        { id: 'prod', concept: 'production' },
      ],
      connectors: [
        { from: 'ticket', to: 'coder', role: 'flow' },
        { from: 'coder', to: 'ci', role: 'flow' },
        { from: 'ci', to: 'fixer', role: 'flow', factory: { on: 'failed' } },
        { from: 'fixer', to: 'ci', role: 'flow' },
        { from: 'ci', to: 'reviewer', role: 'flow' },
        { from: 'reviewer', to: 'prod', role: 'flow', factory: { on: 'approved' } },
        { from: 'reviewer', to: 'coder', role: 'flow', factory: { on: 'changed' } },
      ],
    })
    const red = make(doc, ['ticket', 'prod'], ['ci-fixer'])
    const once = ['ticket-coder', 'coder-ci', 'ci-fixer', 'fixer-ci', 'ci-reviewer', 'reviewer-prod']
    expect(hops(red.scenario)).toEqual(once)
    expect(red.cannotHappen).toBe(0)
    expect(simulate(readFactory(doc), red.scenario).spans.filter((span) => span.kind === 'move').map((span) => span.at)).toEqual(once)
    // The reviewer asks for changes once: round by the selected way back, then on to the end.
    const changed = make(doc, ['ticket', 'prod'], ['reviewer-coder'])
    expect(hops(changed.scenario)).toEqual(['ticket-coder', 'coder-ci', 'ci-reviewer', 'reviewer-coder', 'coder-ci', 'ci-reviewer', 'reviewer-prod'])
    expect(changed.cannotHappen).toBe(0)
  })
})

describe('the way of work that goes well', () => {
  /** A line with a short cut for work that gave up: agent to reviewer, past the pull request and the tests. */
  const line = (): ArchDocument =>
    drawing({
      shapes: [
        { id: 'chat', concept: 'chat-message' },
        { id: 'coder', concept: 'ephemeral-agent', factory: { laps: 3 } },
        { id: 'pr', concept: 'pull-request' },
        { id: 'tests', concept: 'unit-tests' },
        { id: 'reviewer', concept: 'reviewer' },
        { id: 'prod', concept: 'production' },
      ],
      connectors: [
        { from: 'chat', to: 'coder', role: 'flow' },
        { from: 'coder', to: 'reviewer', role: 'flow', factory: { on: 'gaveUp' } },
        { from: 'coder', to: 'pr', role: 'flow' },
        { from: 'pr', to: 'tests', role: 'flow' },
        { from: 'tests', to: 'reviewer', role: 'flow' },
        { from: 'reviewer', to: 'prod', role: 'flow', factory: { on: 'approved' } },
        { from: 'reviewer', to: 'coder', role: 'flow', factory: { on: 'changed' } },
      ],
    })
  const well = ['chat-coder', 'coder-pr', 'pr-tests', 'tests-reviewer', 'reviewer-prod']

  it('comes before a shorter way that takes a hand-off for a bad outcome', () => {
    const doc = line()
    const made = make(doc, ['chat', 'prod'])
    expect(hops(made.scenario)).toEqual(well)
    expect(made.cannotHappen).toBe(0)
    const run = simulate(readFactory(doc), made.scenario)
    expect(run.spans.filter((span) => span.kind === 'move').map((span) => span.at)).toEqual(well)
    expect(run.spans.filter((span) => span.kind === 'work').map((span) => span.outcome)).not.toContain('gaveUp')
  })

  it('also when both ends of the bad hand-off are selected', () => {
    expect(hops(make(line(), ['chat', 'coder', 'reviewer', 'prod']).scenario)).toEqual(well)
  })

  it('the bad way is told when its connector is selected', () => {
    expect(hops(make(line(), ['chat', 'prod'], ['coder-reviewer']).scenario)).toEqual(['chat-coder', 'coder-reviewer', 'reviewer-prod'])
  })

  it('and when no other way leads on', () => {
    const doc = drawing({
      shapes: [
        { id: 'chat', concept: 'chat-message' },
        { id: 'tests', concept: 'unit-tests' },
        { id: 'fixer', concept: 'ci-fixer-agent' },
      ],
      connectors: [
        { from: 'chat', to: 'tests', role: 'flow' },
        { from: 'tests', to: 'fixer', role: 'flow', factory: { on: 'failed' } },
      ],
    })
    const made = make(doc, ['chat', 'fixer'])
    expect(hops(made.scenario)).toEqual(['chat-tests', 'tests-fixer'])
    expect(made.cannotHappen).toBe(0)
  })

  it('walk 1, step 12, after the fix of step 4: the scenario is still the delivery line, now through the Reviewer', () => {
    const doc = structuredClone(gapsDoc())
    const before = hops(make(doc, ['chat', 'prod']).scenario)
    const finding = adviseFactory(doc, readFactory(doc)).find((each) => each.code === 'releaseWithoutReview')
    expect(finding).toBeDefined()
    if (!finding) return
    const added = finding.fixes[0].apply(doc)
    const reviewer = added.nodes[0]
    const graph = readFactory(doc)
    const made = stepsFromSelection(doc, graph, { nodes: ['chat', 'prod'], edges: [] })
    expect(made).not.toBeNull()
    if (!made) return
    // Every hop of the line as it was, but for the one the Reviewer now stands in: one step more.
    expect(made.scenario.steps).toHaveLength(before.length + 1)
    expect(made.cannotHappen).toBe(0)
    const taken = made.scenario.steps.map((step) => graph.links.get(step.hops[0].edge))
    expect(taken.map((link) => link?.on).filter((on) => on !== '')).toEqual(['approved'])
    const run = simulate(graph, made.scenario)
    const visited = run.spans.filter((span) => span.kind === 'work').map((span) => span.at)
    for (const id of ['chat', 'coder', 'pr', 'unit', 'evals', reviewer, 'deploy', 'prod']) expect(visited).toContain(id)
    expect(run.spans.filter((span) => span.kind === 'work').map((span) => span.outcome)).not.toContain('gaveUp')
    expect(run.totals.done).toBe(1)
  })
})

describe('with the diagram inside a shape open', () => {
  const doc = drawing(
    {
      shapes: [
        { id: 'trigger', concept: 'chat-message' },
        { id: 'ci', concept: 'ci-pipeline', inside: 'steps' },
      ],
      connectors: [{ from: 'trigger', to: 'ci', role: 'flow' }],
    },
    {
      steps: {
        shapes: [
          { id: 'lint', concept: 'lint' },
          { id: 'build', concept: 'build' },
          { id: 'package', concept: 'package' },
        ],
        connectors: [
          { from: 'lint', to: 'build', role: 'flow' },
          { from: 'build', to: 'package', role: 'flow' },
        ],
      },
    },
  )

  it('walks the diagram on the stage, and says which diagram its shapes and connectors are in', () => {
    const inside = enter(doc, 'ci')
    const graph = readFactory(inside)
    const made = stepsFromSelection(inside, graph, { nodes: ['lint', 'package'], edges: [] })
    expect(made?.scenario.name).toBe('Lint to Package')
    expect(made?.scenario.starts).toEqual([{ at: { node: 'lint', diagram: 'steps' }, when: 0 }])
    expect(made?.scenario.steps.map((step) => step.hops)).toEqual([[{ edge: 'lint-build', diagram: 'steps' }], [{ edge: 'build-package', diagram: 'steps' }]])
    expect(made?.cannotHappen).toBe(0)
  })

  it('does not find the shapes of another diagram', () => {
    const inside = enter(doc, 'ci')
    expect(stepsFromSelection(inside, readFactory(inside), { nodes: ['trigger'], edges: [] })).toBeNull()
    expect(stepsFromSelection(doc, readFactory(doc), { nodes: ['lint'], edges: [] })).toBeNull()
  })
})

/* ------------------------------------------------ the sentences of a walk along the selection */

describe('the words of a scenario from the selection', () => {
  const { doc, graph } = drawn(ticketToPr())
  const from = (nodes: ID[], edges: ID[] = []): Scenario => (stepsFromSelection(doc, graph, { nodes, edges }) as { scenario: Scenario }).scenario

  it('a call, the call a called shape makes straight after, and the hand-off that follows', () => {
    const made = from(['agent', 'gateway', 'model', 'pr'])
    expect(made.steps.map((step) => step.hops[0].edge)).toEqual(['e4', 'e5', 'e7'])
    expect(made.steps.map((step) => step.say)).toEqual(['agent asks a model, through gateway.', 'gateway passes the call on to model.', 'agent hands it on to pr, as a pull request.'])
    expect(made.name).toBe('agent to pr')
  })

  it('the way of failed work, when its connector is selected: it goes back to a shape the walk has been at', () => {
    const made = from(['ticket', 'ci'], ['e10'])
    const hops: StepHop[] = made.steps.map((step) => step.hops[0])
    expect(hops.map((hop) => hop.edge).slice(0, 4)).toEqual(['e1', 'e7', 'e8', 'e10'])
    expect(made.steps[0].say).toBe('A task comes in at ticket and goes to agent.')
    expect(made.steps[3].say).toBe('Failed at ci. The pull request goes back to agent.')
  })

  it('a walk that starts at a shape that is no source tells its first hop as the hop it is (9.6: "the first hop, out of a source")', () => {
    // CI and the agent, in that order: the walk starts at CI and leaves it by the hand-off that asks for "passed".
    const round = from(['ci', 'agent'])
    expect(round.steps.map((step) => step.hops[0].edge)).toEqual(['e9', 'e12'])
    expect(round.steps.map((step) => step.say)).toEqual(['Passed at ci. The pull request goes on to reviewerAgent.', 'Sent back with changes at reviewerAgent. The pull request goes to agent.'])
    // The agent works on the task and hands it on: nothing comes in there.
    expect(from(['agent', 'ci']).steps.map((step) => step.say)).toEqual(['agent hands it on to pr, as a pull request.', 'pr hands the pull request to ci.'])
    // Out of a source the work comes in.
    expect(from(['agent', 'ticket']).steps[0].say).toBe('A task comes in at ticket and goes to agent.')
  })

  it('a call into an inbox, and the person who picks it up', () => {
    const split = drawn(toldSplit())
    const made = (stepsFromSelection(split.doc, split.graph, { nodes: ['release', 'inbox', 'owner'], edges: [] }) as { scenario: Scenario }).scenario
    expect(made.steps.map((step) => step.hops[0].edge)).toEqual(['g', 'h'])
    expect(made.steps.map((step) => step.say)).toEqual(['release asks inbox and waits for an answer.', 'owner picks it up from inbox.'])
  })

  it('is not put in the document, and is null for nothing that takes part', () => {
    const before = JSON.stringify(doc)
    expect(from(['ticket', 'production']).steps.length).toBeGreaterThan(3)
    expect(JSON.stringify(doc)).toBe(before)
    expect(stepsFromSelection(doc, graph, { nodes: [], edges: [] })).toBeNull()
    expect(stepsFromSelection(doc, graph, { nodes: ['nobody'], edges: ['e3'] })).toBeNull()
  })
})
