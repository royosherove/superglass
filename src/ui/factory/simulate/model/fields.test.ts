import { describe, expect, it } from 'vitest'
import { readFactory } from '../../../../factory/engine'
import { DAY, factoryDoc, HOUR } from '../../../../factory/engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../../../../factory/engine/testkit'
import type { FactoryGraph } from '../../../../factory/engine/types'
import { FACTORY_LIMITS } from '../../../../model/validate'
import { loadSample } from '../../../../samples'
import { familyOf, hereFor, isGateway, rateOfEvery, shapeIs } from './fields'
import type { Here } from './fields'
import { nodeRefOf, stationsOf } from './whatIf'

type Shape = ShapeSpec & { concept?: string }

function graphOf(shapes: readonly Shape[], connectors: readonly ConnectorSpec[], inner?: Parameters<typeof factoryDoc>[2]): FactoryGraph {
  const doc = factoryDoc(
    shapes.map(({ concept: _concept, ...rest }) => rest),
    connectors,
    inner,
  )
  for (const shape of shapes) if (shape.concept) doc.nodes[shape.id].concept = shape.concept
  return readFactory(doc)
}

/** One shape of every kind the table of 4.1 has a row for. */
const graph = graphOf(
  [
    { id: 'chat', label: 'Chat message', concept: 'chat-message', role: 'source', every: 1800, varies: 1 },
    { id: 'schedule', label: 'Schedule', concept: 'schedule', role: 'source', every: DAY, z: 200 },
    { id: 'agent', label: 'Coding agent', concept: 'ephemeral-agent', by: 'agent', workers: 1, takes: 600 },
    { id: 'verifier', label: 'Verifier', concept: 'verifier-agent', by: 'agent', workers: 1, takes: 300, outcomes: { passed: 0.85, failed: 0.15 } },
    { id: 'reviewer', label: 'Reviewer', concept: 'reviewer', by: 'person', workers: 2, takes: 1200, hours: 'office', outcomes: { approved: 0.8, changed: 0.2 } },
    { id: 'gate', label: 'Approval gate', concept: 'approval-gate', by: 'person', workers: 1, takes: 600, hours: 'office', outcomes: { approved: 0.9, rejected: 0.1 } },
    { id: 'bedrock', label: 'Bedrock', concept: 'bedrock', by: 'system', workers: 8, takes: 6 },
    { id: 'gateway', label: 'LLM gateway', concept: 'llm-gateway', by: 'system', takes: 0.05 },
    { id: 'plain-model', label: 'Model', concept: 'model', by: 'system', workers: 8, takes: 6 },
    { id: 'tool', label: 'MCP server', concept: 'mcp-server', by: 'system', takes: 2 },
    { id: 'store', label: 'RAG DB', concept: 'rag-db', by: 'system', takes: 0.3 },
    { id: 'ci', label: 'CI pipeline', concept: 'ci-pipeline', by: 'code', workers: 4, takes: 600, outcomes: { passed: 0.8, failed: 0.2 } },
    { id: 'deploy', label: 'Deploy pipeline', concept: 'cd-pipeline', by: 'code', workers: 4, takes: 600 },
    { id: 'unit', label: 'Unit tests', concept: 'unit-tests', by: 'code', workers: 4, takes: 180, outcomes: { passed: 0.92, failed: 0.08 } },
    { id: 'evaluator', label: 'Evaluator', concept: 'evaluator', by: 'code', takes: 20, outcomes: { passed: 0.75, failed: 0.25 } },
    { id: 'filter', label: 'Filter', concept: 'filter', by: 'code', outcomes: { kept: 0.3, dropped: 0.7 } },
    { id: 'router', label: 'Risk router', concept: 'risk-router', by: 'code', outcomes: { routine: 0.6, risky: 0.4 } },
    { id: 'three', label: 'Three ways', concept: 'human-in-the-loop', by: 'code', outcomes: { approved: 0.85, changed: 0.1, rejected: 0.05 } },
    { id: 'inbox', label: 'Inbox', concept: 'inbox', role: 'wait' },
    { id: 'timer', label: 'Wait for upload', concept: 'wait', role: 'wait', takes: DAY, varies: 0.5 },
    { id: 'batch', label: 'Batch', concept: 'batch', role: 'wait', gathers: 20, patience: HOUR },
    { id: 'join', label: 'Join', concept: 'join', role: 'wait', joins: true },
    { id: 'computer', label: 'Cloud computers', concept: 'computer', by: 'system', workers: 10, takes: 10, costPerHour: 0.5 },
    { id: 'licence', label: 'Licence', by: 'system', workers: 3 },
    { id: 'zone', label: 'Sandbox', kind: 'zone', x: 4000, z: 4000 },
    { id: 'step', label: 'Fetch ledgers', concept: 'code-step', by: 'code', takes: 5 },
  ],
  [
    { id: 'e1', from: 'chat', to: 'agent' },
    { id: 'e2', from: 'agent', to: 'ci' },
    { id: 'e3', from: 'ci', to: 'reviewer' },
    { id: 'e4', from: 'schedule', to: 'agent' },
    { id: 'call', from: 'agent', to: 'bedrock', role: 'call', times: 4 },
    { id: 'uses', from: 'agent', to: 'computer', role: 'uses' },
    { id: 'uses2', from: 'agent', to: 'licence', role: 'uses' },
    { id: 'relation', from: 'agent', to: 'store', role: 'link' },
  ],
)

