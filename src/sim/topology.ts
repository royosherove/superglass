import type { RoutedEdge } from '../geometry/routeTypes'
import { backgroundOf } from '../model/backgroundOf'
import { NODE_ROUTINGS } from '../model/choices'
import { isDark, resolvePacketColor } from '../model/colors'
import { DEFAULT_EDGE_FLOW, DEFAULT_NODE_SIM, DEFAULT_SETTINGS, resolveEdgeFlow, resolveNodeSim } from '../model/defaults'
import { visibleEdges } from '../model/layers'
import type { ArchDocument, Color, EdgeItem, ID, NodeRole, NodeRouting, ShapeKind } from '../model/types'
import { autoColours, autoList } from '../workMark/auto'
import { bandsInRun, barsInRun } from './sankeyRun'
import type { BandPlaying } from './sankeyRun'

/**
 * The flow graph the simulation runs on: the visible, flow-enabled connectors and the shapes they touch,
 * with every "auto" already decided and every number already made safe.
 *
 * Pure data, no three.js and no React: the engine and its tests only ever see this.
 */

/** What a shape does with data once 'auto' has been resolved. */
export type FlowRole = Exclude<NodeRole, 'auto'>

export interface FlowNode {
  id: ID
  role: FlowRole
  /** Packets per second it emits while it is a source. */
  rate: number
  /** Seconds a packet dwells here before moving on. */
  delay: number
  routing: NodeRouting
  /** Flow connectors leaving this shape, in document order. */
  out: ID[]
  /** Flow connectors arriving at this shape, in document order. */
  in: ID[]
  /** The colour of what leaves this shape, on every connector from here on, where the shape is marked (`NodeItem.mark`). */
  mark: Color | null
  /**
   * The colour Auto gives what leaves this shape: a starting point with no mark, where data starts at two or
   * more shapes (workMark/auto.ts). Null for every other shape.
   */
  auto: Color | null
}

export interface FlowEdge {
  id: ID
  from: ID
  to: ID
  /** Length of the drawn route in world units. */
  length: number
  /** World units per second, before the global multiplier. */
  speed: number
  /** Relative likelihood of being picked by 'random' routing. */
  weight: number
  /** Packet colour, already resolved. */
  color: Color
  /** True where a person set this connector's packet colour: a dot has it here, whatever colour Auto gave it. */
  ownColor: boolean
  /** Packet radius in world units. */
  size: number
  /** True for a band of a Sankey: its weight is its amount, as a share of the largest of its Sankey. */
  band: boolean
}

/** A colour that data wears as it comes into a diagram from the diagram above (comesIn.ts). */
export interface BroughtIn {
  color: Color
  /** The name of the shape where that data starts, in a diagram above. */
  from: string
  /** Its place among the lines of the block of the diagram above: what comes in is listed in that order. */
  place: number
}

export interface FlowSettings {
  /** Global time multiplier. */
  speed: number
  /** Most packets allowed to be alive at once. */
  maxPackets: number
  seed: number
}

export interface FlowTopology extends FlowSettings {
  nodes: ReadonlyMap<ID, FlowNode>
  edges: ReadonlyMap<ID, FlowEdge>
  /** Shapes that emit on their own (role source, a rate above zero, at least one way out), in document order. */
  sources: readonly ID[]
  /**
   * The colours that come in from outside, by the starting point at which they come in: what starts there
   * wears them one after the other. Only where the diagram is inside a shape and something comes in.
   */
  comesIn?: ReadonlyMap<ID, readonly BroughtIn[]>
}

/** Bounds that keep a typo in a document from stalling the frame loop. */
export const FLOW_LIMITS = {
  /** Packets per second from one source. */
  maxRate: 100,
  /** Seconds a shape may hold a packet. */
  maxDelay: 600,
  /** Global speed multiplier. */
  maxMultiplier: 16,
  maxPackets: 20000,
  /** World units per second along a connector. */
  maxEdgeSpeed: 100000,
  minPacketSize: 0.5,
  maxPacketSize: 200,
} as const

