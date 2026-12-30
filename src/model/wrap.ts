import { createNode } from './defaults'
import { subDiagramNameFor } from './diagrams'
import { resolveEdgeFactory, resolveNodeFactory } from './factory'
import { carryHomeLoops, homeLoopsTravel } from './homeLoopTravel'
import type { HomeLoopsTravel } from './homeLoopTravel'
import { footprintBounds, footprintUnion, rectCenter, rectsIntersect, snap } from './geometry'
import type { Rect2 } from './geometry'
import { newId } from './ids'
import { carrySankeys, sankeysTravel } from './sankeyTravel'
import type { SankeysLeft } from './sankeyTravel'
import { addLayerAt } from './layerList'
import { layerCopied } from './layerSheet'
import { eachListedRef } from './stepFields'
import { shapeThemeOf } from './themes'
import type {
  AnchorSide,
  ArchDocument,
  DiagramContent,
  EdgeEnd,
  EdgeItem,
  EdgeRef,
  ID,
  Layer,
  LinkRole,
  NodeItem,
  NodeRef,
  Scenario,
  ScenarioChange,
  ShapeKind,
  StationRole,
  SubDiagram,
  Vec2,
} from './types'
import { LIMITS } from './validate'

/**
 * Wrapping shapes: the selected shapes of a diagram become the diagram inside one new shape, which stands
 * where they stood. A plan first (`planWrap`: what would be done, so that a dialog can say it beforehand), then
 * its carrying-out in place (`applyWrap`), as `planLayerMerge` and `applyLayerMerge` do it for a merge of
 * layers: one implementation for the store and for an operation.
 *
 * In the words below C is the diagram, M the shapes that go inside, W the new shape and G its diagram.
 *
 * A wrap keeps where every connector led: one that crossed ends at W and says, in its end's `inside`, the shape
 * of M it had (the way in on a `target`, the way out on a `source`), on the side and at the place it had there.
 * So nothing is folded away and no start is moved: a run goes through W as it went through the shapes, and
 * `planUnwrap` (model/unwrap.ts) can give the diagram back.
 */

/** What a wrap comes to. Nothing in it is an object of the diagram it was planned on. */
export interface WrapPlan {
  /**
   * W as it will stand: on its layer, at its place, with a role stored where rule 6 asks for one. Its
   * `explodesTo` is written when the plan is carried out.
   */
  shape: NodeItem
  /** The layer of C that W stands on. */
  layerId: ID
  /** The centre of W. */
  at: Vec2
  /** The shapes that go inside, in the order the diagram holds them. */
  inside: ID[]
  /** The connectors between two of them: they go inside with them, unchanged. */
  between: ID[]
  /** The connectors between one of them and a shape that stays: they stay in C and end at W, each saying its shape. */
  crossing: ID[]
  /** The loops of C at the shapes that go: those that go inside with their two shapes, and those that are let go. */
  homeLoops: HomeLoopsTravel
  /**
   * Always empty. Before a connector could say a shape inside, two or more `uses` of one shape that stays were
   * folded into one here (a shape with a diagram inside took a unit for each before work went in, so a run that
   * ran would stop). Now each keeps its own way out and the shape inside takes its unit where it is used. The
   * field stays for what reads it (the operation's sentence).
   */
  merged: Array<{ to: ID; kept: ID; gone: ID[] }>
  /** The layers of C the shapes stand on, bottom to top, each with how many of them it holds. */
  layers: Array<{ id: ID; count: number }>
  /** The box round the shapes that go inside: a crossing connector keeps its bend points as far as this. */
  box: Rect2
  /**
   * The roles to store so that what read one way in a run still reads that way: of connectors (those that stay
   * and those that go inside) and of the shapes that go inside. W's own is on `shape`.
   */
  roles: { edges: Record<ID, LinkRole>; nodes: Record<ID, StationRole> }
}

/** The new ids a wrap needs: of G, and of G's layers in the order of `WrapPlan.layers`. */
export interface WrapIds {
  diagram: ID
  layers: ID[]
}

