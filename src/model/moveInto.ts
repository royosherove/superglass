import { countLinks, subDiagramNameFor, subDiagramsOf } from './diagrams'
import { resolveEdgeFactory, resolveNodeFactory, withoutRefs } from './factory'
import { footprintBounds, footprintUnion, rectCenter } from './geometry'
import type { Rect2 } from './geometry'
import { newId } from './ids'
import { insideShape } from './insideEnds'
import { layLayers } from './layerList'
import { layerCopied } from './layerSheet'
import { carryHomeLoops, homeLoopsTravel } from './homeLoopTravel'
import type { HomeLoopsTravel } from './homeLoopTravel'
import { nameByWords } from './nameByWords'
import { carrySankeys, sankeysTravel } from './sankeyTravel'
import type { SankeysLeft } from './sankeyTravel'
import { placeMoved, placesMoved } from './shapeDiffers'
import type { ArchDocument, DiagramContent, EdgeItem, ID, Layer, NodeItem, SubDiagram, Vec2 } from './types'
import { freePlace, holds, idOf, sameLayer, STEP, wayFor } from './unwrap'
import type { UnwrapHints } from './unwrap'
import { count, LIMITS, WORLD } from './validate'
import { followNewIds } from './decisionsFollow'
import { crossTo, followInScenarios, leadAbove, rolesRead, ROUNDS, storeRolesLost } from './wrap'
import type { RolesRead, WrapPlan } from './wrap'

/**
 * Moving shapes into the diagram inside a shape that is there: shapes of a diagram go into the diagram inside
 * another shape of it, which gets one where it has none. In the wrap's form (model/wrap.ts): a plan first
 * (`planMoveInto`: what would be done, and nothing is changed, so that an offer can say it beforehand), then its
 * carrying-out in place (`applyMoveInto`): one implementation for the store and for an operation.
 * `moveIntoRefusal` says in one sentence why these shapes cannot go into that shape as things are.
 *
 * In the words below C is the diagram, D the shapes that go, T the shape they go into, G its diagram.
 *
 * No rule of a connector is written here: one to a shape that stays ends at T and says the shape it had (the
 * wrap's rule 4, `crossTo`); one to T itself goes inside as an Unwrap of T would have left it (U5, `wayFor`),
 * and is removed where G is new or holds no shape, since there is nothing inside to join; the layers are the
 * Unwrap's read the other way (`sameLayer`), the place its search (`freePlace`), the scenarios the wrap's rule 5
 * (`followInScenarios`), the diagram above its S5 (`leadAbove`), the roles its rule 6 (`storeRolesLost`).
 */

/** What a move comes to: what a sentence about it needs. Nothing in it is an object of the document it was planned on. */
export interface MoveIntoPlan {
  /** T. */
  target: ID
  /** T has no diagram inside: one will be made. */
  makes: boolean
  /** The shapes that go, in the order asked. */
  going: ID[]
  /** The connectors between two of them: they go with them. */
  between: ID[]
  /** The connectors to a shape that stays: they stay and end at T. */
  crossing: ID[]
  /**
   * The connectors between a shape that goes and T that go inside: `at` the shape of G each now joins, `name`
   * that shape's name (`nameByWords`), for a sentence.
   */
  joined: Array<{ edge: ID; at: ID; name: string }>
  /** The connectors between a shape that goes and T that are removed (G is new or holds no shape). */
  gone: ID[]
  /** How many OTHER shapes hold G. */
  shared: number
  /** The ends that no longer say where they go in or come out (a way is one level deep). */
  forgot: number
  /** The layers G gains. */
  layersAdded: number
  /** The shapes that stand on G's ground layer because G is at as many layers as a diagram holds. */
  crowded: number
  /** The steps of the scenarios' stories that name a connector of `gone` in a hop. */
  storySteps: number
  /**
   * The hand-offs that leave T and wait for an outcome that none of the shapes that go ends with, where work
   * goes inside T from now on and did not before: they carry no work until a shape inside ends that way.
   * `on`: the outcome each waits for, by its name.
   */
  stalled: Array<{ edge: ID; on: string }>
}