const here = (...nodes: string[]): Here => hereFor(graph, nodes.map((node) => ({ node })))
const labels = (it: Here): string[] => it.fields.map((field) => field.label)
const ids = (it: Here): string[] => it.fields.map((field) => field.id)
const buttons = (it: Here): string[] => it.buttons.map((button) => button.label)

describe('the card’s foot for what is selected (4.1, the table)', () => {
  it('a source: every, as a rate; Twice as often, Stops', () => {
    const it = here('chat')
    expect(it.fields).toEqual([{ id: 'every', label: 'every', kind: 'rate', min: 0, max: 3600, step: 1 }])
    expect(buttons(it)).toEqual(['Twice as often', 'Stops'])
    // A source that sends less than one an hour steps by one a day.
    expect(here('schedule').fields[0].step).toBeCloseTo(1 / 24)
  })

  it('a shape worked by an agent: at once, takes; Skip it', () => {
    const it = here('agent')
    expect(it.fields).toEqual([
      { id: 'workers', label: 'at once', kind: 'count', min: 1, max: FACTORY_LIMITS.workers, step: 1 },
      { id: 'takes', label: 'takes', kind: 'time', min: 0, max: FACTORY_LIMITS.seconds, step: 60 },
    ])
    expect(buttons(it)).toEqual(['Skip it'])
    // An agent whose visits end several ways is still an agent.
    expect(labels(here('verifier'))).toEqual(['at once', 'takes'])
  })

  it('a shape worked by a person: at once, takes, hours; Skip it', () => {
    const it = here('reviewer')
    expect(ids(it)).toEqual(['workers', 'takes', 'hours'])
    expect(labels(it)).toEqual(['at once', 'takes', 'hours'])
    expect(it.fields[2]).toEqual({ id: 'hours', label: 'hours', kind: 'hours', min: 0, max: 1, step: 1 })
    expect(buttons(it)).toEqual(['Skip it'])
    // A gate a person works is a person first, though its family is Decisions.
    expect(ids(here('gate'))).toEqual(['workers', 'takes', 'hours'])
  })

  it('a model, a tool, a store, a gateway: at once, takes; no button in the first version', () => {
    for (const node of ['bedrock', 'gateway', 'plain-model', 'tool', 'store', 'step']) {
      const it = here(node)
      expect(labels(it), node).toEqual(['at once', 'takes'])
      expect(it.buttons, node).toEqual([])
    }
    // No limit as drawn: the field may go back to it. A limit as drawn: an arrow down stops at 1.
    expect(here('gateway').fields[0].min).toBe(0)
    expect(here('bedrock').fields[0].min).toBe(1)
    // An arrow moves a time by one of the unit it is said in.
    expect(here('bedrock').fields[1].step).toBe(1)
    expect(here('gateway').fields[1].step).toBe(0.1)
  })

  it('a pipeline or a test: at once, takes, the share of its first outcome; Skip it', () => {
    for (const node of ['ci', 'unit', 'evaluator']) {
      const it = here(node)
      expect(ids(it), node).toEqual(['workers', 'takes', 'outcome'])
      expect(labels(it), node).toEqual(['at once', 'takes', 'passed'])
      expect(buttons(it), node).toEqual(['Skip it'])
    }
    expect(here('ci').fields[2]).toEqual({ id: 'outcome', label: 'passed', kind: 'share', min: 0, max: 1, step: 0.05 })
    // A pipeline whose visits end one way has no share to show.
    expect(labels(here('deploy'))).toEqual(['at once', 'takes'])
    expect(buttons(here('deploy'))).toEqual(['Skip it'])
  })

  it('a decision, a filter, a router: the share of its first outcome, and no button', () => {
    expect(labels(here('filter'))).toEqual(['kept'])
    expect(labels(here('router'))).toEqual(['routine'])
    expect(labels(here('three'))).toEqual(['approved'])
    expect(here('filter').buttons).toEqual([])
  })

  it('a waiting place: holds at most, waits at most (8.4); a timer leads with how long it holds each', () => {
    expect(labels(here('inbox'))).toEqual(['holds at most', 'waits at most'])
    expect(ids(here('inbox'))).toEqual(['holds', 'patience'])
    expect(labels(here('timer'))).toEqual(['holds each for', 'holds at most', 'waits at most'])
    expect(here('timer').fields[0].step).toBe(DAY)
    expect(here('inbox').buttons).toEqual([])
  })

  it('a batch or a join: passes on in batches of, or after (8.4)', () => {
    for (const node of ['batch', 'join']) {
      expect(ids(here(node)), node).toEqual(['gathers', 'patience'])
      expect(labels(here(node)), node).toEqual(['passes on in batches of', 'or after'])
    }
  })

  it('a batch or a join is one by its concept, whatever it was drawn gathering', () => {
    const loose = graphOf(
      [
        { id: 'src', role: 'source', every: 180 },
        { id: 'batch', label: 'Batch', concept: 'batch', role: 'wait', gathers: 0, patience: 0 },
        { id: 'join', label: 'Join', concept: 'join', role: 'wait', joins: false },
        { id: 'worked', label: 'Batch by code', concept: 'batch', by: 'code', gathers: 0 },
        { id: 'inbox', label: 'Inbox', concept: 'inbox', role: 'wait' },
      ],
      [
        { id: 'e1', from: 'src', to: 'batch' },
        { id: 'e2', from: 'batch', to: 'join' },
        { id: 'e3', from: 'join', to: 'worked' },
        { id: 'e4', from: 'worked', to: 'inbox' },
      ],
    )
    for (const node of ['batch', 'join', 'worked']) {
      expect(shapeIs(loose, stationsOf(loose, { node })[0]), node).toBe('batch')
      expect(labels(hereFor(loose, [{ node }])), node).toEqual(['passes on in batches of', 'or after'])
    }
    expect(shapeIs(loose, stationsOf(loose, { node: 'inbox' })[0])).toBe('wait')
  })

  it('a computer: at once as "machines", takes as "to get one"', () => {
    expect(labels(here('computer'))).toEqual(['machines', 'to get one'])
    expect(ids(here('computer'))).toEqual(['workers', 'takes'])
    expect(here('computer').buttons).toEqual([])
    // Whatever a uses connector ends at is used as a computer is.
    expect(labels(here('licence'))).toEqual(['machines', 'to get one'])
  })

  it('a hand-off: share. A call: times, share, frees its place while it waits', () => {
    expect(hereFor(graph, [{ edge: 'e1' }]).fields).toEqual([{ id: 'share', label: 'share', kind: 'share', min: 0, max: 1, step: 0.05 }])
    const call = hereFor(graph, [{ edge: 'call' }])
    expect(ids(call)).toEqual(['times', 'share', 'parks'])
    expect(labels(call)).toEqual(['times', 'share', 'frees its place while it waits'])
    expect(call.fields[2].kind).toBe('switch')
    expect(call.buttons).toEqual([])
  })

  it('a uses connector, a relation, a shape that takes no part: "Nothing to try here."', () => {
    const nothing = { fields: [], buttons: [], nothing: 'Nothing to try here.' }
    expect(hereFor(graph, [{ edge: 'uses' }])).toEqual(nothing)
    expect(hereFor(graph, [{ edge: 'relation' }])).toEqual(nothing)
    expect(here('zone')).toEqual(nothing)
    expect(here('nobody')).toEqual(nothing)
    expect(hereFor(graph, [])).toEqual(nothing)
  })

  it('several shapes: the numbers they share and the buttons they share', () => {
    const people = here('reviewer', 'agent')
    expect(labels(people)).toEqual(['at once', 'takes'])
    expect(buttons(people)).toEqual(['Skip it'])
    // The limits all of them keep: the agent keeps a limit, so the least is 1; and the smallest step.
    const mixed = here('agent', 'gateway')
    expect(mixed.fields[0].min).toBe(1)
    expect(mixed.fields[1].step).toBe(0.1)
    expect(mixed.buttons).toEqual([])
    // A number they call differently goes by its plain name.
    expect(labels(here('agent', 'computer'))).toEqual(['at once', 'takes'])
    expect(labels(here('ci', 'filter'))).toEqual(['first outcome'])
    expect(labels(here('ci', 'unit'))).toEqual(['at once', 'takes', 'passed'])
    // Nothing in common says so; what is gone is passed over.
    expect(here('chat', 'reviewer')).toEqual({ fields: [], buttons: [], nothing: 'Nothing to try on all of these.' })
    expect(hereFor(graph, [{ node: 'reviewer' }, { edge: 'call' }]).nothing).toBe('Nothing to try on all of these.')
    expect(here('reviewer', 'nobody')).toEqual(here('reviewer'))
  })

  it('a shape that work goes inside: only how many at once counts', () => {
    const nested = graphOf(
      [
        { id: 'src', role: 'source', every: 600 },
        { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 600, inside: 'inner' },
      ],
      [{ id: 'e1', from: 'src', to: 'agent' }],
      { inner: { shapes: [{ id: 'in', role: 'source' }, { id: 'step', takes: 5 }], connectors: [{ id: 'ie', from: 'in', to: 'step' }] } },
    )
    expect(hereFor(nested, [{ node: 'agent' }])).toEqual({ fields: [{ id: 'workers', label: 'at once', kind: 'count', min: 1, max: FACTORY_LIMITS.workers, step: 1 }], buttons: [] })
    // The source inside is where work comes in: it sends none of its own.
    expect(hereFor(nested, [{ node: 'in', diagram: 'inner' }])).toEqual({ fields: [], buttons: [], nothing: 'Nothing to try here.' })
    expect(shapeIs(nested, stationsOf(nested, { node: 'in', diagram: 'inner' })[0])).toBe('doorway')
  })

  it('tells what a shape is from the run, not from its picture', () => {
    const is = (node: string): string => shapeIs(graph, stationsOf(graph, { node })[0])
    expect(['chat', 'agent', 'reviewer', 'bedrock', 'plain-model', 'ci', 'filter', 'inbox', 'batch', 'computer', 'zone', 'tool'].map(is)).toEqual([
      'source', 'agent', 'person', 'model', 'model', 'check', 'decision', 'wait', 'batch', 'computer', 'none', 'works',
    ])
    // A gateway is of the family Models and is not a model: it is the front door to them (7.2, "except gateways").
    expect(familyOf(stationsOf(graph, { node: 'gateway' })[0])).toBe('Models')
    expect(is('gateway')).toBe('works')
    expect(isGateway({ concept: 'llm-gateway' })).toBe(true)
    expect(isGateway({ concept: 'bedrock' })).toBe(false)
    expect(isGateway({})).toBe(false)
    // The concept "model" is listed under Architecture and runs as Models.
    expect(familyOf(stationsOf(graph, { node: 'plain-model' })[0])).toBe('Models')
    expect(familyOf(stationsOf(graph, { node: 'bedrock' })[0])).toBe('Models')
    expect(familyOf({})).toBeUndefined()
  })
})

