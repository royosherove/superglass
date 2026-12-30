import { isHexColor, parseHex, toHex } from '../model/colors'
import { LINE_COLORS, PALETTE } from '../model/defaults'
import { ROOT_DIAGRAM } from '../model/diagrams'
import type { ArchDocument, Color, ID } from '../model/types'
import type { FlowTopology } from './topology'

/** What makes one message a list of events is a rule of the message, read by the server too (src/api/liveMessage.ts). */
export { parseFeedMessage } from '../api/liveMessage'

/**
 * Turning a live-feed message into something the engine can do. Pure: the socket, the counters and the
 * engine calls live in `liveFeed.ts`.
 *
 * Messages come from outside the app (a WebSocket, a script), so nothing about them is trusted: every field is
 * checked, names are only ever compared with the diagram's own shapes, and counts are bounded.
 */

/** One event of the live feed. See docs/live-feed.md. */
export interface FlowEvent {
  /** Shape the data leaves: its label (any capitalisation) or its id. Use together with `to`. */
  from?: string
  /** Shape the data reaches. */
  to?: string
  /** Shape that emits along its own connectors, following the diagram's flow settings. Instead of from / to. */
  node?: string
  /**
   * The diagram that the shapes are in: its id or name, "root" for the main one. An event that names one is shown while
   * that diagram is the open one, and on no shape of another that wears the same id or label. Default: whichever is open.
   */
  diagram?: string
  /** How many packets, 1 to 200. Default 1. */
  count?: number
  /** Packet colour: `#rrggbb`, `#rgb`, or the name of a palette colour such as "red". Default: the connector's. */
  color?: string
}

/** What an event asks the engine to do. */
export type FlowAction =
  | { kind: 'edge'; edgeId: ID; reverse: boolean; count: number; color: Color | undefined }
  | { kind: 'node'; nodeId: ID; count: number; color: Color | undefined }

export type FlowEventResult = { ok: true; action: FlowAction } | { ok: false; problem: string }

/** Most packets one event may ask for. */
export const MAX_EVENT_COUNT = 200

function nameKey(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase()
}

/** A name as quoted in a message to the user: feeds can send anything, so keep it short. */
function quoted(name: string): string {
  const flat = name.trim().replace(/\s+/g, ' ')
  return `"${flat.length > 40 ? `${flat.slice(0, 39)}…` : flat}"`
}

/** A name from a message: text, or a number written without quotes. */
function readName(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() === '' ? null : value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return null
}

function readCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1
  return Math.max(1, Math.min(MAX_EVENT_COUNT, Math.floor(value)))
}

/** A colour from a message, or undefined when it is missing or not a colour we know. */
export function readColor(value: unknown): Color | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  // Lower-cased before the check below: `isHexColor` is a type guard for "a colour", which is any string.
  const wanted = text.toLowerCase()
  if (isHexColor(text)) return toHex(parseHex(text))
  for (const swatch of [...LINE_COLORS, ...PALETTE]) {
    if (swatch.id === wanted || swatch.name.toLowerCase() === wanted) return swatch.color
  }
  return undefined
}

/** Shapes by label, per snapshot of the document's shapes (snapshots are immutable, so the index stays valid). */
const labelIndexes = new WeakMap<ArchDocument['nodes'], Map<string, ID[]>>()

function labelIndex(doc: ArchDocument): Map<string, ID[]> {
  let index = labelIndexes.get(doc.nodes)
  if (!index) {
    index = new Map()
    for (const node of Object.values(doc.nodes)) {
      const key = nameKey(node.label)
      if (!key) continue
      const ids = index.get(key)
      if (ids) ids.push(node.id)
      else index.set(key, [node.id])
    }
    labelIndexes.set(doc.nodes, index)
  }
  return index
}

