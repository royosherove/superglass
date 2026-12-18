import { zoneOfNode } from '../model/factory'
import { footprintBounds } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import type { ArchDocument, DiagramContent, EdgeItem, ID, NodeItem, Vec2, Vec3 } from '../model/types'
import { sampleCubic } from './path'
import type { RoutedEdge } from './routeTypes'

/**
 * Cables: where a drawing says `settings.bundles`, three or more curved connectors of one look that join the
 * same two areas are drawn side by side on one straight trunk. Each stays the route of its own connector (a
 * strand): it leaves its shape as the router led it, up to its gate, bends by one smooth stretch into its lane,
 * runs along the trunk and parts the same way at the other end. A strand keeps the id, the sides, the two corner
 * points and the first and last sample of the router's route; only what follows the drawn line is new.
 *
 * An area is the outermost zone that stands over an end's shape and not over the other end's shape, and the
 * shape itself where there is none.
 */

/** The numbers of the lay. */
export const CABLE = Object.freeze({
  /** The fewest strands that make a cable, and the most that one holds: the first in the document's order. */
  least: 3,
  most: 12,
  /** Two lanes lie this far apart at the least, and `overWidth` more than the width of a strand. */
  lane: 4,
  overWidth: 1.5,
  /** A strand keeps the router's line for this far along it at the least. */
  gate: 16,
  /**
   * The middles of the gates at the two areas lie this far apart at the least, and no nearer than the gates of
   * either area lie apart across the trunk: nearer, the strands would have to turn too sharply and no cable is laid.
   */
  apart: 120,
  /** The stretch from a gate into a lane: this many times as long as the gates lie apart across the trunk, within these bounds. */
  fan: Object.freeze({ ofSpread: 1.5, least: 40, ofWay: 1 / 3 }),
  /** What is looked at: the first curved connectors of a drawing, a layer of no more zones, zones no deeper inside each other. */
  candidates: 2000,
  zonesOfLayer: 200,
  deep: 8,
})

/** What the router hands in, so that each of its concepts keeps its one place. */
export interface CableHands {
  /** True where a stretch of the connector's line would pass through a shape that the connector goes round. */
  blocks(edge: EdgeItem, stretch: readonly Vec2[]): boolean
  /** The route of `edge` along `samples`: of `was` it keeps the id, the sides and the corner points. `labelAt`: where its text stands unless a person put it elsewhere. */
  along(edge: EdgeItem, was: RoutedEdge, samples: Vec3[], labelAt: Vec3): RoutedEdge
  /** What `blocks` reads beside the connector and the stretch: for the same object it is asked once a strand. */
  around: object
  /** Asked before each connector looked at and before each strand laid, for an asker that must not work past a bound: what it throws ends the laying. */
  whileWorking?(): void
  /** Counted where one is handed: the connectors looked at, the curved ones among them, and the zones asked about. */
  tally?: { looks: number; candidates: number; zones: number }
}

type PlanSide = 'n' | 's' | 'e' | 'w'
const PLAN_SIDES: ReadonlySet<string> = new Set<PlanSide>(['n', 's', 'e', 'w'])

/** One end of a strand as its cable sees it: where it leaves the router's line, and which way it travels there, away from its shape. */
interface Gate {
  /** How far along the route from this end. */
  at: number
  point: Vec2
  away: Vec2
}

interface Strand {
  edge: EdgeItem
  route: RoutedEdge
  /** True where the connector runs from the second area to the first. */
  turned: boolean
  /** The gate at the first area and at the second. */
  first: Gate
  second: Gate
}

/** The zones of one layer: the content that `zoneOfNode` is asked with, and the zones over each node asked about so far, by the node's own object. */
interface LayerZones {
  list: readonly NodeItem[]
  content: DiagramContent
  over: WeakMap<NodeItem, readonly NodeItem[] | null>
}

type Zones = Map<ID, LayerZones>

const zonesOfNodes = new WeakMap<Record<ID, NodeItem>, Zones>()
/** The zones last made for a drawing with these layers: a step of a drag is a new record of shapes with the same layers. */
const zonesOfLayers = new WeakMap<ArchDocument['layers'], Zones>()

