import { pointInOutline } from '../../../geometry/outline'
import type { Rect2 } from '../../../model/geometry'
import { layerElevation } from '../../../model/layers'
import type { ArchDocument, ID, Vec2, Vec3 } from '../../../model/types'
import { isLayerCutAway, layerPresence } from '../../layerDive'
import { stageView } from '../viewState'
import { solidity } from './palette'
import { layerRim, layerSheet } from './sheetBox'

/**
 * Solid sheets, for whoever has to know what one hides (a layer can be made opaque).
 * A layer keeps how solid its sheet is (`Layer.solid`, 0 … 1); LayerSheet.tsx draws it. This is
 * the same answer in numbers, with no mesh: where a ray from the eye meets a sheet that is a floor. What lies
 * further along the ray than that cannot be seen, and so must not be pointed at, caught by a marquee, lined up
 * with or dropped onto. A sheet with an outline of its own (`Layer.sheetShape`) is met inside its rim alone: the
 * corners of its box that the outline leaves bare hide nothing and take no pointer.
 */

/** How far under its layer's plane a sheet lies, in world units: a hair, so shapes resting on the layer never z-fight with it. */
export const SHEET_DROP = 0.5

/** From this number on a sheet is a floor: it hides everything under it and takes the pointer. */
export const HIDES_FROM = 0.999

/**
 * True while a sheet keeps what lies under it out of sight and takes the pointer: it is a floor (`cover`, how
 * much of what lies under it the sheet hides) and fully there (`showing`, how much of the sheet is drawn: less
 * while the view flattens, the camera dives through its layer, the cut takes the layer or the sheet still forms).
 */
export function keepsOut(cover: number, showing: number): boolean {
  return cover >= HIDES_FROM && showing >= HIDES_FROM
}

/** A ray as the pointer casts one: where it starts and which way it goes (any length but zero). */
export interface SheetRay {
  origin: Vec3
  direction: Vec3
}

/** What `hidingSheets` reads of the stage besides the document. Every part has the stage's own answer by default. */
export interface SheetStage {
  /** 1 in the flat view (no sheet is drawn there), 0 in the 3D view. */
  flat: number
  /** How present a layer is, 1 … 0 (the dive, the reveal and the cut). */
  presence: (layerId: ID) => number
  /** The cut has taken this layer off the stage. */
  cutAway: (layerId: ID) => boolean
}

const STAGE: SheetStage = {
  get flat() {
    return stageView.flat
  },
  presence: layerPresence,
  cutAway: isLayerCutAway,
}

/**
 * True when the document has a sheet that could be a floor: sheets are switched on and a shown layer is solid all
 * the way. The quick answer for whoever asks every frame; `hidingSheets` then says which of them hide right now.
 */
export function hasFloor(doc: ArchDocument): boolean {
  if (!doc.settings.showLayerPlanes) return false
  for (const layer of doc.layers) if (layer.visible && solidity(layer.solid) >= HIDES_FROM) return true
  return false
}

/**
 * The layers whose sheet is a floor right now, bottom → top: solid all the way, shown, drawn (sheets are
 * switched on and the view is not flat) and fully there (a sheet the dive has faded, or the cut has taken away,
 * lets the eye through).
 */
export function hidingSheets(doc: ArchDocument, stage: SheetStage = STAGE): ID[] {
  if (!hasFloor(doc) || stage.flat > 1 - HIDES_FROM) return []
  return doc.layers
    .filter((layer) => layer.visible && solidity(layer.solid) >= HIDES_FROM && !stage.cutAway(layer.id) && stage.presence(layer.id) >= HIDES_FROM)
    .map((layer) => layer.id)
}

/** Where a sheet lies on its plane: its box and, where it has an outline of its own, the rim of that in the box. */
interface SheetReach {
  rect: Rect2
  /** Null for the square, whose rim is its box. */
  rim: readonly Vec2[] | null
}

/** A sheet that is a floor right now, as a ray meets it: how high the sheet lies and where. */
export interface Floor extends SheetReach {
  y: number
}

