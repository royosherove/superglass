import { createDocument, createEdge, createNode } from '../../model/defaults'
import { DEFAULT_EDGE_FACTORY, DEFAULT_NODE_FACTORY } from '../../model/factory'
import type { ArchDocument, EdgeFactory, FactoryRun, ID, NodeFactory, RunItem, RunSpan, Scenario, ShapeKind, SubDiagram } from '../../model/types'
import { readFactory } from './graph'
import type { FactoryGraph } from './types'

/**
 * What the engine's tests are written with: small factories as documents. Every run property is stored on the
 * shape and on the connector, so the numbers of a test do not move when the tables of defaults do.
 */

export type ShapeSpec = Partial<NodeFactory> & { id: ID; kind?: ShapeKind; x?: number; z?: number; label?: string; inside?: ID; width?: number; depth?: number }
export type ConnectorSpec = Partial<EdgeFactory> & { id: ID; from: ID; to: ID }

export const HOUR = 3600
export const DAY = 86_400

function fill(doc: Pick<ArchDocument, 'nodes' | 'edges'>, layerId: ID, shapes: readonly ShapeSpec[], connectors: readonly ConnectorSpec[]): void {
  shapes.forEach((spec, index) => {
    const { id, kind, x, z, label, inside, width, depth, ...factory } = spec
    const node = createNode({ kind: kind ?? 'roundedBox', layerId, id, label: label ?? id, x: x ?? index * 200, z: z ?? 0 })
    if (width !== undefined) node.size.width = width
    if (depth !== undefined) node.size.depth = depth
    node.factory = { ...DEFAULT_NODE_FACTORY, ...(kind === 'zone' ? { role: 'none' as const } : {}), ...factory }
    if (inside) node.explodesTo = inside
    doc.nodes[id] = node
  })
  for (const spec of connectors) {
    const { id, from, to, ...factory } = spec
    const edge = createEdge({ id, source: from, target: to })
    edge.factory = { ...DEFAULT_EDGE_FACTORY, ...factory }
    doc.edges[id] = edge
  }
}

/** A document with these shapes and connectors, left to right in the order given. `inner`: the diagrams inside shapes, by id. */
export function factoryDoc(
  shapes: readonly ShapeSpec[],
  connectors: readonly ConnectorSpec[],
  inner: Record<ID, { shapes: readonly ShapeSpec[]; connectors: readonly ConnectorSpec[] }> = {},
): ArchDocument {
  const doc = createDocument('Test factory')
  fill(doc, doc.groundLayerId, shapes, connectors)
  const diagrams: Record<ID, SubDiagram> = {}
  for (const [id, content] of Object.entries(inner)) {
    const sub: SubDiagram = { id, name: id, layers: [{ ...doc.layers[0], id: `${id}-layer` }], groundLayerId: `${id}-layer`, nodes: {}, edges: {}, views: [] }
    fill(sub, sub.groundLayerId, content.shapes, content.connectors)
    diagrams[id] = sub
  }
  if (Object.keys(diagrams).length > 0) doc.diagrams = diagrams
  return doc
}

export function factory(shapes: readonly ShapeSpec[], connectors: readonly ConnectorSpec[], inner?: Parameters<typeof factoryDoc>[2]): FactoryGraph {
  return readFactory(factoryDoc(shapes, connectors, inner))
}

/** A scenario: one piece of work on a Monday at 09:00, seed 1, unless said otherwise. */
export function scenario(input: Partial<Omit<Scenario, 'clock'>> & { clock?: Partial<Scenario['clock']> } = {}): Scenario {
  return {
    id: 's',
    name: 'Scenario',
    about: '',
    load: 'one',
    starts: [],
    steps: [],
    changes: [],
    expects: [],
    ...input,
    clock: { day: 0, hour: 9, lasts: 0, seed: 1, ...input.clock },
  }
}

