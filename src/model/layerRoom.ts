import { nodeStandingHeight } from './nodeStanding'
import { stageGapsOf } from './stageGaps'
import type { StageGaps } from './stageGaps'
import { standsBeside, storeyRuns } from './storey'
import type { ID, Layer, NodeItem } from './types'

/**
 * How high each layer stands in the 3D view: the one rule, which `layerElevation` of ./layers answers from.
 *
 * The rule: when a shape is made taller than the room under the layer above it,
 * that layer moves up to make room, and the shape never sticks out through it. The
 * layer moves as the height changes, for as long as the shape reaches beyond the
 * usual room, and comes back to its usual place as the shape is made lower again.
 *
 * A shape's REACH is its lift plus how tall it stands. A layer's NEED is the greatest reach of its shapes plus
 * the air; the GAP above a layer is the Spread or its need, whichever is more; the lowest layer stands where the
 * Spread alone puts it and every other layer on the one beneath, higher by that one's gap. So only the layers ABOVE a
 * tall shape move for it, and its own layer stays under the hand that makes it taller. Nothing of this is
 * stored: it follows from the layers' order, the ground layer, the Spread and each shape's layer, lift and
 * height. Every shape that names a layer counts, whether its layer is shown or not: one layer has one height
 * whatever the view shows. A stack may also carry room UNDER a layer (./stageGaps): that layer and every layer
 * above it stand higher by it, and it is no part of the gap above a layer, which the shapes and the Spread make.
 *
 * Layers may share a height (./storey: a layer that stands beside the one before it). Then all of this is said
 * of the storey: its layers stand at one height, its need is the need of the tallest of them, and the room under
 * it is the most room under any of them.
 */

/** The clear space kept between the top of a layer's tallest shape and the layer above. */
export const ROOM_AIR = 24

/** The reach up to which a drawing stands at every Spread as it would with no rule of space at all. */
export const USUAL_REACH = 56

/**
 * The Spread from which the space is made in full. Under it the need counts in proportion, so that the stack
 * still folds flat smoothly as the Spread goes to 0; the price is that a tall shape passes the layer above there.
 */
export const ROOM_FULL_FROM = USUAL_REACH + ROOM_AIR

/** What the rule reads of a drawing: a document, or the diagram inside a shape. */
export interface LayerStack {
  layers: readonly Pick<Layer, 'id' | 'beside'>[]
  groundLayerId: ID
  nodes: Readonly<Record<ID, NodeItem>>
}

/** What a need was reckoned from, of one shape: kept for a list of shapes that can be written in place. */
interface ShapeRead {
  id: ID
  layerId: ID
  lift: number
  height: number
  kind: NodeItem['kind']
  art: NodeItem['art']
  artSvg: NodeItem['artSvg']
}

/** The heights of one stack at one Spread, with what they were summed for. */
interface Table {
  ids: readonly ID[]
  /** Of each layer, whether it stood beside the layer before it. */
  beside: readonly boolean[]
  groundLayerId: ID
  spread: number
  /** The room under layers that counted. */
  gaps: StageGaps
  heights: ReadonlyMap<ID, number>
}

/** What one walk of a list of shapes found, and the table last summed from it. */
interface Walk {
  /** Each layer's need, by the layer's id. A layer no shape names has none. */
  needs: ReadonlyMap<ID, number>
  /** What was read of each shape, in the list's order. Null for a frozen list, which cannot hold anything else. */
  read: readonly ShapeRead[] | null
  table: Table | null
}

/**
 * A walk is kept by the list of shapes itself: the heights are asked for every shape and every layer at every
 * write of the store, and a document made from the real one (layers switched off, another Spread) shares its
 * list. How tall a picture stands is asked in the walk alone: pictures that come after it move no layer until
 * the list changes, so that every reader of one document sees one height.
 */
const walks = new WeakMap<object, Walk>()

function walk(nodes: LayerStack['nodes']): Walk {
  const needs = new Map<ID, number>()
  const read: ShapeRead[] | null = Object.isFrozen(nodes) ? null : []
  for (const id in nodes) {
    const node = nodes[id]
    const need = node.lift + nodeStandingHeight(node) + ROOM_AIR
    if (need > (needs.get(node.layerId) ?? -Infinity)) needs.set(node.layerId, need)
    read?.push({ id, layerId: node.layerId, lift: node.lift, height: node.size.height, kind: node.kind, art: node.art, artSvg: node.artSvg })
  }
  return { needs, read, table: null }
}

/** Whether a list that can be written in place still holds what was read of it. Asks no picture. */
function holdsStill(read: readonly ShapeRead[], nodes: LayerStack['nodes']): boolean {
  let at = 0
  for (const id in nodes) {
    const was = read[at++]
    const node = nodes[id]
    if (
      was === undefined ||
      was.id !== id ||
      was.layerId !== node.layerId ||
      was.lift !== node.lift ||
      was.height !== node.size.height ||
      was.kind !== node.kind ||
      was.art !== node.art ||
      was.artSvg !== node.artSvg
    ) {
      return false
    }
  }
  return at === read.length
}

function walkOf(nodes: LayerStack['nodes']): Walk {
  let kept = walks.get(nodes)
  if (!kept || (kept.read !== null && !holdsStill(kept.read, nodes))) {
    kept = walk(nodes)
    walks.set(nodes, kept)
  } else if (kept.read !== null && Object.isFrozen(nodes)) {
    // The store freezes a drawing as it comes on the stage and at every edit: from then on the list cannot hold anything else.
    kept.read = null
  }
  return kept
}

