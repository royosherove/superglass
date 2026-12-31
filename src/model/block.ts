import { nameInMarksWhole } from '../api/labelSaid'
import { createEdge, createNode, LINE_COLORS } from './defaults'
import { edgeLookForRole, resolveEdgeFactory } from './factory'
import { footprintBounds, footprintUnion, rectCenter, rectUnion } from './geometry'
import type { Rect2 } from './geometry'
import { newId } from './ids'
import { withoutSheetBox } from './layerSheet'
import { docAsOf, layPhases, phasesOf, ranksOf, thereAsOf, thereIn } from './phases'
import type { MarkWrite } from './phases'
import { placesMoved } from './shapeDiffers'
import { refListsTurned } from './stepFields'
import type { ArchDocument, DiagramContent, EdgeItem, ID, Layer, NodeItem, Scenario, ScenarioStep, SubDiagram, Vec2 } from './types'
import { applyUnwrap, freePlace, idOf, nameOf, planUnwrap, sameLayer, STEP, unwrapRefusal } from './unwrap'
import type { UnwrapPlan } from './unwrap'
import { FACTORY_LIMITS, LIMITS, WORLD } from './validate'

/**
 * Inserting a block: a small diagram of its own (a part of a factory) lands in a diagram that exists, in free
 * room at the place it is asked for, wired to it, with its steps in the stories. In the form of a wrap and an
 * unwrap: a plan first (`planInsert`: what would be done, or a sentence that says why not, and nothing is
 * changed), then its carrying-out in place (`applyInsert`), one implementation for the store and for an operation.
 *
 * A block lands BY THE UNWRAP'S OWN PLAN (model/unwrap.ts): its diagram is laid into the document as the diagram
 * inside a shape that holds it, the wires are laid at that shape and the steps into the stories, and the shape
 * is unwrapped. So the ids (new only where the diagram has them), the ends of the wires and what the stories
 * say follow one rule, the unwrap's. The holder is never seen.
 *
 * In the words below C is the diagram, B the block's document.
 */

/** How a block joins what it lands beside, by the ids of its document. */
export interface BlockWays {
  /** The shape work comes in at. A block that only makes work has none. */
  in?: ID
  /** The shapes work goes on from, each with the outcome it waits for where it has one. */
  outs: ReadonlyArray<{ from: ID; on?: string }>
  /** The outcomes that send work back, each with the shape it leaves. */
  backs: ReadonlyArray<{ from: ID; on: string }>
}

/** A block: its name, its document (the main diagram lands; its first scenario's steps are its steps) and its ways. */
export interface Block {
  name: string
  doc: ArchDocument
  ways: BlockWays
}

/** Where a block lands. With neither `on` nor `after`: in free room, wired to nothing. */
export interface InsertAt {
  /** A hand-off of C: the block goes between its two shapes. */
  on?: ID
  /** A shape of C: the block goes after it. */
  after?: ID
  /** With `after`: as a second way out of the shape, whatever leaves it already. */
  branch?: true
  /** With nothing to land beside: the place the block's middle is tried at first. */
  around?: Vec2
  /** With nothing to land beside: the layer of C for the shapes whose own layer C has no name for. */
  layer?: ID
  /** After a shape: the scenario that is told the block's steps, where several could be. */
  scenario?: ID
}

/** What only the caller knows. The model reads no engine: it calls what it is handed. */
export interface InsertHints {
  /** How many steps of each scenario's story cannot happen in a document, by the scenario's id. */
  cannotHappen?: (doc: ArchDocument) => Map<ID, number>
  /** The grid step when the diagram snaps. */
  grid?: number
  /** The room the name written under a shape takes in plan, where the view writes names there: a block lands on no name and lays none of its own on a shape. */
  names?: (node: NodeItem) => Rect2 | null
  /** The room that what else the view writes on the stage takes in plan on a layer (the lines under shapes, which are of the screen and in no document): a block lands under none. */
  written?: (layerId: ID) => readonly Rect2[]
  /** The room in plan, on a layer, of the line the view will write under a shape that lands (it draws none before the shape stands): the block's box takes it in. */
  lineUnder?: (node: NodeItem, layerId: ID) => Rect2 | null
  /** The phase what lands comes in with (model/phases.ts). */
  phase?: ID
}

