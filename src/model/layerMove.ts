import { layerById } from './layers'
import { keepSheetBox, sheetBoxKept } from './layerSheet'
import type { SheetBox } from './layerSheet'
import { applyMoves, bendsUnder, tidy } from './lineUp'
import { rectSheetBox, sheetPlaces } from './sheetPlace'
import type { ArchDocument, DiagramContent, ID, Layer, Vec2 } from './types'
import { WORLD } from './validate'

/**
 * A layer moved across its plane: its shapes go, each by the same distance, in every phase, and the bend points
 * between two of them go along. A bend point of a connector to another layer or to a shape that stays is left
 * where it was laid. A box that the layer keeps of its sheet goes as far; a layer that keeps none keeps none:
 * its sheet is worked out from where its shapes stand. A layer with no shape is moved by its box alone, and one
 * that keeps none is given the box its sheet has.
 *
 * The layer goes whole and stays in the world: a move ends where the first place it carries reaches the furthest
 * a file may say (`WORLD`), so what a move writes is what a file gives back. A locked shape stays where it is and
 * is counted. Pure functions of the drawing.
 */

const NOWHERE: Readonly<Vec2> = Object.freeze({ x: 0, z: 0 })

/** What a move of a layer takes: the shapes that go, and how many locked shapes of the layer stay. */
export interface LayerMoveSet {
  goes: ID[]
  stayed: number
}

/** The shapes of the layer that a move takes, in every phase, and the count of its locked shapes. */
export function layerMoveSet(doc: Pick<DiagramContent, 'nodes'>, layerId: ID): LayerMoveSet {
  const onLayer = Object.values(doc.nodes).filter((node) => node.layerId === layerId)
  const goes = onLayer.filter((node) => !node.locked).map((node) => node.id)
  return { goes, stayed: onLayer.length - goes.length }
}

/** What a layer is called in a sentence: its name, or a stand-in for one that has none. */
function called(layer: Pick<Layer, 'name'>): string {
  return `“${layer.name.trim() || 'Unnamed layer'}”`
}

/** Why the layer cannot be moved across its plane, in one sentence; null where it can. */
export function layerMoveRefusal(doc: Pick<DiagramContent, 'layers' | 'nodes'>, layerId: ID): string | null {
  const layer = layerById(doc, layerId)
  if (!layer) return null
  if (layer.locked) return `${called(layer)} is locked: unlock it to move it`
  if (!layer.visible) return `${called(layer)} is hidden: show it to move it`
  const { goes, stayed } = layerMoveSet(doc, layerId)
  // A layer with no shape at all is moved by the box of its sheet.
  return goes.length === 0 && stayed > 0 ? `Every shape of ${called(layer)} is locked: unlock one to move the layer` : null
}

/**
 * Moves those shapes by one distance in a draft of the drawing: the place each has, each place it has from a
 * later phase on, and the bend points between two of them.
 */
export function moveLayerShapes(draft: Pick<DiagramContent, 'nodes' | 'edges'>, ids: readonly ID[], by: Vec2): void {
  applyMoves(draft, new Map(ids.map((id) => [id, by])))
  for (const id of ids) {
    for (const entry of draft.nodes[id]?.later ?? []) {
      if (entry.position) entry.position = { x: tidy(entry.position.x + by.x), z: tidy(entry.position.z + by.z) }
    }
  }
}

/** Why a layer cannot be moved by that distance, in one sentence; null where it can. */
export function layerDistanceRefusal(by: Vec2): string | null {
  return Number.isFinite(by.x) && Number.isFinite(by.z) ? null : 'That distance is not a number: the layer stays where it is'
}

/** Every place that a move of those shapes carries: each shape now and from each later phase on, the bend points that travel, the middle of the box. */
function carried(draft: Pick<DiagramContent, 'nodes' | 'edges'>, goes: readonly ID[], box: SheetBox | null): Vec2[] {
  const places = goes.flatMap((id) => {
    const node = draft.nodes[id]
    return node ? [node.position, ...(node.later ?? []).flatMap((entry) => entry.position ?? [])] : []
  })
  const bends = bendsUnder(draft.edges, new Map(goes.map((id) => [id, NOWHERE]))).flatMap((bend) => bend.points)
  return [...places, ...bends, ...(box ? [box] : [])]
}

/** How far of `by` those places can go along one axis and all stay in the world; a place that is outside it already holds nothing back the other way. */
function withinWorld(at: readonly number[], by: number): number {
  const back = Math.min(0, -WORLD - Math.min(...at))
  const on = Math.max(0, WORLD - Math.max(...at))
  return tidy(Math.min(Math.max(by, back), on))
}

/**
 * Moves a layer by one distance in a draft of the drawing: the shapes that a move takes (`layerMoveSet`) and the
 * box that the layer keeps of its sheet. A layer with no shape at all moves by its box: where it keeps none, the
 * box of the sheet it has is kept first, which is the one drawn where `own` says what a person chose a sheet to
 * fit (`sheetPlaces`).
 *
 * Answers how far the layer went: less than `by` where the world ends, and nought, with nothing written, where
 * the distance is no number (`layerDistanceRefusal`), where it is nought and where nothing of the layer can go.
 */
export function moveLayer(draft: Pick<ArchDocument, 'layers' | 'nodes' | 'edges' | 'settings'>, layerId: ID, by: Vec2, own: boolean): Readonly<Vec2> {
  const layer = layerById(draft, layerId)
  if (!layer || layerDistanceRefusal(by) !== null) return NOWHERE
  const { goes, stayed } = layerMoveSet(draft, layerId)
  const worked = goes.length + stayed === 0 ? sheetPlaces(draft, own).layers.get(layerId) : undefined
  const box = sheetBoxKept(layer) ?? (worked ? rectSheetBox(worked) : null)
  const places = carried(draft, goes, box)
  const went = { x: withinWorld(places.map((at) => at.x), by.x), z: withinWorld(places.map((at) => at.z), by.z) }
  if (places.length === 0 || (went.x === 0 && went.z === 0)) return NOWHERE
  moveLayerShapes(draft, goes, went)
  if (box) keepSheetBox(layer, { ...box, x: tidy(box.x + went.x), z: tidy(box.z + went.z) })
  return went
}

/** What is said after a move in which locked shapes of the layer stayed. */
export function stayedSays(stayed: number): string {
  return stayed === 1 ? '1 locked shape stayed where it was' : `${stayed} locked shapes stayed where they were`
}
