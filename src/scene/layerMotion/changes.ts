import { footprintUnion, nodeBaseY } from '../../model/geometry'
import { layerById, layerElevation, layerStorey, visibleNodes } from '../../model/layers'
import type { ArchDocument, ID, Layer, NodeItem, Vec2 } from '../../model/types'
import { layerSheet } from '../stage/sheets/sheetBox'

/**
 * What an act changed about the layers of the diagram on the stage, as far as the eye is shown it on its way
 * (./motion.ts keeps what is on its way, ./follow.ts hears the acts).
 *
 * The rule, from two documents: the one an act found and the one it left. No store, no clock, and no door's
 * name: the two keys, the carry, a menu, the Design panel, Undo, Redo and a script's change are all the same two
 * documents here. It runs after every act (each pointer move of a drag among them), so it compares by identity
 * first and asks which shapes are drawn only once a shape names another layer.
 *
 * Two answers. `layerChanges`: the shapes an act sent to another layer. `stackChanges`: what it did to the stack
 * itself, so that a layer made for a shape is seen being made, and a layer that is removed is seen
 * going: the layers that came, the ones that went, and the layers and
 * shapes that stand at another height because of it.
 *
 * And one answer that no act of the document gives: `layersBack`, what is seen coming when layers that were
 * hidden in this window are brought back.
 */

/** A shape that names another layer than it did. */
export interface Travel {
  id: ID
  /** The height of its base as the act found it, and as it left it: units of the diagram. */
  from: number
  to: number
  /** How many layers up the stack it went (below 0: down), by the stack's order: two heights are equal at a spread of 0. */
  layers: number
}

export interface LayerChanges {
  travels: Travel[]
}

/** The two are the same diagram of the same document: anything else is another picture, and nothing of it travels. */
export function sameDiagram(before: ArchDocument, after: ArchDocument): boolean {
  return before.id === after.id && (before.openDiagramId ?? null) === (after.openDiagramId ?? null)
}

/**
 * The diagram as an act left it, with the layers the act took away standing where they stood: the stack before
 * it closed over them. `after` itself where the act took no layer away. Pure. An act that sends on the last shape
 * of a layer takes the layer away with it (model/layersLeft.ts), and so does a merge: the layer the shape went
 * to is told in THIS stack, where it still stands a layer further, and the closing of the stack is what is left
 * between this document and `after` (./follow.ts shows the two in their order). A layer that went is put back
 * right above the last layer under it that stayed; a layer the act made keeps its place.
 */
export function stackUnclosed(before: ArchDocument, after: ArchDocument): ArchDocument {
  if (before.layers === after.layers) return after
  const stays = new Set(after.layers.map((layer) => layer.id))
  if (before.layers.every((layer) => stays.has(layer.id))) return after
  const layers = [...after.layers]
  let at = 0
  for (const layer of before.layers) {
    if (stays.has(layer.id)) at = layers.findIndex((one) => one.id === layer.id) + 1
    else layers.splice(at++, 0, layer)
  }
  return { ...after, layers, groundLayerId: stays.has(before.groundLayerId) ? after.groundLayerId : before.groundLayerId }
}

/**
 * How many layers above the ground layer a layer stands, by the stack's order (below 0: under it). The model has
 * that rule once, `layerStorey`. It is never read off a height: a tall shape makes the layers above it stand
 * further apart, and a shape sent past it would count more layers than it passed.
 */
function storey(doc: ArchDocument, layerId: ID): number {
  return layerStorey(doc, layerId)
}

/** Whether a drawing has both layers, on one floor. */
function ofOneFloor(doc: ArchDocument, one: ID, other: ID): boolean {
  return layerById(doc, one) !== undefined && layerById(doc, other) !== undefined && storey(doc, one) === storey(doc, other)
}

/**
 * The shapes that are in both documents, are drawn in both (their layer is shown) and name another layer that
 * is not beside their own at the same height. Pure.
 * Nothing where the two are not the same diagram of the same document, and nothing where the spread of the
 * layers differs: its slider is held, and what a hand holds does not lag.
 */
export function layerChanges(before: ArchDocument, after: ArchDocument): LayerChanges {
  const travels: Travel[] = []
  if (before.nodes === after.nodes || !sameDiagram(before, after) || before.settings.layerSpacing !== after.settings.layerSpacing) return { travels }
  let drawn: { before: Set<NodeItem>; after: Set<NodeItem> } | null = null
  for (const id in after.nodes) {
    const was = before.nodes[id]
    const is = after.nodes[id]
    if (was === is || was === undefined || was.layerId === is.layerId) continue
    drawn ??= { before: new Set(visibleNodes(before)), after: new Set(visibleNodes(after)) }
    if (!drawn.before.has(was) || !drawn.after.has(is)) continue
    const travel = { id, from: nodeBaseY(before, was), to: nodeBaseY(after, is), layers: storey(after, is.layerId) - storey(before, was.layerId) }
    // On a layer beside its own a shape stands at the height it stood at: it has no way to go, and the view has nothing to follow.
    const beside = travel.from === travel.to && (ofOneFloor(before, was.layerId, is.layerId) || ofOneFloor(after, was.layerId, is.layerId))
    if (!beside) travels.push(travel)
  }
  return { travels }
}

/** A layer the act made and that is shown, with the place in plan its sheet opens from. */
export interface LayerCame {
  id: ID
  origin: Vec2
}