describe('a gap as a rate', () => {
  it('reads a rate from a gap: by the hour up to an hour between two, by the day beyond', () => {
    expect(rateOfEvery(1800)).toEqual({ count: 2, unit: 'hour' })
    expect(rateOfEvery(3600)).toEqual({ count: 1, unit: 'hour' })
    expect(rateOfEvery(DAY)).toEqual({ count: 1, unit: 'day' })
    expect(rateOfEvery(0)).toBeNull()
  })
})

describe('typing a number is Build’s (8.4, 10.3 the foot)', () => {
  it('has no reader of its own for a typed value any more: the card reads through Build’s fields', async () => {
    const own = await import('./fields')
    expect(Object.keys(own).sort()).toEqual(['familyOf', 'hereFor', 'isGateway', 'rateOfEvery', 'shapeIs'])
  })
})

describe('on the reference and on "Ticket to merged pull request"', () => {
  /** The numbers the card leads with for each kind of shape (the table of 4.1), by the property each one sets. */
  const LEADS: Record<string, string[]> = {
    source: ['every'],
    computer: ['workers', 'takes'],
    batch: ['gathers', 'patience'],
    person: ['workers', 'takes', 'hours'],
    agent: ['workers', 'takes'],
    model: ['workers', 'takes'],
    works: ['workers', 'takes'],
  }

  it.each(['agent-platform-2027', 'ticket-to-pull-request'])('%s: every shape gets the numbers of what it is, however it is called', (id) => {
    const doc = loadSample(id)
    if (!doc) throw new Error(`the sample ${id} is gone`)
    const sample = readFactory(doc)
    const seen = new Set<string>()
    for (const station of sample.stations.values()) {
      const is = shapeIs(sample, station)
      const here = hereFor(sample, [nodeRefOf(station)])
      seen.add(is)
      if (is === 'none' || is === 'doorway') {
        expect(here, station.label).toEqual({ fields: [], buttons: [], nothing: 'Nothing to try here.' })
        continue
      }
      // Work goes inside: how many at once is its own, and a person's hours.
      if (station.inner && is !== 'source') expect(ids(here), station.label).toEqual(is === 'person' ? ['workers', 'hours'] : ['workers'])
      else if (LEADS[is]) expect(ids(here), `${station.label} (${is})`).toEqual(LEADS[is])
      else expect(here.fields.length, `${station.label} (${is})`).toBeGreaterThan(0)
      // A source has its two buttons; "Skip it" is for a shape worked by a person or an agent, a pipeline, a test.
      if (is === 'source') expect(buttons(here), station.label).toEqual(['Twice as often', 'Stops'])
      expect(buttons(here).includes('Skip it'), station.label).toBe(!station.inner && ['person', 'agent', 'check'].includes(is))
    }
    // Each example has a source, a shape worked by an agent and one worked by a person.
    for (const is of ['source', 'agent', 'person']) expect(seen.has(is), is).toBe(true)
  })
})

