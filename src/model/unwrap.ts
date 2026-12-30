import { conceptById, KINDS } from './defaults'
import { countLinks, subDiagramsOf, trailOf } from './diagrams'
import { isBadOutcome, resolveEdgeFactory, resolveNodeFactory, withoutRefs } from './factory'
import { footprintBounds, footprintUnion, rectCenter, rectsIntersect, snap } from './geometry'
import { dropHomeLoops } from './homeLoop'
import { carryHomeLoops, homeLoopsAt, homeLoopsTravel } from './homeLoopTravel'
import type { HomeLoopsTravel } from './homeLoopTravel'
import type { Rect2 } from './geometry'
import { followNewIds } from './decisionsFollow'
import { newId } from './ids'
import { isLoop } from './loopLogic'
import { addLayerAt, layLayers } from './layerList'
import { layerCopied } from './layerSheet'
import { boundByHolder } from './phases'
import { sankeysCarried } from './sankey'
import { carrySankeys, sankeysTravel } from './sankeyTravel'
import type { SankeysLeft } from './sankeyTravel'
import { placeMoved, placesMoved } from './shapeDiffers'
import { eachListedRef } from './stepFields'
import type { ArchDocument, DiagramContent, EdgeEnd, EdgeItem, EdgeRef, ID, Layer, NodeItem, NodeRef, ScenarioChange, SubDiagram, Vec2 } from './types'
import { LIMITS, WORLD } from './validate'
import { sideToward, waysInto } from './wrap'

/**
 * Unwrapping a shape: the diagram inside it comes back onto the diagram the shape stands on, and the shape goes.
 * The reverse of a wrap (model/wrap.ts), in the same form: a plan first (`planUnwrap`: what would be done, and
 * nothing is changed), then its carrying-out in place (`applyUnwrap`), one implementation for the store and for
 * an operation. `unwrapRefusal` says in one sentence why a shape cannot be unwrapped as things are.
 *
 * In the words below C is the diagram, W the shape, G the diagram inside it.
 *
 * After a wrap that was not changed since, Unwrap gives every shape, connector, layer and scenario as it was
 * before the wrap. Not given back by this file: bend points the wrap took (those inside the box round the
 * shapes, and one next to the new shape that lay behind for the side its end kept); the side of an end where
 * the wrap could not keep it (it did not face where the connector went on from the new shape) and the rule that
 * chose another there does not choose the old one again from the shape inside; and what a connector said inside
 * a shape that was wrapped again (a way is one level deep: wrapped, the end says that shape, and what it said
 * inside it is in no document); and, for the same reason, what the diagram above said of shapes that were
 * wrapped inside an open diagram (it says the new shape, and after an Unwrap there the way in or the way out).
 * The command gives all four back itself, exactly, for a wrap of its session (src/ui/wrap/commands.ts: the
 * first two where nobody touched the connector since, the last two where the shape it said is still there), and
 * its toast counts the connectors that say no shape inside a shape that came out and the ones of the diagram
 * above that now go in at the way in or come out of the way out.
 * Never given back: the roles the wrap stored (a run reads them the same), and the order of the record: what
 * came out stands last in it.
 */