export interface FlowNodeSpec {
  id: ID
  role?: NodeRole
  rate?: number
  delay?: number
  routing?: NodeRouting
  /** The colour of the shape's mark for what leaves it, where it has one. */
  mark?: Color
  /** The colour that what starts at the shape wears where nobody marked it: the fill of a bar of a Sankey. */
  own?: Color
  /** Only used to pick which shape starts a closed loop that nothing feeds. */
  kind?: ShapeKind
  x?: number
  z?: number
}

export interface FlowEdgeSpec {
  id: ID
  from: ID
  to: ID
  length: number
  speed?: number
  weight?: number
  color?: Color
  /** A person set `color` for this connector's packets. */
  ownColor?: boolean
  size?: number
  /** The connector is a band of a Sankey, and `weight` its amount as a share. */
  band?: boolean
}

function bounded(value: number | undefined, fallback: number, min: number, max: number): number {
  const v = typeof value === 'number' && Number.isFinite(value) ? value : fallback
  return Math.max(min, Math.min(max, v))
}

/**
 * Builds a topology from plain descriptions of shapes and connectors.
 * Shapes no connector touches are left out; connectors that cannot carry data (missing end, no speed) are too.
 * `darkCanvas` says which colours Auto hands the starting points (workMark/auto.ts): those of a dark canvas, or,
 * as where no canvas is said, those of a light one. `broughtIn`: what comes into the diagram from outside, by
 * the shape at which it comes in (comesIn.ts); it is kept where that shape is a starting point with no mark.
 */
