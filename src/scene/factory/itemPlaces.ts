import type { Camera, Vector3 } from 'three'
import { isLayerVisible } from '../../model/layers'
import type { ArchDocument, EdgeItem } from '../../model/types'
import { isEdgeShown } from '../../store/selectors'
import { edgeArrival } from '../liveChanges'
import type { Box } from './plateLayout'

/**
 * Where the work is drawn right now, for whatever is pinned to a piece of it (a callout, its card). The work's
 * own view registers itself here; with none on the stage nothing is anywhere.
 */
export interface ItemPlaces {
  /** Writes where an item's tile is drawn into `out`, in the space of the stage's content; false when it is not drawn. */
  placeOf: (item: number, out: Vector3) => boolean
  /** The boxes the pile of work is drawn in, in pixels of the stage: the tiles of `resting` and what they carry. */
  boxesOf: (resting: ReadonlySet<number>, camera: Camera, width: number, height: number) => Box[]
}

let current: ItemPlaces | null = null

export function setItemPlaces(places: ItemPlaces | null): void {
  current = places
}

export function itemPlace(item: number, out: Vector3): boolean {
  return current ? current.placeOf(item, out) : false
}

/** The pile of work as it is drawn (`ItemPlaces.boxesOf`); nothing with no work on the stage. */
export function itemBoxes(resting: ReadonlySet<number>, camera: Camera, width: number, height: number): Box[] {
  return current ? current.boxesOf(resting, camera, width, height) : []
}

/**
 * True for a connector that is drawn on the stage: both its shapes are there, on layers that are not hidden,
 * "show only" has taken neither away, and it has finished drawing itself. Work rides only such a connector,
 * and only such a connector carries its tags.
 */
export function connectorOnStage(doc: ArchDocument, edge: EdgeItem): boolean {
  const from = doc.nodes[edge.source.nodeId]
  const to = doc.nodes[edge.target.nodeId]
  return !!from && !!to && isLayerVisible(doc, from.layerId) && isLayerVisible(doc, to.layerId) && isEdgeShown(edge) && edgeArrival(edge.id) >= 1
}
