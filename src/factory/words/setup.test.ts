import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, EdgeFactory, ID, NodeFactory } from '../../model/types'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { readFactory } from '../engine'
import type { FactoryGraph, Link, Station } from '../engine'
import { doorway, ticketToPr } from '../engine/testcases'
import { factory } from '../engine/testkit'
import { doerWords, everyWords, linkTags, meantStartWords, roleSentence, setupLine, standInWords, startsWorkWords } from './index'
import { linkSays } from './setup'

/**
 * The line under a shape and the tags on a connector, line by line of the two tables of Build 3.10
 * (docs/design/ai-factory-build.md), on graphs the engine reads from documents. A shape here is made from its
 * concept with nothing stored on it unless the test says so: the line is then of the usual numbers.
 */

const MIN = 60
const HOUR = 3600
const DAY = 86_400

interface Shape {
  id: ID
  concept?: string
  label?: string
  set?: Partial<NodeFactory>
  inside?: ID
}
interface Connector {
  id: ID
  from: ID
  to: ID
  label?: string
  set?: Partial<EdgeFactory>
}

/**
 * A drawing of these shapes and connectors. A trigger that hands its work to a landing stands first in it: in a
 * drawing where nothing starts work the first shape stands in as the start, and would be said as one.
 */
function drawing(drawn: readonly Shape[], between: readonly Connector[] = [], change?: (doc: ArchDocument) => void): FactoryGraph {
  const doc = createDocument('Set-up')
  const shapes: Shape[] = [{ id: 'trigger', concept: 'chat-message', label: 'Trigger' }, { id: 'landing', label: 'Landing' }, ...drawn]
  const connectors: Connector[] = [{ id: 'lands', from: 'trigger', to: 'landing' }, ...between]
  shapes.forEach((shape, index) => {
    const node = createNode({ layerId: doc.groundLayerId, id: shape.id, x: index * 220, ...(shape.concept ? { concept: shape.concept } : {}), ...(shape.label ? { label: shape.label } : {}) })
    if (shape.set) node.factory = shape.set
    if (shape.inside) node.explodesTo = shape.inside
    doc.nodes[shape.id] = node
  })
  for (const connector of connectors) {
    const edge = createEdge({ id: connector.id, source: connector.from, target: connector.to })
    if (connector.label) edge.label = connector.label
    if (connector.set) edge.factory = connector.set
    doc.edges[connector.id] = edge
  }
  change?.(doc)
  return readFactory(doc)
}

const shape = (graph: FactoryGraph, id: ID): Station => {
  const station = graph.stations.get(id)
  if (!station) throw new Error(`no shape ${id}`)
  return station
}
const connector = (graph: FactoryGraph, id: ID): Link => {
  const link = graph.links.get(id)
  if (!link) throw new Error(`no connector ${id}`)
  return link
}
const line = (graph: FactoryGraph, id: ID): string | null => setupLine(shape(graph, id))?.text ?? null
const tags = (graph: FactoryGraph, id: ID): string[] => linkTags(connector(graph, id), graph).map((tag) => tag.text)

describe('startsWorkWords and everyWords: how often a shape starts work, said in one place', () => {
  it('says what happens and how often: "starts work every 10 min", never the time alone', () => {
    expect(startsWorkWords(10 * MIN)).toBe('starts work every 10 min')
    expect(startsWorkWords(30 * DAY)).toBe('starts work every 30 days')
    expect(startsWorkWords(90)).toBe('starts work every 1.5 min')
  })

  it('says one of a unit as a person does: "every minute", "every hour", "every day"', () => {
    expect([1, MIN, HOUR, DAY].map(everyWords)).toEqual(['every second', 'every minute', 'every hour', 'every day'])
    expect(startsWorkWords(HOUR)).toBe('starts work every hour')
  })

  it('is short under a shape, whose name is the subject: "starts every 10 min", "starts only when asked"', () => {
    expect([startsWorkWords(10 * MIN, true), startsWorkWords(DAY, true), startsWorkWords(0, true)]).toEqual(['starts every 10 min', 'starts every day', 'starts only when asked'])
  })

  it('gives a shape that sends only on request its verb too: "starts work only when asked"', () => {
    expect(startsWorkWords(0)).toBe('starts work only when asked')
    expect(everyWords(0)).toBe('only when asked')
    expect(everyWords(Number.NaN)).toBe('only when asked')
  })

  it('a new AI agent alone in a new drawing stands in as the start, and its line says so in whole words', () => {
    const doc = createDocument('New')
    doc.nodes.agent = createNode({ layerId: doc.groundLayerId, id: 'agent', concept: 'agent', label: 'Agent' })
    const graph = readFactory(doc)
    expect(shape(graph, 'agent')).toMatchObject({ role: 'source', every: 10 * MIN })
    expect(setupLine(shape(graph, 'agent'), graph)).toEqual({ text: 'starts every 10 min', fields: ['every'] })
  })

  it('a line drawn into it makes it work on what arrives: the shape before it starts the work instead', () => {
    const doc = createDocument('New')
    doc.nodes.first = createNode({ layerId: doc.groundLayerId, id: 'first', concept: 'agent', label: 'First' })
    doc.nodes.agent = createNode({ layerId: doc.groundLayerId, id: 'agent', concept: 'agent', label: 'Agent', x: 220 })
    doc.edges.into = createEdge({ id: 'into', source: 'first', target: 'agent' })
    const graph = readFactory(doc)
    expect(line(graph, 'first')).toBe('starts every 10 min')
    expect(shape(graph, 'agent').role).toBe('work')
    expect(line(graph, 'agent')).toBe('1 at once, 10 min')
  })
})