/** What the new shape is: a concept of the catalogue or a basic kind, its name, and the layer it stands on. */
export interface WrapAs {
  concept?: string
  kind?: ShapeKind
  label: string
  /** One of the layers the shapes stand on. Absent: the one that holds most of them, the upper of two that hold as many. */
  layerId?: ID
}

type Maps = Pick<DiagramContent, 'layers' | 'groundLayerId' | 'nodes' | 'edges' | 'loops'>

/** The shapes that go inside go under the ids they have. */
const underOwnIds = (inside: readonly ID[]): Map<ID, ID> => new Map(inside.map((id) => [id, id]))

const has = <T>(map: Record<ID, T>, id: ID): boolean => Object.hasOwn(map, id)

/**
 * Plans a wrap of the shapes of `content` among `ids` in `shape`, and changes nothing. `shape` is the new shape
 * as `createNode` made it, wherever it stands: its concept and kind decide the roles to store, its size where
 * it can stand. `as.layerId` is the layer it is to stand on, `as.grid` the step when the diagram snaps.
 *
 * Null with fewer than two different shapes of the diagram among the ids, when `as.layerId` is no layer that
 * one of them stands on, and when a shape of the diagram already has the new shape's id.
 */
export function planWrap(content: DiagramContent, ids: readonly ID[], shape: NodeItem, as: { layerId?: ID; grid?: number } = {}): WrapPlan | null {
  const picked = new Set(ids)
  const inside = Object.keys(content.nodes).filter((id) => picked.has(id))
  // The new shape needs an id of its own in this diagram: `createNode` gives one, an id handed in may not be.
  if (inside.length < 2 || has(content.nodes, shape.id)) return null
  const going = new Set(inside)
  const members = inside.map((id) => content.nodes[id])

  const counts = new Map<ID, number>()
  for (const node of members) counts.set(node.layerId, (counts.get(node.layerId) ?? 0) + 1)
  const layers = content.layers.filter((layer) => counts.has(layer.id)).map((layer) => ({ id: layer.id, count: counts.get(layer.id) as number }))
  if (layers.length === 0) return null
  let layerId: ID
  if (as.layerId !== undefined) {
    if (!layers.some((layer) => layer.id === as.layerId)) return null
    layerId = as.layerId
  } else {
    // The one that holds most of them; of two that hold as many, the upper one.
    let most = layers[0]
    for (const layer of layers) if (layer.count >= most.count) most = layer
    layerId = most.id
  }

  const box = footprintUnion(members) as Rect2
  const middle = rectCenter(box)
  const grid = as.grid !== undefined && as.grid > 0 ? as.grid : 0
  let at: Vec2 = grid ? { x: snap(middle.x, grid), z: snap(middle.z, grid) } : middle
  // A zone is a region that shapes stand in: the new shape may stand in it too.
  const staying = Object.values(content.nodes).filter((node) => !going.has(node.id) && node.layerId === layerId && node.kind !== 'zone')
  const mine = footprintBounds({ ...shape, position: at })
  if (staying.some((node) => rectsIntersect(mine, footprintBounds(node)))) {
    // Something that stays stands at the middle: the place of one of the shapes is free, since it goes inside.
    const far = (node: NodeItem): number => Math.hypot(node.position.x - middle.x, node.position.z - middle.z)
    let nearest: NodeItem | null = null
    for (const node of members) if (node.layerId === layerId && (!nearest || far(node) < far(nearest))) nearest = node
    if (nearest) at = { x: nearest.position.x, z: nearest.position.z }
  }

  const between: ID[] = []
  const crossing: ID[] = []
  for (const edge of Object.values(content.edges)) {
    const from = going.has(edge.source.nodeId)
    const to = going.has(edge.target.nodeId)
    if (from && to) between.push(edge.id)
    else if (from || to) crossing.push(edge.id)
  }

  const placed: NodeItem = { ...shape, layerId, position: at }
  delete placed.explodesTo
  const homeLoops = homeLoopsTravel(content, null, underOwnIds(inside))
  const plan: WrapPlan = { shape: placed, layerId, at, inside, between, crossing, homeLoops, merged: [], layers, box, roles: { edges: {}, nodes: {} } }
  readAsBefore(content, plan)
  return plan
}