/** A layer the act removed and that was shown: as it was, in the document it was last part of, with the place its sheet closes to. */
export interface LayerWent {
  layer: Layer
  doc: ArchDocument
  origin: Vec2
}

/** A layer, or a shape on a layer, that stands at another height because the stack changed under it: both heights, in units of the diagram. */
export interface Slide {
  id: ID
  from: number
  to: number
}

export interface StackChanges {
  came: LayerCame[]
  gone: LayerWent[]
  /** The layers that are in both documents and stand at another height. */
  slides: Slide[]
  /** The shapes that name the same layer in both, are drawn in both and stand at another height: their layer slid under them. */
  rides: Slide[]
}

/**
 * The shapes an act sent past a layer: in `home`, the document that has the layer, they name a layer on one side
 * of it, and in `other` a layer on the other side. Both are read in the stack of `home`: a shape whose other
 * layer is no part of it passed nothing that can be told.
 */
function sentPast(home: ArchDocument, other: ArchDocument, layerId: ID): NodeItem[] {
  const storeys = new Map(home.layers.map((layer) => [layer.id, storey(home, layer.id)]))
  const side = (id: ID): number => Math.sign((storeys.get(id) ?? NaN) - (storeys.get(layerId) ?? NaN))
  return Object.values(home.nodes).filter((node) => {
    const there = other.nodes[node.id]
    return there !== undefined && side(node.layerId) * side(there.layerId) === -1
  })
}

/**
 * The place in plan a sheet opens from or closes to. `home` is the document that has the layer and `other` the
 * one that has not: the middle of the shapes that changed layer to it (from it) in the act; where there are
 * none, of the shapes that arrived (left) with it; where it holds no shape, of the shapes the act sent past it
 * (of several layers that one act makes for a shape, each opens where the shape rises); where there are none,
 * of the sheets' rectangle.
 */
function originOf(home: ArchDocument, other: ArchDocument, layerId: ID): Vec2 {
  const on = Object.values(home.nodes).filter((node) => node.layerId === layerId)
  const changedLayer = on.filter((node) => other.nodes[node.id] !== undefined)
  const about = changedLayer.length > 0 ? changedLayer : on.length > 0 ? on : sentPast(home, other, layerId)
  const around = footprintUnion(about) ?? layerSheet(home, layerId)
  return { x: (around.minX + around.maxX) / 2, z: (around.minZ + around.maxZ) / 2 }
}

/** The shapes whose layer slid under them: on the same layer and drawn in both documents, at another height. */
function ridesOf(before: ArchDocument, after: ArchDocument): Slide[] {
  const drawnBefore = new Set(visibleNodes(before))
  const rides: Slide[] = []
  for (const is of visibleNodes(after)) {
    const was = before.nodes[is.id]
    if (was === undefined || was.layerId !== is.layerId || !drawnBefore.has(was)) continue
    const from = nodeBaseY(before, was)
    const to = nodeBaseY(after, is)
    if (from !== to) rides.push({ id: is.id, from, to })
  }
  return rides
}

/**
 * What an act did to the stack itself. Pure. Null where every layer is there and at its height as before, which
 * is asked by identity first (nearly every act leaves the stack alone), and, as for the shapes, where the two
 * are not the same diagram of the same document or the spread of the layers differs. A layer that is hidden,
 * shown or renamed neither came nor went, and one that comes or goes hidden has no sheet to show it by.
 */
export function stackChanges(before: ArchDocument, after: ArchDocument): StackChanges | null {
  if (before.layers === after.layers && before.groundLayerId === after.groundLayerId) return null
  if (!sameDiagram(before, after) || before.settings.layerSpacing !== after.settings.layerSpacing) return null
  const was = new Set(before.layers.map((layer) => layer.id))
  const is = new Set(after.layers.map((layer) => layer.id))
  const came = after.layers.filter((layer) => layer.visible && !was.has(layer.id)).map((layer) => ({ id: layer.id, origin: originOf(after, before, layer.id) }))
  const gone = before.layers.filter((layer) => layer.visible && !is.has(layer.id)).map((layer) => ({ layer, doc: before, origin: originOf(before, after, layer.id) }))
  const slides: Slide[] = []
  for (const { id } of after.layers) {
    if (!was.has(id)) continue
    const from = layerElevation(before, id)
    const to = layerElevation(after, id)
    if (from !== to) slides.push({ id, from, to })
  }
  if (came.length === 0 && gone.length === 0 && slides.length === 0) return null
  return { came, gone, slides, rides: slides.length > 0 ? ridesOf(before, after) : [] }
}

/** Layers that are on the stage again after they were hidden in this window, as far as the eye is shown them coming. */
export interface LayersBack {
  /** The layers that came back and are shown, bottom to top. */
  layers: ID[]
  /** Every shape that is drawn on one of them. */
  shapes: ID[]
}

/**
 * What is seen coming when these layers are brought back. Pure. A layer whose eye is closed comes back with
 * nothing to see, and a layer the drawing does not have is none.
 */
export function layersBack(doc: ArchDocument, layerIds: readonly ID[]): LayersBack {
  const layers = doc.layers.filter((layer) => layer.visible && layerIds.includes(layer.id)).map((layer) => layer.id)
  if (layers.length === 0) return { layers, shapes: [] }
  return { layers, shapes: visibleNodes(doc).filter((node) => layers.includes(node.layerId)).map((node) => node.id) }
}