/**
 * The zones of a drawing by their layer. A layer whose zones are the very objects they were when a drawing with
 * the same layers was last asked keeps what it knew: a shape that stands still while others are dragged is
 * asked for its zones once, and a shape that moved is another object and is asked again. So whoever changes a
 * shape or a zone hands in a new object for it, as every step of the store does: one that is changed in place
 * keeps the zones it had.
 */
function zonesOf(doc: ArchDocument): Zones {
  let zones = zonesOfNodes.get(doc.nodes)
  if (!zones) {
    const lists = new Map<ID, NodeItem[]>()
    for (const node of Object.values(doc.nodes)) {
      if (node.kind !== 'zone') continue
      const list = lists.get(node.layerId)
      if (list) list.push(node)
      else lists.set(node.layerId, [node])
    }
    const before = zonesOfLayers.get(doc.layers)
    zones = new Map()
    for (const [layer, list] of lists) {
      const was = before?.get(layer)
      const kept = was && was.content.groundLayerId === doc.groundLayerId && was.list.length === list.length && was.list.every((zone, i) => zone === list[i])
      const nodes = Object.fromEntries(list.map((zone) => [zone.id, zone]))
      zones.set(layer, kept ? was : { list, content: { layers: doc.layers, groundLayerId: doc.groundLayerId, nodes, edges: {}, views: [] }, over: new WeakMap() })
    }
    zonesOfNodes.set(doc.nodes, zones)
    zonesOfLayers.set(doc.layers, zones)
  }
  return zones
}

const NO_ZONES: readonly NodeItem[] = []

/** The zones over a node, the nearest first. Null where they lie deeper inside each other than is looked at. */
function zonesOver(zones: Zones, node: NodeItem, tally: CableHands['tally']): readonly NodeItem[] | null {
  const layer = zones.get(node.layerId)
  if (!layer) return NO_ZONES
  const known = layer.over.get(node)
  if (known !== undefined) return known
  let chain: NodeItem[] | null = []
  for (let at = node; chain; ) {
    if (tally) tally.zones += layer.list.length
    const zone = zoneOfNode(layer.content, at)
    if (!zone) break
    if (chain.length >= CABLE.deep) chain = null
    else chain.push((at = zone))
  }
  layer.over.set(node, chain)
  return chain
}

/** The area of the end at `node`: the outermost zone over it that is neither the other end's shape nor over it. */
function areaOf(node: NodeItem, over: readonly NodeItem[], other: NodeItem, overOther: readonly NodeItem[]): NodeItem {
  let area = node
  for (const zone of over) {
    if (zone === other || overOther.includes(zone)) break
    area = zone
  }
  return area
}

function outside(room: Rect2, p: Vec2): boolean {
  return p.x < room.minX || p.x > room.maxX || p.z < room.minZ || p.z > room.maxZ
}

function unit(x: number, z: number): Vec2 | null {
  const length = Math.hypot(x, z)
  return length > 1e-9 ? { x: x / length, z: z / length } : null
}

function between(p: Vec3, q: Vec3): number {
  return Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z)
}

/**
 * The gate of a route at one of its ends: the first place that is out of the room of the end's area and
 * `CABLE.gate` along. Null where the route never leaves the room.
 */
function gateOf(route: RoutedEdge, fromTarget: boolean, room: Rect2): Gate | null {
  const samples = route.samples
  const last = samples.length - 1
  const sample = (i: number): Vec3 => samples[fromTarget ? last - i : i]
  let walked = 0
  let left: number | null = outside(room, sample(0)) ? 0 : null
  for (let i = 1; i <= last && left === null; i++) {
    const p = sample(i - 1)
    const q = sample(i)
    const piece = between(p, q)
    if (outside(room, q)) {
      // Where the piece leaves the room: halved a few times, which is near enough for a place on a line.
      let low = 0
      let high = 1
      for (let k = 0; k < 12; k++) {
        const mid = (low + high) / 2
        if (outside(room, { x: p.x + (q.x - p.x) * mid, z: p.z + (q.z - p.z) * mid })) high = mid
        else low = mid
      }
      left = walked + piece * high
    }
    walked += piece
  }
  if (left === null) return null
  const at = Math.max(CABLE.gate, left)
  if (!(at < route.length)) return null
  const share = fromTarget ? 1 - at / route.length : at / route.length
  const point = route.pointAt(share)
  const travel = route.tangentAt(share)
  const away = unit(fromTarget ? -travel.x : travel.x, fromTarget ? -travel.z : travel.z)
  return away && { at, point: { x: point.x, z: point.z }, away }
}

