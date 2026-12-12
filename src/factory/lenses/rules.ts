import type { StationId, WorkKindId } from '../../model/types'
import type { FactoryGraph, Link, Station } from '../engine/types'

/**
 * The rules of the lenses (docs/design/ai-factory-spec.md, 2.7), written once: what a store is, which connector
 * writes it and which reads it, what a record is, and which shape leaves one. The lenses read them, and so do
 * advice and Observe's looks, so that "a store" and "a record" mean one thing on a screen.
 *
 * Pure, and it imports nothing but the model's and the engine's types. `graph` is always the graph of the whole
 * document (`readFactory(doc)`). A graph is read as it was made: these functions keep an index of it, so it must
 * not be changed afterwards.
 */

/** A store beside the family Context: the agent's session, the secrets, a checkpoint. */
export const STORE_CONCEPTS: ReadonlySet<string> = new Set(['agent-session', 'secret', 'checkpoint'])

/** What a connector into a store carries when it writes: a memory write, a trace, a file. Whatever else it carries is read, unless it is a hand-off: work that is handed into a store is put there. */
export const WRITTEN_KINDS: ReadonlySet<WorkKindId> = new Set(['memory', 'trace', 'file'])

/** The records: where a factory keeps what it did, what it spent and who may look. */
export const RECORD_CONCEPTS: ReadonlySet<string> = new Set(['traces', 'audit-log', 'monitoring', 'datadog', 'agent-session', 'agent-console', 'budget'])

/** How far up zones in zones are looked through, and shapes inside shapes: no drawing goes round for ever. */
const ZONES_DEEP = 8
const INSIDE_DEEP = 4

/* ------------------------------------------------------------------- the index */

interface Index {
  into: Map<StationId, Link[]>
  out: Map<StationId, Link[]>
}

const indexes = new WeakMap<FactoryGraph, Index>()
const NO_LINKS: readonly Link[] = Object.freeze([])

function indexOf(graph: FactoryGraph): Index {
  const known = indexes.get(graph)
  if (known) return known
  const index: Index = { into: new Map(), out: new Map() }
  for (const link of graph.links.values()) {
    const into = index.into.get(link.to)
    if (into) into.push(link)
    else index.into.set(link.to, [link])
    const out = index.out.get(link.from)
    if (out) out.push(link)
    else index.out.set(link.from, [link])
  }
  indexes.set(graph, index)
  return index
}

/** Every connector that arrives at a shape, relations too, in the order they were drawn. */
export function linksInto(graph: FactoryGraph, id: StationId): readonly Link[] {
  return indexOf(graph).into.get(id) ?? NO_LINKS
}

/** Every connector that leaves a shape, relations too, in the order they were drawn. */
export function linksOut(graph: FactoryGraph, id: StationId): readonly Link[] {
  return indexOf(graph).out.get(id) ?? NO_LINKS
}

/** True for a shape that takes part in a run. */
export function takesPart(s: Station): boolean {
  return s.role !== 'none'
}

/* ---------------------------------------------------------- memory and context */

/**
 * A store: a shape of the family Context that takes part, or an agent's session, a secret or a checkpoint. A
 * zone of the family (the shared filesystem) takes no part and is none; a shape made from no concept is of no
 * family and is none.
 */
export function isStore(s: Station): boolean {
  if (s.concept !== undefined && STORE_CONCEPTS.has(s.concept)) return true
  return s.family === 'Context' && takesPart(s)
}

/**
 * True for a connector that writes the store it arrives at: a hand-off (the work is put there: whoever hands it
 * in feeds the store, whatever the work is), or any other connector that carries a memory write, a trace or a file.
 */
export function writesStore(link: Link): boolean {
  return link.role === 'flow' || WRITTEN_KINDS.has(link.carries)
}

/** The connectors that write a store: the hand-offs that arrive at it, and what else arrives and carries a memory write, a trace or a file. */
export function writesOf(store: Station, graph: FactoryGraph): Link[] {
  return linksInto(graph, store.id).filter(writesStore)
}

/**
 * The connectors that read a store: every other connector that arrives at it (a call, a use, a relation), then
 * what leaves it as a hand-off (the work takes what the store holds along) or as a relation (a relation has no
 * direction: "inspects" reads the store whichever way it was drawn).
 */
export function readsOf(store: Station, graph: FactoryGraph): Link[] {
  const reads = linksInto(graph, store.id).filter((link) => !writesStore(link) && link.from !== store.id)
  for (const link of linksOut(graph, store.id)) if ((link.role === 'flow' || link.role === 'link') && link.to !== store.id) reads.push(link)
  return reads
}

/** The shape that reads or writes a store through one of its connectors: the one at the connector's other end. */
export function otherEnd(link: Link, store: Station): StationId {
  return link.to === store.id ? link.from : link.to
}

/* -------------------------------------------------------- what leaves a record */

/** A record: traces, an audit log, monitoring or Datadog, an agent's session, the agent console, a budget. Whether or not it takes part. */
export function isRecord(s: Station): boolean {
  return s.concept !== undefined && RECORD_CONCEPTS.has(s.concept)
}

/** The connectors between one shape and the records: any connector to a record, and a relation from one. */
function toRecords(graph: FactoryGraph, id: StationId): Link[] {
  const found: Link[] = []
  for (const link of linksOut(graph, id)) {
    const to = graph.stations.get(link.to)
    if (to && isRecord(to)) found.push(link)
  }
  // A relation has no direction: drawn from the record ("inspects") it says the same.
  for (const link of linksInto(graph, id)) {
    if (link.role !== 'link') continue
    const from = graph.stations.get(link.from)
    if (from && isRecord(from)) found.push(link)
  }
  return found
}

/** A shape, then the zones it stands in, innermost first. */
function withZones(s: Station, graph: FactoryGraph): Station[] {
  const chain: Station[] = [s]
  let at: Station | undefined = s
  for (let hops = 0; hops < ZONES_DEEP; hops++) {
    at = at.zone === null ? undefined : graph.stations.get(at.zone)
    if (!at || chain.includes(at)) break
    chain.push(at)
  }
  return chain
}

/**
 * The connectors by which a shape leaves a record: its own and those of the zones it stands in, of any kind,
 * to a record; and a relation with a record whichever way it was drawn. None for a record, and for a shape
 * that takes no part.
 */
export function recordLinksOf(s: Station, graph: FactoryGraph): Link[] {
  if (!takesPart(s) || isRecord(s)) return []
  return withZones(s, graph).flatMap((at) => toRecords(graph, at.id))
}

/**
 * Leaves a record: a shape that takes part and that has, or whose zone has, a connector of any kind to a
 * record. A shape in the diagram inside another leaves one when the shape it is inside of does: what an agent
 * records, it records of its own loop. A record leaves none: it is the record.
 */
export function leavesRecord(s: Station, graph: FactoryGraph): boolean {
  if (!takesPart(s) || isRecord(s)) return false
  let shape: Station | undefined = s
  for (let depth = 0; shape && depth < INSIDE_DEEP; depth++) {
    for (const at of withZones(shape, graph)) if (toRecords(graph, at.id).length > 0) return true
    shape = shape.parent === null ? undefined : graph.stations.get(shape.parent)
  }
  return false
}