/**
 * Where a connector between a shape that goes and T ends inside when it says no shape there (the Unwrap's own
 * hints, read the same way), and the grid step when the diagram snaps, for the search for a free place (read
 * by `readyMoveInto`: a plan says nothing of places).
 */
export type MoveIntoHints = Pick<UnwrapHints, 'entry' | 'exit' | 'exitFor' | 'grid'>

/** What a carrying-out is handed beside the plan: every new id, and how far the shapes move inside. */
export interface MoveIntoIds {
  /** Of G, where the plan makes one. */
  diagram: ID
  /** Of the layers G gains, in the order it gains them. */
  layers: ID[]
  /** The shapes and the connectors that go and whose id G has: the id each goes in under. */
  shapes: Record<ID, ID>
  edges: Record<ID, ID>
  /** The loops that go, those whose two shapes go, each with the id it goes in under; and those that are let go. */
  homeLoops: HomeLoopsTravel
  /** M4: how far every shape that goes, and every bend point between two of them, moves. Zero: they keep their places. */
  move: Vec2
}

const has = <T>(map: Record<ID, T>, id: ID): boolean => Object.hasOwn(map, id)

/** The id that a shape or a connector goes in under (`MoveIntoIds.shapes`, `edges`): the new one that it was given, else its own. */
export const idInside = (after: Readonly<Record<ID, ID>>, id: ID): ID => (Object.hasOwn(after, id) ? after[id] : id)

/** T, G as it stands (undefined: T has none) and the shapes of C among the ids, in the order asked. */
interface Asked {
  target: NodeItem
  inner: SubDiagram | undefined
  going: NodeItem[]
}

/** Null where there is nothing to move and nothing to say: no such shape, a zone, T among the shapes, no shape of C among them. */
function asked(doc: ArchDocument, content: DiagramContent, ids: readonly ID[], targetId: ID): Asked | null {
  const target = has(content.nodes, targetId) ? content.nodes[targetId] : undefined
  if (!target || target.kind === 'zone' || ids.includes(targetId)) return null
  const going = [...new Set(ids)].flatMap((id) => (has(content.nodes, id) ? [content.nodes[id]] : []))
  if (going.length === 0) return null
  return { target, inner: target.explodesTo ? subDiagramsOf(doc)[target.explodesTo] : undefined, going }
}

/**
 * Why these shapes cannot go into the diagram inside that shape as things are, in one sentence, or null. Null
 * also where there is nothing to say (see `asked`): then `planMoveInto` is null too.
 */
export function moveIntoRefusal(doc: ArchDocument, content: DiagramContent, ids: readonly ID[], targetId: ID): string | null {
  const found = asked(doc, content, ids, targetId)
  if (!found) return null
  const { target, inner, going } = found
  const name = nameByWords(target)
  if (inner) {
    if (idOf(doc, content) === inner.id) return `${name} holds the diagram you are in: its shapes are inside it already.`
    if (holds(doc, inner.id, content)) return `${name} holds a diagram above this one: a shape is not moved out of a diagram this way.`
    const own = going.find((shape) => shape.explodesTo !== undefined && holds(doc, shape.explodesTo, inner))
    if (own) return `${nameByWords(own)} holds that diagram itself: a shape cannot go inside its own diagram.`
  } else if (Object.keys(subDiagramsOf(doc)).length >= LIMITS.diagrams) {
    return `This drawing has ${count(LIMITS.diagrams)} diagrams, the most a file holds: ${name} cannot get one.`
  }
  const layer = (id: ID): Layer | undefined => content.layers.find((one) => one.id === id)
  if (target.locked) return `${name} is locked: unlock it to put shapes inside it.`
  const own = layer(target.layerId)
  if (own?.locked) return `${own.name} is locked: unlock it to put shapes inside what is on it.`
  for (const shape of going) {
    if (shape.locked) return `${nameByWords(shape)} is locked: unlock it to move it.`
    const on = layer(shape.layerId)
    if (on?.locked) return `${on.name} is locked: unlock it to move what is on it.`
  }
  const taking = [...layersInside(content, inner, going).same.values()].find((one) => one.locked)
  return taking ? `The layer ${taking.name} inside ${name} is locked: unlock it to put shapes on it.` : null
}