/** How often the roles are read again after one was stored: a stored role can change how a neighbour reads. */
export const ROUNDS = 8

/** What read which way in a run before shapes went inside: every connector of the diagram, and the shapes that go. */
export interface RolesRead {
  links: Map<ID, LinkRole>
  shapes: Map<ID, StationRole>
}

/** The roles of every connector of `before` and of its shapes among `going`, as the rules read them there. */
export function rolesRead(before: DiagramContent, going: ReadonlySet<ID>): RolesRead {
  const links = new Map<ID, LinkRole>()
  for (const edge of Object.values(before.edges)) links.set(edge.id, resolveEdgeFactory(before, edge).role)
  const shapes = new Map<ID, StationRole>()
  for (const node of Object.values(before.nodes)) if (going.has(node.id)) shapes.set(node.id, resolveNodeFactory(before, node).role)
  return { links, shapes }
}

/**
 * One round of rule 6: where a connector of `outer` or `inner`, or a shape of `inner`, reads otherwise than it
 * did (`was`) and no role is stored for it yet, the role it had is put into `roles`. True when one was.
 */
export function storeRolesLost(was: RolesRead, roles: WrapPlan['roles'], outer: DiagramContent, inner: DiagramContent): boolean {
  let stored = false
  for (const diagram of [outer, inner]) {
    for (const edge of Object.values(diagram.edges)) {
      const had = was.links.get(edge.id)
      if (had === undefined || has(roles.edges, edge.id) || resolveEdgeFactory(diagram, edge).role === had) continue
      roles.edges[edge.id] = had
      stored = true
    }
  }
  for (const node of Object.values(inner.nodes)) {
    const had = was.shapes.get(node.id)
    if (had === undefined || has(roles.nodes, node.id) || resolveNodeFactory(inner, node).role === had) continue
    roles.nodes[node.id] = had
    stored = true
  }
  return stored
}

/**
 * Rule 6: every connector that was in C and every shape that goes inside reads after the wrap as it read
 * before, and where the rules would now read it otherwise (its ends moved), the role it had is stored. A basic
 * shape as W that would start work only because nothing hands work to it is stored as doing work.
 *
 * The resolvers remember a reading by a diagram's `nodes` and `edges` objects, so they are asked only about
 * contents built here for the purpose: C as it stands, C as it would be, G as it would be.
 */
function readAsBefore(content: DiagramContent, plan: WrapPlan): void {
  const before: DiagramContent = { ...content, nodes: { ...content.nodes }, edges: { ...content.edges } }
  const was = rolesRead(before, new Set(plan.inside))
  const trial: WrapIds = { diagram: 'g', layers: plan.layers.map((_, i) => `l${i}`) }

  for (let round = 0; round < ROUNDS; round++) {
    const outer: DiagramContent = { ...content, nodes: { ...content.nodes }, edges: { ...content.edges } }
    const inner = carryOut(outer, plan, trial)
    let stored = storeRolesLost(was, plan.roles, outer, inner)
    const shape = outer.nodes[plan.shape.id]
    if (plan.shape.factory?.role === undefined && resolveNodeFactory(outer, shape).role === 'source') {
      // Would it start work standing alone? Then that is what it is. Else nothing but the missing hand-off makes it one.
      const alone: DiagramContent = { ...content, nodes: { [shape.id]: shape }, edges: {} }
      if (resolveNodeFactory(alone, shape).role !== 'source') {
        plan.shape = { ...plan.shape, factory: { ...plan.shape.factory, role: 'work' } }
        stored = true
      }
    }
    if (!stored) break
  }
}