/** What an Unwrap comes to. Nothing in it is an object of the document it was planned on. */
export interface UnwrapPlan {
  /** W. */
  shape: ID
  /** G. */
  diagram: ID
  /** The layer of C that W stands on. */
  layerId: ID
  /** The shapes of G in the order G holds them: the id each comes out under (its own unless C has it) and the layer of C it goes to. */
  shapes: Array<{ from: ID; id: ID; layerId: ID }>
  /** The connectors of G likewise. */
  edges: Array<{ from: ID; id: ID }>
  /** The loops of G: those that come out with their two shapes, each with the id it comes out under, and those that C has no room for. */
  homeLoops: HomeLoopsTravel
  /** The loops of C that leave W or end at it: they go with W. */
  homeLoopsAtShape: ID[]
  /** The layers C gains, each with the place in C's list it is put at, in the order they are put in. */
  layersAdded: Array<{ layer: Layer; at: number }>
  /** The layers of C that are hidden and take shapes: they are shown. */
  layersShown: ID[]
  /** How many shapes stand on W's layer because their own would have been one layer more than a diagram holds. */
  crowded: number
  /** How far every shape, and every bend point of G's connectors, moves. Zero when they keep their places. */
  move: Vec2
  /** Whether they were moved to a free place beside where W stood. */
  moved: boolean
  /** The ends at W, each with the shape it ends at now (as it comes out) and whether the end said that shape. */
  ends: Array<{ edge: ID; end: 'source' | 'target'; to: ID; said: boolean }>
  /**
   * Where a connector that says no shape inside ends when it arrives, and where it starts when it leaves: as they
   * come out. (One that leaves and waits for an outcome may start at another shape: `ends` has it.)
   */
  entry: ID
  exit: ID
  /** The connectors at W that said no shape inside: how many arrive and how many leave. */
  unsaid: { arriving: number; leaving: number }
}

export interface UnwrapHints {
  /** The shape of G that the app lets work in at: where a connector that arrives and says nothing ends. Absent: the first shape of G. */
  entry?: ID
  /** The shape of G where a connector that leaves and says nothing starts. Absent: the last shape of G. */
  exit?: ID
  /**
   * The shape of G where THIS connector, which leaves and says nothing, starts: for one that waits for an outcome,
   * the shape inside at which work ends that way (it left the shape for that outcome, so it leaves that shape
   * for it now, and a run goes as it went). Absent, or undefined for a connector, or no shape of G: `exit`.
   */
  exitFor?: (edge: EdgeItem) => ID | undefined
  /** The grid step when the diagram snaps: the step of the search for a free place (20 where it does not). */
  grid?: number
  /** Makes a new id for a shape ('n'), a connector ('e'), a layer ('l') or a loop ('h'). Absent: `newId`. */
  id?: (prefix: 'n' | 'e' | 'l' | 'h') => ID
}

const has = <T>(map: Record<ID, T>, id: ID): boolean => Object.hasOwn(map, id)

/** What a shape is called in a sentence: its text on one line, else the name of its kind. */
export function nameOf(node: NodeItem): string {
  return node.label.replace(/\s+/g, ' ').trim() || conceptById(node.concept)?.name || KINDS[node.kind]?.name || 'This shape'
}

/** The id of a diagram of the document, by its content: null for the main diagram, undefined when it is none of the document's. */
export function idOf(doc: ArchDocument, content: Pick<DiagramContent, 'nodes'>): ID | null | undefined {
  if (content.nodes === doc.nodes) return doc.openDiagramId ?? null
  for (const frame of trailOf(doc)) if (frame.nodes === content.nodes) return frame.diagramId
  for (const sub of Object.values(subDiagramsOf(doc))) if (sub.nodes === content.nodes) return sub.id
  return undefined
}

/** Whether C is G or lies inside it, however deep: then G cannot come out onto C. */
export function holds(doc: ArchDocument, diagram: ID, content: Pick<DiagramContent, 'nodes'>): boolean {
  const here = idOf(doc, content)
  if (here === diagram || doc.openDiagramId === diagram || trailOf(doc).some((frame) => frame.diagramId === diagram)) return true
  if (here === null || here === undefined) return false
  const seen = new Set<ID>()
  const walk: ID[] = [diagram]
  while (walk.length > 0) {
    const id = walk.pop() as ID
    if (seen.has(id)) continue
    seen.add(id)
    if (id === here) return true
    for (const node of Object.values(subDiagramsOf(doc)[id]?.nodes ?? {})) if (node.explodesTo) walk.push(node.explodesTo)
  }
  return false
}

/** The layer of C that a layer of G goes to: the one of the same name; of several, the one of the same colour, else the lowest. */
export function sameLayer(layers: readonly Layer[], layer: Layer): Layer | undefined {
  const named = layers.filter((one) => one.name === layer.name)
  return named.find((one) => one.color === layer.color) ?? named[0]
}