/**
 * M2: where the layers of C that a shape of D stands on lead inside. `same`: the layer of G named as each (by
 * the id of C's layer); `added`: the layers of C that G gets a copy of, bottom to top; `crowded`: the layers of
 * C whose shapes stand on G's ground layer, because G is at as many layers as a diagram holds.
 */
function layersInside(content: Pick<DiagramContent, 'layers'>, inner: SubDiagram | undefined, going: readonly NodeItem[]): { same: Map<ID, Layer>; added: Layer[]; crowded: Set<ID> } {
  const stoodOn = new Set(going.map((shape) => shape.layerId))
  const same = new Map<ID, Layer>()
  const added: Layer[] = []
  const crowded = new Set<ID>()
  for (const layer of content.layers) {
    if (!stoodOn.has(layer.id)) continue
    const named = inner ? sameLayer(inner.layers, layer) : undefined
    if (named) same.set(layer.id, named)
    else if ((inner?.layers.length ?? 0) + added.length >= LIMITS.layers) crowded.add(layer.id)
    else added.push(layer)
  }
  return { same, added, crowded }
}

/**
 * The hand-offs that leave T and would wait in vain. A shape whose diagram holds a shape that takes part in a
 * run does no work of its own: work goes inside and comes out with the outcome it ended with there (the
 * engine's rule for every diagram inside). So where T did its own work until now (no diagram, or one in which
 * nothing takes part) and a shape that goes takes part, a hand-off that leaves T and waits for an outcome is
 * taken only where a shape that goes can end that way.
 */
function stalledBy(content: DiagramContent, found: Asked): MoveIntoPlan['stalled'] {
  const { target, inner, going } = found
  const takingPart = (of: DiagramContent, shapes: readonly NodeItem[]): NodeItem[] => shapes.filter((shape) => resolveNodeFactory(of, shape).role !== 'none')
  if (resolveNodeFactory(content, target).role === 'none' || (inner && takingPart(inner, Object.values(inner.nodes)).length > 0)) return []
  const arriving = takingPart(content, going)
  if (arriving.length === 0) return []
  const goes = new Set(going.map((shape) => shape.id))
  const stalled: MoveIntoPlan['stalled'] = []
  for (const edge of Object.values(content.edges)) {
    if (edge.source.nodeId !== target.id || goes.has(edge.target.nodeId)) continue
    const link = resolveEdgeFactory(content, edge)
    if (link.role !== 'flow' || link.on === '') continue
    if (!arriving.some((shape) => (resolveNodeFactory(content, shape).outcomes[link.on] ?? 0) > 0)) stalled.push({ edge: edge.id, on: link.on })
  }
  return stalled
}

/** What a plan is read from, with what a carrying-out needs new ids for. */
interface Reckoned {
  plan: MoveIntoPlan
  found: Asked
  /** The shapes and connectors that go inside and whose id G has. */
  shapesTaken: ID[]
  edgesTaken: ID[]
}