/** How much of a need, and of the room under a layer, counts at a Spread: all of it from `ROOM_FULL_FROM` up, none at 0. */
function share(spread: number): number {
  return Math.min(1, spread / ROOM_FULL_FROM)
}

/**
 * The room under a layer that shows as this rise at this Spread: the rise itself where room counts in full, and
 * more in proportion under `ROOM_FULL_FROM`, where it counts for less. At a Spread of 0 no room shows at all:
 * the answer there is the rise itself, the room that shows as it once the Spread is `ROOM_FULL_FROM`.
 */
export function roomShownAs(rise: number, spread: number): number {
  return spread > 0 && spread < ROOM_FULL_FROM ? (rise * ROOM_FULL_FROM) / spread : rise
}

/** The room that shows where the layers lie together: none. One record, so that whoever is handed it twice sees no change. */
const NONE_SHOWS: StageGaps = Object.freeze({})

/**
 * The room under the layers of a stack that shows, by the layer's id: none where the layers lie together (a
 * Spread of 0), and at every other Spread the room as the stack carries it. Whatever says or asks whether a
 * layer is raised reads this; the stack carries its room on, for when the Spread opens again.
 */
export function roomThatShows(stack: LayerStack & { settings: { layerSpacing: number } }): StageGaps {
  return stack.settings.layerSpacing > 0 ? stageGapsOf(stack) : NONE_SHOWS
}

/** The gap above a layer with that need, at that Spread. One expression for every Spread: at 0 it is 0. */
function gapFor(need: number, spread: number): number {
  return Math.max(spread, need * share(spread))
}

/** Whether a table was summed for this stack: the room under its layers is held by its numbers, not by the record. */
function sameStack(table: Table, stack: LayerStack, spread: number, gaps: StageGaps): boolean {
  if (table.spread !== spread || table.groundLayerId !== stack.groundLayerId || table.ids.length !== stack.layers.length) return false
  return stack.layers.every((layer, index) => layer.id === table.ids[index] && standsBeside(stack.layers, index) === table.beside[index] && gaps[layer.id] === table.gaps[layer.id])
}

/** The ids of the layers of each storey of a stack, the lowest storey first. */
function storeysOf(stack: Pick<LayerStack, 'layers'>): ID[][] {
  return storeyRuns(stack.layers).map((run) => run.map((layer) => layer.id))
}

/** Which storey of those holds a layer, counted from the lowest; under 0 where none does. */
function storeyHolding(storeys: readonly ID[][], layerId: ID): number {
  return storeys.findIndex((ids) => ids.includes(layerId))
}

/** The greatest of what `of` says of each layer of a storey. */
function most(ids: readonly ID[], of: (id: ID) => number): number {
  return ids.reduce((greatest, id) => Math.max(greatest, of(id)), -Infinity)
}

/**
 * How many storeys above the ground layer a layer stands, by the stack's order (below 0: under it). 0 for a
 * layer that is not there, and a stack whose ground layer is not there counts from its lowest layer. The one
 * place that says it: `layerStorey` of ./layers answers from here.
 */
export function storeyOf(stack: Pick<LayerStack, 'layers' | 'groundLayerId'>, layerId: ID): number {
  const storeys = storeysOf(stack)
  const storey = storeyHolding(storeys, layerId)
  return storey < 0 ? 0 : storey - Math.max(0, storeyHolding(storeys, stack.groundLayerId))
}

/**
 * Each storey stands where the Spread alone puts it (its number times the Spread), higher by what the storeys
 * beneath it need beyond the Spread, and by the room under it and under the storeys beneath it. Where none needs
 * more and there is no such room the answer is that product itself, to the bit.
 */
function summed(needs: Walk['needs'], stack: LayerStack, spread: number, gaps: StageGaps): Table {
  const storeys = storeysOf(stack)
  const ground = Math.max(0, storeyHolding(storeys, stack.groundLayerId))
  const heights = new Map<ID, number>()
  let risen = 0
  storeys.forEach((ids, storey) => {
    const under = most(ids, (id) => gaps[id] ?? 0)
    if (under > 0) risen += under * share(spread)
    const usual = (storey - ground) * spread
    for (const id of ids) heights.set(id, risen > 0 ? usual + risen : usual)
    risen += gapFor(most(ids, (id) => needs.get(id) ?? 0), spread) - spread
  })
  const beside = stack.layers.map((_, at) => standsBeside(stack.layers, at))
  return { ids: stack.layers.map((layer) => layer.id), beside, groundLayerId: stack.groundLayerId, spread, gaps, heights }
}

/**
 * The height of every layer of a stack at a Spread, by the layer's id, with the room that the stack carries
 * under its layers. Walks the shapes once for a list of them.
 */
export function layerHeights(stack: LayerStack, spread: number): ReadonlyMap<ID, number> {
  const kept = walkOf(stack.nodes)
  const gaps = stageGapsOf(stack)
  if (!kept.table || !sameStack(kept.table, stack, spread, gaps)) kept.table = summed(kept.needs, stack, spread, gaps)
  return kept.table.heights
}

/** How far over the storey of a layer the next one stands, or would stand if one were made there. */
export function gapAbove(doc: LayerStack & { settings: { layerSpacing: number } }, layerId: ID): number {
  const needs = walkOf(doc.nodes).needs
  const storeys = storeysOf(doc)
  const mates = storeys[storeyHolding(storeys, layerId)] ?? [layerId]
  return gapFor(most(mates, (id) => needs.get(id) ?? 0), doc.settings.layerSpacing)
}