export function assembleTopology(
  nodeSpecs: readonly FlowNodeSpec[],
  edgeSpecs: readonly FlowEdgeSpec[],
  settings: Partial<FlowSettings> = {},
  darkCanvas = false,
  broughtIn: ReadonlyMap<ID, readonly BroughtIn[]> = new Map(),
): FlowTopology {
  const specs = new Map<ID, FlowNodeSpec>()
  const order = new Map<ID, number>()
  for (const spec of nodeSpecs) {
    if (specs.has(spec.id)) continue
    order.set(spec.id, specs.size)
    specs.set(spec.id, spec)
  }

  const edges = new Map<ID, FlowEdge>()
  const touched = new Set<ID>()
  for (const spec of edgeSpecs) {
    if (edges.has(spec.id) || !specs.has(spec.from) || !specs.has(spec.to)) continue
    const speed = spec.speed ?? DEFAULT_EDGE_FLOW.speed
    // A connector with no speed carries nothing: a packet on it would never arrive.
    if (!Number.isFinite(speed) || speed <= 0 || !Number.isFinite(spec.length)) continue
    edges.set(spec.id, {
      id: spec.id,
      from: spec.from,
      to: spec.to,
      length: Math.max(0, spec.length),
      speed: Math.min(speed, FLOW_LIMITS.maxEdgeSpeed),
      weight: bounded(spec.weight, DEFAULT_EDGE_FLOW.weight, 0, 1e6),
      color: spec.color ?? '#ffffff',
      ownColor: spec.ownColor === true,
      size: bounded(spec.size, DEFAULT_EDGE_FLOW.size, FLOW_LIMITS.minPacketSize, FLOW_LIMITS.maxPacketSize),
      band: spec.band === true,
    })
    touched.add(spec.from)
    touched.add(spec.to)
  }

  const nodes = new Map<ID, FlowNode>()
  for (const spec of specs.values()) {
    if (!touched.has(spec.id)) continue
    nodes.set(spec.id, {
      id: spec.id,
      role: 'process',
      rate: bounded(spec.rate, DEFAULT_NODE_SIM.rate, 0, FLOW_LIMITS.maxRate),
      delay: bounded(spec.delay, DEFAULT_NODE_SIM.delay, 0, FLOW_LIMITS.maxDelay),
      routing: spec.routing && NODE_ROUTINGS.includes(spec.routing) ? spec.routing : DEFAULT_NODE_SIM.routing,
      out: [],
      in: [],
      mark: spec.mark ?? null,
      auto: null,
    })
  }
  for (const edge of edges.values()) {
    nodes.get(edge.from)!.out.push(edge.id)
    nodes.get(edge.to)!.in.push(edge.id)
  }

  const wantsAuto = (id: ID): boolean => (specs.get(id)!.role ?? 'auto') === 'auto'
  for (const node of nodes.values()) {
    const wanted = specs.get(node.id)!.role ?? 'auto'
    if (wanted === 'source' || wanted === 'process' || wanted === 'sink') node.role = wanted
    else node.role = node.in.length === 0 ? 'source' : node.out.length === 0 ? 'sink' : 'process'
  }
  startClosedLoops(nodes, edges, wantsAuto, (id) => {
    const spec = specs.get(id)!
    return {
      person: spec.kind === 'person' || spec.kind === 'actor',
      reading: (spec.x ?? 0) + (spec.z ?? 0),
      order: order.get(id)!,
    }
  })

  const sources: ID[] = []
  for (const node of nodes.values()) {
    if (node.role === 'source' && node.rate > 0 && node.out.length > 0) sources.push(node.id)
  }
  // Where data starts at two or more shapes, each starting point with no mark colours what leaves it by itself;
  // not where every connector has a packet colour of its own, since no dot could wear such a colour there.
  let plain = false
  for (const edge of edges.values()) plain ||= !edge.ownColor
  const marks = new Map<ID, Color>()
  for (const node of nodes.values()) if (node.mark !== null) marks.set(node.id, node.mark)
  // What comes in from outside is worn where data starts, under a mark by hand as Auto's colour is.
  const comesIn = new Map<ID, readonly BroughtIn[]>()
  if (plain) {
    for (const id of sources) {
      const brought = broughtIn.get(id)
      if (brought && brought.length > 0 && !marks.has(id)) comesIn.set(id, brought)
    }
    const own = new Map<ID, Color>()
    for (const id of sources) {
      const colour = specs.get(id)!.own
      if (colour !== undefined) own.set(id, colour)
    }
    for (const [id, colour] of autoColours(sources, marks, autoList(darkCanvas), comesIn, own)) nodes.get(id)!.auto = colour
  }

  return {
    nodes,
    edges,
    sources,
    ...(comesIn.size > 0 ? { comesIn } : {}),
    speed: bounded(settings.speed, DEFAULT_SETTINGS.sim.speed, 0, FLOW_LIMITS.maxMultiplier),
    maxPackets: Math.floor(bounded(settings.maxPackets, DEFAULT_SETTINGS.sim.maxPackets, 0, FLOW_LIMITS.maxPackets)),
    seed: typeof settings.seed === 'number' && Number.isFinite(settings.seed) ? settings.seed : DEFAULT_SETTINGS.sim.seed,
  }
}

interface StarterHints {
  person: boolean
  /** x + z: small means top-left, where a diagram usually begins. */
  reading: number
  order: number
}

/**
 * "Auto" makes a shape a source when nothing flows into it. A closed loop (client ⇄ server, a ring of services)
 * has no such shape, so pressing Play would show nothing at all. For every loop that nothing outside feeds and
 * that has no source of its own, one of its auto shapes is made the starter: a person if there is one, else the
 * shape with the fewest inbound connectors, else the one nearest the top-left, else the first drawn.
 */