/** Why a scenario was not told the block's steps. */
export type Untold = 'noStepEnds' | 'cannotHappen' | 'tooMany'

/** What an insert comes to. Nothing in it is an object of the document it was planned on. */
export interface InsertPlan {
  name: string
  /** The shape that holds the block's diagram until it is unwrapped. */
  holder: NodeItem
  /** The block's diagram as it is laid under the holder: at its free place, on layers C has. */
  diagram: SubDiagram
  /** The hand-off that is cut, which ends at the block from now on, with the bend points it keeps. */
  cut?: { edge: ID; bends: Vec2[] }
  /**
   * The hand-off the block lands on where a phase before the block's has it too. It is not cut: it keeps both its
   * ends with these two fields (`mark`: gone from the block's phase on), a wire like it (`twin`) leads to the
   * block and the stories that go through the block travel that wire, and the stories of the earlier phases
   * (`stories`) are told as they were.
   */
  kept?: { mark: MarkWrite; twin: ID; stories: ID[] }
  /** The new connectors, each with an end at the holder. */
  wires: EdgeItem[]
  /** Those of `wires` that are drawn as the hand-off the block lands on is, by their ids: the twin of one that is kept, and every wire that leaves a block with no hand-off of its own. */
  asLandedOn: ID[]
  /** For each wire that leaves the block, the shape of B it leaves from. */
  leaves: Record<ID, ID>
  /** The shape of C the block is wired from, and the one its ways out go on to. */
  from?: ID
  to?: ID
  /** Whether the block is a second way out of `from`. */
  branch: boolean
  /** How many outcomes of the block send work back. They are wired to `from`, where there is one. */
  backs: number
  /** How many steps the block tells. */
  steps: number
  /** The scenarios that are told them: the steps as laid, and the place in the scenario's list each run goes to, the last first. */
  told: Array<{ scenario: ID; at: number[]; steps: ScenarioStep[] }>
  /** The scenarios that are not, each with why; one with no scenario where none had a step to go on from. */
  untold: Array<{ scenario?: ID; why: Untold }>
  /** After a shape: every scenario that could be told the steps, in the document's order. */
  stories: ID[]
  unwrap: UnwrapPlan
}

/** One grid pitch of the examples: how far east of a shape a block lands at the most. */
const PITCH = 240
/** How many steps of the search a block keeps clear all round: the words on its wires need the room. */
const AIR = 2

const has = <T>(map: Record<ID, T>, id: ID | undefined): id is ID => id !== undefined && Object.hasOwn(map, id)

/** Whether an insert was refused: then it is the sentence that says why. */
export function isRefusal(plan: InsertPlan | string): plan is string {
  return typeof plan === 'string'
}

/** The hand-offs that leave a shape, in the order drawn. */
export function waysOutOf(content: DiagramContent, shapeId: ID): EdgeItem[] {
  return Object.values(content.edges).filter((edge) => edge.source.nodeId === shapeId && resolveEdgeFactory(content, edge).role === 'flow')
}

/** Why a block with no way in cannot go after a shape or on a connector. */
export function noWayIn(name: string): string {
  return `${nameInMarksWhole(name)} only starts work: nothing can lead into it. Insert it with nothing selected.`
}

/** How a block joins C: wired to nothing, on a hand-off that is cut, or after a shape as a new way out of it. */
type Join = { kind: 'free' } | { kind: 'cut'; edge: EdgeItem; from: NodeItem; to: NodeItem } | { kind: 'end'; from: NodeItem; branch: boolean }

function cutOf(content: DiagramContent, edge: EdgeItem): Join | string {
  const from = content.nodes[edge.source.nodeId]
  const to = content.nodes[edge.target.nodeId]
  if (!from || !to) return 'That connector has lost a shape it ends at.'
  return { kind: 'cut', edge, from, to }
}