/**
 * Why this shape cannot be unwrapped as things are, in one sentence, or null: several shapes open its diagram;
 * it is locked, or a layer that would take shapes is; its diagram is the one it stands in, or one above that.
 * Null also where there is nothing to unwrap (no such shape, no diagram inside, a diagram with no shape): then
 * `planUnwrap` is null with nothing to say, and the command is not offered.
 */
export function unwrapRefusal(doc: ArchDocument, content: DiagramContent, shapeId: ID): string | null {
  const shape = content.nodes[shapeId]
  const inner = shape?.explodesTo ? subDiagramsOf(doc)[shape.explodesTo] : undefined
  if (!shape || !inner || Object.keys(inner.nodes).length === 0) return null
  if (holds(doc, inner.id, content)) return `${nameOf(shape)} opens the diagram it stands in.`
  const others = countLinks(doc, inner.id) - 1
  if (others > 0) return `${others} other ${others === 1 ? 'shape opens' : 'shapes open'} “${inner.name}” too, so it cannot come out of this one.`
  if (shape.locked) return `${nameOf(shape)} is locked: unlock it to unwrap it.`
  const own = content.layers.find((layer) => layer.id === shape.layerId)
  if (own?.locked) return `${own.name} is locked: unlock it to unwrap onto it.`
  const used = new Set(Object.values(inner.nodes).map((node) => node.layerId))
  for (const layer of inner.layers) {
    if (!used.has(layer.id)) continue
    const target = sameLayer(content.layers, layer)
    if (target?.locked) return `${target.name} is locked: unlock it to unwrap onto it.`
  }
  return null
}

/**
 * Where a connector of the shape that leaves, says no shape inside and waits for an outcome (the way back for
 * failed work) starts after an Unwrap: where work ends that way inside, which is the last shape, as a drawing is
 * read, that takes part in a run, can end so, and from which no hand-off inside takes that outcome on. The
 * connector left the shape for that outcome, so a run goes on as it went: on "AI software factory" the one from
 * CI pipeline to Coding agent starts at "Failed build", not at "Ready for review", which never ends as failed.
 * Undefined for a connector that waits for no outcome and where no shape inside ends that way: the way out of
 * `UnwrapHints.exit` then, as for the others.
 *
 * The one rule for the app's command and for the operation `unwrapShape`: each hands the answer in as
 * `UnwrapHints.exitFor`. `outer` is the diagram the connector is in and `inner` the diagram inside the shape,
 * each as it stands (an operation hands in copies of their lists: nothing is found by the identity of a
 * document). `read` is the shapes of `inner` in the order a drawing is read (the top layer first, on a layer row
 * by row from the north-west: the order the caller reads the way out in); absent, the order `inner` holds them in.
 */
export function wayOutFor(outer: DiagramContent, inner: DiagramContent, read?: readonly NodeItem[]): NonNullable<UnwrapHints['exitFor']> {
  const handOffs = Object.values(inner.edges)
    .map((edge) => ({ from: edge.source.nodeId, link: resolveEdgeFactory(inner, edge) }))
    .filter((one) => one.link.role === 'flow')
    .map((one) => ({ from: one.from, on: one.link.on }))
  const taking = (read ?? Object.values(inner.nodes)).filter((node) => has(inner.nodes, node.id) && resolveNodeFactory(inner, node).role !== 'none')
  return (edge) => {
    const link = resolveEdgeFactory(outer, edge)
    const outcome = link.on
    if (link.role !== 'flow' || outcome === '') return undefined
    // A hand-off with no outcome of its own takes on every outcome that is not bad.
    const takenOn = (node: NodeItem): boolean => handOffs.some((one) => one.from === node.id && (one.on === outcome || (one.on === '' && !isBadOutcome(outcome))))
    const endsSo = taking.filter((node) => (resolveNodeFactory(inner, node).outcomes[outcome] ?? 0) > 0 && !takenOn(node))
    return endsSo.length > 0 ? endsSo[endsSo.length - 1].id : undefined
  }
}

