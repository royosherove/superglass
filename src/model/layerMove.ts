import { layerById } from './layers'
import { applyMoves, tidy } from './lineUp'
import type { DiagramContent, ID, Layer, Vec2 } from './types'

/**
 * A layer moved across its plane: its shapes go, each by the same distance, in every phase, and the bend points
 * between two of them go along. A bend point of a connector to another layer or to a shape that stays is left
 * where it was laid. The move writes no field of the layer: its sheet is worked out from where its shapes stand.
 *
 * A locked shape stays where it is and is counted. Pure functions of the drawing.
 */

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
  if (goes.length > 0) return null
  return stayed > 0 ? `Every shape of ${called(layer)} is locked: unlock one to move the layer` : `${called(layer)} has no shapes to move`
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

/** What is said after a move in which locked shapes of the layer stayed. */
export function stayedSays(stayed: number): string {
  return stayed === 1 ? '1 locked shape stayed where it was' : `${stayed} locked shapes stayed where they were`
}