/** Rule 4 and 5: what `at` asks for, or the sentence that says why it cannot be. */
function joinOf(content: DiagramContent, at: InsertAt): Join | string {
  if (at.on !== undefined) {
    const edge = content.edges[at.on]
    if (!edge) return 'That connector is not on this diagram.'
    if (resolveEdgeFactory(content, edge).role !== 'flow') return 'A block goes where work travels: that connector is no hand-off.'
    return cutOf(content, edge)
  }
  if (at.after === undefined) return { kind: 'free' }
  const from = content.nodes[at.after]
  if (!from) return 'That shape is not on this diagram.'
  const outs = waysOutOf(content, from.id)
  if (at.branch || outs.length === 0) return { kind: 'end', from, branch: outs.length > 0 }
  if (outs.length === 1) return cutOf(content, outs[0])
  const listed = outs.map((edge) => {
    const on = resolveEdgeFactory(content, edge).on
    const to = content.nodes[edge.target.nodeId]
    return `to ${to ? nameOf(to) : 'a shape'}${on ? ` (${on})` : ''}`
  })
  return `${outs.length} hand-offs leave ${nameOf(from)}: ${listed.join(', ')}. Say which one the block goes on, or that it is a second way out.`
}

/** How far two boxes are apart: zero where they touch or overlap. */
function apart(a: Rect2, b: Rect2): number {
  return Math.max(0, b.minX - a.maxX, a.minX - b.maxX, b.minZ - a.maxZ, a.minZ - b.maxZ)
}

/** The spacing a diagram has at a shape: how far the nearest shape that a connector joins to it stands from it. */
function spacingAt(content: DiagramContent, shape: NodeItem): number {
  const box = footprintBounds(shape)
  let least = Infinity
  for (const edge of Object.values(content.edges)) {
    const other = edge.source.nodeId === shape.id ? edge.target.nodeId : edge.target.nodeId === shape.id ? edge.source.nodeId : undefined
    const gap = has(content.nodes, other) ? apart(box, footprintBounds(content.nodes[other])) : 0
    if (gap > 0) least = Math.min(least, gap)
  }
  return least
}

/** Rule 4: where the middle of the block's box is tried first. */
function placeOf(content: DiagramContent, join: Join, at: InsertAt, box: Rect2, wayIn: NodeItem | undefined): Vec2 {
  if (join.kind === 'free') return at.around ?? { x: 0, z: 0 }
  const from = footprintBounds(join.from)
  if (join.kind === 'cut') {
    const a = rectCenter(from)
    const b = rectCenter(footprintBounds(join.to))
    return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
  }
  // East of the shape, the way in on the shape's row.
  const middle = rectCenter(box)
  const gap = Math.min(PITCH, spacingAt(content, join.from))
  return { x: from.maxX + gap + (box.maxX - box.minX) / 2, z: rectCenter(from).z + middle.z - (wayIn?.position.z ?? middle.z) }
}

/** The bend points a cut hand-off keeps: those it passes before it has come as far as the block's box. */
function bendsBefore(edge: EdgeItem, from: NodeItem, box: Rect2): Vec2[] {
  const start = rectCenter(footprintBounds(from))
  const reach = Math.hypot(Math.max(0, box.minX - start.x, start.x - box.maxX), Math.max(0, box.minZ - start.z, start.z - box.maxZ))
  const kept: Vec2[] = []
  let gone = 0
  let last = start
  for (const bend of edge.waypoints ?? []) {
    gone += Math.hypot(bend.x - last.x, bend.z - last.z)
    if (gone >= reach) break
    kept.push({ ...bend })
    last = bend
  }
  return kept
}

/** A hand-off a block lands on as it ends at the block: its look, its words and all it is for a run, with the bend points it keeps. */
function endingAt(edge: EdgeItem, holder: ID, bends: readonly Vec2[]): EdgeItem {
  const next: EdgeItem = { ...edge, target: { nodeId: holder, side: 'auto' } }
  if (bends.length > 0) next.waypoints = bends.map((bend) => ({ ...bend }))
  else delete next.waypoints
  delete next.waypointsApart
  return next
}

/**
 * What the phases say of the hand-off a block lands on, where a phase BEFORE the one in hand has it too (the
 * phases' one rule: model/phases.ts): its two fields as they will be, gone from the phase in hand unless it is
 * gone by then already. Such a hand-off is not cut: the earlier phases would lose their way. Undefined where no
 * phase is in hand or no earlier phase has the hand-off: it is cut.
 */