describe('setupLine: the line under a shape (Build 3.10, the first table)', () => {
  it('starts work: "starts every 30 min"; "starts only when asked" when it sends only on request', () => {
    const graph = drawing(
      [
        { id: 'chat', concept: 'chat-message', label: 'Chat message' },
        { id: 'monthEnd', concept: 'schedule', label: 'Month-end', set: { every: 30 * DAY } },
        { id: 'asked', concept: 'chat-message', label: 'On request', set: { every: 0 } },
        { id: 'agent', concept: 'ephemeral-agent' },
      ],
      [
        { id: 'a', from: 'chat', to: 'agent' },
        { id: 'b', from: 'monthEnd', to: 'agent' },
        { id: 'c', from: 'asked', to: 'agent' },
      ],
    )
    expect(shape(graph, 'chat').role).toBe('source')
    expect(setupLine(shape(graph, 'chat'))).toEqual({ text: 'starts every 30 min', fields: ['every'] })
    expect(setupLine(shape(graph, 'monthEnd'))).toEqual({ text: 'starts every 30 days', fields: ['every'] })
    expect(setupLine(shape(graph, 'asked'))).toEqual({ text: 'starts only when asked', fields: ['every'] })
  })

  it('holds work, the first that applies: "in batches of 20"', () => {
    const graph = drawing([{ id: 'batch', concept: 'batch' }])
    expect(shape(graph, 'batch')).toMatchObject({ role: 'wait', gathers: 20 })
    // A batch also has a time it gathers for at most: the batch is said, being the first that applies.
    expect(shape(graph, 'batch').patience).toBe(HOUR)
    expect(setupLine(shape(graph, 'batch'))).toEqual({ text: 'in batches of 20', fields: ['gathers'] })
  })

  it('holds work: "waits for every part"', () => {
    const graph = drawing([{ id: 'join', concept: 'join' }])
    expect(setupLine(shape(graph, 'join'))).toEqual({ text: 'waits for every part', fields: ['joins'] })
  })

  it('holds work: "holds each 1 day"', () => {
    const graph = drawing([{ id: 'wait', concept: 'wait', label: 'Wait for documents' }])
    expect(shape(graph, 'wait')).toMatchObject({ role: 'wait', takes: DAY })
    expect(setupLine(shape(graph, 'wait'))).toEqual({ text: 'holds each 1 day', fields: ['takes'] })
  })

  it('holds work: "up to 20 waiting", then "waits up to 1 day", else nothing', () => {
    const graph = drawing([
      { id: 'full', concept: 'inbox', set: { holds: 20, patience: DAY } },
      { id: 'patient', concept: 'inbox', set: { patience: DAY } },
      { id: 'plain', concept: 'inbox' },
    ])
    expect(shape(graph, 'plain').role).toBe('wait')
    expect(setupLine(shape(graph, 'full'))).toEqual({ text: 'up to 20 waiting', fields: ['holds'] })
    expect(setupLine(shape(graph, 'patient'))).toEqual({ text: 'waits up to 1 day', fields: ['patience'] })
    expect(setupLine(shape(graph, 'plain'))).toBeNull()
  })

  it('worked by a person or an agent: "2 at once, 20 min"; with no limit, "20 min"', () => {
    const graph = drawing([
      { id: 'reviewer', concept: 'reviewer', set: { workers: 2, takes: 20 * MIN } },
      { id: 'usual', concept: 'reviewer' },
      { id: 'agent', concept: 'ephemeral-agent', set: { workers: 0, takes: 20 * MIN } },
      { id: 'idle', concept: 'reviewer', set: { workers: 0, takes: 0 } },
    ])
    expect(shape(graph, 'reviewer').by).toBe('person')
    expect(setupLine(shape(graph, 'reviewer'))).toEqual({ text: '2 at once, 20 min', fields: ['workers', 'takes'] })
    // With nothing stored the line is of the usual numbers: a reviewer reads alone, for twenty minutes.
    expect(line(graph, 'usual')).toBe('1 at once, 20 min')
    expect(shape(graph, 'agent').by).toBe('agent')
    expect(setupLine(shape(graph, 'agent'))).toEqual({ text: '20 min', fields: ['takes'] })
    expect(setupLine(shape(graph, 'idle'))).toBeNull()
  })

  it('a person or an agent with outcomes is still said by how many and how long, never by an outcome', () => {
    const graph = drawing([{ id: 'reviewer', concept: 'reviewer', set: { workers: 2, takes: 20 * MIN, outcomes: { approved: 0.8, changed: 0.2 } } }])
    expect(line(graph, 'reviewer')).toBe('2 at once, 20 min')
  })

  it('worked by code or a system, with outcomes: "10 min, passed 80%"; with no time, "allowed 98%"', () => {
    const graph = drawing([
      { id: 'ci', concept: 'ci-pipeline', set: { takes: 10 * MIN, outcomes: { passed: 0.8, failed: 0.2 } } },
      { id: 'guardrail', concept: 'guardrail' },
      { id: 'weights', concept: 'ci-pipeline', set: { takes: 10 * MIN, outcomes: { passed: 4, failed: 1 } } },
    ])
    expect(['code', 'system']).toContain(shape(graph, 'ci').by)
    expect(setupLine(shape(graph, 'ci'))).toEqual({ text: '10 min, passed 80%', fields: ['takes', 'outcomes'] })
    expect(shape(graph, 'guardrail').takes).toBe(0)
    expect(setupLine(shape(graph, 'guardrail'))).toEqual({ text: 'allowed 98%', fields: ['outcomes'] })
    // Shares that are written as weights are said as what they come to.
    expect(line(graph, 'weights')).toBe('10 min, passed 80%')
  })

  it('worked by code or a system, without outcomes: "8 at once, 6 s" when it has a limit; from 1 s up its time alone; else nothing', () => {
    const graph = drawing([
      { id: 'bedrock', concept: 'bedrock' },
      { id: 'tool', concept: 'bedrock', set: { workers: 0, takes: 2 } },
      { id: 'quick', concept: 'bedrock', set: { workers: 0, takes: 0.3 } },
      { id: 'store', concept: 'long-term-memory' },
    ])
    expect(setupLine(shape(graph, 'bedrock'))).toEqual({ text: '8 at once, 6 s', fields: ['workers', 'takes'] })
    expect(setupLine(shape(graph, 'tool'))).toEqual({ text: '2 s', fields: ['takes'] })
    expect(setupLine(shape(graph, 'quick'))).toBeNull()
    // A store prints nothing.
    expect(shape(graph, 'store').role).not.toBe('none')
    expect(setupLine(shape(graph, 'store'))).toBeNull()
  })

  it('lends its units to others: "10, $0.50 an hour"', () => {
    const graph = drawing(
      [
        { id: 'agent', concept: 'ephemeral-agent' },
        { id: 'computers', concept: 'computer', label: 'Cloud computers' },
        { id: 'laptop', concept: 'local-computer', set: { workers: 1, costPerHour: 0 } },
        { id: 'gpu', label: 'GPU pool', set: { role: 'work', by: 'system', workers: 4, takes: 30, costPerHour: 2.5 } },
      ],
      [{ id: 'use', from: 'agent', to: 'computers' }],
    )
    expect(connector(graph, 'use').role).toBe('uses')
    expect(setupLine(shape(graph, 'computers'))).toEqual({ text: '10, $0.50 an hour', fields: ['workers', 'costPerHour'] })
    // A machine with a price an hour and nothing to decide is one, whatever it was made from; with no price the count is said as a limit.
    expect(setupLine(shape(graph, 'gpu'))).toEqual({ text: '4, $2.50 an hour', fields: ['workers', 'costPerHour'] })
    expect(setupLine(shape(graph, 'laptop'))).toEqual({ text: '1 at once', fields: ['workers'] })
  })

  it('with the graph, a shape lends its units when a use ends at it, whatever it is made from, and only then', () => {
    const shapes: Shape[] = [
      { id: 'agent', concept: 'ephemeral-agent' },
      // People an agent holds one of while it works: no computer, and worked by people.
      { id: 'pool', label: 'Engineers on call', set: { role: 'work', by: 'person', workers: 3, takes: 20 * MIN, costPerHour: 40 } },
      // A machine with a price an hour that the work visits: a step of the line, lent to nobody.
      { id: 'gpu', label: 'GPU step', set: { role: 'work', by: 'system', workers: 4, takes: 30, costPerHour: 2.5 } },
      { id: 'computers', concept: 'computer', label: 'Cloud computers' },
      // A computer nobody holds yet.
      { id: 'spare', concept: 'computer', label: 'Spare computers' },
      // Something lent that has no price, and something lent that has a price and no limit.
      { id: 'desks', label: 'Desks', set: { role: 'work', by: 'system', workers: 6 } },
      { id: 'cloud', label: 'Any cloud', set: { role: 'work', by: 'system', workers: 0, costPerHour: 0.2 } },
    ]
    const connectors: Connector[] = [
      { id: 'in', from: 'landing', to: 'agent' },
      { id: 'holds', from: 'agent', to: 'pool', set: { role: 'uses' } },
      { id: 'on', from: 'agent', to: 'gpu', set: { role: 'flow' } },
      { id: 'use', from: 'agent', to: 'computers' },
      { id: 'sits', from: 'agent', to: 'desks', set: { role: 'uses' } },
      { id: 'rents', from: 'agent', to: 'cloud', set: { role: 'uses' } },
    ]
    const graph = drawing(shapes, connectors)
    expect(['holds', 'use', 'sits', 'rents'].map((id) => connector(graph, id).role)).toEqual(['uses', 'uses', 'uses', 'uses'])
    expect(connector(graph, 'on').role).toBe('flow')
    const withGraph = (id: ID): ReturnType<typeof setupLine> => setupLine(shape(graph, id), graph)

    // A use ends at it: its count and its price an hour, though people work there and it has a time.
    expect(withGraph('pool')).toEqual({ text: '3, $40 an hour', fields: ['workers', 'costPerHour'] })
    expect(line(graph, 'pool')).toBe('3 at once, 20 min')
    // No use ends at it: it is said as the step it is, though it has a price an hour and nothing to decide.
    expect(withGraph('gpu')).toEqual({ text: '4 at once, 30 s', fields: ['workers', 'takes'] })
    expect(line(graph, 'gpu')).toBe('4, $2.50 an hour')
    // A computer that is held says the same with the graph and without. One that nobody holds lends nothing yet:
    // it is said as any system with a limit is, by how many at once and its usual time.
    expect(withGraph('computers')).toEqual({ text: '10, $0.50 an hour', fields: ['workers', 'costPerHour'] })
    expect(line(graph, 'computers')).toBe('10, $0.50 an hour')
    expect(shape(graph, 'spare').takes).toBe(10)
    expect(withGraph('spare')).toEqual({ text: '10 at once, 10 s', fields: ['workers', 'takes'] })
    expect(line(graph, 'spare')).toBe('10, $0.50 an hour')
    // With no price the count is said as a limit; with no limit the price stands alone.
    expect(withGraph('desks')).toEqual({ text: '6 at once', fields: ['workers'] })
    expect(withGraph('cloud')).toEqual({ text: '$0.20 an hour', fields: ['costPerHour'] })
    // The shape that holds them is said as before.
    expect(withGraph('agent')).toEqual(setupLine(shape(graph, 'agent')))

    // The connectors are read from the graph that is given: the same drawing once the use is drawn to the spare ones.
    const later = drawing(shapes, [...connectors, { id: 'more', from: 'agent', to: 'spare' }])
    expect(setupLine(shape(later, 'spare'), later)?.text).toBe('10, $0.50 an hour')
    expect(setupLine(shape(graph, 'spare'), graph)?.text).toBe('10 at once, 10 s')
  })

  it('with the graph, every shape of the fixture and of the reference says what it says without it', () => {
    const spec = ticketToPr()
    const fixture = factory(spec.shapes, spec.connectors)
    const reference = readFactory(agentPlatform())
    for (const graph of [fixture, reference]) {
      let lent = 0
      for (const station of graph.stations.values()) {
        expect(setupLine(station, graph), station.label).toEqual(setupLine(station))
        if ([...graph.links.values()].some((link) => link.role === 'uses' && link.to === station.id)) lent++
      }
      // Each has computers that agents hold: the two ways of telling agree on what ships.
      expect(lent).toBeGreaterThan(0)
    }
    expect(setupLine(shape(reference, 'n_computers'), reference)).toEqual({ text: '10, $0.50 an hour', fields: ['workers', 'costPerHour'] })
  })

  it('has a diagram inside that work travels: "work goes inside"', () => {
    const spec = doorway()
    const graph = factory(spec.shapes, spec.connectors, spec.inner)
    expect(shape(graph, 'first').inner).toBeDefined()
    expect(setupLine(shape(graph, 'first'))).toEqual({ text: 'work goes inside', fields: [] })
    // The shapes inside are said as any other.
    expect(line(graph, 'first/test')).toBe('20 s, passed 85%')
  })

  it('takes no part: nothing', () => {
    const graph = drawing([
      { id: 'zone', concept: 'ephemeral-agent', set: { role: 'none' } },
      { id: 'note', label: 'A note', set: { role: 'none', workers: 3, takes: 60, outcomes: { passed: 1 } } },
    ])
    expect(setupLine(shape(graph, 'zone'))).toBeNull()
    expect(setupLine(shape(graph, 'note'))).toBeNull()
  })

  it('never says more than two facts, and names the property of each number it printed', () => {
    const spec = ticketToPr()
    const graph = factory(spec.shapes, spec.connectors)
    const said = [...graph.stations.keys()].map((id) => [id, line(graph, id)])
    expect(Object.fromEntries(said)).toEqual({
      ticket: 'starts every 10 min',
      agent: '1 at once, 10 min',
      computers: '10, $0.50 an hour',
      gateway: null,
      model: '8 at once, 6 s',
      tools: '2 s',
      conversation: '1 s',
      pr: null,
      ci: '10 min, passed 80%',
      reviewerAgent: '1 at once, 2 min',
      reviewer: '1 at once, 20 min',
      merge: '5 s',
      production: null,
    })
    for (const station of graph.stations.values()) {
      const words = setupLine(station)
      if (!words) continue
      expect(words.fields.length).toBeLessThanOrEqual(2)
      expect(words.text.split(', ').length).toBeLessThanOrEqual(2)
    }
  })
})