/** The shapes a name can mean: the shape with that id, else every shape with that label. */
export function shapesNamed(doc: ArchDocument, name: string): ID[] {
  if (Object.hasOwn(doc.nodes, name)) return [name]
  return labelIndex(doc).get(nameKey(name)) ?? []
}

/**
 * Works out what an event means for the diagram as it is now, or says in plain words why it cannot be shown.
 *
 * `from` / `to`: the connector between those two shapes. Several shapes may share a label (three "Agent"
 * clouds): the pair that actually has a connector wins. When the only connector runs the other way, the packet
 * rides it backwards, so a reply can be shown on the arrow that was drawn for the request.
 */
export function resolveFlowEvent(doc: ArchDocument, topology: FlowTopology, event: unknown): FlowEventResult {
  if (typeof event !== 'object' || event === null || Array.isArray(event)) {
    return { ok: false, problem: 'An event must be an object such as { "from": "A", "to": "B" }.' }
  }
  const fields = event as Record<string, unknown>
  const count = readCount(fields.count)
  const color = readColor(fields.color)
  const from = readName(fields.from)
  const to = readName(fields.to)
  const elsewhere = whyNotHere(doc, readName(fields.diagram))
  if (elsewhere !== null) return { ok: false, problem: elsewhere }

  if (from !== null && to !== null) {
    const starts = shapesNamed(doc, from)
    const ends = shapesNamed(doc, to)
    if (starts.length === 0) return { ok: false, problem: `No shape is called ${quoted(from)}.` }
    if (ends.length === 0) return { ok: false, problem: `No shape is called ${quoted(to)}.` }
    const forward = connectorBetween(topology, starts, ends)
    if (forward) return { ok: true, action: { kind: 'edge', edgeId: forward, reverse: false, count, color } }
    const backward = connectorBetween(topology, ends, starts)
    if (backward) return { ok: true, action: { kind: 'edge', edgeId: backward, reverse: true, count, color } }
    return { ok: false, problem: `No visible connector carries data between ${quoted(from)} and ${quoted(to)}.` }
  }

  const name = readName(fields.node)
  if (name !== null) {
    const shapes = shapesNamed(doc, name)
    if (shapes.length === 0) return { ok: false, problem: `No shape is called ${quoted(name)}.` }
    // Prefer a shape that has somewhere to send to; failing that, one the flow at least knows (it will pulse).
    const sender = shapes.find((id) => (topology.nodes.get(id)?.out.length ?? 0) > 0)
    const known = sender ?? shapes.find((id) => topology.nodes.has(id))
    if (!known) return { ok: false, problem: `${quoted(name)} has no visible connector that carries data.` }
    return { ok: true, action: { kind: 'node', nodeId: known, count, color } }
  }

  return { ok: false, problem: 'An event needs "from" and "to", or "node".' }
}

/** Why an event that names its diagram is not shown on the open one; null where it is, or where it names none. */
function whyNotHere(doc: ArchDocument, name: string | null): string | null {
  if (name === null) return null
  const open = doc.openDiagramId ?? null
  if (nameKey(name) === ROOT_DIAGRAM) return open === null ? null : 'The event is for the main diagram, which is not the open one.'
  const inside = Object.values(doc.diagrams ?? {})
  const meant = inside.some((sub) => sub.id === name) ? inside.filter((sub) => sub.id === name) : inside.filter((sub) => nameKey(sub.name) === nameKey(name))
  if (meant.length === 0) return `No diagram inside a shape is called ${quoted(name)}.`
  return meant.some((sub) => sub.id === open) ? null : `The event is for the diagram ${quoted(name)}, which is not the open one.`
}

function connectorBetween(topology: FlowTopology, starts: readonly ID[], ends: readonly ID[]): ID | null {
  for (const start of starts) {
    const node = topology.nodes.get(start)
    if (!node) continue
    for (const edgeId of node.out) {
      if (ends.includes(topology.edges.get(edgeId)!.to)) return edgeId
    }
  }
  return null
}