function keptFor(doc: ArchDocument, diagram: ID | null, edge: EdgeItem, phase: ID | undefined): MarkWrite | undefined {
  const phases = phasesOf(doc)
  const ranks = ranksOf(phases)
  const at = phase === undefined ? undefined : ranks.get(phase)
  if (at === undefined || !phases.slice(0, at).some((earlier) => thereIn(doc, earlier.id, diagram).connectors.includes(edge.id))) return undefined
  return { diagram, kind: 'connector', id: edge.id, phase: edge.phase, until: thereAsOf(edge, at, ranks) ? phase : edge.until }
}

/**
 * The stories that travel a kept hand-off and are an EARLIER phase's: every connector they travel in this diagram
 * is there in a phase before the one in hand, and not every one is there in the phase in hand (no field of a
 * story says its phase: what it travels does). They are told as they were, along the hand-off that stays.
 */
function earlierStories(doc: ArchDocument, diagram: ID | null, edge: ID, phase: ID | undefined): ID[] {
  const phases = phasesOf(doc)
  const at = phase === undefined ? undefined : ranksOf(phases).get(phase)
  if (at === undefined) return []
  const there = phases.slice(0, at + 1).map((one) => new Set(thereIn(doc, one.id, diagram).connectors))
  const fits = (travelled: readonly ID[], rank: number): boolean => travelled.every((id) => there[rank].has(id))
  const earlier = (scenario: Scenario): boolean => {
    const travelled = scenario.steps.flatMap((step) => step.hops.filter((hop) => (hop.diagram ?? null) === diagram).map((hop) => hop.edge))
    return travelled.includes(edge) && !fits(travelled, at) && there.slice(0, at).some((_, rank) => fits(travelled, rank))
  }
  return (doc.factory?.scenarios ?? []).filter((scenario) => scenario && Array.isArray(scenario.steps) && earlier(scenario)).map((scenario) => scenario.id)
}

/** A new hand-off like one that is kept, from its source to the block: it comes in with the block and stays. */
function arrivingLike(edge: EdgeItem, holder: ID, bends: readonly Vec2[], phase: ID | undefined): EdgeItem {
  const { until: _until, ...like } = structuredClone(endingAt(edge, holder, bends))
  return { ...like, id: newId('e'), phase }
}

/** Rule 3: for each layer of B that holds a shape, the layer of C its shapes go to: the one of its name, else the holder's. */
function layersFor(content: DiagramContent, block: ArchDocument, holderLayer: Layer): Map<ID, Layer> {
  const used = new Set(Object.values(block.nodes).map((node) => node.layerId))
  const onto = new Map<ID, Layer>()
  for (const layer of block.layers) if (used.has(layer.id)) onto.set(layer.id, sameLayer(content.layers, layer) ?? holderLayer)
  return onto
}

/** B's main diagram as it goes under the holder: moved by `move`, every shape on a layer of C. */
function diagramOf(block: Block, onto: ReadonlyMap<ID, Layer>, holderLayer: Layer, move: Vec2): SubDiagram {
  const shifted = (p: Vec2): Vec2 => ({ x: p.x + move.x, z: p.z + move.z })
  // A box that a layer keeps of its sheet stays with the layer of the drawing, as where shapes are wrapped or moved into a shape.
  const layers = [...new Set([...onto.values()])].map(withoutSheetBox)
  const nodes: Record<ID, NodeItem> = {}
  for (const node of Object.values(block.doc.nodes)) {
    nodes[node.id] = { ...structuredClone(node), layerId: (onto.get(node.layerId) ?? holderLayer).id, position: shifted(node.position), ...(node.later ? { later: placesMoved(node.later, move, WORLD) } : {}) }
  }
  const edges: Record<ID, EdgeItem> = {}
  for (const edge of Object.values(block.doc.edges)) {
    edges[edge.id] = { ...structuredClone(edge), ...(edge.waypoints ? { waypoints: edge.waypoints.map(shifted) } : {}) }
  }
  return { id: newId('g'), name: block.name, layers, groundLayerId: layers[0].id, nodes, edges, views: [] }
}

