import { conceptById, CONCEPTS, KINDS, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { footprintBounds, footprintCorners, pointInFootprint, rectCenter, rectUnion } from './geometry'
import type { Rect2 } from './geometry'
import { offersFor, runsAs } from './goesWith'
import { CLOSE } from './hasAlready'
import type { DiagramContent, ID, NodeItem, Vec2 } from './types'

/**
 * "Put in…": the shapes that are selected get a surrounding shape drawn round them,
 * chosen from the kinds that can surround them, such as a sandbox or an agent
 * runtime. Pure: which kinds are offered and in which order (`kindsFor`), which zones
 * that stand beside the selection can take it (`zonesHere`), why nothing can be put in as things are
 * (`whyNot`), and the plan of one pick (`planPutIn`) with its carrying-out in place (`applyPutIn`). The window
 * measures the shapes' names and the zones' titles and hands the figures in (`Measures`): the model reads no scene.
 *
 * BEING IN A ZONE IS WHERE A SHAPE STANDS, as everywhere in the app: its layer is the zone's and its middle
 * lies in the zone's footprint. Nothing new is saved: a plan makes an ordinary zone and moves the edges of
 * ordinary zones.
 */

/** Air between what is selected, names and all, and the edge of the zone drawn round it. */
export const AIR = 40
/** What stays clear between a zone's edge and the edge of a zone that stands in it, on its east, south and west. */
export const ROOM = 20
/** How many kinds the menu shows before "More kinds of zone". */
const MOST_FIRST = 4
/** How many zones that are here the menu offers. */
const MOST_HERE = 3
/** The kinds that fit whatever is selected, in the order they are offered. */
const FITS_ANYTHING: readonly string[] = ['factory-stage', 'boundary']

/** How far a shape and the name under it reach from the shape's middle, in plan. */
export interface Reach {
  x: number
  z: number
}

/** What the window measures for a plan: the scene knows where names and titles lie, the model does not. */
export interface Measures {
  /** The reach of a shape that is no zone: the same to both sides and up and down the layer. */
  reachOf: (shape: NodeItem) => Reach
  /** The room a zone's own title takes under its north edge: no edge of a zone inside it comes nearer. */
  titleRoomOf: (zone: NodeItem) => number
}

/** A surrounding kind: a concept of the catalogue that is drawn as a zone, or the plain "Zone" (`concept` null). */
export interface ZoneKind {
  concept: string | null
  label: string
  /** The catalogue's one sentence of it. */
  hint: string
}

/** A kind as the menu offers it. */
export interface KindRow {
  kind: ZoneKind
  /** The zone of this very kind that every selected shape stands in already: the row is greyed and names it. */
  has: NodeItem | null
}

/** The kinds for a selection: the few that fit it best, and the rest. */
export interface Kinds {
  first: KindRow[]
  more: KindRow[]
}

/** What a person picks: a new zone of a kind, or a zone that is here. */
export type PutInPick = { concept: string | null } | { zone: ID }

/** A zone whose edges move: the box it filled and the box it then fills. */
export interface Moved {
  id: ID
  was: Rect2
  box: Rect2
}

/** What a pick comes to: every figure a carrying-out and a sentence about it need. */
export interface PutInPlan {
  /** The new zone's kind and box; null where a zone that is here takes the selection. */
  made: { concept: string | null; box: Rect2 } | null
  /** The zone that is here and grows to take the selection; null where a new zone is made. */
  into: Moved | null
  /** The zones the selection stood in that move an edge out to make room, the innermost first. */
  grown: Moved[]
  /** The shapes that were not selected and stand in a zone from now on that they did not stand in before. */
  alsoInside: ID[]
  /** The zones whose edge the new edge crosses. */
  crossed: ID[]
}

const PLAIN: ZoneKind = { concept: null, label: KINDS.zone.label, hint: KINDS.zone.hint }

/** The catalogue's surrounding kinds, in its order: found by what they are drawn as, never listed. */
function surrounding(): ConceptSpec[] {
  return CONCEPTS.filter((concept) => concept.kind === 'zone')
}

function shapesOf(content: Pick<DiagramContent, 'nodes'>, ids: readonly ID[]): NodeItem[] {
  return ids.flatMap((id) => content.nodes[id] ?? [])
}

const area = (shape: NodeItem): number => shape.size.width * shape.size.depth

/** A zone that is turned is left as it stands: its edges are not the layer's north, east, south and west. */
const turned = (zone: NodeItem): boolean => zone.rotation % 360 !== 0

/** True where a shape stands in a zone; a zone stands only in a larger one (as `zoneOfNode` reads it). */
function holds(zone: NodeItem, shape: NodeItem): boolean {
  if (zone.id === shape.id || zone.layerId !== shape.layerId || !pointInFootprint(zone, shape.position)) return false
  return shape.kind !== 'zone' || area(zone) > area(shape)
}

/** The zones of the selection's layer that are not selected, the smallest first. */
function zonesBeside(content: Pick<DiagramContent, 'nodes'>, shapes: readonly NodeItem[]): NodeItem[] {
  const selected = new Set(shapes.map((shape) => shape.id))
  return Object.values(content.nodes)
    .filter((other) => other.kind === 'zone' && other.layerId === shapes[0]?.layerId && !selected.has(other.id))
    .sort((a, b) => area(a) - area(b))
}

/** How many of the shapes stand in the zone. */
const heldBy = (zone: NodeItem, shapes: readonly NodeItem[]): number => shapes.filter((shape) => holds(zone, shape)).length

/** True where the zone holds some of the shapes beside itself and not all of them. */
function holdsPart(zone: NodeItem, shapes: readonly NodeItem[]): boolean {
  const rest = shapes.filter((shape) => shape.id !== zone.id)
  const held = heldBy(zone, rest)
  return held > 0 && held < rest.length
}

/**
 * Rule 1: why the selection cannot be put in a zone as things are, as an instruction; null while it can. Any
 * kind of shape can (a zone, a text, a locked shape too): what counts is that all stand on one layer that can
 * be worked on.
 */
export function whyNot(content: Pick<DiagramContent, 'layers' | 'nodes'>, ids: readonly ID[]): string | null {
  const shapes = shapesOf(content, ids)
  const layers = new Set(shapes.map((shape) => shape.layerId))
  if (layers.size === 0) return 'Select a shape first'
  if (layers.size > 1) return `These shapes stand on ${layers.size} layers: select shapes of one layer`
  const layer = content.layers.find((one) => one.id === shapes[0].layerId)
  if (layer && !layer.visible) return `${layer.name} is hidden: show it to put its shapes in a zone`
  return layer?.locked ? `${layer.name} is locked: unlock it to put its shapes in a zone` : null
}

/**
 * The families a shape is of: the one it runs as ("AI agent" is listed with Flow and runs as an agent) and its
 * concept's own group of the catalogue ("AI model" runs as Models and is listed with Architecture), the first
 * before the second; one where they are the same.
 */
function familiesOf(shape: NodeItem): string[] {
  return [...new Set([runsAs(shape), conceptById(shape.concept)?.group].flatMap((family) => family ?? []))]
}

/** True for the pack of a notation, whose shapes stay plain, as the C4 model's. */
const ofNotation = (pack: (typeof SHIPPED_PACKS)[number] | undefined): boolean => pack?.shapes.some((shape) => shape.plain) === true

/**
 * The pack a kind comes with, where its zones are among the kinds of their family only for a selection with a
 * shape of that pack: the pack of a notation, a pack of zones alone, as Cloud's, or a pack that stays off the left
 * bar until a person ticks it, as Network's.
 */
const packKeptToItsOwn = (id: string) =>
  SHIPPED_PACKS.find((pack) => pack.shapes.some((shape) => shape.id === id) && (ofNotation(pack) || pack.bar === false || pack.shapes.every((shape) => shape.kind === 'zone')))

/**
 * The kinds that fit the selection, the likeliest first: for ONE shape what usually goes round it by the table
 * of what goes with a shape (each row with the zones it counts too); then the surrounding kinds of the
 * families the selected shapes are of, the family of most of them first; then the two that fit anything.
 * A zone of a notation's pack, of a pack of zones alone or of a pack off the left bar is among a family's kinds only where a shape of that
 * pack is selected: for any other selection the first kinds are what they were before the pack came. Among the
 * kinds of a family the zones of a notation's pack stand first, since whoever selected a shape of a notation
 * draws in it; the zones of a pack of zones alone keep their place in the catalogue's order.
 */
function fitting(content: DiagramContent, shapes: readonly NodeItem[]): string[] {
  const zones = surrounding()
  const amongItsOwn = (zone: ConceptSpec): boolean => {
    const pack = packKeptToItsOwn(zone.id)
    return pack === undefined || shapes.some((shape) => pack.shapes.some((one) => one.id === shape.concept))
  }
  const usual =
    shapes.length === 1
      ? offersFor(content, shapes[0]).flatMap(({ row }) =>
          'concept' in row && row.way === 'round' ? [row.concept, ...row.countsToo.concepts.filter((id) => zones.some((zone) => zone.id === id))] : [],
        )
      : []
  const counts = new Map<string, number>()
  for (const family of shapes.flatMap(familiesOf)) counts.set(family, (counts.get(family) ?? 0) + 1)
  const families = [...counts.keys()].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))
  const ofFamily = (family: string): ConceptSpec[] => {
    const kinds = zones.filter((zone) => zone.group === family && amongItsOwn(zone))
    const ofTheNotation = kinds.filter((zone) => ofNotation(packKeptToItsOwn(zone.id)))
    return [...ofTheNotation, ...kinds.filter((zone) => !ofTheNotation.includes(zone))]
  }
  return [...new Set([...usual, ...families.flatMap(ofFamily).map((zone) => zone.id), ...FITS_ANYTHING])]
}