function reckon(doc: ArchDocument, content: DiagramContent, ids: readonly ID[], targetId: ID, hints: MoveIntoHints): Reckoned | null {
  const found = asked(doc, content, ids, targetId)
  if (!found || moveIntoRefusal(doc, content, ids, targetId) !== null) return null
  const { target, inner, going } = found
  const goes = new Set(going.map((shape) => shape.id))
  const inside = Object.values(inner?.nodes ?? {})

  const between: ID[] = []
  const crossing: ID[] = []
  const joined: MoveIntoPlan['joined'] = []
  const gone: ID[] = []
  let forgot = 0
  for (const edge of Object.values(content.edges)) {
    const from = goes.has(edge.source.nodeId)
    const to = goes.has(edge.target.nodeId)
    if (!from && !to) continue
    if (from && to) {
      between.push(edge.id)
      continue
    }
    const stays = from ? 'target' : 'source'
    if (edge[stays].nodeId !== target.id) {
      crossing.push(edge.id)
      // M8: a way is one level deep, so what the end said inside the shape that goes is not said any more.
      if (insideShape(doc, content, from ? edge.source : edge.target)) forgot++
    } else if (!inner || inside.length === 0) {
      gone.push(edge.id)
    } else {
      // M6: as an Unwrap of T would have left it (U5), with the first and the last shape of G where no hint says one.
      const entry = hints.entry !== undefined && has(inner.nodes, hints.entry) ? hints.entry : inside[0].id
      const exit = hints.exit !== undefined && has(inner.nodes, hints.exit) ? hints.exit : inside[inside.length - 1].id
      const at = wayFor(edge, stays, inner, entry, exit, hints.exitFor).to
      joined.push({ edge: edge.id, at, name: nameByWords(inner.nodes[at]) })
    }
  }

  const layers = layersInside(content, inner, going)
  const diagramId = idOf(doc, content) ?? null
  const removed = new Set(gone)
  const steps = removed.size === 0 ? [] : (doc.factory?.scenarios ?? []).flatMap((scenario) => scenario?.steps ?? [])
  const plan: MoveIntoPlan = {
    target: target.id,
    makes: !inner,
    going: going.map((shape) => shape.id),
    between,
    crossing,
    joined,
    gone,
    shared: inner ? Math.max(0, countLinks(doc, inner.id) - 1) : 0,
    forgot,
    layersAdded: layers.added.length,
    crowded: going.filter((shape) => layers.crowded.has(shape.layerId)).length,
    storySteps: steps.filter((step) => (step?.hops ?? []).some((hop) => (hop.diagram ?? null) === diagramId && removed.has(hop.edge))).length,
    stalled: stalledBy(content, found),
  }
  const goesInside = [...between, ...joined.map((one) => one.edge)]
  return {
    plan,
    found,
    shapesTaken: inner ? plan.going.filter((id) => has(inner.nodes, id)) : [],
    edgesTaken: inner ? goesInside.filter((id) => has(inner.edges, id)) : [],
  }
}

/**
 * Plans the move of the shapes of `content` among `ids` into the diagram inside its shape `targetId`, and
 * changes nothing. Null where there is nothing to move (see `asked`) and wherever `moveIntoRefusal` has a
 * sentence.
 */
export function planMoveInto(doc: ArchDocument, content: DiagramContent, ids: readonly ID[], targetId: ID, hints: MoveIntoHints = {}): MoveIntoPlan | null {
  return reckon(doc, content, ids, targetId, hints)?.plan ?? null
}

/**
 * M4: how far the shapes move inside. Where G is new or holds no shape they keep their places (a diagram has no
 * middle of its own). Else they move as one block to the free place nearest the middle of the box round G's
 * shapes, by the Unwrap's own search.
 */
function moveInside(inner: SubDiagram | undefined, going: readonly NodeItem[], grid: number | undefined): Vec2 {
  const inside = Object.values(inner?.nodes ?? {})
  const around = footprintUnion(inside)
  if (!around) return { x: 0, z: 0 }
  const snapped = grid !== undefined && grid > 0
  const staying = inside.filter((shape) => shape.kind !== 'zone').map(footprintBounds)
  return freePlace(footprintUnion(going) as Rect2, rectCenter(around), staying, snapped ? grid : STEP, snapped)
}