/** A new hand-off, drawn as the block's own are; one that sends work back in the colour the examples give a way back. */
function handOff(look: Pick<EdgeItem, 'style' | 'routing'> | undefined, source: ID, target: ID, on: string | undefined, back: boolean, phase: ID | undefined): EdgeItem {
  const orange = LINE_COLORS.find((one) => one.id === 'orange')?.color
  const edge = createEdge({
    source,
    target,
    routing: look?.routing,
    style: { ...(look?.style ?? edgeLookForRole('flow')), ...(back && orange ? { color: orange } : {}) },
    phase,
  })
  edge.factory = { role: 'flow', ...(on ? { on } : {}) }
  return edge
}

/** A step of B as a scenario of C says it while the block is still inside its holder. */
function carried(step: ScenarioStep, diagram: ID): ScenarioStep {
  const inBlock = <T extends { diagram?: ID }>(ref: T): T => ({ ...ref, diagram })
  const next: ScenarioStep = { ...structuredClone(step), id: newId('st'), hops: step.hops.map(inBlock) }
  if (step.at) next.at = inBlock(step.at)
  Object.assign(next, refListsTurned(step, { shape: inBlock, link: inBlock }))
  // A camera chosen for the block's own document looks at nothing here.
  delete next.shot
  return next
}

/** Rule 7: why this block cannot land at this join, in one sentence, or null. `onto` is where its layers go (`layersFor`). */
function refusalOf(content: DiagramContent, block: Block, join: Join, onto: ReadonlyMap<ID, Layer>): string | null {
  const shapes = Object.keys(block.doc.nodes).length
  if (shapes === 0) return `${nameInMarksWhole(block.name)} has no shape to insert.`
  if (Object.keys(block.doc.diagrams ?? {}).length > 0) return `${nameInMarksWhole(block.name)} has diagrams inside its shapes: such a block cannot be inserted yet.`
  if (join.kind !== 'free' && !has(block.doc.nodes, block.ways.in)) return noWayIn(block.name)
  if (join.kind === 'cut' && block.ways.outs.length === 0) {
    return `Nothing leaves ${nameInMarksWhole(block.name)}, so it cannot go between ${nameOf(join.from)} and ${nameOf(join.to)}: put it after a shape that nothing leaves.`
  }
  const wiredTo = join.kind === 'free' ? [] : join.kind === 'cut' ? [join.from, join.to] : [join.from]
  const locked = wiredTo.find((shape) => shape.locked)
  if (locked) return `${nameOf(locked)} is locked: unlock it to wire a block to it.`
  const lockedLayer = [...onto.values()].find((layer) => layer.locked)
  if (lockedLayer) return `${lockedLayer.name} is locked: unlock it to insert onto it.`
  const connectors = Object.keys(block.doc.edges).length + block.ways.outs.length + block.ways.backs.length + 1
  if (Object.keys(content.nodes).length + shapes > LIMITS.nodes || Object.keys(content.edges).length + connectors > LIMITS.edges) {
    return `${nameInMarksWhole(block.name)} would be more than a diagram holds (${LIMITS.nodes} shapes, ${LIMITS.edges} connectors).`
  }
  return null
}

/**
 * Rule 4: how far the block moves to the free place nearest to where it is asked for, and the box it takes
 * there: the box round its shapes and, where the caller hands them, the names and the lines under them, clear of every shape
 * that stays, of every layer, of their names, and of what else the caller says is written on the layer it lands on.
 */
function freeRoomFor(content: DiagramContent, block: Block, join: Join, at: InsertAt, layerId: ID, hints: InsertHints): { move: Vec2; landed: Rect2 } {
  const rooms = (nodes: readonly NodeItem[]): Rect2[] =>
    nodes.flatMap((node) => {
      const name = hints.names?.(node)
      return name ? [footprintBounds(node), name] : [footprintBounds(node)]
    })
  const members = Object.values(block.doc.nodes)
  const ownLines = members.flatMap((node) => hints.lineUnder?.(node, layerId) ?? [])
  const box = [...rooms(members), ...ownLines].reduce<Rect2>(rectUnion, footprintUnion(members) as Rect2)
  const snapped = hints.grid !== undefined && hints.grid > 0
  const staying = [...rooms(Object.values(content.nodes).filter((node) => node.kind !== 'zone')), ...(hints.written?.(layerId) ?? [])]
  const wayIn = has(block.doc.nodes, block.ways.in) ? block.doc.nodes[block.ways.in] : undefined
  const move = freePlace(box, placeOf(content, join, at, box, wayIn), staying, AIR * (snapped ? (hints.grid as number) : STEP), snapped)
  return { move, landed: { minX: box.minX + move.x, maxX: box.maxX + move.x, minZ: box.minZ + move.z, maxZ: box.maxZ + move.z } }
}