/**
 * Rule 2: the surrounding kinds for a selection and their order, ONE function. At the most four stand first;
 * the rest follow in the catalogue's order, the plain "Zone" last. A row is greyed (`has`) where every selected
 * shape stands in a zone of that very kind already: of each such zone, not of the innermost alone.
 */
export function kindsFor(content: DiagramContent, ids: readonly ID[]): Kinds {
  const shapes = shapesOf(content, ids)
  const zones = surrounding()
  const holding = zonesBeside(content, shapes).filter((zone) => heldBy(zone, shapes) === shapes.length)
  const row = (kind: ZoneKind): KindRow => ({ kind, has: holding.find((zone) => (zone.concept ?? null) === kind.concept) ?? null })
  const ofConcept = (concept: ConceptSpec): KindRow => row({ concept: concept.id, label: concept.label, hint: concept.hint })
  const first = fitting(content, shapes).slice(0, MOST_FIRST)
  return {
    first: first.flatMap((id) => zones.filter((zone) => zone.id === id).map(ofConcept)),
    more: [...zones.filter((zone) => !first.includes(zone.id)).map(ofConcept), row(PLAIN)],
  }
}

const padded = (box: Rect2, by: number): Rect2 => ({ minX: box.minX - by, maxX: box.maxX + by, minZ: box.minZ - by, maxZ: box.maxZ + by })