function startClosedLoops(
  nodes: Map<ID, FlowNode>,
  edges: Map<ID, FlowEdge>,
  wantsAuto: (id: ID) => boolean,
  hints: (id: ID) => StarterHints,
): void {
  for (const group of stronglyConnected(nodes, edges)) {
    const members = new Set(group)
    const isLoop = group.length > 1 || nodes.get(group[0])!.out.some((id) => edges.get(id)!.to === group[0])
    if (!isLoop) continue
    let fed = false
    let hasSource = false
    for (const id of group) {
      const node = nodes.get(id)!
      if (node.role === 'source') hasSource = true
      if (node.in.some((edgeId) => !members.has(edges.get(edgeId)!.from))) fed = true
    }
    if (fed || hasSource) continue
    let best: ID | null = null
    let bestHints: StarterHints | null = null
    for (const id of group) {
      if (!wantsAuto(id)) continue
      const h = hints(id)
      if (!bestHints || betterStarter(h, nodes.get(id)!, bestHints, nodes.get(best!)!)) {
        best = id
        bestHints = h
      }
    }
    if (best) nodes.get(best)!.role = 'source'
  }
}

function betterStarter(a: StarterHints, aNode: FlowNode, b: StarterHints, bNode: FlowNode): boolean {
  if (a.person !== b.person) return a.person
  if (aNode.in.length !== bNode.in.length) return aNode.in.length < bNode.in.length
  if (a.reading !== b.reading) return a.reading < b.reading
  return a.order < b.order
}

/** Tarjan's strongly connected components, without recursion (a long chain must not overflow the stack). */
function stronglyConnected(nodes: Map<ID, FlowNode>, edges: Map<ID, FlowEdge>): ID[][] {
  const index = new Map<ID, number>()
  const low = new Map<ID, number>()
  const onStack = new Set<ID>()
  const stack: ID[] = []
  const groups: ID[][] = []
  let counter = 0

  const visit = (id: ID): void => {
    index.set(id, counter)
    low.set(id, counter)
    counter++
    stack.push(id)
    onStack.add(id)
  }

  for (const root of nodes.keys()) {
    if (index.has(root)) continue
    visit(root)
    const work: Array<{ id: ID; next: number }> = [{ id: root, next: 0 }]
    while (work.length > 0) {
      const frame = work[work.length - 1]
      const out = nodes.get(frame.id)!.out
      if (frame.next < out.length) {
        const to = edges.get(out[frame.next++])!.to
        if (!index.has(to)) {
          visit(to)
          work.push({ id: to, next: 0 })
        } else if (onStack.has(to)) {
          low.set(frame.id, Math.min(low.get(frame.id)!, index.get(to)!))
        }
        continue
      }
      work.pop()
      const parent = work[work.length - 1]
      if (parent) low.set(parent.id, Math.min(low.get(parent.id)!, low.get(frame.id)!))
      if (low.get(frame.id) === index.get(frame.id)) {
        const group: ID[] = []
        let id: ID
        do {
          id = stack.pop()!
          onStack.delete(id)
          group.push(id)
        } while (id !== frame.id)
        groups.push(group)
      }
    }
  }
  return groups
}

/** Whether the routing of the shape a connector leaves can ever pick it. */
function canBeTaken(edge: FlowEdge, nodes: ReadonlyMap<ID, FlowNode>, edges: ReadonlyMap<ID, FlowEdge>): boolean {
  const from = nodes.get(edge.from)!
  if (from.out.length <= 1 || from.routing !== 'random' || edge.weight > 0) return true
  // 'random' never picks a weight of zero, unless every way out has one: then the choice is even.
  return from.out.every((id) => !(edges.get(id)!.weight > 0))
}

/**
 * The shapes from which no packet can reach a place where a journey ends (a sink, or a shape with no way out):
 * whatever gets to one of them can only go round and round. A request / response pair that something outside
 * feeds is the usual case (user → API ⇄ database), a ring of services another.
 *
 * The shapes of a loop that has a way out are not among them, as long as the routing can take it: a connector
 * that 'random' routing never picks (a weight of zero beside heavier ones) is not a way out.
 */