/** True where a place of the plane of a sheet lies on the sheet: in its box and, where it has a rim of its own, inside that. */
function onSheet({ rect, rim }: SheetReach, x: number, z: number): boolean {
  if (!(x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ)) return false
  return rim === null || pointInOutline(rim, { x, z })
}

/**
 * The floors of a drawing right now, bottom → top (`hidingSheets`), each with the height, the box and the rim of
 * its sheet. Whoever asks many points in one walk reads them once and holds each point against them (`behindFloors`).
 */
export function floorsNow(doc: ArchDocument, stage: SheetStage = STAGE): Floor[] {
  return hidingSheets(doc, stage).map((id) => ({ y: layerElevation(doc, id) - SHEET_DROP, rect: layerSheet(doc, id), rim: layerRim(doc, id) }))
}

/** How far along the ray it first meets one of those floors, or null when it meets none. */
function firstMet(floors: readonly Floor[], ray: SheetRay): number | null {
  if (floors.length === 0 || Math.abs(ray.direction.y) < 1e-9) return null
  let first: number | null = null
  for (const floor of floors) {
    const t = (floor.y - ray.origin.y) / ray.direction.y
    if (!(t > 0) || (first !== null && t >= first)) continue
    if (onSheet(floor, ray.origin.x + ray.direction.x * t, ray.origin.z + ray.direction.z * t)) first = t
  }
  return first
}

/**
 * How far along the ray (in lengths of `direction`) it first meets a sheet that is a floor, or null when it
 * meets none. Whatever the ray meets further along than this is hidden by that sheet.
 */
export function floorAlong(doc: ArchDocument, ray: SheetRay, stage: SheetStage = STAGE): number | null {
  return firstMet(floorsNow(doc, stage), ray)
}

/**
 * How much of a point of the stage the sheets between it and `eye` let through, 1 … 0: 1 where no sheet that is
 * at all solid lies between the two, 0 behind a floor, and in between what each such sheet lets through, one
 * after the other (one less its number, as far as the sheet is there: a sheet the dive has faded covers less).
 * For what is drawn over everything and should show as much as the thing it belongs to does.
 */
export function shownThrough(doc: ArchDocument, eye: Vec3, point: Vec3, stage: SheetStage = STAGE): number {
  if (!doc.settings.showLayerPlanes || stage.flat > 1 - HIDES_FROM) return 1
  const rise = point.y - eye.y
  if (Math.abs(rise) < 1e-9) return 1
  let through = 1
  for (const layer of doc.layers) {
    const cover = layer.visible && !stage.cutAway(layer.id) ? solidity(layer.solid) * stage.presence(layer.id) : 0
    if (!(cover > 0)) continue
    const t = (layerElevation(doc, layer.id) - SHEET_DROP - eye.y) / rise
    // A hair short of the point itself, as for a floor: what stands on a sheet is not under it.
    if (!(t > 0) || t >= 1 - 1e-6) continue
    const sheet = { rect: layerSheet(doc, layer.id), rim: layerRim(doc, layer.id) }
    if (onSheet(sheet, eye.x + (point.x - eye.x) * t, eye.z + (point.z - eye.z) * t)) through *= 1 - Math.min(1, cover)
  }
  return through
}

/** True when a point of the stage cannot be seen from `eye` because one of those floors lies between the two. */
export function behindFloors(floors: readonly Floor[], eye: Vec3, point: Vec3): boolean {
  const direction = { x: point.x - eye.x, y: point.y - eye.y, z: point.z - eye.z }
  const t = firstMet(floors, { origin: eye, direction })
  // A hair short of the point itself: what stands on a floor is not hidden by it.
  return t !== null && t < 1 - 1e-6
}

/** True when a point of the stage cannot be seen from `eye` because a sheet that is a floor lies between the two. */
export function hiddenByFloor(doc: ArchDocument, eye: Vec3, point: Vec3, stage: SheetStage = STAGE): boolean {
  return behindFloors(floorsNow(doc, stage), eye, point)
}