/**
 * What a strand was last laid as, by the router's route it was laid from: the same lay answers the same object.
 * `blockedIn`: whether its new stretch passes through a shape, by the surroundings that were asked.
 */
interface Laid {
  key: string
  stretch: readonly Vec2[]
  strand: RoutedEdge
  blockedIn: WeakMap<object, boolean>
}

const laidByRoute = new WeakMap<RoutedEdge, Laid>()

/** What a cable says of one of its strands, for whoever draws the strands of a cable alike. */
export interface CableOfStrand {
  /** The same for every strand of the cable: the least id of the connectors that it is laid for. */
  seed: ID
  /** The lane of the strand, counted across the trunk from nought. */
  lane: number
  /** True where the strand runs against the trunk: from the second area to the first. */
  turned: boolean
  /** Where the trunk begins and where it ends along the strand, as seen from above, from its first sample. */
  from: number
  to: number
}

const cableByStrand = new WeakMap<RoutedEdge, CableOfStrand>()

/** The cable of a route that is a strand as it was last laid; nothing for every other route. */
export function cableOf(route: RoutedEdge): CableOfStrand | undefined {
  return cableByStrand.get(route)
}

function lengthOf(points: readonly Vec2[], from: number, to: number): number {
  let length = 0
  for (let i = from + 1; i <= to; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z)
  return length
}

/** The place `along` the plan line from its point `from`, walking towards its end, or backwards where `back`. */
function placeAlong(points: readonly Vec2[], from: number, along: number, back: boolean): Vec2 {
  const step = back ? -1 : 1
  let left = along
  for (let i = from; i + step >= 0 && i + step < points.length; i += step) {
    const p = points[i]
    const q = points[i + step]
    const piece = Math.hypot(q.x - p.x, q.z - p.z)
    if (piece >= left && piece > 0) return { x: p.x + ((q.x - p.x) * left) / piece, z: p.z + ((q.z - p.z) * left) / piece }
    left -= piece
  }
  return points[back ? 0 : points.length - 1]
}

/**
 * One end's half of a strand's line, from its shape to its lane on the trunk: the router's own line to the
 * gate, then the smooth stretch. `own`: how many of its points are the router's.
 */
function halfOf(route: RoutedEdge, fromTarget: boolean, gate: Gate, lane: Vec2, onward: Vec2): { points: Vec2[]; own: number } {
  const samples = route.samples
  const last = samples.length - 1
  const half: Vec2[] = []
  let walked = 0
  for (let i = 0; i <= last; i++) {
    const p = samples[fromTarget ? last - i : i]
    if (i > 0) walked += between(samples[fromTarget ? last - i + 1 : i - 1], p)
    if (walked > gate.at - 1e-6) break
    half.push({ x: p.x, z: p.z })
  }
  const own = half.length
  const reach = Math.hypot(lane.x - gate.point.x, lane.z - gate.point.z) * 0.4
  const fan = sampleCubic(
    { x: gate.point.x, y: 0, z: gate.point.z },
    { x: gate.point.x + gate.away.x * reach, y: 0, z: gate.point.z + gate.away.z * reach },
    { x: lane.x - onward.x * reach, y: 0, z: lane.z - onward.z * reach },
    { x: lane.x, y: 0, z: lane.z },
  )
  for (const p of fan) half.push({ x: p.x, z: p.z })
  return { points: half, own }
}

/**
 * The routes of a drawing with its cables laid. Where the drawing does not say `settings.bundles`, and where it
 * lays no cable, the answer is `routes` itself; else a Map in the same order in which every connector outside a
 * cable has the very route object it had, and each strand a route of its own, the same object for as long as it
 * is laid the same way from the same route.
 */