/** The bend points a crossing connector keeps: counted from the end that stays, those before the first one inside the box. */
function bendsKept(points: readonly Vec2[], stays: 'source' | 'target', box: Rect2): Vec2[] {
  const within = (p: Vec2): boolean => p.x >= box.minX && p.x <= box.maxX && p.z >= box.minZ && p.z <= box.maxZ
  if (stays === 'source') {
    const cut = points.findIndex(within)
    return cut < 0 ? [...points] : points.slice(0, cut)
  }
  let cut = -1
  for (let i = points.length - 1; i >= 0 && cut < 0; i--) if (within(points[i])) cut = i
  return cut < 0 ? [...points] : points.slice(cut + 1)
}

/**
 * Whether a side of a shape (its footprint) faces a point: the point lies at or beyond that edge of it. A side
 * that is no compass side (the app's choice, the top, the bottom) faces every point.
 */
export function faces(side: AnchorSide, shape: Rect2, point: Vec2): boolean {
  if (side === 'e') return point.x >= shape.maxX
  if (side === 'w') return point.x <= shape.minX
  if (side === 'n') return point.z <= shape.minZ
  if (side === 's') return point.z >= shape.maxZ
  return true
}

/**
 * The side an end takes at a shape it comes to stand at (the new shape of a wrap; its own shape again, of an
 * Unwrap), where its connector keeps bend points: `next` is the nearest of them and `after` the point the
 * connector goes on to from there (the bend point after it, else the shape at its other end). The side it has
 * where that side faces `next`. Else the side that does face it, so that the connector does not leave the shape
 * away from where it goes: of the two that can (the point lies beyond a corner), the one from which it turns a
 * corner at the bend point, and never one from which it would come to the bend point and run straight back.
 * 'auto', the app's choice, where no side will do (the point lies within the footprint).
 *
 * `again` is for a shape an end comes BACK to (an Unwrap), where `after` is a bend point too and so says which
 * way the connector goes on: the side at the shape it leaves may be one a wrap chose for where that shape stood,
 * so a side that faces the bend point also gives way where the connector would run back from it and another
 * side would not.
 */
export function sideToward(side: AnchorSide, shape: Rect2, next: Vec2, after: Vec2, again = false): AnchorSide {
  const facing = faces(side, shape, next)
  if (facing && !again) return side
  const mid = { x: (shape.minX + shape.maxX) / 2, z: (shape.minZ + shape.maxZ) / 2 }
  const sideways: AnchorSide | null = next.x <= shape.minX ? 'w' : next.x >= shape.maxX ? 'e' : null
  const upright: AnchorSide | null = next.z <= shape.minZ ? 'n' : next.z >= shape.maxZ ? 's' : null
  /** Whether the connector goes on from the bend point along x (else along z). */
  const alongX = Math.abs(after.x - next.x) >= Math.abs(after.z - next.z)
  const against = (a: number, b: number): boolean => a !== 0 && b !== 0 && Math.sign(a) !== Math.sign(b)
  // Leaving sideways it comes to the bend point along z; leaving up or down, along x.
  const sidewaysBack = !alongX && against(next.z - mid.z, after.z - next.z)
  const uprightBack = alongX && against(next.x - mid.x, after.x - next.x)
  const order: Array<[AnchorSide | null, boolean]> = alongX ? [[sideways, sidewaysBack], [upright, uprightBack]] : [[upright, uprightBack], [sideways, sidewaysBack]]
  if (facing && !(side === sideways ? sidewaysBack : side === upright ? uprightBack : false)) return side
  for (const [found, back] of order) if (found && !back) return found
  return facing ? side : 'auto'
}

/**
 * Whether a bend point lies behind for a connector that leaves a shape by a compass side: it lies beyond the
 * end of that side (to the left or the right of a north or south side, above or below a west or east one), and
 * from it the connector goes on along the side's line back toward the shape. The connector would run out to it
 * and straight back. (A bend point like that stood straight out from the shape the end had: it made the
 * connector leave that shape squarely, and says nothing of where it goes.)
 */
