import { describe, expect, it } from 'vitest'
import type { ArchDocument, ID } from '../../model/types'
import { loadSample } from '../../samples'
import { readFactory } from '../engine'
import type { FactoryGraph, Link, Station } from '../engine'
import { doorway } from '../engine/testcases'
import { factoryDoc } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import { isRecord, isStore, leavesRecord, otherEnd, readsOf, RECORD_CONCEPTS, recordLinksOf, STORE_CONCEPTS, writesOf, writesStore, WRITTEN_KINDS } from './rules'

/**
 * The rules of 2.7, each on a drawing small enough to read: what a store is, which connector writes it and
 * which reads it, what a record is, and which shape leaves one. And on the example "AI software factory", whose
 * memories stand on a line: a hand-off into a store writes it.
 */

/** A small factory whose shapes are made from concepts of the catalogue, by id. */
function drawn(shapes: ReadonlyArray<ShapeSpec & { concept?: string }>, connectors: readonly ConnectorSpec[], inner?: Parameters<typeof factoryDoc>[2]): { doc: ArchDocument; graph: FactoryGraph; at: (id: ID) => Station } {
  const doc = factoryDoc(
    shapes.map(({ concept: _concept, ...shape }) => shape),
    connectors,
    inner,
  )
  for (const shape of shapes) if (shape.concept) doc.nodes[shape.id].concept = shape.concept
  const graph = readFactory(doc)
  return {
    doc,
    graph,
    at: (id) => {
      const station = graph.stations.get(id)
      if (!station) throw new Error(`no shape ${id}`)
      return station
    },
  }
}

const ids = (links: ReadonlyArray<{ edgeId: ID }>): ID[] => links.map((link) => link.edgeId)

describe('2.7: a store', () => {
  const { at } = drawn(
    [
      { id: 'src', role: 'source', by: 'system', every: 600 },
      { id: 'folder', concept: 'folder', by: 'system' },
      { id: 'memory', concept: 'long-term-memory', by: 'system' },
      { id: 'filesystem', concept: 'shared-filesystem', kind: 'zone' },
      { id: 'session', concept: 'agent-session', by: 'system' },
      { id: 'idle', concept: 'agent-session', role: 'none' },
      { id: 'secret', concept: 'secret', by: 'system' },
      { id: 'checkpoint', concept: 'checkpoint', by: 'system' },
      { id: 'traces', concept: 'traces', by: 'system' },
      { id: 'audit', concept: 'audit-log', by: 'system' },
      { id: 'database', concept: 'database', by: 'system' },
      { id: 'registry', concept: 'skill-registry', by: 'system' },
      { id: 'drum', kind: 'cylinder', by: 'system' },
      { id: 'agent', concept: 'always-on-agent', by: 'agent' },
    ],
    [],
  )

  it('is a shape of the family Context that takes part', () => {
    expect(isStore(at('folder'))).toBe(true)
    expect(isStore(at('memory'))).toBe(true)
  })

  it('is not a zone of that family, which takes no part', () => {
    expect(at('filesystem').family).toBe('Context')
    expect(isStore(at('filesystem'))).toBe(false)
  })

  it('is a session, a secret or a checkpoint, whether or not it takes part', () => {
    expect([...STORE_CONCEPTS].sort()).toEqual(['agent-session', 'checkpoint', 'secret'])
    for (const id of ['session', 'idle', 'secret', 'checkpoint']) expect(isStore(at(id)), id).toBe(true)
  })

  it('is not what advice called a store beside these: traces, an audit log, a database, a registry', () => {
    for (const id of ['traces', 'audit', 'database', 'registry']) expect(isStore(at(id)), id).toBe(false)
  })

  it('is no shape made from no concept, and no agent', () => {
    expect(isStore(at('drum'))).toBe(false)
    expect(isStore(at('agent'))).toBe(false)
    expect(isStore(at('src'))).toBe(false)
  })
})

