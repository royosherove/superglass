import { rectUnion } from '../../../model/geometry'
import type { Rect2 } from '../../../model/geometry'
import { layerById } from '../../../model/layers'
import { sheetShapeOf } from '../../../model/layerSheet'
import type { SheetShape } from '../../../model/layerSheet'
import { sheetOutline, sheetPlaces } from '../../../model/sheetPlace'
import type { ArchDocument, ID, Layer, Vec2 } from '../../../model/types'
import { sheetsFitOwnShapes } from './sheetFit'

/**
 * Where the layer sheets of a drawing lie in plan. Three questions, answered here and nowhere else: the box of the
 * sheet of one layer, the rim of a sheet that has an outline of its own in that box (and whether its name hangs from
 * that rim), and the box that holds the sheets of the whole stack. Whoever draws, hides or frames by a sheet asks one of them and works out no box of its own. Where a sheet lies is the model's to say
 * (model/sheetPlace.ts); here it is asked with what a person chose a sheet to fit (./sheetFit.ts), which no reader
 * asks itself, and reckoned once for an (immutable) document.
 */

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

function reckon(doc: ArchDocument, own: boolean): Sheets {
  const { whole, layers: sheets } = sheetPlaces(doc, own)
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

/** The rims of the sheets that lie in a box, by their outline: a sheet that an edit did not move keeps its rim, the same object. */
const rims = new WeakMap<Rect2, Map<SheetShape, readonly Vec2[]>>()

/**
 * The rim of the sheet of one layer whose sheet has an outline of its own (`Layer.sheetShape`), as the corners of
 * a closed line on the plane of the layer; null for the square, whose rim is its box. What such a sheet hides, where
 * it takes the pointer and where its grid ends go by it. Reckoned once for a sheet where it lies.
 */
export function layerRim(doc: ArchDocument, layerId: ID): readonly Vec2[] | null {
  const layer = layerById(doc, layerId)
  const shape = layer ? sheetShapeOf(layer) : 'square'
  const rect = layerSheet(doc, layerId)
  const known = rims.get(rect)?.get(shape)
  if (known) return known
  const rim = sheetOutline(shape, rect)
  if (!rim) return null
  const inBox = rims.get(rect) ?? new Map<SheetShape, readonly Vec2[]>()
  rims.set(rect, inBox.set(shape, rim))
  return rim
}

/**
 * The outlines whose rim the name of a layer hangs from (./namePlate.ts): those that turn at every place where a
 * name hangs. Along a straight slanting side, as a diamond and a hexagon have them, a plate that keeps off its
 * sheet would hop as the camera turns past the side: such a sheet keeps its name at the corner of its box.
 */
const NAME_ON_RIM: readonly SheetShape[] = ['rounded', 'circle']

/** The rim that the name of a layer hangs from, or null where it hangs from the box of its sheet. */
export function nameRim(doc: ArchDocument, layerId: ID): readonly Vec2[] | null {
  const layer = layerById(doc, layerId)
  return layer && NAME_ON_RIM.includes(sheetShapeOf(layer)) ? layerRim(doc, layerId) : null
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