describe('the table of 4.1, by what a shape is drawn as', () => {
  it('a join drawn as a shape that works is a join: passes on in batches of, or after', () => {
    const joined = graphOf(
      [
        { id: 'src', role: 'source', every: 600 },
        { id: 'join', label: 'Join', concept: 'join', role: 'work', by: 'code', joins: true },
        { id: 'pack', label: 'Pack', role: 'work', by: 'code', gathers: 5, patience: 600, takes: 30 },
        { id: 'review', label: 'Reviews in fives', by: 'person', workers: 1, takes: 600, gathers: 5 },
      ],
      [
        { id: 'e1', from: 'src', to: 'join' },
        { id: 'e2', from: 'join', to: 'pack' },
        { id: 'e3', from: 'pack', to: 'review' },
      ],
    )
    const is = (node: string): string => shapeIs(joined, stationsOf(joined, { node })[0])
    expect(is('join')).toBe('batch')
    expect(is('pack')).toBe('batch')
    expect(hereFor(joined, [{ node: 'join' }]).fields.map((field) => field.label)).toEqual(['passes on in batches of', 'or after'])
    expect(hereFor(joined, [{ node: 'join' }]).buttons).toEqual([])
    expect(hereFor(joined, [{ node: 'pack' }]).fields.map((field) => field.id)).toEqual(['gathers', 'patience'])
    // Whoever works at a shape says more of it than that it gathers: a person stays a person.
    expect(is('review')).toBe('person')
  })

  it('a person that work goes inside keeps the hours: at once, hours', () => {
    const nested = graphOf(
      [
        { id: 'src', role: 'source', every: 600 },
        { id: 'desk', label: 'Help desk', by: 'person', workers: 1, takes: 600, hours: 'office', inside: 'inner' },
        { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 600, inside: 'inner' },
      ],
      [
        { id: 'e1', from: 'src', to: 'desk' },
        { id: 'e2', from: 'desk', to: 'agent' },
      ],
      { inner: { shapes: [{ id: 'in', role: 'source' }, { id: 'step', takes: 5 }], connectors: [{ id: 'ie', from: 'in', to: 'step' }] } },
    )
    const desk = hereFor(nested, [{ node: 'desk' }])
    expect(desk.fields.map((field) => field.id)).toEqual(['workers', 'hours'])
    expect(desk.buttons).toEqual([])
    expect(hereFor(nested, [{ node: 'agent' }]).fields.map((field) => field.id)).toEqual(['workers'])
  })
})