export function liesBehind(side: AnchorSide, shape: Rect2, next: Vec2, after: Vec2): boolean {
  const alongX = Math.abs(after.x - next.x) >= Math.abs(after.z - next.z)
  if (side === 'n' || side === 's') return alongX && ((next.x < shape.minX && after.x > next.x) || (next.x > shape.maxX && after.x < next.x))
  if (side === 'e' || side === 'w') return !alongX && ((next.z < shape.minZ && after.z > next.z) || (next.z > shape.maxZ && after.z < next.z))
  return false
}

/**
 * Rule 4: a connector between a shape that goes inside (`going`) and one that stays, as it stands afterwards.
 * It ends at the shape with the diagram inside (`holder`: its id and its footprint) and says there the shape
 * it had (under the id that shape goes in by, where `idAfter` has another). `far` is where the shape at its
 * other end stands. `box` is the box round the shapes that go, as far as which its bend points are kept; null
 * where the holder does not stand where they stood: then no bend point is kept.
 */
export function crossTo(edge: EdgeItem, far: Vec2 | undefined, going: ReadonlySet<ID>, holder: { id: ID; at: Rect2 }, box: Rect2 | null, idAfter?: ReadonlyMap<ID, ID>): EdgeItem {
  const at = holder.at
  const fromInside = going.has(edge.source.nodeId)
  const was = fromInside ? edge.source : edge.target
  // The bend points it keeps, read from W outward: those outside the box round the shapes, and of those not
  // the ones next to W that lie behind for the side the end keeps (`liesBehind`), while another bend point
  // says where the connector goes on.
  const outward = edge.waypoints && box ? bendsKept(edge.waypoints, fromInside ? 'target' : 'source', box) : []
  if (!fromInside) outward.reverse()
  while (outward.length > 1 && faces(was.side, at, outward[0]) && liesBehind(was.side, at, outward[0], outward[1])) outward.shift()
  const kept = fromInside ? outward : [...outward].reverse()
  // Rule 4: the end at W says the shape it had, whatever the connector is in a run, on the side and at the
  // place it had there where that side faces where the connector goes next from W (its nearest bend point
  // kept, else the shape at its other end). W stands where the shapes stood, not where that one stood, and a
  // connector that left its shape to the east for a bend point the wrap took away would leave W to the east
  // and double back. So where the side does not face: with bend points kept, the end takes the side that
  // faces the nearest of them (`sideToward`: the hand-made route is still the way it goes); with none, the
  // side is the app's to choose. One level deep: a shape inside that shape which the end said is not said
  // any more (the dialog says so before the wrap, and the command that wrapped gives it back with its Unwrap:
  // src/ui/wrap/runLines.ts, commands.ts).
  const towards = kept.length > 0 ? (fromInside ? kept[0] : kept[kept.length - 1]) : far
  const keeps = !towards || faces(was.side, at, towards)
  const chosen: AnchorSide = keeps || kept.length === 0 || !towards ? 'auto' : sideToward(was.side, at, towards, (fromInside ? kept[1] : kept[kept.length - 2]) ?? far ?? towards)
  const inside = idAfter?.get(was.nodeId) ?? was.nodeId
  const end: EdgeEnd = keeps ? { nodeId: holder.id, side: was.side, ...(was.offset !== undefined ? { offset: was.offset } : {}), inside } : { nodeId: holder.id, side: chosen, inside }
  const next: EdgeItem = fromInside ? { ...edge, source: end } : { ...edge, target: end }
  if (edge.waypoints) {
    if (kept.length > 0) next.waypoints = kept
    else delete next.waypoints
  }
  // Bends of the page are measured from the shapes that the connector ran between.
  delete next.waypointsApart
  return next
}

/**
 * Carries a plan out on the two lists of a diagram, in place, and answers the diagram inside the new shape.
 * No shape and no connector is changed: one that changes is put in as a new object, so the same code serves a
 * draft of the store, the working copy of an operation and the copies a plan reads roles from.
 */