/** What makes the ids of a move: of a shape, a connector, a diagram or a layer. */
type MakesId = (prefix: 'n' | 'e' | 'g' | 'l' | 'h') => ID

/** A new id that none of `taken` is, which then is taken too. */
function fresh(make: MakesId, prefix: 'n' | 'e', taken: Set<ID>): ID {
  let id = make(prefix)
  while (taken.has(id)) id = make(prefix)
  taken.add(id)
  return id
}

/**
 * A move of shapes of one diagram of a document into the diagram inside one of its shapes, ready to be carried
 * out: the plan, the new ids and how far the shapes move. The diagram is the one that is open, and the ids are
 * made by chance, where nothing else is said. Null, and nothing is made, where the plan is null.
 */
export function readyMoveInto(doc: ArchDocument, ids: readonly ID[], targetId: ID, hints: MoveIntoHints = {}, { content = doc, id = newId }: { content?: DiagramContent; id?: MakesId } = {}): { plan: MoveIntoPlan; ids: MoveIntoIds } | null {
  const reckoned = reckon(doc, content, ids, targetId, hints)
  if (!reckoned) return null
  const { plan, found } = reckoned
  const shapeIds = new Set([...Object.keys(found.inner?.nodes ?? {}), ...plan.going])
  const edgeIds = new Set([...Object.keys(found.inner?.edges ?? {}), ...plan.between, ...plan.joined.map((one) => one.edge)])
  const diagram = id('g')
  const layers = Array.from({ length: plan.layersAdded }, () => id('l'))
  const shapes = Object.fromEntries(reckoned.shapesTaken.map((taken) => [taken, fresh(id, 'n', shapeIds)]))
  return {
    plan,
    ids: {
      diagram,
      layers,
      shapes,
      edges: Object.fromEntries(reckoned.edgesTaken.map((taken) => [taken, fresh(id, 'e', edgeIds)])),
      homeLoops: homeLoopsTravel(content, found.inner ?? null, new Map(plan.going.map((shape) => [shape, idInside(shapes, shape)])), () => id('h')),
      move: moveInside(found.inner, found.going, hints.grid),
    },
  }
}

type Roles = WrapPlan['roles']

/**
 * The move on the lists of C (in place) and on G (in place, or new), with the roles to store. No shape and no
 * connector is changed: one that changes is put in as a new object, so the same code serves a draft of the
 * store, the working copy of an operation and the copies the roles are read from.
 */