export function withCables(doc: ArchDocument, routes: Map<ID, RoutedEdge>, hands: CableHands): Map<ID, RoutedEdge> {
  if (doc.settings.bundles !== true) return routes
  const tally = hands.tally
  let zones: Zones | null = null
  /** The cables that may be: by the layer and the two areas, then by the look, each list in the document's order. */
  const pairs = new Map<string, Map<string, Strand[]>>()
  let candidates = 0
  for (const edge of Object.values(doc.edges)) {
    hands.whileWorking?.()
    if (tally) tally.looks++
    if (edge.routing !== 'curved') continue
    if (candidates >= CABLE.candidates) break
    candidates++
    if (tally) tally.candidates++
    if (edge.waypoints?.length || edge.source.inside !== undefined || edge.target.inside !== undefined) continue
    if (edge.source.nodeId === edge.target.nodeId) continue
    const route = routes.get(edge.id)
    if (!route || route.reach !== undefined || route.points.length !== 2 || route.samples.length < 2) continue
    if (!PLAN_SIDES.has(route.sourceSide) || !PLAN_SIDES.has(route.targetSide)) continue
    const a = doc.nodes[edge.source.nodeId]
    const b = doc.nodes[edge.target.nodeId]
    if (!a || !b || a.layerId !== b.layerId) continue
    zones ??= zonesOf(doc)
    if ((zones.get(a.layerId)?.list.length ?? 0) > CABLE.zonesOfLayer) continue
    const overA = zonesOver(zones, a, tally)
    const overB = zonesOver(zones, b, tally)
    if (!overA || !overB) continue
    const areaA = areaOf(a, overA, b, overB)
    const areaB = areaOf(b, overB, a, overA)
    if (areaA === areaB) continue
    const turned = areaB.id < areaA.id
    const [first, second] = turned ? [areaB, areaA] : [areaA, areaB]
    const firstGate = gateOf(route, turned, footprintBounds(first))
    const secondGate = gateOf(route, !turned, footprintBounds(second))
    if (!firstGate || !secondGate || !(firstGate.at + secondGate.at < route.length)) continue
    const pair = `${a.layerId}\u0000${first.id}\u0000${second.id}`
    const look = `${edge.style.color}\u0000${edge.style.width}\u0000${edge.style.dash}`
    let looks = pairs.get(pair)
    if (!looks) pairs.set(pair, (looks = new Map()))
    const strands = looks.get(look)
    const strand: Strand = { edge, route, turned, first: firstGate, second: secondGate }
    if (strands) strands.push(strand)
    else looks.set(look, [strand])
  }

  let out: Map<ID, RoutedEdge> | null = null
  for (const looks of pairs.values()) {
    // One cable between two areas: the look with the most strands, the first of them in the document on a tie.
    let most: Strand[] = []
    for (const strands of looks.values()) if (strands.length > most.length) most = strands
    if (most.length < CABLE.least) continue
    const laid = layCable(most.slice(0, CABLE.most), hands)
    if (laid.length < CABLE.least) continue
    out ??= new Map(routes)
    for (const strand of laid) out.set(strand.id, strand)
  }
  return out ?? routes
}

function middleOf(points: readonly Vec2[]): Vec2 {
  let x = 0
  let z = 0
  for (const p of points) {
    x += p.x
    z += p.z
  }
  return { x: x / points.length, z: z / points.length }
}

