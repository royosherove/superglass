import { footprintBounds, LEAST_SHEET, rectUnion, SHEET_MARGIN, sheetAround } from './geometry'
import type { Rect2 } from './geometry'
import { sheetBoxKept } from './layerSheet'
import type { SheetBox } from './layerSheet'
import type { ArchDocument, ID } from './types'

/**
 * Where the sheet of each layer lies on its plane and how large it is. A layer that keeps a box of its sheet
 * (./layerSheet.ts) has that box; a layer that keeps none has the box that is worked out from the shapes. Either
 * way the sheet holds every shape of its layer: a kept box grows where a shape would pass it, so nothing that
 * places a shape has to ask the sheet. Pure functions of the drawing.
 */

/** The least width of a sheet that fits the shapes of its own layer: half of that of the one sheet around a whole drawing. */
const OWN_LEAST = LEAST_SHEET / 2

/** How near a side of a kept box may come to the shapes of its layer, in steps of the drawing's grid. */
const KEPT_MARGIN_STEPS = 1

/** The part of a drawing that says where its sheets lie. */
type Drawn = Pick<ArchDocument, 'layers' | 'nodes' | 'settings'>

/** The sheets of a drawing. */
export interface SheetPlaces {
  /** The one sheet around all the shapes of the drawing. */
  whole: Rect2
  /** The sheet of each layer. */
  layers: Map<ID, Rect2>
}

/** The margin between a side of a kept box and the shapes of its layer, on a grid of that step. */
export function keptSheetMargin(gridSize: number): number {
  return KEPT_MARGIN_STEPS * Math.max(1, gridSize)
}

/** A box said by its middle and its size, as the rectangle it covers. */
export function sheetBoxRect(box: SheetBox): Rect2 {
  return { minX: box.x - box.width / 2, maxX: box.x + box.width / 2, minZ: box.z - box.depth / 2, maxZ: box.z + box.depth / 2 }
}

/** A rectangle as a box said by its middle and its size. */
export function rectSheetBox(rect: Rect2): SheetBox {
  return { x: (rect.minX + rect.maxX) / 2, z: (rect.minZ + rect.maxZ) / 2, width: rect.maxX - rect.minX, depth: rect.maxZ - rect.minZ }
}

/**
 * A kept box as its sheet lies: each side stays where it is kept unless the shapes of the layer, with the margin
 * around them, pass it; such a side goes out to the next line of the grid.
 */
function grown(kept: Rect2, shapes: Rect2 | undefined, gridSize: number): Rect2 {
  if (!shapes) return kept
  const grid = Math.max(1, gridSize)
  const margin = keptSheetMargin(gridSize)
  const low = (side: number, shape: number) => (shape - margin < side ? Math.floor((shape - margin) / grid) * grid : side)
  const high = (side: number, shape: number) => (shape + margin > side ? Math.ceil((shape + margin) / grid) * grid : side)
  return { minX: low(kept.minX, shapes.minX), maxX: high(kept.maxX, shapes.maxX), minZ: low(kept.minZ, shapes.minZ), maxZ: high(kept.maxZ, shapes.maxZ) }
}

/**
 * The sheets of a drawing. `own`: a layer that keeps no box has the sheet around the shapes of that layer alone,
 * reckoned as the one sheet around all the shapes is; such a layer with no shape has the least sheet at the
 * middle of the drawing, and in a drawing with no shape at all it has `whole`. Without `own` a layer that keeps
 * no box has `whole`. A layer that keeps a box has it under both.
 */
export function sheetPlaces(doc: Drawn, own: boolean): SheetPlaces {
  const grid = doc.settings.gridSize
  const shapesOn = new Map<ID, Rect2>()
  let all: Rect2 | null = null
  for (const node of Object.values(doc.nodes)) {
    const footprint = footprintBounds(node)
    shapesOn.set(node.layerId, rectUnion(shapesOn.get(node.layerId) ?? null, footprint))
    all = rectUnion(all, footprint)
  }
  const whole = sheetAround(all, grid)
  let empty: Rect2 | undefined
  const worked = (layerId: ID): Rect2 => {
    if (!own || !all) return whole
    const shapes = shapesOn.get(layerId)
    if (shapes) return sheetAround(shapes, grid, SHEET_MARGIN, OWN_LEAST)
    const x = (all.minX + all.maxX) / 2
    const z = (all.minZ + all.maxZ) / 2
    return (empty ??= sheetAround({ minX: x, maxX: x, minZ: z, maxZ: z }, grid, 0, OWN_LEAST))
  }
  const layers = new Map<ID, Rect2>()
  for (const layer of doc.layers) {
    const box = sheetBoxKept(layer)
    layers.set(layer.id, box ? grown(sheetBoxRect(box), shapesOn.get(layer.id), grid) : worked(layer.id))
  }
  return { whole, layers }
}