/** The new connectors at the holder: the one that arrives, the ones that go on to the next shape, each with the shape of B it leaves, and all of them. */
interface Wires {
  all: EdgeItem[]
  asLandedOn: ID[]
  leaves: Record<ID, ID>
  arriving?: EdgeItem
  onward: Array<{ from: ID; wire: EdgeItem }>
}

/** Rule 5: the wires, drawn as the block's own hand-offs are (else as the one that is cut). `twin`: the hand-off that arrives in place of one that is kept. */
function wiresOf(block: Block, join: Join, holder: ID, phase: ID | undefined, twin: EdgeItem | undefined): Wires {
  const own = Object.values(block.doc.edges).find((edge) => resolveEdgeFactory(block.doc, edge).role === 'flow')
  const look = own ?? (join.kind === 'cut' ? join.edge : undefined)
  const wires: Wires = { all: [], asLandedOn: [], leaves: {}, onward: [] }
  const leaving = (from: ID, to: ID, on: string | undefined, back: boolean): EdgeItem => {
    const wire = handOff(look, holder, to, on, back, phase)
    wires.all.push(wire)
    wires.leaves[wire.id] = from
    return wire
  }
  wires.arriving = join.kind === 'end' ? handOff(look, join.from.id, holder, undefined, false, phase) : twin
  if (wires.arriving) wires.all.push(wires.arriving)
  if (join.kind === 'cut') wires.onward = block.ways.outs.map((out) => ({ from: out.from, wire: leaving(out.from, join.to.id, out.on, false) }))
  if (join.kind !== 'free') for (const back of block.ways.backs) leaving(back.from, join.from.id, back.on, true)
  if (twin) wires.asLandedOn.push(twin.id)
  if (!own && look) wires.asLandedOn.push(...Object.keys(wires.leaves))
  return wires
}

/**
 * Rule 6: which scenarios are told the block's steps, and where, while the block is still inside its holder
 * (`inner`): the unwrap makes the steps follow. On a hand-off every scenario with a hop along it, after each
 * such hop, and the story goes on along the new hand-off; after a shape one scenario, after its last arrival.
 * The stories of an earlier phase (`staying`: `earlierStories`) are told nothing.
 */
