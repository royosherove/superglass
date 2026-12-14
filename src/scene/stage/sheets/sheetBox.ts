import { footprintBounds, LEAST_SHEET, rectUnion, SHEET_MARGIN, sheetAround, sheetRect } from '../../../model/geometry'
import type { Rect2 } from '../../../model/geometry'
import type { ArchDocument, ID, Layer } from '../../../model/types'
import { sheetsFitOwnShapes } from './sheetFit'

/**
 * Where the layer sheets of a drawing lie in plan. Two questions, answered here and nowhere else: the box of the
 * sheet of one layer, and the box that holds the sheets of the whole stack. Whoever draws, hides or frames by a
 * sheet asks one of the two and works out no box of its own. Pure functions of the (immutable) document and of
 * what a person chose a sheet to fit (./sheetFit.ts), which no reader asks itself.
 */

/** The least width of a sheet that fits the shapes of its own layer: half of that of the one sheet around a whole drawing. */
const OWN_LEAST = LEAST_SHEET / 2

interface Sheets {
  /** Whether each sheet was fitted to the shapes of its own layer: what was kept for the other way is not answered. */
  own: boolean
  /** The box of the sheet of each layer. */
  layers: ReadonlyMap<ID, Rect2>
  /** The box that holds the sheets of every layer. */
  stack: Rect2
}

/** The sheets of a document, reckoned once: they walk every shape, and several readers ask in every frame. */
const kept = new WeakMap<ArchDocument, Sheets>()

/** The sheets reckoned last: a sheet that an edit did not move stays the same object, so whoever draws by it draws nothing again. */
let latest: Sheets | undefined

/** `before` where the sheet lies as it did, so that the object does not change with every edit. */
function unmoved(sheet: Rect2, before: Rect2 | undefined): Rect2 {
  const same = before && before.minX === sheet.minX && before.maxX === sheet.maxX && before.minZ === sheet.minZ && before.maxZ === sheet.maxZ
  return same ? before : sheet
}

/**
 * The sheet of each layer around the shapes of that layer alone, reckoned as the one sheet around all the shapes
 * is. A layer with no shape has the least sheet at the middle of the drawing; in a drawing with no shape at all
 * every layer has `whole`, the one sheet of such a drawing.
 */
function ownSheets(doc: ArchDocument, whole: Rect2): Map<ID, Rect2> {
  const grid = doc.settings.gridSize
  const shapesOn = new Map<ID, Rect2>()
  let all: Rect2 | null = null
  for (const node of Object.values(doc.nodes)) {
    const footprint = footprintBounds(node)
    shapesOn.set(node.layerId, rectUnion(shapesOn.get(node.layerId) ?? null, footprint))
    all = rectUnion(all, footprint)
  }
  if (!all) return new Map(doc.layers.map((layer) => [layer.id, whole]))
  const x = (all.minX + all.maxX) / 2
  const z = (all.minZ + all.maxZ) / 2
  const empty = sheetAround({ minX: x, maxX: x, minZ: z, maxZ: z }, grid, 0, OWN_LEAST)
  return new Map(
    doc.layers.map((layer) => {
      const shapes = shapesOn.get(layer.id)
      return [layer.id, shapes ? sheetAround(shapes, grid, SHEET_MARGIN, OWN_LEAST) : empty]
    }),
  )
}

function reckon(doc: ArchDocument, own: boolean): Sheets {
  const whole = sheetRect(doc)
  const sheets = own ? ownSheets(doc, whole) : new Map(doc.layers.map((layer) => [layer.id, whole]))
  const layers = new Map<ID, Rect2>()
  for (const [id, sheet] of sheets) layers.set(id, unmoved(sheet, latest?.layers.get(id)))
  // Never smaller than the one sheet around all the shapes: a drawing whose sheets lie inside it is framed as it always was.
  return { own, layers, stack: [...layers.values()].reduce((box, sheet) => rectUnion(box, sheet), whole) }
}

function sheetsOf(doc: ArchDocument): Sheets {
  const own = sheetsFitOwnShapes()
  let sheets = kept.get(doc)
  if (!sheets || sheets.own !== own) {
    sheets = latest = reckon(doc, own)
    kept.set(doc, sheets)
  }
  return sheets
}

/** The box of the sheet of one layer: what is drawn, hidden or pressed by that layer's sheet goes by it. */
export function layerSheet(doc: ArchDocument, layerId: ID): Rect2 {
  const sheets = sheetsOf(doc)
  return sheets.layers.get(layerId) ?? sheets.stack
}

/**
 * The box that holds the sheets of the stack: what a fit, the camera's clip and the base of a 3D model reach
 * around. `of`: the layers that count, for a fit of the layers that show; every layer where it is left out.
 */
export function stackSheet(doc: ArchDocument, of: readonly Layer[] = doc.layers): Rect2 {
  const sheets = sheetsOf(doc)
  if (of.length === doc.layers.length) return sheets.stack
  return of.map((layer) => layerSheet(doc, layer.id)).reduce((box, sheet) => rectUnion(box, sheet))
}
