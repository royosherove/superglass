import { describe, expect, it } from 'vitest'
import { TRIGGER_CHOICES } from '../factory/advice/fixes'
import { AWS_CONCEPTS, CONCEPTS, conceptById, createDocument, createEdge, createNode } from './defaults'
import { resolveEdgeFactory, resolveNodeFactory } from './factory'
import { COMMON_TRIGGERS, GOES_WITH, goesWithKind, offersFor, opensList, runsAs } from './goesWith'
import type { ItemOffer, ListOffer, Offer, Row } from './goesWith'
import type { ArchDocument, NodeItem } from './types'

/** A drawing with one shape of each concept named, 400 units apart on one layer: none is close to another. */
function drawingOf(...concepts: string[]): { doc: ArchDocument; shapes: NodeItem[] } {
  const doc = createDocument()
  const shapes = concepts.map((concept, at) => createNode({ concept, layerId: doc.layers[0].id, x: at * 400, z: 0 }))
  for (const shape of shapes) doc.nodes[shape.id] = shape
  return { doc, shapes }
}

/** Joins two shapes with a connector that stores nothing for a run. */
function join(doc: ArchDocument, from: NodeItem, to: NodeItem): void {
  const edge = createEdge({ source: from.id, target: to.id })
  doc.edges[edge.id] = edge
}

/** What a run reads the connector as when a host and a new shape are joined a row's way with nothing stored. */
function readsAs(host: string, concept: string, way: Row['way']): string {
  const { doc, shapes } = drawingOf(host, concept)
  const [from, to] = way === 'in' ? [shapes[1], shapes[0]] : shapes
  join(doc, from, to)
  return resolveEdgeFactory(doc, Object.values(doc.edges)[0]).role
}

const said = (offers: readonly Offer[]): string[] => offers.map((offer) => offer.row.says)
const itemOf = (offers: readonly Offer[], id: string): ItemOffer => offers.find((offer): offer is ItemOffer => offer.row.id === id && !opensList(offer))!
const triggerOf = (offers: readonly Offer[]): ListOffer => offers.find(opensList)!

/** One concept for each way a shape can run as an agent: "AI agent", a harness, an agent of the family, an AWS agent, a workflow's agent step. */
const AWS_AGENT = AWS_CONCEPTS.find((concept) => concept.aws?.like === 'always-on-agent')!.id
const AGENTS = ['agent', 'claude-code', 'ephemeral-agent', AWS_AGENT, 'agent-step']

describe('the table of what goes with a shape', () => {
  it('names concepts of the library alone, and each row once', () => {
    for (const row of GOES_WITH) {
      const concepts = 'opens' in row ? [...row.opens, row.picture] : [row.concept]
      for (const concept of concepts) expect(CONCEPTS.some((one) => one.id === concept), `${row.id}: ${concept}`).toBe(true)
    }
    expect(new Set(GOES_WITH.map((row) => row.id)).size).toBe(GOES_WITH.length)
  })

  it('draws a zone for a row that goes round the shape, and for no other', () => {
    for (const row of GOES_WITH) {
      if ('opens' in row) continue
      expect(conceptById(row.concept)?.kind === 'zone', row.id).toBe(row.way === 'round')
    }
  })

  it.each(AGENTS)('is read by a run as each row says, with nothing stored on the connector: %s', (host) => {
    for (const row of GOES_WITH) {
      if (row.way === 'round') continue
      const concepts = 'opens' in row ? row.opens : [row.concept]
      for (const concept of concepts) expect(readsAs(host, concept, row.way), `${row.id}: ${concept}`).toBe(row.reads)
    }
  })

  it('shows five rows beside an agent and all ten in the menu, in the table\'s order', () => {
    const { doc, shapes } = drawingOf('agent')
    const offers = offersFor(doc, shapes[0])

    expect(said(offers.filter((offer) => offer.row.first))).toEqual(['Memory', 'Sandbox', 'Trigger', 'Model', 'Tools'])
    expect(said(offers)).toEqual(['Memory', 'Sandbox', 'Trigger', 'Model', 'Tools', 'Knowledge base', 'Computer', 'Skill', 'Traces', 'Person to ask'])
  })

  it.each(AGENTS)('knows %s as an agent', (concept) => {
    const { doc, shapes } = drawingOf(concept)
    expect(offersFor(doc, shapes[0])).toHaveLength(10)
  })

  it('offers nothing to a queue, to a zone of the agents\' family, to a custom agent (a trigger into it is read as a call), or to a shape made from no concept', () => {
    const { doc, shapes } = drawingOf('queue', 'agent-runtime', 'custom-agent')
    const cloud = createNode({ kind: 'cloud', layerId: doc.layers[0].id, x: 0, z: 900 })
    doc.nodes[cloud.id] = cloud

    expect(offersFor(doc, shapes[0])).toEqual([])
    expect(offersFor(doc, shapes[1])).toEqual([])
    expect(offersFor(doc, shapes[2])).toEqual([])
    expect(readsAs('custom-agent', 'schedule', 'in')).toBe('call')
    expect(offersFor(doc, cloud)).toEqual([])
    expect(runsAs(cloud)).toBeUndefined()
  })

  it('says what a shape runs as: its concept\'s own word, else its group; an AWS shape by what it is like', () => {
    const { shapes } = drawingOf('agent', 'model', 'long-term-memory', AWS_AGENT)
    expect(shapes.map(runsAs)).toEqual(['Agents', 'Models', 'Context', 'Agents'])
  })

  it('says the rows of a kind of shape before any drawing holds one: the table\'s ten for an agent, none for a zone or for an outline made from no concept', () => {
    expect(goesWithKind({ concept: 'ephemeral-agent', kind: 'art' })).toEqual(GOES_WITH)
    expect(goesWithKind({ concept: 'agent-runtime', kind: 'zone' })).toEqual([])
    expect(goesWithKind({ kind: 'box' })).toEqual([])
  })
})