describe('2.7: what reads a store and what writes it', () => {
  const { graph, at } = drawn(
    [
      { id: 'src', role: 'source', by: 'system', every: 600 },
      { id: 'agent', by: 'agent', takes: 60 },
      { id: 'store', concept: 'folder', by: 'system', takes: 1 },
      { id: 'next', by: 'code', takes: 1 },
      { id: 'other', concept: 'rag-db', by: 'system' },
      { id: 'console', concept: 'agent-console', role: 'none' },
      { id: 'viewer', role: 'none' },
    ],
    [
      { id: 'in', from: 'src', to: 'agent' },
      { id: 'reads', from: 'agent', to: 'store', role: 'call', carries: 'context' },
      { id: 'usual', from: 'agent', to: 'store', role: 'call' },
      { id: 'memory', from: 'agent', to: 'store', role: 'call', carries: 'memory' },
      { id: 'trace', from: 'agent', to: 'store', role: 'call', carries: 'trace' },
      { id: 'file', from: 'agent', to: 'store', role: 'call', carries: 'file' },
      { id: 'handIn', from: 'agent', to: 'store' },
      { id: 'handFile', from: 'next', to: 'store', carries: 'file' },
      { id: 'handOut', from: 'store', to: 'next' },
      { id: 'holds', from: 'next', to: 'store', role: 'uses' },
      { id: 'callOut', from: 'store', to: 'other', role: 'call' },
      { id: 'inspects', from: 'console', to: 'store', role: 'link' },
      { id: 'shown', from: 'store', to: 'viewer', role: 'link' },
    ],
  )
  const link = (id: ID): Link => {
    const found = graph.links.get(id)
    if (!found) throw new Error(`no connector ${id}`)
    return found
  }

  it('writes when the connector carries a memory write, a trace or a file, and when it is a hand-off, whatever it carries', () => {
    expect([...WRITTEN_KINDS].sort()).toEqual(['file', 'memory', 'trace'])
    expect(ids(writesOf(at('store'), graph))).toEqual(['memory', 'trace', 'file', 'handIn', 'handFile'])
    for (const link of writesOf(at('store'), graph)) expect(writesStore(link)).toBe(true)
  })

  it('a hand-off into a store writes it by being a hand-off: the work is put there', () => {
    const handIn = link('handIn')
    expect(handIn).toMatchObject({ role: 'flow', from: 'agent', to: 'store' })
    // It carries no memory write, no trace and no file.
    expect(WRITTEN_KINDS.has(handIn.carries)).toBe(false)
    expect(writesStore(handIn)).toBe(true)
    // What is no hand-off and carries none of the three still reads: a call, a use, a relation.
    for (const id of ['reads', 'usual', 'holds', 'inspects']) expect(writesStore(link(id)), id).toBe(false)
  })

  it('reads otherwise: a call, a use, a relation; then a hand-off and a relation out of it', () => {
    expect(ids(readsOf(at('store'), graph))).toEqual(['reads', 'usual', 'holds', 'inspects', 'handOut', 'shown'])
  })

  it('no connector both reads and writes one store', () => {
    const reads = new Set(ids(readsOf(at('store'), graph)))
    for (const id of ids(writesOf(at('store'), graph))) expect(reads.has(id), id).toBe(false)
  })

  it('a call with nothing said carries the usual kind for a store, a context read', () => {
    expect(graph.links.get('usual')?.carries).toBe('context')
  })

  it('a call out of a store reads the store it arrives at, not the one it leaves', () => {
    expect(ids(readsOf(at('other'), graph))).toEqual(['callOut'])
    expect(ids(readsOf(at('store'), graph))).not.toContain('callOut')
  })
})

describe('2.7 on the example "AI software factory": a hand-off into a store writes it', () => {
  const doc = loadSample('ai-software-factory') as ArchDocument
  const graph = readFactory(doc)
  const name = (id: ID): string => graph.stations.get(id)?.label.replace(/\s+/g, ' ') ?? id
  const called = (label: string): Station => {
    const found = [...graph.stations.values()].find((s) => s.parent === null && name(s.id) === label)
    if (!found) throw new Error(`no shape "${label}" in the main diagram`)
    return found
  }
  /** The connectors of a store as "From > To", by the names of their shapes. */
  const hops = (links: readonly Link[]): string[] => links.map((one) => `${name(one.from)} > ${name(one.to)}`)

  it('Dreaming writes the memory it feeds; the memory it is handed on to reads it', () => {
    const short = called('Short-term memory')
    expect(hops(writesOf(short, graph))).toEqual(['Dreaming > Short-term memory'])
    expect(hops(readsOf(short, graph))).toEqual(['Short-term memory > Long-term memory'])
    const long = called('Long-term memory')
    // One connector, two stores: it reads the memory it leaves and writes the one it arrives at.
    expect(hops(writesOf(long, graph))).toEqual(['Short-term memory > Long-term memory'])
    expect(hops(readsOf(long, graph))).toEqual(['Long-term memory > Self-learning loop'])
  })

  it('Dreaming is no reader of any store, in the main diagram or inside a shape', () => {
    const dreaming = called('Dreaming')
    const stores = [...graph.stations.values()].filter(isStore)
    expect(stores.length).toBeGreaterThan(4)
    const readers = new Set(stores.flatMap((store) => readsOf(store, graph).map((one) => otherEnd(one, store))))
    const writers = new Set(stores.flatMap((store) => writesOf(store, graph).map((one) => otherEnd(one, store))))
    expect(readers.has(dreaming.id)).toBe(false)
    expect(writers.has(dreaming.id)).toBe(true)
  })

  it('the agents that hand their work into a store write it, and what the store hands it on to reads it', () => {
    expect(hops(writesOf(called('RAG DB'), graph))).toEqual(['Coding agent > RAG DB'])
    expect(hops(readsOf(called('RAG DB'), graph))).toEqual(['RAG DB > LLM gateway'])
    expect(hops(writesOf(called('AWS context'), graph))).toEqual(['Infra agent > AWS context'])
    expect(hops(readsOf(called('AWS context'), graph))).toEqual(['AWS context > LLM gateway'])
  })
})