function carryOut(content: Maps, plan: WrapPlan, ids: WrapIds): SubDiagram {
  const copyOf = new Map<ID, ID>()
  const layers: Layer[] = []
  plan.layers.forEach((entry, i) => {
    const layer = content.layers.find((l) => l.id === entry.id)
    if (!layer) return
    copyOf.set(layer.id, ids.layers[i])
    // A layer's sheet looks the same inside: as solid, or outline only, and of the same outline. A box that the
    // layer keeps of its sheet stays with the layer outside: the sheet inside is worked out from what went in.
    addLayerAt(layers, layers.length, layerCopied(layer, ids.layers[i]))
  })
  const ground = copyOf.get(content.groundLayerId) ?? layers[0].id
  const shape: NodeItem = { ...plan.shape, explodesTo: ids.diagram }
  const inner: SubDiagram = { id: ids.diagram, name: subDiagramNameFor(shape), layers, groundLayerId: ground, nodes: {}, edges: {}, views: [] }

  const going = new Set(plan.inside)
  const at = footprintBounds(shape)
  for (const id of plan.inside) {
    if (!has(content.nodes, id)) continue
    const node = content.nodes[id]
    const moved: NodeItem = { ...node, layerId: copyOf.get(node.layerId) ?? ground }
    if (has(plan.roles.nodes, id)) moved.factory = { ...node.factory, role: plan.roles.nodes[id] }
    inner.nodes[id] = moved
    delete content.nodes[id]
  }
  content.nodes[shape.id] = shape
  carryHomeLoops(content, inner, underOwnIds(plan.inside), plan.homeLoops)

  const stored = (edge: EdgeItem): EdgeItem => (has(plan.roles.edges, edge.id) ? { ...edge, factory: { ...edge.factory, role: plan.roles.edges[edge.id] } } : edge)
  for (const id of plan.between) {
    if (!has(content.edges, id)) continue
    inner.edges[id] = stored(content.edges[id])
    delete content.edges[id]
  }
  for (const id of plan.crossing) {
    if (!has(content.edges, id)) continue
    const edge = content.edges[id]
    const far = content.nodes[(going.has(edge.source.nodeId) ? edge.target : edge.source).nodeId]?.position
    content.edges[id] = stored(crossTo(edge, far, going, { id: shape.id, at }, plan.box))
  }
  // A connector that never touched the shapes, and whose reading turned on one of them, keeps its role too.
  for (const id of Object.keys(plan.roles.edges)) {
    if (!has(content.edges, id) || plan.crossing.includes(id)) continue
    content.edges[id] = stored(content.edges[id])
  }
  return inner
}

/**
 * Carries a planned wrap out in place, on a document and one of its diagrams (`content`: the document itself
 * for the diagram that is open in the store; `diagramId`: null for the main diagram): the shapes and the
 * connectors between them go into a new diagram of the document under the ids they have, each shape on a copy
 * of its own layer, and with them each loop whose two shapes go (one of which a single shape goes is let go:
 * model/homeLoopTravel.ts); the new shape stands in their place and opens that diagram; every connector that crossed
 * ends at it and says the shape it had (`EdgeEnd.inside`); and what the scenarios say of what went inside
 * follows it there, a start among it, so that no start, step, change or expectation is lost (work that begins
 * inside leaves by the ways out said at the shape it is at). The bands between them stay bands of a Sankey that
 * looks as theirs did (model/sankeyTravel.ts): `sankeysLeft` hears what else became of them.
 *
 * A way in or out is one level deep. So where the diagram is itself inside a shape and a connector of the
 * diagram above said one of the shapes that now go a level further down, that end says the new shape, and inside
 * it the app chooses (`leadAbove`).
 */
