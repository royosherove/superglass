import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, NodeFactory } from '../../model/types'
import { readFactory } from '../engine'
import type { FactoryGraph } from '../engine'
import { placeTrace, readTraceFile, recordOf } from './index'
import type { PlaceOptions, Placing, RecordOptions, Refusal, TraceFile, TraceReading } from './types'
import { isRefusal } from './types'

/**
 * What this folder's tests are written with. For tests only: it reads files, which nothing else here does.
 * Every sample is MADE UP (fixtures/MADE-UP.txt).
 */

const HERE = dirname(fileURLToPath(import.meta.url))

/** A small sample, as TEXT: never imported (one holds a key `__proto__`, two are lines, one is cut short). */
export function sample(name: string): string {
  return readFileSync(join(HERE, 'fixtures', name), 'utf8')
}

export interface DrawingOptions {
  /** Shapes and connectors left out, by id. */
  without?: string[]
  /** Connectors turned round, by id. */
  turned?: string[]
  /** The concept of a shape, instead of its usual one, by id. */
  concepts?: Record<string, string>
  /** Facts of a shape, by id. */
  facts?: Record<string, Record<string, string>>
  /** More shapes: id, text, concept. */
  more?: Array<[string, string, string]>
  /** More connectors: id, from, to, role. */
  ways?: Array<[string, string, string, 'call' | 'flow' | 'uses' | 'link']>
}

/**
 * The small drawing: Support agent; Bedrock, of the concept `bedrock`; the tools search_orders and send_reply; a
 * call from the agent to each (c1 to Bedrock, c2 to search_orders, c3 to send_reply).
 */
export function drawing(opts: DrawingOptions = {}): ArchDocument {
  const doc = createDocument('Small drawing')
  const gone = new Set(opts.without ?? [])
  const shapes: Array<[string, string, string]> = [
    ['agent', 'Support agent', 'ephemeral-agent'],
    ['bedrock', 'Bedrock', 'bedrock'],
    ['search', 'search_orders', 'mcp-server'],
    ['send', 'send_reply', 'mcp-server'],
    ...(opts.more ?? []),
  ]
  shapes.forEach(([id, label, concept], index) => {
    if (gone.has(id)) return
    const node = createNode({ layerId: doc.groundLayerId, id, label, concept: opts.concepts?.[id] ?? concept, x: index * 240, z: 0 })
    const facts = opts.facts?.[id]
    if (facts) node.factory = { ...node.factory, facts } as Partial<NodeFactory>
    doc.nodes[id] = node
  })
  const ways: Array<[string, string, string, 'call' | 'flow' | 'uses' | 'link']> = [['c1', 'agent', 'bedrock', 'call'], ['c2', 'agent', 'search', 'call'], ['c3', 'agent', 'send', 'call'], ...(opts.ways ?? [])]
  for (const [id, from, to, role] of ways) {
    if (gone.has(id) || gone.has(from) || gone.has(to)) continue
    const turned = opts.turned?.includes(id)
    const edge = createEdge({ id, source: turned ? to : from, target: turned ? from : to })
    edge.factory = { role }
    doc.edges[id] = edge
  }
  return doc
}

export interface Read {
  file: TraceFile
  doc: ArchDocument
  graph: FactoryGraph
  placing: Placing
  reading: TraceReading
}

/** A sample read, placed and recorded on a drawing: fails the test where a step refuses. */
export function recorded(text: string, name: string, doc: ArchDocument = drawing(), opts?: PlaceOptions & RecordOptions): Read {
  const file = readTraceFile(text, name, opts)
  if (isRefusal(file)) throw new Error(`not read: ${file.say}`)
  const graph = readFactory(doc)
  const placing = placeTrace(file, graph, opts)
  const reading = recordOf(file, placing, graph, doc, opts)
  if (isRefusal(reading)) throw new Error(`no record: ${reading.say}`)
  return { file, doc, graph, placing, reading }
}

/** A file that must be read. */
export function fileOf(text: string, name = 'sample.otlp.json', opts?: PlaceOptions): TraceFile {
  const file = readTraceFile(text, name, opts)
  if (isRefusal(file)) throw new Error(`not read: ${file.say}`)
  return file
}

/** A refusal that must be one. */
export function refusalOf(value: unknown): Refusal {
  if (!isRefusal(value)) throw new Error('expected a refusal')
  return value
}

/** How many of a kind were left, in a file or a report. */
export function leftOf(left: ReadonlyArray<{ what: string; count: number }>, what: string): number {
  return left.find((one) => one.what === what)?.count ?? 0
}