/** The strands of one cable, laid: without those whose new stretch would pass through a shape. */
function layCable(strands: readonly Strand[], hands: CableHands): RoutedEdge[] {
  const from = middleOf(strands.map((strand) => strand.first.point))
  const to = middleOf(strands.map((strand) => strand.second.point))
  const way = Math.hypot(to.x - from.x, to.z - from.z)
  const along = unit(to.x - from.x, to.z - from.z)
  if (!along || !(way >= CABLE.apart)) return []
  const across: Vec2 = { x: -along.z, z: along.x }
  const aside = (p: Vec2, middle: Vec2): number => (p.x - middle.x) * across.x + (p.z - middle.z) * across.z
  const spreadOf = (gates: readonly Vec2[], middle: Vec2): number => {
    const sides = gates.map((p) => aside(p, middle))
    return Math.max(...sides) - Math.min(...sides)
  }
  const spreadFrom = spreadOf(strands.map((strand) => strand.first.point), from)
  const spreadTo = spreadOf(strands.map((strand) => strand.second.point), to)
  if (!(way >= Math.max(spreadFrom, spreadTo))) return []
  const fan = (spread: number): number => Math.min(Math.max(spread * CABLE.fan.ofSpread, CABLE.fan.least), way * CABLE.fan.ofWay)
  const fanFrom = fan(spreadFrom)
  const fanTo = fan(spreadTo)
  const trunkFrom: Vec2 = { x: from.x + along.x * fanFrom, z: from.z + along.z * fanFrom }
  const trunkTo: Vec2 = { x: to.x - along.x * fanTo, z: to.z - along.z * fanTo }
  const back: Vec2 = { x: -along.x, z: -along.z }
  // The lanes in the order of the gates across the trunk at the first area: the same whichever way a strand runs.
  const order = [...strands].sort((p, q) => aside(p.first.point, from) - aside(q.first.point, from) || (p.edge.id < q.edge.id ? -1 : 1))
  const gap = Math.max(CABLE.lane, strands[0].edge.style.width + CABLE.overWidth)
  const seed = strands.reduce((least, { edge }) => (edge.id < least ? edge.id : least), strands[0].edge.id)
  const laid: RoutedEdge[] = []
  order.forEach((strand, lane) => {
    hands.whileWorking?.()
    const off = (lane - (order.length - 1) / 2) * gap
    const { edge, route } = strand
    const key = [strand.turned, strand.first.at, strand.second.at, trunkFrom.x, trunkFrom.z, trunkTo.x, trunkTo.z, off, edge.labelAlong, edge.id, lane, seed].join(' ')
    let known = laidByRoute.get(route)
    if (known?.key !== key) {
      const laneFrom: Vec2 = { x: trunkFrom.x + across.x * off, z: trunkFrom.z + across.z * off }
      const laneTo: Vec2 = { x: trunkTo.x + across.x * off, z: trunkTo.z + across.z * off }
      const firstHalf = halfOf(route, strand.turned, strand.first, laneFrom, along)
      const secondHalf = halfOf(route, !strand.turned, strand.second, laneTo, back)
      // The whole line from the first area to the second, and where its two own stretches end on the trunk.
      const plan = [...firstHalf.points, ...secondHalf.points.reverse()]
      const joins = firstHalf.points.length - 1
      // What is new of it: from gate to gate.
      const stretch = plan.slice(firstHalf.own, plan.length - secondHalf.own)
      const own = lengthOf(plan, 0, joins)
      const ownOther = lengthOf(plan, joins + 1, plan.length - 1)
      // The text stands in the middle of the longer own stretch, and of the first area's where both are as long:
      // the same place whichever way the strand runs.
      const labelPlace = ownOther > own + 1e-6 ? placeAlong(plan, plan.length - 1, ownOther / 2, true) : placeAlong(plan, 0, own / 2, false)
      if (strand.turned) plan.reverse()
      // Each strand keeps its own height: it climbs evenly from its first sample to its last.
      const start = route.samples[0]
      const end = route.samples[route.samples.length - 1]
      const total = lengthOf(plan, 0, plan.length - 1)
      let walked = 0
      const samples: Vec3[] = plan.map((p, i) => {
        if (i > 0) walked += Math.hypot(p.x - plan[i - 1].x, p.z - plan[i - 1].z)
        return { x: p.x, y: start.y + (end.y - start.y) * (total > 0 ? walked / total : 0), z: p.z }
      })
      samples[0] = start
      samples[samples.length - 1] = end
      if (!samples.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z))) return
      const labelShare = nearestShare(plan, labelPlace)
      const labelAt: Vec3 = { x: labelPlace.x, y: start.y + (end.y - start.y) * labelShare, z: labelPlace.z }
      known = { key, stretch, strand: hands.along(edge, route, samples, labelAt), blockedIn: new WeakMap() }
      laidByRoute.set(route, known)
      const [before, after] = strand.turned ? [ownOther, own] : [own, ownOther]
      cableByStrand.set(known.strand, { seed, lane, turned: strand.turned, from: before, to: total - after })
    }
    let blocked = known.blockedIn.get(hands.around)
    if (blocked === undefined) known.blockedIn.set(hands.around, (blocked = hands.blocks(edge, known.stretch)))
    if (blocked) return
    laid.push(known.strand)
  })
  return laid
}

/** The share of the plan line's length at which it comes nearest to a place on it. */
function nearestShare(plan: readonly Vec2[], place: Vec2): number {
  let best = Infinity
  let at = 0
  let walked = 0
  for (let i = 0; i < plan.length; i++) {
    if (i > 0) walked += Math.hypot(plan[i].x - plan[i - 1].x, plan[i].z - plan[i - 1].z)
    const d = Math.hypot(plan[i].x - place.x, plan[i].z - place.z)
    if (d < best) {
      best = d
      at = walked
    }
  }
  return walked > 0 ? at / walked : 0.5
}