/** The step of the search for a free place where the diagram does not snap. */
export const STEP = 20

/** From the first to the last of a run of steps. */
type Run = readonly [first: number, last: number]

/**
 * Which moves of a box, counted in steps from `base` along each axis, lay it on a shape that stays: for each such
 * shape one run of steps along x and one along z, taken together. A search asks these runs in place of every move, so
 * a box that is a thousand times wider than a step costs what a small one does.
 */
function placesTaken(box: Rect2, base: Vec2, staying: readonly Rect2[], step: number): { from: number; on: (axis: 'x' | 'z', side: number, ring: number) => number | undefined } {
  const run = (low: number, high: number, start: number, min: number, max: number): Run => {
    const meets = (steps: number): boolean => rectsIntersect({ minX: low + start + steps * step - step, maxX: high + start + steps * step + step, minZ: 0, maxZ: 1 }, { minX: min, maxX: max, minZ: 0, maxZ: 1 })
    // Reckoned, and then put right by the question itself: the last digit of a division may fall on either side.
    let first = Math.floor((min - step - high - start) / step) - 1
    for (let more = 4; more > 0 && !meets(first); more--) first += 1
    let last = Math.ceil((max + step - low - start) / step) + 1
    for (let more = 4; more > 0 && !meets(last); more--) last -= 1
    return [first, last]
  }
  const taken = staying.map((rect) => ({ x: run(box.minX, box.maxX, base.x, rect.minX, rect.maxX), z: run(box.minZ, box.maxZ, base.z, rect.minZ, rect.maxZ) }))
  return {
    // A ring that lies on one shape all round holds no free place.
    from: taken.reduce((ring, { x, z }) => Math.max(ring, Math.min(-x[0], x[1], -z[0], z[1]) + 1), 1),
    /** On the line that lies `side` steps out along `axis`'s other one: the free step nearest to its middle, of two as near the greater. */
    on(axis, side, ring) {
      const other = axis === 'x' ? 'z' : 'x'
      const runs = taken.flatMap((one) => (one[axis][0] <= side && side <= one[axis][1] ? [one[other]] : [])).sort((a, b) => a[0] - b[0])
      let [up, down] = [0, 0]
      for (const [first, last] of runs) if (first <= up && up <= last) up = last + 1
      for (const [first, last] of runs.sort((a, b) => b[1] - a[1])) if (first <= down && down <= last) down = first - 1
      const near = [up, down].filter((at) => Math.abs(at) <= ring).sort((a, b) => Math.abs(a) - Math.abs(b) || b - a)
      return near[0]
    },
  }
}

/**
 * How far the shapes move so that their box, one step wider all round, touches no shape that stays: the box's
 * middle is tried at W's middle and then outward, ring by ring of one step, nearest first, of two as near the
 * one further south (then the one further east).
 */
export function freePlace(box: Rect2, around: Vec2, staying: readonly Rect2[], step: number, snapped: boolean): Vec2 {
  const middle = rectCenter(box)
  const first: Vec2 = { x: around.x - middle.x, z: around.z - middle.z }
  // Shapes that stood on the grid stay on it.
  const base: Vec2 = snapped ? { x: snap(first.x, step), z: snap(first.z, step) } : first
  const free = (move: Vec2): boolean => {
    const wide: Rect2 = { minX: box.minX + move.x - step, maxX: box.maxX + move.x + step, minZ: box.minZ + move.z - step, maxZ: box.maxZ + move.z + step }
    return !staying.some((rect) => rectsIntersect(wide, rect))
  }
  if (free(base)) return base
  // Past this ring the box is clear of everything that stays, whichever way it went.
  let reach = 0
  for (const rect of staying) reach = Math.max(reach, Math.abs(rect.minX - around.x), Math.abs(rect.maxX - around.x), Math.abs(rect.minZ - around.z), Math.abs(rect.maxZ - around.z))
  const last = Math.ceil((reach + Math.max(box.maxX - box.minX, box.maxZ - box.minZ)) / step) + 3
  const { from, on } = placesTaken(box, base, staying, step)
  for (let ring = from; ring <= last; ring++) {
    // Of each side of the ring its free place nearest to the middle, and of the four the first in the order said above.
    const found = [-ring, ring].flatMap((side) => {
      const [i, j] = [on('z', side, ring), on('x', side, ring)]
      return [...(i === undefined ? [] : [[i, side]]), ...(j === undefined ? [] : [[side, j]])]
    })
    if (found.length === 0) continue
    const [i, j] = found.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]) || b[1] - a[1] || b[0] - a[0])[0]
    return { x: base.x + i * step, z: base.z + j * step }
  }
  return { x: base.x + (last + 1) * step, z: base.z }
}

