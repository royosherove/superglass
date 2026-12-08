import type { ArchDocument, ID } from '../model/types'
import { bindingsOf, placesOf } from './binding'
import type { Binding } from './binding'
import { keysOf } from './keys'
import { conceptOfType } from './kinds'
import type { Seen } from './seen'
import { clash } from './words'

/**
 * THE ONE RULE (docs/live-aws.md, "The rule"): each thing an account says goes to the shape that stands for it,
 * and a call between two bound shapes is a hop. Pure. It answers SHAPES OF THE DOCUMENT and nothing of a view or
 * of a connector: which connector carries a hop is `hopOn`'s (hop.ts), which shown shape wears a hidden one is
 * `wornBy`'s (shown.ts). A name is never guessed here.
 */
export type Routed =
  /** `part`: a thing with no shape of its own, on its whole (a gateway's tool that is not drawn). */
  | { to: 'shape'; shape: ID; how: 'bound' | 'part' }
  /** A call between two shapes, the caller first. `client`: read from a request's first span, which no client wrote. */
  | { to: 'hop'; from: ID; target: ID; how: 'call' | 'client' }
  /** On no shape, under the key it would be bound by. `lit`: the bound shape that called it. `why`: a clash. */
  | { to: 'off'; key: string; concept: string | null; why?: string; lit?: ID }

/** One shape's claim on a key, with how much its binding writes out. */
interface Claim {
  shape: ID
  written: number
}

/** Made once for a revision of the document: every binding of every shape, by its keys. */
export interface BoundMap {
  exact: ReadonlyMap<string, readonly Claim[]>
  /** ARNs that end in `*`: each claims every key that begins as it does. */
  open: ReadonlyArray<Claim & { begins: string }>
  /** Tools of a gateway: each claims every tool whose name begins with its own. */
  tools: ReadonlyArray<Claim & { begins: string }>
  /** For a shape, the shapes bound `client` that a connector of the document joins to it. */
  clients: ReadonlyMap<ID, readonly ID[]>
  /** For a bound shape, its id as the engine has it in a run. */
  stations: ReadonlyMap<ID, string>
  /** For a bound shape, the text on it. */
  labels: ReadonlyMap<ID, string>
}

export function boundMap(doc: ArchDocument): BoundMap {
  const exact = new Map<string, Claim[]>()
  const open: Array<Claim & { begins: string }> = []
  const tools: Array<Claim & { begins: string }> = []
  const callers = new Set<ID>()
  const stations = new Map<ID, string>()
  const labels = new Map<ID, string>()
  const claim = (shape: ID, binding: Binding): void => {
    const written = binding.text.length
    if (binding.form === 'client') callers.add(shape)
    else if (binding.form === 'tool') tools.push({ shape, written, begins: binding.name })
    else if (binding.form === 'arn' && binding.open) open.push({ shape, written, begins: binding.text })
    for (const key of keysOf(binding)) exact.set(key, [...(exact.get(key) ?? []), { shape, written }])
  }
  const { places, shapes } = placesOf(doc)
  for (const { node, station } of shapes) {
    const bindings = bindingsOf(node)
    if (bindings.length === 0) continue
    stations.set(node.id, station)
    labels.set(node.id, node.label)
    for (const binding of bindings) claim(node.id, binding)
  }
  const clients = new Map<ID, ID[]>()
  for (const { content } of places) {
    for (const edge of Object.values(content.edges)) {
      for (const [caller, called] of [[edge.source.nodeId, edge.target.nodeId], [edge.target.nodeId, edge.source.nodeId]]) {
        if (callers.has(caller) && !clients.get(called)?.includes(caller)) clients.set(called, [...(clients.get(called) ?? []), caller])
      }
    }
  }
  return { exact, open, tools, clients, stations, labels }
}

/** Who a set of claims goes to: one shape, several that claim alike, or nobody. */
type Claimed = { shape: ID } | { clash: number } | null

/** The claim with the most written out wins; two shapes with as much written out are a clash: never a guess between two. */
function settle(claims: readonly Claim[]): Claimed {
  const best = new Map<ID, number>()
  for (const { shape, written } of claims) best.set(shape, Math.max(best.get(shape) ?? 0, written))
  if (best.size === 0) return null
  const most = Math.max(...best.values())
  const winners = [...best].filter(([, written]) => written === most)
  return winners.length === 1 ? { shape: winners[0][0] } : { clash: winners.length }
}

/** The shape that stands for a thing with these keys. */
export function shapeFor(keys: readonly string[], map: BoundMap): Claimed {
  return settle(keys.flatMap((key) => [...(map.exact.get(key) ?? []), ...map.open.filter((claim) => key.startsWith(claim.begins))]))
}

const isShape = (claimed: Claimed): claimed is { shape: ID } => claimed !== null && 'shape' in claimed
const isClash = (claimed: Claimed): claimed is { clash: number } => claimed !== null && 'clash' in claimed

export function route(seen: Seen, map: BoundMap): Routed {
  const at = shapeFor(seen.at, map)
  const off = (key: string, more?: Pick<Routed & { to: 'off' }, 'why' | 'lit'>): Routed => ({ to: 'off', key, concept: conceptOfType(seen.type), ...more })
  const clashed = (key: string, several: { clash: number }): Routed => off(key, { why: clash(several.clash) })
  /** Where it happened and nothing more: its shape, a clash, or off the drawing. */
  const alone = (): Routed => (isShape(at) ? { to: 'shape', shape: at.shape, how: 'bound' } : isClash(at) ? clashed(seen.at[0], at) : off(seen.at[0] ?? seen.calls[0] ?? ''))

  // A log line or a metric lights a shape and never a hop.
  if (seen.source !== 'span') return alone()

  // A gateway's call of a tool: to the tool's shape, else the tool is a part of the gateway.
  if (seen.tool !== '') {
    const tool = settle(map.tools.filter((claim) => seen.tool.startsWith(claim.begins)))
    if (isClash(tool)) return clashed(`tool:${seen.tool}`, tool)
    if (isShape(at)) return isShape(tool) ? { to: 'hop', from: at.shape, target: tool.shape, how: 'call' } : { to: 'shape', shape: at.shape, how: 'part' }
    return isShape(tool) ? { to: 'shape', shape: tool.shape, how: 'bound' } : alone()
  }

  // A call: a hop between two bound shapes; the called shape alone where the caller is on none; off the
  // drawing, with the caller lit, where the called thing is on none.
  if (seen.calls.length > 0) {
    const called = shapeFor(seen.calls, map)
    if (isClash(called)) return clashed(seen.calls[0], called)
    if (isShape(called)) return isShape(at) && at.shape !== called.shape ? { to: 'hop', from: at.shape, target: called.shape, how: 'call' } : { to: 'shape', shape: called.shape, how: 'bound' }
    return isShape(at) ? off(seen.calls[0], { lit: at.shape }) : alone()
  }

  // The first span of a request at a bound shape: the call of the ONE shape bound `client` that is joined to it.
  if (isShape(at) && seen.parent === '') {
    const callers = map.clients.get(at.shape) ?? []
    if (callers.length === 1) return { to: 'hop', from: callers[0], target: at.shape, how: 'client' }
  }
  return alone()
}