function carryOut(content: Pick<DiagramContent, 'layers' | 'groundLayerId' | 'nodes' | 'edges'>, inner: SubDiagram, plan: MoveIntoPlan, newIds: MoveIntoIds, roles: Roles): void {
  const target = content.nodes[plan.target]
  const going = plan.going.flatMap((id) => (has(content.nodes, id) ? [content.nodes[id]] : []))
  const goes = new Set(going.map((shape) => shape.id))
  const shapeAfter = new Map(Object.entries(newIds.shapes))
  const edgeAfter = new Map(Object.entries(newIds.edges))

  // M2: each shape stands on the layer of G named as its own; G gains a copy of a layer it has none for, above its own.
  const layers = layersInside(content, plan.makes ? undefined : inner, going)
  const layerOf = new Map<ID, ID>()
  for (const [from, to] of layers.same) layerOf.set(from, to.id)
  const added = layers.added.map((layer, i) => layerCopied(layer, newIds.layers[i]))
  layers.added.forEach((layer, i) => layerOf.set(layer.id, added[i].id))
  // The ground layer of a new G: the copy of C's when that is among them, else the lowest (the wrap's rule 2).
  if (plan.makes) inner.groundLayerId = layerOf.get(content.groundLayerId) ?? added[0].id
  const onto = (shape: NodeItem): ID => layerOf.get(shape.layerId) ?? inner.groundLayerId
  const takes = new Set(going.map(onto))
  layLayers(inner, [...inner.layers.map((layer) => (takes.has(layer.id) && !layer.visible ? { ...layer, visible: true } : layer)), ...added])

  // M3, M4: the shapes under their ids (a new one where G has that id), with all they are, the block moved as one.
  const moved = newIds.move.x !== 0 || newIds.move.z !== 0
  const shifted = (p: Vec2): Vec2 => (moved ? placeMoved(p, newIds.move, WORLD) : p)
  const shapeId = (id: ID): ID => shapeAfter.get(id) ?? id
  for (const shape of going) {
    const id = shapeId(shape.id)
    const inside: NodeItem = { ...shape, id, layerId: onto(shape), position: shifted(shape.position), ...(shape.later && moved ? { later: placesMoved(shape.later, newIds.move, WORLD) } : {}) }
    if (has(roles.nodes, id)) inside.factory = { ...shape.factory, role: roles.nodes[id] }
    inner.nodes[id] = inside
    delete content.nodes[shape.id]
  }
  const stored = (edge: EdgeItem): EdgeItem => (has(roles.edges, edge.id) ? { ...edge, factory: { ...edge.factory, role: roles.edges[edge.id] } } : edge)
  const within = (edge: EdgeItem): EdgeItem => ({
    ...edge,
    id: edgeAfter.get(edge.id) ?? edge.id,
    source: { ...edge.source, nodeId: shapeId(edge.source.nodeId) },
    target: { ...edge.target, nodeId: shapeId(edge.target.nodeId) },
  })
  for (const id of plan.between) {
    if (!has(content.edges, id)) continue
    const next = within(content.edges[id])
    if (next.waypoints && moved) next.waypoints = next.waypoints.map(shifted)
    inner.edges[next.id] = stored(next)
    delete content.edges[id]
  }
  // M5: the wrap's rule 4. T stands elsewhere than the shape did, so no bend point is kept.
  const holder = { id: target.id, at: footprintBounds(target) }
  for (const id of plan.crossing) {
    if (!has(content.edges, id)) continue
    const edge = content.edges[id]
    const far = content.nodes[(goes.has(edge.source.nodeId) ? edge.target : edge.source).nodeId]?.position
    content.edges[id] = stored(crossTo(edge, far, goes, holder, null, shapeAfter))
  }
  // M6: its end that was at T is at the shape of G the plan names, on the side the app chooses.
  for (const one of plan.joined) {
    if (!has(content.edges, one.edge)) continue
    const edge = content.edges[one.edge]
    const next = within(edge)
    next[edge.target.nodeId === plan.target ? 'target' : 'source'] = { nodeId: one.at, side: 'auto' }
    delete next.waypoints
    delete next.waypointsApart
    inner.edges[next.id] = stored(next)
    delete content.edges[one.edge]
  }
  for (const id of plan.gone) delete content.edges[id]
  // A connector that never touched the shapes, and whose reading turned on one of them, keeps its role too.
  for (const id of Object.keys(roles.edges)) {
    if (has(content.edges, id) && !plan.crossing.includes(id)) content.edges[id] = stored(content.edges[id])
  }
  if (plan.makes) content.nodes[target.id] = { ...target, explodesTo: inner.id }
}

/** G as a carrying-out begins on it: the diagram T has, or a new one named as the wrap names one. */
function innerOf(doc: ArchDocument, target: NodeItem, plan: MoveIntoPlan, newIds: MoveIntoIds): SubDiagram | undefined {
  if (!plan.makes) return target.explodesTo ? doc.diagrams?.[target.explodesTo] : undefined
  return { id: newIds.diagram, name: subDiagramNameFor(target), layers: [], groundLayerId: '', nodes: {}, edges: {}, views: [] }
}

/**
 * M9, the wrap's rule 6: the roles to store so that every connector that was in C, and every shape that goes,
 * reads in a run as it read before, where only the move of an end makes it read otherwise. Read on copies
 * (the resolvers remember a reading by a diagram's `nodes` and `edges` objects), in rounds: a stored role can
 * change how a neighbour reads.
 */