/** The most pieces of work and calls of a record that were under way at one moment. */
export function mostUnderWay(run: FactoryRun): number {
  const changes = run.items.flatMap((item): Array<[number, number]> => [[item.born, 1], [item.ended ?? Infinity, -1]])
  changes.sort((a, b) => a[0] - b[0] || b[1] - a[1])
  let now = 0
  let most = 0
  for (const [, by] of changes) most = Math.max(most, (now += by))
  return most
}

/** The spans of one item, or of everything at one shape or connector, in the order of the record. */
export function spansOf(run: FactoryRun, where: { item?: number; at?: string; kind?: RunSpan['kind'] }): RunSpan[] {
  return run.spans.filter(
    (span) => (where.item === undefined || span.item === where.item) && (where.at === undefined || span.at === where.at) && (where.kind === undefined || span.kind === where.kind),
  )
}

/** The pieces of work that entered: the items with no parent. */
export function casesOf(run: FactoryRun): RunItem[] {
  return run.items.filter((item) => item.parent === null)
}

/** One item's journey as text: "work a 0-60 done > move e1 60 > …", for comparing with what a rule says. */
export function story(run: FactoryRun, item = 0): string {
  return spansOf(run, { item })
    .map((span) => {
      const when = span.start === span.end ? `${span.start}` : `${span.start}-${span.end}`
      const more = [span.back ? 'back' : '', span.reason ?? '', span.outcome ?? ''].filter(Boolean).join(' ')
      return `${span.kind} ${span.at} ${when}${more ? ` ${more}` : ''}`
    })
    .join(' > ')
}

/** What must hold for every record the engine makes. Returns what is wrong, in words; empty when nothing is. */
export function recordFaults(run: FactoryRun, graph: FactoryGraph): string[] {
  const faults: string[] = []
  const items = new Map(run.items.map((item) => [item.id, item]))
  run.items.forEach((item, index) => {
    if (item.id !== index) faults.push(`item ${item.id} is at place ${index}`)
    if (item.ended !== null && item.fate === 'open') faults.push(`item ${item.id} ended without a fate`)
    if (item.ended === null && item.fate !== 'open') faults.push(`item ${item.id} has the fate ${item.fate} and no end`)
    if (item.ended !== null && item.ended < item.born) faults.push(`item ${item.id} ended before it was born`)
    if (item.fate === 'merged' && (item.into === null || !items.has(item.into))) faults.push(`item ${item.id} merged into nothing`)
    if (item.parent !== null && !items.has(item.parent)) faults.push(`item ${item.id} has a parent that is not in the record`)
    const root = items.get(item.case)
    if (!root || root.parent !== null) faults.push(`item ${item.id} belongs to a case that did not enter`)
  })
  let last = -Infinity
  const busy = new Map<number, RunSpan>()
  run.spans.forEach((span, index) => {
    if (span.id !== index) faults.push(`span ${span.id} is at place ${index}`)
    if (span.start < last) faults.push(`span ${span.id} starts before the one before it`)
    last = span.start
    if (span.end < span.start) faults.push(`span ${span.id} ends before it starts`)
    if (span.end > run.ended + 1e-9) faults.push(`span ${span.id} ends after the run`)
    const item = items.get(span.item)
    if (!item) faults.push(`span ${span.id} is of an item that is not in the record`)
    else if (item.case !== span.case) faults.push(`span ${span.id} names another case than its item`)
    if (span.kind === 'move' ? !graph.links.has(span.at) : !graph.stations.has(span.at)) faults.push(`span ${span.id} is at ${span.at}, which is not in the graph`)
    if (span.kind === 'move' && span.end !== span.start) faults.push(`span ${span.id} is a hop that takes time`)
    // One item is in one place at a time, a unit it holds and a diagram it is inside apart.
    if (span.via === undefined && span.kind !== 'move' && !graph.stations.get(span.at)?.inner) {
      const before = busy.get(span.item)
      if (before && before.end > span.start + 1e-9) faults.push(`item ${span.item} is at ${before.at} and at ${span.at} at once (${span.start})`)
      busy.set(span.item, span)
    }
  })
  return faults
}