const sameBox = (a: Rect2, b: Rect2): boolean => a.minX === b.minX && a.maxX === b.maxX && a.minZ === b.minZ && a.maxZ === b.maxZ

const within = (box: Rect2, point: Vec2): boolean => point.x >= box.minX && point.x <= box.maxX && point.z >= box.minZ && point.z <= box.maxZ

const boxArea = (box: Rect2): number => (box.maxX - box.minX) * (box.maxZ - box.minZ)

/** Rule 3: what a selected shape reaches: a zone its footprint (and `ROOM` more where it is taken in whole: `planNew`), any other shape itself and its name, the same to all four sides. */
function reachBox(shape: NodeItem, measures: Measures): Rect2 {
  if (shape.kind === 'zone') return footprintBounds(shape)
  const reach = measures.reachOf(shape)
  const { x, z } = shape.position
  return { minX: x - reach.x, maxX: x + reach.x, minZ: z - reach.z, maxZ: z + reach.z }
}

/** The box round every reach of the selection. */
function reachOfAll(shapes: readonly NodeItem[], measures: Measures): Rect2 {
  return shapes.map((shape) => reachBox(shape, measures)).reduce((all, box) => rectUnion(all, box))
}

/** The air between two boxes: 0 where they touch or lie on one another. */
function airBetween(a: Rect2, b: Rect2): number {
  const dx = Math.max(0, a.minX - b.maxX, b.minX - a.maxX)
  const dz = Math.max(0, a.minZ - b.maxZ, b.minZ - a.maxZ)
  return Math.hypot(dx, dz)
}

/** A box no smaller than a zone may be, widened about its middle where it was. */
function atLeastAZone(box: Rect2): Rect2 {
  const { width, depth } = KINDS.zone.minSize
  const moreX = Math.max(0, width - (box.maxX - box.minX)) / 2
  const moreZ = Math.max(0, depth - (box.maxZ - box.minZ)) / 2
  return { minX: box.minX - moreX, maxX: box.maxX + moreX, minZ: box.minZ - moreZ, maxZ: box.maxZ + moreZ }
}