/**
 * U5: the shape of G an end at W leads to. The shape the end says, where G has it; else, for an end that arrives,
 * the way in (`entry`); else, for one that leaves, its own way out by `exitFor` where G has that shape, and
 * otherwise the way out (`exit`). `said`: whether the end said that shape.
 */
export function wayFor(edge: EdgeItem, end: 'source' | 'target', inner: Pick<DiagramContent, 'nodes'>, entry: ID, exit: ID, exitFor?: UnwrapHints['exitFor']): { to: ID; said: boolean } {
  const here = edge[end]
  if (here.inside !== undefined && has(inner.nodes, here.inside)) return { to: here.inside, said: true }
  if (end === 'target') return { to: entry, said: false }
  const own = exitFor?.(edge)
  return { to: own !== undefined && has(inner.nodes, own) ? own : exit, said: false }
}

/**
 * Plans the Unwrap of the shape `shapeId` of `content`, a diagram of `doc`, and changes nothing.
 *
 * Null when the shape is not one of the diagram, opens no diagram or one with no shape, and wherever
 * `unwrapRefusal` has a sentence.
 */
export function planUnwrap(doc: ArchDocument, content: DiagramContent, shapeId: ID, hints: UnwrapHints = {}): UnwrapPlan | null {
  const shape = content.nodes[shapeId]
  const inner = shape?.explodesTo ? subDiagramsOf(doc)[shape.explodesTo] : undefined
  if (!shape || !inner || Object.keys(inner.nodes).length === 0 || unwrapRefusal(doc, content, shapeId) !== null) return null
  const make = hints.id ?? ((prefix: 'n' | 'e' | 'l' | 'h') => newId(prefix))
  const members = Object.values(inner.nodes)

  // U2: each layer of G that holds a shape goes to the layer of C of its name; else C gains it, right above W's layer.
  const used = new Set(members.map((node) => node.layerId))
  const layerOf = new Map<ID, ID>()
  const layersAdded: UnwrapPlan['layersAdded'] = []
  const layersShown: ID[] = []
  const crowdedLayers = new Set<ID>()
  let at = content.layers.findIndex((layer) => layer.id === shape.layerId) + 1
  for (const layer of inner.layers) {
    if (!used.has(layer.id)) continue
    const target = sameLayer(content.layers, layer)
    if (target) {
      layerOf.set(layer.id, target.id)
      if (!target.visible && !layersShown.includes(target.id)) layersShown.push(target.id)
    } else if (content.layers.length + layersAdded.length >= LIMITS.layers) {
      layerOf.set(layer.id, shape.layerId)
      crowdedLayers.add(layer.id)
    } else {
      const added = layerCopied(layer, make('l'))
      layersAdded.push({ layer: added, at: at++ })
      layerOf.set(layer.id, added.id)
    }
  }
  // A shape on a layer G does not have (never, after the validator) stands on W's.
  const crowded = members.filter((node) => crowdedLayers.has(node.layerId)).length
  const ownLayer = content.layers.find((layer) => layer.id === shape.layerId)
  if (members.some((node) => (layerOf.get(node.layerId) ?? shape.layerId) === shape.layerId) && ownLayer && !ownLayer.visible && !layersShown.includes(ownLayer.id)) layersShown.push(ownLayer.id)

  // U4: an id of G that C has gets a new one.
  const takenShapes = new Set(Object.keys(content.nodes))
  const shapes = members.map((node) => {
    let id = node.id
    while (takenShapes.has(id)) id = make('n')
    takenShapes.add(id)
    return { from: node.id, id, layerId: layerOf.get(node.layerId) ?? shape.layerId }
  })
  const idAfter = new Map(shapes.map((one) => [one.from, one.id]))
  const takenEdges = new Set(Object.keys(content.edges))
  const edges = Object.values(inner.edges).map((edge) => {
    let id = edge.id
    while (takenEdges.has(id)) id = make('e')
    takenEdges.add(id)
    return { from: edge.id, id }
  })
  // A loop of G comes out with its two shapes, after the loops of C. One at W goes with W, and leaves its room.
  const homeLoopsAtShape = homeLoopsAt(content, shapeId)
  const { [shapeId]: _unwrapped, ...stay } = content.nodes
  const homeLoops = homeLoopsTravel(inner, { nodes: stay, loops: content.loops }, idAfter, () => make('h'))

  // U3: they keep their places when W stands within the box round them (a wrap that was not moved since) and
  // none of them comes to stand on a shape that stays; else they move as one block to the free place nearest
  // to where W stood. A shape that comes back onto a layer the diagram has stands on a shape of THAT layer
  // only: shapes of two layers may stand one above the other, and did before a wrap. One that comes onto a
  // new layer was never drawn here: for it every layer counts, since the flat view draws them in one plane.
  const box = footprintUnion(members) as Rect2
  const staying = Object.values(content.nodes).filter((node) => node.id !== shapeId && node.kind !== 'zone')
  const fresh = new Set(layersAdded.map((added) => added.layer.id))
  const within = shape.position.x >= box.minX && shape.position.x <= box.maxX && shape.position.z >= box.minZ && shape.position.z <= box.maxZ
  const clear = !members.some((node) => {
    if (node.kind === 'zone') return false
    const onto = layerOf.get(node.layerId) ?? shape.layerId
    const mine = footprintBounds(node)
    return staying.some((other) => (fresh.has(onto) || other.layerId === onto) && rectsIntersect(mine, footprintBounds(other)))
  })
  const snapped = hints.grid !== undefined && hints.grid > 0
  const move: Vec2 = within && clear ? { x: 0, z: 0 } : freePlace(box, shape.position, staying.map(footprintBounds), snapped ? (hints.grid as number) : STEP, snapped)
  const moved = !(within && clear)

  // U5: an end at W that says a shape of G ends at it; one that says nothing ends at the way in or starts at the way out.
  const entryFrom = hints.entry !== undefined && has(inner.nodes, hints.entry) ? hints.entry : members[0].id
  const exitFrom = hints.exit !== undefined && has(inner.nodes, hints.exit) ? hints.exit : members[members.length - 1].id
  const ends: UnwrapPlan['ends'] = []
  const arriving = new Set<ID>()
  const leaving = new Set<ID>()
  for (const edge of Object.values(content.edges)) {
    for (const end of ['source', 'target'] as const) {
      if (edge[end].nodeId !== shapeId) continue
      const way = wayFor(edge, end, inner, entryFrom, exitFrom, hints.exitFor)
      ends.push({ edge: edge.id, end, to: idAfter.get(way.to) as ID, said: way.said })
      if (!way.said) (end === 'target' ? arriving : leaving).add(edge.id)
    }
  }

  return {
    shape: shapeId,
    diagram: inner.id,
    layerId: shape.layerId,
    shapes,
    edges,
    homeLoops,
    homeLoopsAtShape,
    layersAdded,
    layersShown,
    crowded,
    move,
    moved,
    ends,
    entry: idAfter.get(entryFrom) as ID,
    exit: idAfter.get(exitFrom) as ID,
    unsaid: { arriving: arriving.size, leaving: leaving.size },
  }
}