describe('what a shape has already', () => {
  it('names the item that is joined, and what counts beside the row\'s own concept', () => {
    const { doc, shapes } = drawingOf('agent', 'short-term-memory', 'llm-gateway', 'tool-gateway')
    const [agent, memory, gateway, tools] = shapes
    join(doc, agent, memory)
    join(doc, agent, gateway)
    join(doc, tools, agent)
    const offers = offersFor(doc, agent)

    expect(itemOf(offers, 'memory').has).toEqual({ shape: memory, by: 'joined' })
    expect(itemOf(offers, 'model').has).toEqual({ shape: gateway, by: 'joined' })
    expect(itemOf(offers, 'tools').has).toEqual({ shape: tools, by: 'joined' })
    expect(itemOf(offers, 'knowledge').has).toBeNull()
  })

  it('counts a sandbox or an agent runtime the shape stands in', () => {
    const { doc, shapes } = drawingOf('agent', 'agent-runtime')
    shapes[1].position = { ...shapes[0].position }

    expect(itemOf(offersFor(doc, shapes[0]), 'sandbox').has).toEqual({ shape: shapes[1], by: 'zone' })
  })
})

describe('what starts an agent', () => {
  it('is one list of fifteen that begins with the five of Build\'s fix, in its order', () => {
    expect(COMMON_TRIGGERS).toHaveLength(15)
    expect(new Set(COMMON_TRIGGERS).size).toBe(15)
    expect(COMMON_TRIGGERS.slice(0, TRIGGER_CHOICES.length)).toEqual(TRIGGER_CHOICES)
  })

  it('holds sources of work alone', () => {
    const { doc, shapes } = drawingOf(...COMMON_TRIGGERS)
    expect(shapes.map((shape) => resolveNodeFactory(doc, shape).role)).toEqual(COMMON_TRIGGERS.map(() => 'source'))
  })

  it('says each by its concept\'s label', () => {
    const { doc, shapes } = drawingOf('agent')
    expect(triggerOf(offersFor(doc, shapes[0])).choices.map((choice) => choice.says)).toEqual([
      'Chat message',
      'New ticket',
      'Schedule',
      'Webhook',
      'Alarm',
      'PR event',
      'Code push',
      'Failed build',
      'Monitor',
      'Event',
      'Incoming email',
      'File change',
      'API call',
      'Manual run',
      'Agent handoff',
    ])
  })

  it('is wanted only while nothing hands work into the shape; what the shape calls does not count', () => {
    const { doc, shapes } = drawingOf('agent', 'long-term-memory', 'schedule')
    const [agent, memory, schedule] = shapes
    join(doc, agent, memory)
    expect(triggerOf(offersFor(doc, agent)).wanted).toBe(true)

    join(doc, schedule, agent)
    expect(triggerOf(offersFor(doc, agent)).wanted).toBe(false)
  })

  it('greys the trigger that leads into the shape already, and no other', () => {
    const { doc, shapes } = drawingOf('agent', 'schedule')
    join(doc, shapes[1], shapes[0])
    const greyed = triggerOf(offersFor(doc, shapes[0])).choices.filter((choice) => choice.has)

    expect(greyed).toEqual([{ concept: 'schedule', says: 'Schedule', has: { shape: shapes[1], by: 'same' } }])
  })

  it('greys every trigger where a shape that nothing starts hands work into the shape: it would be left with no way in', () => {
    const { doc, shapes } = drawingOf('agent', 'guardrail')
    join(doc, shapes[1], shapes[0])
    const { choices } = triggerOf(offersFor(doc, shapes[0]))

    expect(choices.every((choice) => choice.has?.by === 'noWayIn' && choice.has.shape === shapes[1])).toBe(true)
  })

  it('greys none where what hands work in is reached itself', () => {
    const { doc, shapes } = drawingOf('agent', 'guardrail', 'webhook')
    join(doc, shapes[2], shapes[1])
    join(doc, shapes[1], shapes[0])

    expect(triggerOf(offersFor(doc, shapes[0])).choices.every((choice) => choice.has === null)).toBe(true)
  })
})