describe('linkTags: the tags on a connector (Build 3.10, the second table)', () => {
  /** A reviewer with three ways on and a coding agent that calls a model, a store and an inbox. */
  const line2 = (edges: readonly Connector[], change?: (doc: ArchDocument) => void): FactoryGraph =>
    drawing(
      [
        { id: 'ticket', concept: 'chat-message' },
        { id: 'agent', concept: 'ephemeral-agent' },
        { id: 'ci', concept: 'ci-pipeline', set: { outcomes: { passed: 0.8, failed: 0.2 } } },
        { id: 'reviewer', concept: 'reviewer', set: { outcomes: { approved: 0.8, changed: 0.2 } } },
        { id: 'second', concept: 'reviewer', label: 'Second reviewer' },
        { id: 'main', label: 'Main branch' },
        { id: 'model', concept: 'bedrock' },
        { id: 'memory', concept: 'long-term-memory' },
        { id: 'traces', concept: 'traces' },
        { id: 'inbox', concept: 'inbox' },
        { id: 'computers', concept: 'computer' },
      ],
      [{ id: 'start', from: 'ticket', to: 'agent' }, ...edges],
      change,
    )

  it('a hand-off that asks for an outcome: the outcome in words, in its tone: "failed", "approved", "gave up"', () => {
    const graph = line2([
      { id: 'toCi', from: 'agent', to: 'ci' },
      { id: 'red', from: 'ci', to: 'agent', set: { on: 'failed' } },
      { id: 'green', from: 'ci', to: 'reviewer', set: { on: 'passed' } },
      { id: 'ok', from: 'reviewer', to: 'main', set: { on: 'approved' } },
      { id: 'gaveUp', from: 'agent', to: 'reviewer', set: { on: 'gaveUp' } },
      { id: 'back', from: 'reviewer', to: 'agent', set: { on: 'changed' } },
    ])
    expect(linkTags(connector(graph, 'red'), graph)).toEqual([{ text: 'failed', tone: 'bad' }])
    expect(linkTags(connector(graph, 'ok'), graph)).toEqual([{ text: 'approved', tone: 'good' }])
    expect(linkTags(connector(graph, 'gaveUp'), graph)).toEqual([{ text: 'gave up', tone: 'bad' }])
    expect(linkTags(connector(graph, 'green'), graph)).toEqual([{ text: 'passed', tone: 'good' }])
    expect(linkTags(connector(graph, 'back'), graph)).toEqual([{ text: 'sent back with changes', tone: 'warn' }])
    // A hand-off that asks for nothing says nothing.
    expect(linkTags(connector(graph, 'toCi'), graph)).toEqual([])
    expect(linkTags(connector(graph, 'start'), graph)).toEqual([])
  })

  it('says no outcome the connector’s own label already says', () => {
    const graph = line2([
      { id: 'toCi', from: 'agent', to: 'ci' },
      { id: 'red', from: 'ci', to: 'agent', label: 'failed', set: { on: 'failed' } },
      { id: 'loud', from: 'ci', to: 'reviewer', label: 'On Passed', set: { on: 'passed' } },
      { id: 'gaveUp', from: 'agent', to: 'reviewer', label: 'Gave up', set: { on: 'gaveUp' } },
      { id: 'other', from: 'reviewer', to: 'main', label: 'ship it', set: { on: 'approved' } },
      { id: 'back', from: 'reviewer', to: 'agent', label: 'changed', set: { on: 'changed' } },
    ])
    expect(tags(graph, 'red')).toEqual([])
    expect(tags(graph, 'loud')).toEqual([])
    expect(tags(graph, 'gaveUp')).toEqual([])
    expect(tags(graph, 'back')).toEqual([])
    expect(tags(graph, 'other')).toEqual(['approved'])
  })

  /** The tags of a hand-off that asks for an outcome and carries this label. */
  const tagsBeside = (label: string, on: string, outcomes: Record<string, number> = { passed: 0.8, failed: 0.2 }): string[] => {
    const graph = line2([{ id: 'toCi', from: 'agent', to: 'ci' }, { id: 'way', from: 'ci', to: 'agent', set: { on } }], (doc) => {
      doc.nodes.ci.factory = { outcomes }
      doc.edges.way.label = label
    })
    return tags(graph, 'way')
  }

  it('a label says the word whatever stands beside it: a full stop, brackets, a question mark, a comma, quotes', () => {
    // The checker's eight: the first four said the word already, the last four repeated it as a tag.
    for (const label of ['failed', 'On failed', 'if failed', 'FAILED', 'failed.', '(failed)', 'failed?', 'failed, try again']) expect(tagsBeside(label, 'failed'), label).toEqual([])
    for (const label of ['Failed!', '"failed"', '“failed”', 'failed: back to the agent', 'failed/fix', 'failed → fix', '[ failed ]', 'failed…']) expect(tagsBeside(label, 'failed'), label).toEqual([])
    // What an outcome is called by itself, and a name of several words, however they are joined.
    const review = { approved: 0.8, changed: 0.2 }
    for (const label of ['changed', 'On changed', 'changed?', 'sent back with changes', 'Sent back with changes.', '(sent back with changes)', 'Sent back with changes, again']) expect(tagsBeside(label, 'changed', review), label).toEqual([])
    for (const label of ['gave up', 'Gave up.', 'gaveUp', '(gaveUp)', 'gave-up!', 'gave_up?']) expect(tagsBeside(label, 'gaveUp'), label).toEqual([])
    // A name in another alphabet, with an accent or with a digit is a word like any other.
    expect(tagsBeside('(échoué)', 'échoué', { passed: 0.8, échoué: 0.2 })).toEqual([])
    expect(tagsBeside('Échoué.', 'échoué', { passed: 0.8, échoué: 0.2 })).toEqual([])
    expect(tagsBeside('Tier 2?', 'tier2', { passed: 0.8, tier2: 0.2 })).toEqual(['tier2'])
    expect(tagsBeside('(tier2)', 'tier2', { passed: 0.8, tier2: 0.2 })).toEqual([])
    // A name with a stroke in it is said by a label that writes it, with or without something beside it.
    expect(tagsBeside('n/a', 'n/a', { passed: 0.8, 'n/a': 0.2 })).toEqual([])
    expect(tagsBeside('On n/a.', 'n/a', { passed: 0.8, 'n/a': 0.2 })).toEqual([])
    // A name of no letter and no digit is said only by a label that writes just that.
    expect(tagsBeside('?', '?', { passed: 0.8, '?': 0.2 })).toEqual([])
    expect(tagsBeside('really?', '?', { passed: 0.8, '?': 0.2 })).toEqual(['?'])
  })

  it('a label that does not say the word leaves the tag: another word, a part of a longer word, no label', () => {
    for (const label of ['fails', 'red build', 'unfailed', 'failedover', 'fail.', '(fixed)', '?', '...']) expect(tagsBeside(label, 'failed'), label).toEqual(['failed'])
    expect(tagsBeside('Changes requested', 'changed', { approved: 0.8, changed: 0.2 })).toEqual(['sent back with changes'])
    expect(tagsBeside('sent back', 'changed', { approved: 0.8, changed: 0.2 })).toEqual(['sent back with changes'])
    expect(tagsBeside('gave', 'gaveUp')).toEqual(['gave up'])
    // No label says nothing, also of "done", which no name at all is read as elsewhere.
    for (const on of ['failed', 'passed', 'gaveUp']) expect(tagsBeside('', on), on).toHaveLength(1)
    expect(tagsBeside('', 'done', { done: 0.8, failed: 0.2 })).toEqual(['done'])
    expect(tagsBeside('   ', 'done', { done: 0.8, failed: 0.2 })).toEqual(['done'])
    expect(tagsBeside('Done.', 'done', { done: 0.8, failed: 0.2 })).toEqual([])
  })

  it('a hand-off or a call whose kind was set: the kind’s name: "tax form"', () => {
    const graph = line2(
      [
        { id: 'toCi', from: 'agent', to: 'ci', set: { carries: 'tax' } },
        { id: 'ask', from: 'agent', to: 'model', set: { role: 'call', carries: 'tax' } },
        { id: 'usual', from: 'agent', to: 'inbox', set: { role: 'call' } },
        { id: 'same', from: 'ci', to: 'model', set: { role: 'call', carries: 'model-call' } },
      ],
      (doc) => {
        doc.factory = { scenarios: [], kinds: [{ id: 'tax', name: 'tax form', color: '#ffffff', glyph: 'file' }], office: { from: 9, to: 17, weekends: false }, kept: [] }
      },
    )
    expect(linkTags(connector(graph, 'toCi'), graph)).toEqual([{ text: 'tax form', tone: 'plain' }])
    expect(tags(graph, 'ask')).toEqual(['tax form'])
    // A call that carries what a call into that shape carries when nobody said was not set: no tag.
    expect(connector(graph, 'usual').carries).toBe('approval')
    expect(tags(graph, 'usual')).toEqual([])
    expect(tags(graph, 'same')).toEqual([])
  })

  it('a hand-off that takes one kind only: "only pull requests"', () => {
    const graph = line2([
      { id: 'toCi', from: 'agent', to: 'ci', set: { only: 'pull-request' } },
      { id: 'both', from: 'ci', to: 'reviewer', set: { on: 'passed', only: 'pull-request' } },
    ])
    expect(tags(graph, 'toCi')).toEqual(['only pull requests'])
    expect(tags(graph, 'both')).toEqual(['passed', 'only pull requests'])
  })

  it('a hand-off with a share of its own: "30%"', () => {
    const graph = line2([
      { id: 'first', from: 'reviewer', to: 'main', set: { on: 'approved', share: 30 } },
      { id: 'other', from: 'reviewer', to: 'second', set: { on: 'approved', share: 70 } },
      { id: 'even', from: 'ci', to: 'reviewer', set: { on: 'passed', share: 1 } },
      { id: 'even2', from: 'ci', to: 'second', set: { on: 'passed', share: 1 } },
      { id: 'alone', from: 'second', to: 'main', set: { share: 30 } },
    ])
    expect(tags(graph, 'first')).toEqual(['approved', '30%'])
    expect(tags(graph, 'other')).toEqual(['approved', '70%'])
    // Ways that share the work evenly, and a way that is the only one, have no share of their own.
    expect(tags(graph, 'even')).toEqual(['passed'])
    expect(tags(graph, 'even2')).toEqual(['passed'])
    expect(tags(graph, 'alone')).toEqual([])
  })

  it('a call made more than once: "×8"', () => {
    const graph = line2([
      { id: 'ask', from: 'agent', to: 'model', set: { role: 'call', times: 8 } },
      { id: 'once', from: 'ci', to: 'model', set: { role: 'call', times: 1 } },
    ])
    expect(linkTags(connector(graph, 'ask'), graph)).toEqual([{ text: '×8', tone: 'plain' }])
    expect(tags(graph, 'once')).toEqual([])
  })

  it('a call that lets go: "parks"', () => {
    const graph = line2([{ id: 'ask', from: 'agent', to: 'inbox', set: { role: 'call', parks: true } }])
    expect(tags(graph, 'ask')).toEqual(['parks'])
  })

  it('a call that writes: "writes"', () => {
    const graph = line2([
      { id: 'write', from: 'agent', to: 'memory', set: { role: 'call', carries: 'memory' } },
      { id: 'read', from: 'ci', to: 'memory', set: { role: 'call' } },
      { id: 'trace', from: 'agent', to: 'traces', set: { role: 'call' } },
    ])
    expect(tags(graph, 'write')).toEqual(['writes'])
    // A read is what a call into a store is when nobody said; so is a trace into the traces.
    expect(connector(graph, 'read').carries).toBe('context')
    expect(tags(graph, 'read')).toEqual([])
    expect(connector(graph, 'trace').carries).toBe('trace')
    expect(tags(graph, 'trace')).toEqual([])
  })

  it('a use, a relation: nothing, the look says it', () => {
    const graph = line2([
      { id: 'use', from: 'agent', to: 'computers', set: { role: 'uses', carries: 'task', on: 'failed', times: 8, parks: true } },
      { id: 'relation', from: 'reviewer', to: 'traces', set: { role: 'link', carries: 'memory', on: 'failed', times: 8, parks: true } },
    ])
    expect(connector(graph, 'use').role).toBe('uses')
    expect(connector(graph, 'relation').role).toBe('link')
    expect(linkTags(connector(graph, 'use'), graph)).toEqual([])
    expect(linkTags(connector(graph, 'relation'), graph)).toEqual([])
  })

  it('at most two, in the order of the table', () => {
    const graph = line2(
      [
        { id: 'hand', from: 'reviewer', to: 'main', set: { on: 'approved', carries: 'tax', only: 'pull-request', share: 30 } },
        { id: 'beside', from: 'reviewer', to: 'second', set: { on: 'approved', share: 70 } },
        { id: 'kindAndShare', from: 'ci', to: 'reviewer', set: { carries: 'tax', share: 30 } },
        { id: 'kindAndShare2', from: 'ci', to: 'second', set: { share: 70 } },
        { id: 'call', from: 'agent', to: 'memory', set: { role: 'call', carries: 'memory', times: 8, parks: true } },
        { id: 'call2', from: 'agent', to: 'model', set: { role: 'call', carries: 'tax', times: 8, parks: true } },
        { id: 'call3', from: 'ci', to: 'memory', set: { role: 'call', carries: 'memory', parks: true } },
      ],
      (doc) => {
        doc.factory = { scenarios: [], kinds: [{ id: 'tax', name: 'tax form', color: '#ffffff', glyph: 'file' }], office: { from: 9, to: 17, weekends: false }, kept: [] }
      },
    )
    expect(tags(graph, 'hand')).toEqual(['approved', 'tax form'])
    expect(tags(graph, 'kindAndShare')).toEqual(['tax form', '30%'])
    expect(tags(graph, 'call')).toEqual(['×8', 'parks'])
    expect(tags(graph, 'call2')).toEqual(['tax form', '×8'])
    expect(tags(graph, 'call3')).toEqual(['parks', 'writes'])
  })

  it('of shapes made from no concept: a kind no such shape carries by itself was set, and a write is a write', () => {
    const spec = ticketToPr()
    const graph = factory(spec.shapes, spec.connectors)
    const said = Object.fromEntries([...graph.links.keys()].map((id) => [id, tags(graph, id)]))
    expect(said).toEqual({
      e1: [],
      e2: ['message', '×2'],
      e3: [],
      e4: ['model call', '×8'],
      e5: ['model call'],
      e6: ['tool call', '×6'],
      e7: [],
      e8: [],
      e9: ['passed'],
      e10: ['failed'],
      e11: ['approved'],
      e12: ['sent back with changes'],
      e13: ['approved'],
      e14: ['sent back with changes'],
      e15: [],
      e16: ['gave up'],
    })
  })
})