/**
 * Carries a planned Unwrap out in place, on a document and one of its diagrams (`content`: the document itself
 * for the diagram that is open in the store; `diagramId`: null for the main diagram): the shapes and connectors
 * of the diagram inside come onto the diagram, each on the layer the plan says, and its loops with them, after
 * the loops that stand there (model/homeLoopTravel.ts); every connector that ended at the shape ends at a shape
 * that came out; a loop at the shape goes with it; the shape goes and its diagram leaves the document; and every
 * reference follows before this ends: what the scenarios said of the diagram inside they say of this diagram, a
 * start at the shape is a start at the way in, what else named the shape itself goes with it, and a way that
 * the diagram above said into the shape names the way in or the way out. The bands that come out stay bands of a
 * Sankey that looks as theirs did (model/sankeyTravel.ts): `sankeysLeft` hears what else became of them.
 */
export function applyUnwrap(doc: ArchDocument, content: DiagramContent, diagramId: ID | null, plan: UnwrapPlan, sankeysLeft?: (left: SankeysLeft) => void): void {
  const inner: SubDiagram | undefined = doc.diagrams?.[plan.diagram]
  if (!inner || !has(content.nodes, plan.shape)) return
  const shapeAfter = new Map(plan.shapes.map((one) => [one.from, one.id]))
  const edgeAfter = new Map(plan.edges.map((one) => [one.from, one.id]))
  const sankeys = sankeysTravel(inner, { shapes: shapeAfter, edges: edgeAfter })
  const shifted = (p: Vec2): Vec2 => (plan.moved ? placeMoved(p, plan.move, WORLD) : p)

  // What the diagram above said of W (one level deep) it says of the way in and the way out: read before W goes.
  const above = waysInto(doc, content, diagramId, [plan.shape])

  if (plan.layersAdded.length > 0 || plan.layersShown.length > 0) {
    const layers = content.layers.map((layer) => (plan.layersShown.includes(layer.id) ? { ...layer, visible: true } : layer))
    for (const added of plan.layersAdded) addLayerAt(layers, Math.min(added.at, layers.length), { ...added.layer })
    layLayers(content, layers)
  }
  for (const one of plan.shapes) {
    const node = inner.nodes[one.from]
    if (!node) continue
    content.nodes[one.id] = { ...node, id: one.id, layerId: one.layerId, position: shifted(node.position), ...(node.later && plan.moved ? { later: placesMoved(node.later, plan.move, WORLD) } : {}) }
  }
  for (const one of plan.edges) {
    const edge = inner.edges[one.from]
    if (!edge) continue
    const next: EdgeItem = {
      ...edge,
      id: one.id,
      source: { ...edge.source, nodeId: shapeAfter.get(edge.source.nodeId) ?? edge.source.nodeId },
      target: { ...edge.target, nodeId: shapeAfter.get(edge.target.nodeId) ?? edge.target.nodeId },
    }
    if (edge.waypoints && plan.moved) next.waypoints = edge.waypoints.map(shifted)
    content.edges[one.id] = next
  }
  for (const one of plan.ends) {
    const edge = content.edges[one.edge]
    if (!edge) continue
    const was = edge[one.end]
    // Said: the side and the place the end has at W, where that side faces where the connector goes next from
    // the shape that came out; with bend points, else the side that does (the wrap's own rule, `sideToward`:
    // a side the wrap chose at W for where W stood is chosen again for where the shape stands). Where two bend
    // points or more say which way the connector goes on, a side from which it would run straight back gives
    // way too. Not said: the app chooses the side.
    const bends = edge.waypoints ?? []
    const home = content.nodes[one.to]
    const far = content.nodes[(one.end === 'source' ? edge.target : edge.source).nodeId]?.position
    const towards = one.end === 'source' ? bends[0] : bends[bends.length - 1]
    const side = one.said && home && towards ? sideToward(was.side, footprintBounds(home), towards, (one.end === 'source' ? bends[1] : bends[bends.length - 2]) ?? far ?? towards, bends.length > 1) : was.side
    const end: EdgeEnd = one.said ? { nodeId: one.to, side, ...(side === was.side && was.offset !== undefined ? { offset: was.offset } : {}) } : { nodeId: one.to, side: 'auto' }
    // Bends of the page are measured from the shape that is gone.
    const { waypointsApart: _ofTheShape, ...joined } = edge
    content.edges[one.edge] = one.end === 'source' ? { ...joined, source: end } : { ...joined, target: end }
  }
  // A connector of the shape to itself may join two shapes now, and only a loop says a logic.
  for (const one of plan.ends) {
    const edge = content.edges[one.edge]
    if (edge?.logic === undefined || isLoop(edge)) continue
    const { logic: _logic, ...joins } = edge
    content.edges[one.edge] = joins
  }
  dropHomeLoops(content, plan.homeLoopsAtShape)
  carryHomeLoops(inner, content, shapeAfter, plan.homeLoops)
  // What came out is there in the phases it was there in inside the shape, and in no other.
  boundByHolder(doc, content.nodes[plan.shape], [...plan.shapes.map((one) => content.nodes[one.id]), ...plan.edges.map((one) => content.edges[one.id])])
  delete content.nodes[plan.shape]
  if (doc.diagrams) {
    delete doc.diagrams[plan.diagram]
    if (Object.keys(doc.diagrams).length === 0) delete doc.diagrams
  }
  const left = carrySankeys({ nodes: {}, edges: {}, ...sankeysCarried(inner) }, content, sankeys, { shapes: shapeAfter, edges: edgeAfter }, plan.move)
  sankeysLeft?.(left)
  for (const { edge, end } of above) edge[end] = { ...edge[end], inside: end === 'target' ? plan.entry : plan.exit }
  followInScenarios(doc, diagramId, plan, shapeAfter, edgeAfter)
  followNewIds(doc, plan.diagram, diagramId, { shapes: shapeAfter, edges: edgeAfter })
}