function storiesOf(doc: ArchDocument, content: DiagramContent, diagramId: ID | null, block: Block, join: Join, at: InsertAt, wires: Wires, inner: ID, staying: readonly ID[]): Pick<InsertPlan, 'told' | 'untold' | 'stories'> {
  const told: InsertPlan['told'] = []
  const untold: InsertPlan['untold'] = []
  const stories: ID[] = []
  const blockSteps = block.doc.factory?.scenarios?.[0]?.steps ?? []
  if (blockSteps.length === 0 || join.kind === 'free') return { told, untold, stories }
  const here = (ref: { diagram?: ID }): boolean => (ref.diagram ?? null) === diagramId
  const hop = (edge: ID): ScenarioStep['hops'][number] => (diagramId === null ? { edge } : { edge, diagram: diagramId })
  const arrivesAt = (step: ScenarioStep, shape: ID): boolean => {
    const last = step.hops[step.hops.length - 1]
    const edge = last && here(last) ? content.edges[last.edge] : undefined
    return !!edge && (last.back ? edge.source : edge.target).nodeId === shape
  }
  const laid = (): ScenarioStep[] => {
    const steps = blockSteps.map((step) => carried(step, inner))
    if (join.kind === 'cut') {
      // The story goes on along the hand-off that leaves the shape the block's own story ends at.
      const ends = [...blockSteps].reverse().flatMap((step) => step.hops.slice(-1))[0]
      const endsAt = ends ? block.doc.edges[ends.edge]?.[ends.back ? 'source' : 'target'].nodeId : block.ways.in
      const next = wires.onward.find((one) => one.from === endsAt) ?? wires.onward[0]
      steps.push({ id: newId('st'), hops: [hop(next.wire.id)], say: '', title: nameOf(join.to) })
    } else if (wires.arriving) {
      // The block's first step is its arrival: whoever joins it gives it the join's hop.
      steps[0] = { ...steps[0], hops: [hop(wires.arriving.id)] }
      delete steps[0].at
    }
    return steps
  }
  for (const scenario of doc.factory?.scenarios ?? []) {
    if (!scenario || !Array.isArray(scenario.steps) || staying.includes(scenario.id)) continue
    const places = scenario.steps.flatMap((step, index) => {
      const goesOn = join.kind === 'cut' ? step.hops.some((one) => here(one) && one.edge === join.edge.id) : arrivesAt(step, join.from.id)
      return goesOn ? [index + 1] : []
    })
    if (places.length === 0) continue
    if (join.kind === 'end') stories.push(scenario.id)
    if (join.kind === 'end' && scenario.id !== (at.scenario ?? stories[0])) continue
    // On a hand-off every run along it goes through the block; after a shape the story goes on from its last arrival.
    const runs = (join.kind === 'cut' ? places : places.slice(-1)).reverse()
    const steps = runs.flatMap(laid)
    if (scenario.steps.length + steps.length > FACTORY_LIMITS.steps) untold.push({ scenario: scenario.id, why: 'tooMany' })
    else told.push({ scenario: scenario.id, at: runs, steps })
  }
  if (join.kind === 'end' && told.length === 0 && untold.length === 0) untold.push({ ...(at.scenario !== undefined ? { scenario: at.scenario } : {}), why: 'noStepEnds' })
  return { told, untold, stories }
}

/**
 * Plans the insert of `block` into `content`, a diagram of `doc`, and changes nothing: the plan, or one sentence
 * that says why the block cannot land as asked.
 */
export function planInsert(doc: ArchDocument, content: DiagramContent, block: Block, at: InsertAt, hints: InsertHints = {}): InsertPlan | string {
  const join = joinOf(content, at)
  if (typeof join === 'string') return join
  const holderLayer = content.layers.find((layer) => layer.id === (join.kind === 'free' ? at.layer : join.from.layerId)) ?? content.layers[0]
  const onto = layersFor(content, block.doc, holderLayer)
  const refusal = refusalOf(content, block, join, onto)
  if (refusal !== null) return refusal

  const { move, landed } = freeRoomFor(content, block, join, at, holderLayer.id, hints)
  const diagram = diagramOf(block, onto, holderLayer, move)
  // The holder stands within the box round the shapes, so the unwrap keeps them where they are laid.
  const middle = rectCenter(footprintUnion(Object.values(diagram.nodes)) as Rect2)
  const holder: NodeItem = { ...createNode({ layerId: holderLayer.id, x: middle.x, z: middle.z, label: block.name, phase: hints.phase, drawing: doc.settings }), explodesTo: diagram.id }
  const diagramId = idOf(doc, content) ?? null
  const bends = join.kind === 'cut' ? bendsBefore(join.edge, join.from, landed) : []
  const mark = join.kind === 'cut' ? keptFor(doc, diagramId, join.edge, hints.phase) : undefined
  const twin = mark && join.kind === 'cut' ? arrivingLike(join.edge, holder.id, bends, hints.phase) : undefined
  const kept = mark && twin ? { mark, twin: twin.id, stories: earlierStories(doc, diagramId, mark.id, hints.phase) } : undefined
  const wires = wiresOf(block, join, holder.id, hints.phase, twin)
  const plan: Omit<InsertPlan, 'unwrap'> = {
    name: block.name,
    holder,
    diagram,
    ...(join.kind === 'cut' && !kept ? { cut: { edge: join.edge.id, bends } } : {}),
    ...(kept ? { kept } : {}),
    wires: wires.all,
    asLandedOn: wires.asLandedOn,
    leaves: wires.leaves,
    ...(join.kind !== 'free' ? { from: join.from.id } : {}),
    ...(join.kind === 'cut' ? { to: join.to.id } : {}),
    branch: join.kind === 'end' && join.branch,
    backs: block.ways.backs.length,
    steps: block.doc.factory?.scenarios?.[0]?.steps.length ?? 0,
    ...storiesOf(doc, content, diagramId, block, join, at, wires, diagram.id, kept?.stories ?? []),
  }
  const draft = structuredClone({ doc, content })
  lay(draft.doc, draft.content, plan)
  const unwrap = planUnwrap(draft.doc, draft.content, holder.id, {
    ...(block.ways.in !== undefined ? { entry: block.ways.in } : {}),
    ...(block.ways.outs.length > 0 ? { exit: block.ways.outs[0].from } : {}),
    exitFor: (edge) => wires.leaves[edge.id],
    ...(hints.grid !== undefined && hints.grid > 0 ? { grid: hints.grid } : {}),
  })
  if (!unwrap) return unwrapRefusal(draft.doc, draft.content, holder.id) ?? `${nameInMarksWhole(block.name)} cannot be inserted here.`
  const whole: InsertPlan = { ...plan, unwrap }

  // The guard is the engine's, handed in: a landing that would add a step that cannot happen lays no step there.
  // Counted as of the phase in hand, the drawing a person has before them: every phase at once is no phase's factory.
  if (hints.cannotHappen && whole.told.length > 0) {
    const asOf = (one: ArchDocument): ArchDocument => docAsOf(one, hints.phase ?? null)
    const before = hints.cannotHappen(asOf(doc))
    applyUnwrap(draft.doc, draft.content, diagramId, unwrap)
    const after = hints.cannotHappen(asOf(draft.doc))
    const holds = (scenario: ID): boolean => (after.get(scenario) ?? 0) <= (before.get(scenario) ?? 0)
    whole.untold = [...whole.untold, ...whole.told.filter((one) => !holds(one.scenario)).map((one) => ({ scenario: one.scenario, why: 'cannotHappen' as const }))]
    whole.told = whole.told.filter((one) => holds(one.scenario))
  }
  return whole
}

