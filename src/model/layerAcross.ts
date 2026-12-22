import { sheetBoxKept, sheetShapeOf } from './layerSheet'
import { onSheet, sheetOutline, sheetPlaces } from './sheetPlace'
import type { SheetReach } from './sheetPlace'
import { storeySpan } from './storey'
import type { ID, Vec2 } from './types'

/**
 * Which layer of its floor takes a thing that is moved over the floor. The layers of one floor stand side by side
 * (./storey.ts), each with a sheet, and a thing whose middle comes onto the sheet of another of them joins that
 * layer. A sheet always holds the shapes of its layer (./sheetPlace.ts), so the sheets are asked as they lie
 * without the things that move: with them the sheet of the layer a thing is on would follow it everywhere.
 *
 * Pure. Whoever moves a thing asks `floorSheets` once, as the move begins, and `layerTaking` at every step.
 */

/** A layer of a floor that may take a thing, with where its sheet lies. */
export interface FloorSheet extends SheetReach {
  id: ID
}

/**
 * The layer that takes a thing whose middle is at `place` and that is on the layer `on` now: a layer of `sheets`
 * whose sheet holds the place, the first of them, where the sheet of `on` does not hold it (or does not count).
 * Everywhere else the thing stays on `on`: on its own sheet, and on open ground, where the sheet of its layer
 * grows after it.
 */
export function layerTaking(sheets: readonly FloorSheet[], on: ID, place: Vec2): ID {
  const holds = (sheet: FloorSheet): boolean => onSheet(sheet, place.x, place.z)
  const own = sheets.find((sheet) => sheet.id === on)
  if (own && holds(own)) return on
  return sheets.find(holds)?.id ?? on
}

/**
 * The sheets that count for a thing on the layer `on`, in the order of the list of layers: those of the layers of
 * its floor, as they lie in the drawing without the shapes `inHand`. `own`: what a sheet with no kept box fits
 * (`sheetPlaces`). None where the floor has one layer. A mate counts while it shows and is not locked. A sheet that
 * fits the shapes of its own layer counts while a shape is left on that layer: with none it lies at the middle of
 * the drawing, where nobody put it.
 */
export function floorSheets(doc: Parameters<typeof sheetPlaces>[0], on: ID, inHand: ReadonlySet<ID>, own: boolean): FloorSheet[] {
  const at = doc.layers.findIndex((layer) => layer.id === on)
  if (at < 0) return []
  const { from, to } = storeySpan(doc.layers, at)
  if (to - from < 2) return []
  const nodes = Object.fromEntries(Object.entries(doc.nodes).filter(([id]) => !inHand.has(id)))
  const peopled = new Set(Object.values(nodes).map((node) => node.layerId))
  const counted = doc.layers
    .slice(from, to)
    .filter((layer) => layer.id === on || (layer.visible && !layer.locked))
    .filter((layer) => sheetBoxKept(layer) !== null || !own || peopled.has(layer.id))
  // The sheets come in the order of the layers that were asked.
  const places = sheetPlaces({ layers: counted, nodes, settings: doc.settings }, own).layers
  return Array.from(places, ([id, rect], i) => ({ id, rect, rim: sheetOutline(sheetShapeOf(counted[i]), rect) }))
}