/** The seven places in which a scenario names a shape or a connector (`withoutRefs` knows the same ones). */
function followInScenarios(doc: ArchDocument, diagramId: ID | null, plan: UnwrapPlan, shapeAfter: ReadonlyMap<ID, ID>, edgeAfter: ReadonlyMap<ID, ID>): void {
  const scenarios = doc.factory?.scenarios
  if (!doc.factory || !Array.isArray(scenarios)) return
  const out = <T extends { diagram?: ID }>(ref: T): void => {
    if (diagramId === null) delete ref.diagram
    else ref.diagram = diagramId
  }
  const shape = (ref: NodeRef | undefined): void => {
    if (!ref || ref.diagram !== plan.diagram) return
    ref.node = shapeAfter.get(ref.node) ?? ref.node
    out(ref)
  }
  const link = (ref: EdgeRef | undefined): void => {
    if (!ref || ref.diagram !== plan.diagram) return
    ref.edge = edgeAfter.get(ref.edge) ?? ref.edge
    out(ref)
  }
  const change = (entry: ScenarioChange): void => {
    const target = entry?.target
    if (!target) return
    if ('node' in target) shape(target)
    else if ('edge' in target) link(target)
  }
  const list = <T>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : [])
  for (const scenario of scenarios) {
    if (!scenario) continue
    for (const start of list(scenario.starts)) {
      // A start at W itself is a start at the way in.
      if (start.at && (start.at.diagram ?? null) === diagramId && start.at.node === plan.shape) start.at.node = plan.entry
      else shape(start.at)
    }
    for (const step of list(scenario.steps)) {
      for (const hop of list(step.hops)) link(hop)
      shape(step.at)
      eachListedRef(step, { shape, link })
    }
    for (const entry of list(scenario.changes)) change(entry)
    for (const check of list(scenario.expects)) shape(check.at)
    for (const whatIf of list(scenario.whatIfs)) for (const entry of list(whatIf?.changes)) change(entry)
  }
  // What else named W itself (a change, an expectation, a step shown at it) goes with it, as when a shape is deleted.
  doc.factory = withoutRefs(doc.factory, { nodes: new Set([plan.shape]), edges: new Set(), diagram: diagramId })
}