/**
 * Rule 4: a new edge never lies on an edge, nor on a title. Each zone that holds `inner` (the smallest first)
 * moves its edges out, on the sides that need it and on no other, until `ROOM` is clear on its east, south and
 * west and the room of its own title on its north; the next zone outward then makes room for that one.
 */
function makeRoom(inner: Rect2, holding: readonly NodeItem[], measures: Measures): Moved[] {
  const grown: Moved[] = []
  let box = inner
  for (const zone of holding) {
    const was = footprintBounds(zone)
    const now = rectUnion(was, { minX: box.minX - ROOM, maxX: box.maxX + ROOM, minZ: box.minZ - measures.titleRoomOf(zone), maxZ: box.maxZ + ROOM })
    if (sameBox(was, now)) continue
    grown.push({ id: zone.id, was, box: now })
    box = now
  }
  return grown
}

const corners = (box: Rect2): Vec2[] => [
  { x: box.minX, z: box.minZ },
  { x: box.maxX, z: box.minZ },
  { x: box.maxX, z: box.maxZ },
  { x: box.minX, z: box.maxZ },
]

/** Which side of the line from `a` to `b` the point lies on: its sign. */
const side = (a: Vec2, b: Vec2, point: Vec2): number => Math.sign((b.x - a.x) * (point.z - a.z) - (b.z - a.z) * (point.x - a.x))

/** True where the outlines of two four-sided figures cross each other; one that lies whole in the other crosses nothing. */
function outlinesCross(one: readonly Vec2[], other: readonly Vec2[]): boolean {
  const edges = (figure: readonly Vec2[]) => figure.map((from, i) => [from, figure[(i + 1) % figure.length]] as const)
  return edges(one).some(([a, b]) => edges(other).some(([c, d]) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0))
}

/** The zones whose edge an edge along `box` crosses. */
function crossedBy(box: Rect2, zones: readonly NodeItem[]): ID[] {
  return zones.filter((zone) => outlinesCross(corners(box), footprintCorners(zone))).map((zone) => zone.id)
}

/**
 * Rule 5: the shapes that stand in `box` and were not in `was` (the box before, where an edge moved): what a
 * new or a grown zone catches. A zone is caught only by a larger one.
 */
function caughtBy(box: Rect2, was: Rect2 | null, shapes: readonly NodeItem[]): ID[] {
  return shapes
    .filter((shape) => within(box, shape.position) && !(was && within(was, shape.position)) && (shape.kind !== 'zone' || area(shape) < boxArea(box)))
    .map((shape) => shape.id)
}

/** What a plan needs to know of the drawing round the selection. */
interface Around {
  shapes: NodeItem[]
  /** The zones of the layer that are not selected, the smallest first. */
  zones: NodeItem[]
  /** Every shape of the layer that is not selected. */
  others: NodeItem[]
  measures: Measures
}

/**
 * Rule 5 for a whole plan: the shapes its new and moved edges catch, each once; a zone whose own edge moved is
 * caught by none, and a zone whose edge the new edge crosses (`crossed`) is said to be crossed, not to stand in it.
 */
function caughtByAll(around: Around, made: Rect2 | null, moved: readonly Moved[], crossed: readonly ID[]): ID[] {
  const others = around.others.filter((shape) => !moved.some((one) => one.id === shape.id) && !crossed.includes(shape.id))
  const byNew = made ? caughtBy(made, null, others) : []
  return [...new Set([...byNew, ...moved.flatMap(({ box, was }) => caughtBy(box, was, others))])]
}

/** Rules 3 to 5 for a new zone of a kind. */
function planNew(around: Around, concept: string | null): PutInPlan {
  const { shapes, zones, measures } = around
  const upright = zones.filter((zone) => !turned(zone))
  const selectedUpright = shapes.filter((shape) => shape.kind === 'zone' && !turned(shape))
  // A zone that holds some of the selection and not all of it is taken in whole, with room: the new edge never
  // lies on its edge. A selected zone is taken in the same way, so that a marquee that took it too draws the same zone.
  const takenIn = [...upright, ...selectedUpright].filter((zone) => holdsPart(zone, shapes)).map((zone) => padded(footprintBounds(zone), ROOM))
  const box = atLeastAZone(padded(takenIn.reduce((all, one) => rectUnion(all, one), reachOfAll(shapes, measures)), AIR))
  const holding = upright.filter((zone) => heldBy(zone, shapes) === shapes.length)
  const grown = makeRoom(box, holding, measures)
  const leftAsItIs = zones.filter((zone) => !grown.some((one) => one.id === zone.id))
  const crossed = crossedBy(box, leftAsItIs)
  return { made: { concept, box }, into: null, grown, alsoInside: caughtByAll(around, box, grown, crossed), crossed }
}