describe('2.7: a record, and what leaves one', () => {
  const { graph, at } = drawn(
    [
      { id: 'src', role: 'source', by: 'system', every: 600 },
      { id: 'lead', by: 'agent', takes: 60 },
      { id: 'session', concept: 'agent-session', by: 'system' },
      { id: 'traces', concept: 'traces', by: 'system' },
      { id: 'audit', concept: 'audit-log', by: 'system' },
      { id: 'monitoring', concept: 'monitoring', by: 'system' },
      { id: 'console', concept: 'agent-console', role: 'none' },
      { id: 'budget', concept: 'budget', role: 'none' },
      { id: 'collector', by: 'system' },
      { id: 'quiet', by: 'agent', takes: 60 },
      { id: 'handed', by: 'code', takes: 1 },
      { id: 'watched', by: 'agent', takes: 60 },
      { id: 'pool', kind: 'zone', x: 3000, z: 0, width: 600, depth: 400 },
      { id: 'tenant', kind: 'zone', x: 3000, z: 0, width: 300, depth: 200 },
      { id: 'machine', by: 'system', x: 3000, z: 0 },
      { id: 'note', role: 'none' },
    ],
    [
      { id: 'in', from: 'src', to: 'lead' },
      { id: 'on', from: 'lead', to: 'quiet' },
      { id: 'then', from: 'quiet', to: 'handed' },
      { id: 'last', from: 'handed', to: 'watched' },
      { id: 'records', from: 'lead', to: 'session', role: 'call', carries: 'trace' },
      { id: 'ships', from: 'session', to: 'traces', role: 'call', carries: 'trace' },
      { id: 'logs', from: 'handed', to: 'audit' },
      { id: 'elsewhere', from: 'quiet', to: 'collector', role: 'call', carries: 'trace' },
      { id: 'inspects', from: 'console', to: 'watched', role: 'link' },
      { id: 'caps', from: 'pool', to: 'budget', role: 'link' },
      { id: 'pinned', from: 'note', to: 'traces', role: 'link' },
    ],
  )

  it('is one of seven concepts, whether or not it takes part: Datadog is one as Monitoring is', () => {
    expect([...RECORD_CONCEPTS].sort()).toEqual(['agent-console', 'agent-session', 'audit-log', 'budget', 'datadog', 'monitoring', 'traces'])
    expect(isRecord({ ...at('monitoring'), concept: 'datadog' })).toBe(true)
    for (const id of ['session', 'traces', 'audit', 'monitoring', 'console', 'budget']) expect(isRecord(at(id)), id).toBe(true)
    for (const id of ['lead', 'collector', 'pool']) expect(isRecord(at(id)), id).toBe(false)
  })

  it('a shape leaves a record when it has a connector of any kind to one: a call, a hand-off', () => {
    expect(leavesRecord(at('lead'), graph)).toBe(true)
    expect(ids(recordLinksOf(at('lead'), graph))).toEqual(['records'])
    expect(leavesRecord(at('handed'), graph)).toBe(true)
    expect(ids(recordLinksOf(at('handed'), graph))).toEqual(['logs'])
  })

  it('a relation counts whichever way it was drawn', () => {
    expect(leavesRecord(at('watched'), graph)).toBe(true)
    expect(ids(recordLinksOf(at('watched'), graph))).toEqual(['inspects'])
  })

  it('a call that carries a trace to something that is no record leaves none', () => {
    expect(leavesRecord(at('quiet'), graph)).toBe(false)
    expect(recordLinksOf(at('quiet'), graph)).toEqual([])
  })

  it('a shape leaves one when a zone it stands in has a connector to a record, a zone in a zone too', () => {
    expect(at('machine').zone).toBe('tenant')
    expect(at('tenant').zone).toBe('pool')
    expect(leavesRecord(at('machine'), graph)).toBe(true)
    expect(ids(recordLinksOf(at('machine'), graph))).toEqual(['caps'])
  })

  it('a record is the record and leaves none; neither does a shape that takes no part', () => {
    expect(leavesRecord(at('session'), graph)).toBe(false)
    expect(leavesRecord(at('traces'), graph)).toBe(false)
    expect(leavesRecord(at('note'), graph)).toBe(false)
    expect(leavesRecord(at('pool'), graph)).toBe(false)
  })

  it('a shape inside another leaves a record when the shape it is inside of does', () => {
    const spec = doorway()
    const inside = drawn([...spec.shapes, { id: 'traces', concept: 'traces', by: 'system' }], [...spec.connectors, { id: 'rec', from: 'first', to: 'traces', role: 'call' }], spec.inner)
    expect(leavesRecord(inside.at('first'), inside.graph)).toBe(true)
    expect(leavesRecord(inside.at('first/build'), inside.graph)).toBe(true)
    expect(leavesRecord(inside.at('second'), inside.graph)).toBe(false)
    expect(leavesRecord(inside.at('second/build'), inside.graph)).toBe(false)
  })
})
