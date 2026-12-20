import type { Rect2 } from '../model/geometry'
import { sheetBoxKept, sheetShapeOf } from '../model/layerSheet'
import type { SheetBox, SheetShape } from '../model/layerSheet'
import { tidy } from '../model/lineUp'
import { rectSheetBox, sheetBoxRect, sheetPlaces } from '../model/sheetPlace'
import type { ArchDocument, Layer } from '../model/types'

/**
 * What a layer keeps of the size and the outline of its sheet (model/layerSheet.ts), as the outline of a drawing,
 * the list of its changes and a refusal of an operation say it. A word of an outline is said only where this
 * build draws it: a file may keep any short word, and such a word is never said by its letters. The size of a
 * sheet is said as the 3D view draws it, which is larger than the box that the layer keeps where a shape or the
 * outline needs the room, in three decimals at the most; a box that is to be sent is written with every digit.
 */

/** What of a diagram says how the sheets of its layers are drawn: its shapes and the grid of its drawing. */
export type SheetDrawnIn = Pick<ArchDocument, 'nodes' | 'settings'>

/**
 * The sheet of a layer that keeps `box`, as the 3D view draws it: the model's one reckoning (`sheetPlaces`), which
 * draws a kept box the same whichever way the sheets that keep none are fitted.
 */
export function sheetDrawnOf(layer: Layer, box: SheetBox, drawing: SheetDrawnIn): Rect2 {
  return sheetPlaces({ layers: [layer], nodes: drawing.nodes, settings: drawing.settings }, true).layers.get(layer.id) ?? sheetBoxRect(box)
}

/** A kept word that this build does not draw. */
const NOT_DRAWN = 'not drawn'

/** The outline that a layer keeps: the word where this build draws it, `NOT_DRAWN` for any other word, null where the layer keeps none. */
function outlineKept(layer: Layer): SheetShape | typeof NOT_DRAWN | null {
  if (layer.sheetShape === undefined) return null
  const drawn = sheetShapeOf(layer)
  return drawn === layer.sheetShape ? drawn : NOT_DRAWN
}

/** A box as the field "sheet" of an operation takes it. */
export function sheetBoxWritten(box: SheetBox): string {
  return `{ "x": ${box.x}, "z": ${box.z}, "width": ${box.width}, "depth": ${box.depth} }`
}

/** The size of the sheet of a layer that keeps `box` and where its middle lies, as the sheet is drawn. */
function sizeSaid(layer: Layer, box: SheetBox, drawing: SheetDrawnIn): string {
  const drawn = rectSheetBox(sheetDrawnOf(layer, box, drawing))
  return `${tidy(drawn.width)} x ${tidy(drawn.depth)} around ${tidy(drawn.x)},${tidy(drawn.z)}`
}

/**
 * The part of a layer's line in the outline of a drawing that says its sheet: "circle sheet", "sheet of 400 x 300
 * around 20,-40", or both in one. Null for a layer that keeps neither a box nor a word. `drawing`: the diagram
 * of the layer.
 */
export function sheetKeptSaid(layer: Layer, drawing: SheetDrawnIn): string | null {
  const box = sheetBoxKept(layer)
  const outline = outlineKept(layer)
  if (!box && outline === null) return null
  const word = outline === null || outline === NOT_DRAWN ? '' : `${outline} `
  return `${word}sheet${box ? ` of ${sizeSaid(layer, box, drawing)}` : ''}${outline === NOT_DRAWN ? ' with an outline this version does not draw' : ''}`
}

/**
 * What changed of the sheet that a layer keeps, one line for its outline and one for its box. `name`: the layer as
 * the lines around these say it. `drawing`: the diagram of the layer as it is now. A box is said where the layer
 * keeps another than before; a sheet that is drawn larger because a shape moved is said by the outline of the
 * drawing, as the sheet of a layer that keeps no box is.
 */
export function sheetKeptChanges(old: Layer, layer: Layer, name: string, drawing: SheetDrawnIn): string[] {
  const lines: string[] = []
  const outline = outlineKept(layer)
  // Two words that this build does not draw read alike here: the words themselves say whether one took the place of the other.
  if (outline !== outlineKept(old) || (outline === NOT_DRAWN && layer.sheetShape !== old.sheetShape)) {
    lines.push(`changed the outline of the sheet of layer ${name} to ${outline === NOT_DRAWN ? 'one this version does not draw' : (outline ?? sheetShapeOf(layer))}`)
  }
  const [was, box] = [sheetBoxKept(old), sheetBoxKept(layer)]
  if (box && (!was || sheetBoxWritten(was) !== sheetBoxWritten(box))) lines.push(`set the sheet of layer ${name} to ${sizeSaid(layer, box, drawing)}`)
  if (was && !box) lines.push(`let the sheet of layer ${name} fit its shapes again`)
  return lines
}