describe('the reference, "Agent platform 2027": every shape and every connector', () => {
  const graph = readFactory(agentPlatform())

  it('a line has at most two facts and names their properties; a shape that takes no part has none', () => {
    let lines = 0
    for (const station of graph.stations.values()) {
      const words = setupLine(station)
      if (station.role === 'none') expect(words, station.label).toBeNull()
      if (!words) continue
      lines++
      expect(words.text.trim(), station.label).not.toBe('')
      expect(words.text.split(', ').length, `${station.label}: ${words.text}`).toBeLessThanOrEqual(2)
      expect(words.fields.length, `${station.label}: ${words.text}`).toBeLessThanOrEqual(2)
      if (station.inner !== undefined) expect(words.text).toBe('work goes inside')
      else if (station.role === 'source') expect(words.text, station.label).toMatch(/^starts (every .+|only when asked)$/)
    }
    expect(lines).toBeGreaterThan(5)
  })

  it('a connector has at most two tags, a use and a relation none, and an outcome is said in its tone', () => {
    for (const link of graph.links.values()) {
      const said = linkTags(link, graph)
      expect(said.length, link.id).toBeLessThanOrEqual(2)
      if (link.role === 'uses' || link.role === 'link') expect(said, link.id).toEqual([])
      for (const tag of said) expect(tag.text.trim(), link.id).not.toBe('')
      if (link.role === 'call') for (const tag of said) expect(tag.tone, link.id).toBe('plain')
    }
  })
})