export function applyWrap(doc: ArchDocument, content: DiagramContent, diagramId: ID | null, plan: WrapPlan, ids: WrapIds, sankeysLeft?: (left: SankeysLeft) => void): void {
  const went = { shapes: underOwnIds(plan.inside), edges: underOwnIds(plan.between) }
  const sankeys = sankeysTravel(content, went)
  const inner = carryOut(content, plan, ids)
  const left = carrySankeys(content, inner, sankeys, went)
  sankeysLeft?.(left)
  if (!doc.diagrams) doc.diagrams = {}
  doc.diagrams[inner.id] = inner
  followInScenarios(doc, diagramId, new Set(plan.inside), new Set(plan.between), inner.id)
  leadAbove(doc, content, diagramId, plan.inside, plan.shape.id)
}

/**
 * The ends, in any diagram of the document, at a shape that opens `diagramId` and that say one of `ids` of it:
 * the ways in and out that the diagram above holds into these shapes. None for the main diagram. `content` is
 * that diagram as it stands (in a document that has it open, its entry in `diagrams` is out of date, as the
 * entries of the diagrams above it are: those are passed over). Each with the diagram its connector is in
 * (`diagram`: null for the main diagram), so that a caller can find the end again after an edit.
 */
export function waysInto(doc: ArchDocument, content: DiagramContent, diagramId: ID | null, ids: readonly ID[]): Array<{ edge: EdgeItem; end: 'source' | 'target'; shape: NodeItem; diagram: ID | null }> {
  if (diagramId === null) return []
  const named = new Set(ids)
  const stale = new Set<ID>(doc.openDiagramId ? [doc.openDiagramId] : [])
  for (const frame of doc.trail ?? []) if (frame.diagramId) stale.add(frame.diagramId)
  const others: Array<{ id: ID | null; held: Pick<DiagramContent, 'nodes' | 'edges'> }> = [
    { id: doc.openDiagramId ?? null, held: doc },
    ...(doc.trail ?? []).map((frame) => ({ id: frame.diagramId ?? null, held: frame })),
    ...Object.values(doc.diagrams ?? {}).filter((one) => !stale.has(one.id)).map((one) => ({ id: one.id, held: one })),
  ]
  const out: Array<{ edge: EdgeItem; end: 'source' | 'target'; shape: NodeItem; diagram: ID | null }> = []
  for (const { id, held: other } of others) {
    // The diagram itself is read as it stands: a shape of it may open it too.
    const nodes = other.nodes === content.nodes || other.edges === content.edges ? content.nodes : other.nodes
    for (const edge of Object.values(other.edges ?? {})) {
      for (const end of ['source', 'target'] as const) {
        const at = edge[end]
        if (at.inside === undefined || !named.has(at.inside)) continue
        const shape = nodes[at.nodeId]
        if (shape?.explodesTo === diagramId) out.push({ edge, end, shape, diagram: id })
      }
    }
  }
  return out
}

/** S5: an end of the diagram above that said one of the shapes that went inside (`ids`) says the shape that holds them now. */
export function leadAbove(doc: ArchDocument, content: DiagramContent, diagramId: ID | null, ids: readonly ID[], holder: ID): void {
  for (const { edge, end } of waysInto(doc, content, diagramId, ids)) edge[end] = { ...edge[end], inside: holder }
}

/**
 * Every shape and connector that a scenario names, handed on by what it is, in the seven places in which it names
 * one (`withoutRefs` knows the same ones). A list that a file wrote as no list names nothing.
 */
export function eachRefOfScenario(scenario: Scenario, { shape, link }: { shape: (ref: NodeRef) => void; link: (ref: EdgeRef) => void }): void {
  const list = <T>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : [])
  const at = (ref: NodeRef | undefined): void => {
    if (ref) shape(ref)
  }
  const change = (entry: ScenarioChange): void => {
    const target = entry?.target
    if (!target) return
    if ('node' in target) shape(target)
    else if ('edge' in target) link(target)
  }
  for (const start of list(scenario.starts)) at(start.at)
  for (const step of list(scenario.steps)) {
    for (const hop of list(step.hops)) if (hop) link(hop)
    at(step.at)
    eachListedRef(step, { shape, link })
  }
  for (const entry of list(scenario.changes)) change(entry)
  for (const check of list(scenario.expects)) at(check.at)
  for (const whatIf of list(scenario.whatIfs)) for (const entry of list(whatIf?.changes)) change(entry)
}