/** Rule 6: a zone that is here moves its edges out round the selection; the shapes do not move. */
function planInto(around: Around, zone: NodeItem): PutInPlan {
  const { shapes, zones, measures } = around
  const was = footprintBounds(zone)
  const reach = reachOfAll(shapes, measures)
  const north = Math.max(AIR, measures.titleRoomOf(zone))
  const box = rectUnion(was, { minX: reach.minX - AIR, maxX: reach.maxX + AIR, minZ: reach.minZ - north, maxZ: reach.maxZ + AIR })
  const into: Moved = { id: zone.id, was, box }
  const holding = zones.filter((other) => !turned(other) && holds(other, zone))
  const grown = makeRoom(box, holding, measures)
  const leftAsItIs = zones.filter((other) => other.id !== zone.id && !grown.some((one) => one.id === other.id))
  const crossedBefore = new Set(crossedBy(was, leftAsItIs))
  const crossedNow = crossedBy(box, leftAsItIs)
  return {
    made: null,
    into,
    grown,
    alsoInside: caughtByAll(around, null, [into, ...grown], crossedNow),
    crossed: crossedNow.filter((id) => !crossedBefore.has(id)),
  }
}

function aroundOf(content: Pick<DiagramContent, 'nodes'>, ids: readonly ID[], measures: Measures): Around {
  const shapes = shapesOf(content, ids)
  const selected = new Set(ids)
  const others = Object.values(content.nodes).filter((other) => other.layerId === shapes[0]?.layerId && !selected.has(other.id))
  return { shapes, zones: zonesBeside(content, shapes), others, measures }
}

/**
 * Rule 6: the zones that are here: of the selection's layer, not turned, not holding every selected shape yet,
 * and within `CLOSE` of the box round the selection; the nearest first, three at the most.
 */
export function zonesHere(content: Pick<DiagramContent, 'layers' | 'nodes'>, ids: readonly ID[], measures: Measures): NodeItem[] {
  if (whyNot(content, ids) !== null) return []
  const { shapes, zones } = aroundOf(content, ids, measures)
  const reach = reachOfAll(shapes, measures)
  const air = (zone: NodeItem): number => airBetween(footprintBounds(zone), reach)
  return zones
    .filter((zone) => !turned(zone) && heldBy(zone, shapes) < shapes.length && air(zone) <= CLOSE)
    .sort((a, b) => air(a) - air(b))
    .slice(0, MOST_HERE)
}

/**
 * The plan of one pick: what would be made and which edges would move, and nothing is changed. Null where the
 * selection cannot be put in (`whyNot`) or the picked zone is not one of `zonesHere`.
 */
export function planPutIn(content: Pick<DiagramContent, 'layers' | 'nodes'>, ids: readonly ID[], pick: PutInPick, measures: Measures): PutInPlan | null {
  if (whyNot(content, ids) !== null) return null
  const around = aroundOf(content, ids, measures)
  if ('concept' in pick) return planNew(around, pick.concept)
  const zone = zonesHere(content, ids, measures).find((one) => one.id === pick.zone)
  return zone ? planInto(around, zone) : null
}

/**
 * Carries a plan out in place: the new zone, where the plan makes one, is `zone` laid over the plan's box,
 * centred on it (the caller makes it as its kind is drawn in the drawing's theme); every zone that grows
 * fills its new box. No other shape is touched.
 */
export function applyPutIn(content: Pick<DiagramContent, 'nodes'>, plan: PutInPlan, zone: NodeItem | null): void {
  const filling = (shape: NodeItem, box: Rect2): Pick<NodeItem, 'position' | 'size'> => ({
    position: rectCenter(box),
    size: { ...shape.size, width: box.maxX - box.minX, depth: box.maxZ - box.minZ },
  })
  if (plan.made && zone) content.nodes[zone.id] = { ...zone, ...filling(zone, plan.made.box) }
  for (const { id, box } of [...(plan.into ? [plan.into] : []), ...plan.grown]) {
    const moved = content.nodes[id]
    if (moved) Object.assign(moved, filling(moved, box))
  }
}