export function closedShapes(topology: Pick<FlowTopology, 'nodes' | 'edges'>): ReadonlySet<ID> {
  const { nodes, edges } = topology
  // Walk back from every end: each shape reached this way has a way to it.
  const open = new Set<ID>()
  const work: ID[] = []
  for (const node of nodes.values()) {
    if (node.role !== 'sink' && node.out.length > 0) continue
    open.add(node.id)
    work.push(node.id)
  }
  while (work.length > 0) {
    for (const edgeId of nodes.get(work.pop()!)!.in) {
      const edge = edges.get(edgeId)!
      if (open.has(edge.from) || !canBeTaken(edge, nodes, edges)) continue
      open.add(edge.from)
      work.push(edge.from)
    }
  }
  const closed = new Set<ID>()
  for (const id of nodes.keys()) if (!open.has(id)) closed.add(id)
  return closed
}

/** A topology with nothing in it (before a document is loaded, or when nothing can flow). */
export const EMPTY_TOPOLOGY: FlowTopology = assembleTopology([], [])

/**
 * The flow graph of a document: its visible connectors that have data flow turned on and a route,
 * and the shapes at their ends.
 *
 * `carries` can rule further connectors out for reasons the document does not hold: the stage is showing only
 * some of the shapes, or the connector is still drawing itself (see `runtime.ts`). `comesIn`: what comes into
 * the diagram from outside (comesIn.ts).
 *
 * A band of a Sankey plays by its amount and a bar by what leaves it, in the place of the flow they store
 * (./sankeyRun.ts). A drawing in which a band plays is assembled twice: the pace of a Sankey needs to know
 * where the other dots start before its bars have a rate, and the first graph, in which no bar sends, says so.
 */
export function buildTopology(
  doc: ArchDocument,
  routes: Pick<ReadonlyMap<ID, Pick<RoutedEdge, 'length'>>, 'get'>,
  carries?: (edge: EdgeItem) => boolean,
  comesIn?: ReadonlyMap<ID, readonly BroughtIn[]>,
): FlowTopology {
  const edgeSpecs: FlowEdgeSpec[] = []
  const touched = new Set<ID>()
  const bands = bandsInRun(doc)
  const playing: BandPlaying[] = []
  for (const edge of visibleEdges(doc)) {
    const flow = resolveEdgeFlow(edge)
    const route = routes.get(edge.id)
    if (!flow.enabled || !route || (carries && !carries(edge))) continue
    const color = resolvePacketColor(edge, doc)
    const band = bands.get(edge.id)
    edgeSpecs.push({
      id: edge.id,
      from: edge.source.nodeId,
      to: edge.target.nodeId,
      length: route.length,
      speed: flow.speed,
      weight: flow.weight,
      color,
      // The packet colour is the one a person set where it is the connector's own value, not the line's colour.
      ownColor: color === edge.flow?.color,
      size: flow.size,
      ...band?.plays,
    })
    if (band) playing.push({ sankey: band.sankey, from: edge.source.nodeId, to: edge.target.nodeId, amount: band.amount, length: route.length })
    touched.add(edge.source.nodeId)
    touched.add(edge.target.nodeId)
  }

  // Shapes in document order, so the simulation does not depend on the order connectors were drawn in.
  const nodeSpecs: FlowNodeSpec[] = []
  for (const node of Object.values(doc.nodes)) {
    if (!touched.has(node.id)) continue
    const sim = resolveNodeSim(node)
    nodeSpecs.push({
      id: node.id,
      role: sim.role,
      rate: sim.rate,
      delay: sim.delay,
      routing: sim.routing,
      mark: node.mark?.color,
      kind: node.kind,
      x: node.position.x,
      z: node.position.z,
    })
  }
  const assembled = (bars?: ReadonlyMap<ID, Partial<FlowNodeSpec>>): FlowTopology =>
    assembleTopology(bars ? nodeSpecs.map((spec) => ({ ...spec, ...bars.get(spec.id) })) : nodeSpecs, edgeSpecs, doc.settings.sim, isDark(backgroundOf(doc)), comesIn)
  if (playing.length === 0) return assembled()
  const silent = new Map<ID, Partial<FlowNodeSpec>>()
  for (const { from, to } of playing) for (const bar of [from, to]) silent.set(bar, { rate: 0 })
  return assembled(barsInRun(doc, playing, assembled(silent)))
}