/**
 * The work starts again only at a shape of the main diagram: a step with a connector of a diagram inside a shape no
 * longer says so. Answers how many steps that were.
 */
export function startsAgainOutsideAlone(scenario: Scenario): number {
  let turned = 0
  for (const step of Array.isArray(scenario.steps) ? scenario.steps : []) {
    if (!step.startsAgain || !Array.isArray(step.hops) || !step.hops.some((hop) => hop.diagram !== undefined)) continue
    delete step.startsAgain
    turned += 1
  }
  return turned
}

/**
 * Rule 5: what a scenario says of a shape of `diagramId` that went inside (`going`), or of a connector that went
 * with it (`went`), it says of it in the diagram `inner`. `after`: the ids they went in under, where another
 * than their own (the wrap hands none: under their own).
 */
export function followInScenarios(doc: ArchDocument, diagramId: ID | null, going: ReadonlySet<ID>, went: ReadonlySet<ID>, inner: ID, after?: { shapes: ReadonlyMap<ID, ID>; edges: ReadonlyMap<ID, ID> }): void {
  const scenarios = doc.factory?.scenarios
  if (!Array.isArray(scenarios)) return
  const here = (diagram: ID | undefined): boolean => (diagram ?? null) === diagramId
  const shape = (ref: NodeRef): void => {
    if (!here(ref.diagram) || !going.has(ref.node)) return
    ref.diagram = inner
    if (after) ref.node = after.shapes.get(ref.node) ?? ref.node
  }
  const link = (ref: EdgeRef): void => {
    if (!here(ref.diagram) || !went.has(ref.edge)) return
    ref.diagram = inner
    if (after) ref.edge = after.edges.get(ref.edge) ?? ref.edge
  }
  // Rule 5: a start at a shape that went inside stays at that shape, and a story that begins inside needs none.
  for (const scenario of scenarios) {
    if (!scenario) continue
    eachRefOfScenario(scenario, { shape, link })
    startsAgainOutsideAlone(scenario)
  }
}

/**
 * A wrap of shapes of the diagram that is open in a document, ready to be carried out: the new shape made as
 * any new shape of that diagram is (its shape theme, the kind's usual size), the plan, and new ids. Null, and
 * nothing is made, when the plan is null and when the document holds as many diagrams as a file may.
 */
export function readyWrap(doc: ArchDocument, ids: readonly ID[], as: WrapAs): { plan: WrapPlan; ids: WrapIds } | null {
  if (Object.keys(doc.diagrams ?? {}).length >= LIMITS.diagrams) return null
  let shape = wrapShape(doc, as)
  while (has(doc.nodes, shape.id)) shape = wrapShape(doc, as)
  const plan = planWrap(doc, ids, shape, { layerId: as.layerId, grid: doc.settings.snapToGrid ? doc.settings.gridSize : undefined })
  return plan ? { plan, ids: { diagram: newId('g'), layers: plan.layers.map(() => newId('l')) } } : null
}

/** The new shape of a wrap as `createNode` makes it for this document, not yet anywhere: a plan gives it its layer and place. */
export function wrapShape(doc: ArchDocument, as: Pick<WrapAs, 'concept' | 'kind' | 'label'>, id?: ID): NodeItem {
  const label = as.label.trim()
  return createNode({
    ...(as.concept ? { concept: as.concept } : { kind: as.kind ?? 'roundedBox' }),
    ...(label ? { label } : {}),
    ...(id ? { id } : {}),
    layerId: doc.groundLayerId,
    theme: shapeThemeOf(doc),
    drawing: doc.settings,
  })
}