describe('doerWords and roleSentence: who works at a shape, and what a connector means', () => {
  it('says who works at a shape', () => {
    expect(doerWords('agent')).toBe('an agent')
    expect(doerWords('code')).toBe('code')
    expect(doerWords('person')).toBe('a person')
    expect(doerWords('system')).toBe('a system')
  })

  it('says how many shapes they work at, as the line about the whole factory does', () => {
    expect(doerWords('agent', 12)).toBe('12 by agents')
    expect(doerWords('code', 4)).toBe('4 by code')
    expect(doerWords('person', 3)).toBe('3 by people')
    expect(doerWords('system', 23)).toBe('23 systems')
    expect(doerWords('agent', 0)).toBe('0 by agents')
  })

  it('says one of them as one', () => {
    expect(doerWords('agent', 1)).toBe('1 by an agent')
    expect(doerWords('code', 1)).toBe('1 by code')
    expect(doerWords('person', 1)).toBe('1 by a person')
    expect(doerWords('system', 1)).toBe('1 system')
  })

  it('says the four sentences of the design, with both names', () => {
    const graph = factory(
      [
        { id: 'ci', label: 'CI pipeline' },
        { id: 'fixer', label: 'CI fixer' },
        { id: 'coder', label: 'Coding agent' },
        { id: 'gateway', label: 'LLM gateway' },
        { id: 'computer', label: 'Cloud computer', workers: 4 },
        { id: 'developer', label: 'Developer' },
        { id: 'session', label: 'Session' },
      ],
      [
        { id: 'handoff', from: 'ci', to: 'fixer', role: 'flow' },
        { id: 'call', from: 'coder', to: 'gateway', role: 'call' },
        { id: 'use', from: 'coder', to: 'computer', role: 'uses' },
        { id: 'relation', from: 'developer', to: 'session', role: 'link' },
      ],
    )
    const said = (id: string): string => roleSentence(connector(graph, id), graph)
    expect(said('handoff')).toBe('A hand-off: the work travels on to CI fixer.')
    expect(said('call')).toBe('A call: Coding agent asks LLM gateway and waits for the answer. The work stays at Coding agent.')
    expect(said('use')).toBe('A use: while it works, Coding agent holds one of Cloud computer.')
    expect(said('relation')).toBe('A relation: nothing travels. It only says that Developer has to do with Session.')
  })

  it('still says a sentence when a shape is not in the graph', () => {
    const graph = factory([{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], [{ id: 'x', from: 'a', to: 'b' }])
    expect(roleSentence({ ...connector(graph, 'x'), to: 'gone' }, graph)).toBe('A hand-off: the work travels on to this shape.')
  })
})

describe('linkSays: everything a connector says of itself, the one reading its tags and its signs are made from', () => {
  const graph = drawing(
    [
      { id: 'agent', concept: 'ephemeral-agent' },
      { id: 'ci', concept: 'ci-pipeline', set: { outcomes: { passed: 0.8, failed: 0.2 } } },
      { id: 'second', concept: 'ci-pipeline', label: 'Second pipeline' },
      { id: 'model', concept: 'bedrock' },
      { id: 'memory', concept: 'long-term-memory' },
      { id: 'computers', concept: 'computer' },
    ],
    [
      { id: 'red', from: 'ci', to: 'agent', label: 'Failed.', set: { on: 'failed', carries: 'task', only: 'pull-request', share: 3 } },
      { id: 'redToo', from: 'ci', to: 'second', set: { on: 'failed', share: 1 } },
      { id: 'asks', from: 'agent', to: 'model', set: { role: 'call', carries: 'tool-call', times: 8, parks: true } },
      { id: 'keeps', from: 'agent', to: 'memory', set: { role: 'call', carries: 'memory' } },
      { id: 'holds', from: 'agent', to: 'computers', set: { role: 'uses', on: 'failed' } },
    ],
  )
  const says = (id: ID) => linkSays(connector(graph, id), graph)

  it('a hand-off: the outcome with its name, the kind it carries and the kind it takes with their ids, its share: all of them, in the tags’ order', () => {
    expect(says('red')).toEqual([
      { about: 'outcome', text: 'failed', tone: 'bad', outcome: 'failed', said: true },
      { about: 'carries', text: 'task', tone: 'plain', kind: 'task' },
      { about: 'only', text: 'only pull requests', tone: 'plain', kind: 'pull-request' },
      { about: 'share', text: '75%', tone: 'plain' },
    ])
  })

  it('an outcome the connector’s own text does not say is not `said`', () => {
    expect(says('redToo')[0]).toEqual({ about: 'outcome', text: 'failed', tone: 'bad', outcome: 'failed', said: false })
  })

  it('a call: the kind it was set to carry, "×8", "parks"; a call set to write says "writes" with the kind it writes', () => {
    expect(says('asks')).toEqual([
      { about: 'carries', text: 'tool call', tone: 'plain', kind: 'tool-call' },
      { about: 'times', text: '×8', tone: 'plain' },
      { about: 'parks', text: 'parks', tone: 'plain' },
    ])
    expect(says('keeps')).toEqual([{ about: 'writes', text: 'writes', tone: 'plain', kind: 'memory' }])
  })

  it('a use says nothing', () => {
    expect(says('holds')).toEqual([])
  })

  it('the tags are its first two words, an outcome that the text says left out', () => {
    const tagsOf = (id: ID) => linkTags(connector(graph, id), graph)
    expect(tagsOf('red')).toEqual([
      { text: 'task', tone: 'plain' },
      { text: 'only pull requests', tone: 'plain' },
    ])
    expect(tagsOf('redToo')).toEqual([
      { text: 'failed', tone: 'bad' },
      { text: '25%', tone: 'plain' },
    ])
    expect(tagsOf('asks')).toEqual([
      { text: 'tool call', tone: 'plain' },
      { text: '×8', tone: 'plain' },
    ])
  })
})


describe('what a shape that stands in as the start is told to add', () => {
  it('is a trigger, or what starts a shape of its pack where the sentence is given one', () => {
    expect(standInWords('Planner', 600)).toBe('Nothing in this drawing starts work yet, so Planner stands in: it starts work every 10 min. Draw a connector into Planner from the shape that should start, or add a trigger in front of Planner to set how often.')
    expect(standInWords('Foreman', 600, 'an automation')).toBe('Nothing in this drawing starts work yet, so Foreman stands in: it starts work every 10 min. Draw a connector into Foreman from the shape that should start, or add an automation in front of Foreman to set how often.')
    expect(meantStartWords('Foreman', 600, 'an automation')).toBe('Foreman is where work starts: it starts work every 10 min and works on what it starts. Add an automation in front of Foreman to set how often.')
  })
})