function rolesKept(content: DiagramContent, inner: SubDiagram, plan: MoveIntoPlan, newIds: MoveIntoIds, wentInside: ReadonlySet<ID>): Roles {
  const copy = <T extends Pick<DiagramContent, 'nodes' | 'edges'>>(of: T): T => ({ ...of, nodes: { ...of.nodes }, edges: { ...of.edges } })
  const read = rolesRead(copy(content), new Set(plan.going))
  // Held against the diagrams as they will be: what goes inside under the id it goes in by. A connector that
  // stays and whose id G has too is left out: that id names two connectors, and neither is the other.
  const was: RolesRead = { links: new Map(), shapes: new Map() }
  for (const [id, role] of read.links) {
    if (wentInside.has(id)) was.links.set(idInside(newIds.edges, id), role)
    else if (!has(inner.edges, id)) was.links.set(id, role)
  }
  for (const [id, role] of read.shapes) was.shapes.set(idInside(newIds.shapes, id), role)
  const roles: Roles = { edges: {}, nodes: {} }
  for (let round = 0; round < ROUNDS; round++) {
    const outer = copy(content)
    const trial = copy(inner)
    carryOut(outer, trial, plan, newIds, roles)
    if (!storeRolesLost(was, roles, outer, trial)) break
  }
  return roles
}

/**
 * Carries a planned move out in place, on a document and one of its diagrams (`content`: the document itself
 * for the diagram that is open in the store; `diagramId`: null for the main diagram): the shapes and the
 * connectors between them go into the diagram inside T, which T gets where it has none, and with them each loop
 * whose two shapes go (one of which a single shape goes is let go: model/homeLoopTravel.ts); every connector to a
 * shape that stays ends at T and says the shape it had; one to T itself joins a shape inside or is removed; and
 * every reference follows before this ends: what the scenarios say of what went inside they say of it there,
 * what they said of a connector that is removed goes with it, and an end of the diagram above that said a
 * shape that went says T (a way is one level deep).
 */
export function applyMoveInto(doc: ArchDocument, content: DiagramContent, diagramId: ID | null, plan: MoveIntoPlan, newIds: MoveIntoIds, sankeysLeft?: (left: SankeysLeft) => void): void {
  const target = has(content.nodes, plan.target) ? content.nodes[plan.target] : undefined
  const inner = target && innerOf(doc, target, plan, newIds)
  if (!inner) return
  const wentInside = new Set([...plan.between, ...plan.joined.map((one) => one.edge)])
  const roles = rolesKept(content, inner, plan, newIds, wentInside)
  const under = (ids: Iterable<ID>, after: Readonly<Record<ID, ID>>): Map<ID, ID> => new Map([...ids].map((id) => [id, idInside(after, id)]))
  const went = { shapes: under(plan.going, newIds.shapes), edges: under(wentInside, newIds.edges) }
  const sankeys = sankeysTravel(content, went)
  carryOut(content, inner, plan, newIds, roles)
  carryHomeLoops(content, inner, went.shapes, newIds.homeLoops)
  const left = carrySankeys(content, inner, sankeys, went, newIds.move)
  sankeysLeft?.(left)
  if (!doc.diagrams) doc.diagrams = {}
  doc.diagrams[inner.id] = inner
  const wentUnder = { shapes: new Map(Object.entries(newIds.shapes)), edges: new Map(Object.entries(newIds.edges)) }
  followInScenarios(doc, diagramId, new Set(plan.going), wentInside, inner.id, wentUnder)
  followNewIds(doc, diagramId, inner.id, wentUnder)
  if (doc.factory && plan.gone.length > 0) doc.factory = withoutRefs(doc.factory, { nodes: new Set(), edges: new Set(plan.gone), diagram: diagramId })
  leadAbove(doc, content, diagramId, plan.going, plan.target)
}