/** The first half of an insert: the block inside its holder, wired, its steps told. */
function lay(doc: ArchDocument, content: DiagramContent, plan: Omit<InsertPlan, 'unwrap'>): void {
  if (!doc.diagrams) doc.diagrams = {}
  doc.diagrams[plan.diagram.id] = structuredClone(plan.diagram)
  content.nodes[plan.holder.id] = structuredClone(plan.holder)
  const cut = plan.cut ? content.edges[plan.cut.edge] : undefined
  if (plan.cut && cut) content.edges[plan.cut.edge] = endingAt(cut, plan.holder.id, plan.cut.bends)
  const { kept } = plan
  if (kept) layPhases(doc, { phases: [...phasesOf(doc)], marks: [kept.mark] })
  for (const wire of plan.wires) content.edges[wire.id] = structuredClone(wire)
  for (const one of plan.told) {
    const scenario = doc.factory?.scenarios?.find((each) => each?.id === one.scenario)
    if (!scenario) continue
    // A story that goes through the block travels the new hand-off in place of the one that is kept.
    if (kept) for (const step of scenario.steps) for (const hop of step.hops) if (hop.edge === kept.mark.id && (hop.diagram ?? null) === kept.mark.diagram) hop.edge = kept.twin
    const each = one.steps.length / one.at.length
    one.at.forEach((place, run) => scenario.steps.splice(place, 0, ...structuredClone(one.steps.slice(run * each, (run + 1) * each))))
  }
}

/**
 * Carries a planned insert out in place, on a document and one of its diagrams (`content`: the document itself
 * for the diagram that is open in the store; `diagramId`: null for the main diagram).
 */
export function applyInsert(doc: ArchDocument, content: DiagramContent, diagramId: ID | null, plan: InsertPlan): void {
  lay(doc, content, plan)
  applyUnwrap(doc, content, diagramId, plan.unwrap)
}

/** The shapes an insert lands, as ids of the diagram. */
export function landedBy(plan: InsertPlan): ID[] {
  return plan.unwrap.shapes.map((one) => one.id)
}
