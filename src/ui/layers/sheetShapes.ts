import { keepSheetShape, SHEET_SHAPES, sheetShapeOf } from '../../model/layerSheet'
import type { SheetShape } from '../../model/layerSheet'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'

/**
 * The outline of a layer's sheet as a person chooses it: square, rounded, a circle, a diamond or a hexagon. A
 * layer keeps one word for it (`Layer.sheetShape`, model/layerSheet.ts); it is the document's, like how solid the
 * sheet is: saved, undone, sent with the file. This file has the words and the one action of the menu of a layer
 * and of the commands; the sheet itself is drawn in scene/stage/sheets.
 */

/** What the row that offers the outlines is called. */
export const SHEET_SHAPE = 'Sheet shape'

/** Each outline as it is offered, and what a sheet, or several, is said to be once it has it. */
const WORDS: Readonly<Record<SheetShape, { name: string; one: string; several: string }>> = {
  square: { name: 'Square', one: 'square', several: 'square' },
  rounded: { name: 'Rounded', one: 'rounded', several: 'rounded' },
  circle: { name: 'Circle', one: 'a circle', several: 'circles' },
  diamond: { name: 'Diamond', one: 'a diamond', several: 'diamonds' },
  hexagon: { name: 'Hexagon', one: 'a hexagon', several: 'hexagons' },
}

/** An outline as a row offers it: "Circle". */
export function sheetShapeName(shape: SheetShape): string {
  return WORDS[shape].name
}

/** What the sheets of that many layers are once they have the outline: "a circle", "circles". */
export function sheetShapeSaid(shape: SheetShape, count: number): string {
  return count === 1 ? WORDS[shape].one : WORDS[shape].several
}

/** The id of the command that gives a sheet that outline. */
export function sheetShapeCommand(shape: SheetShape): string {
  return `layer.sheetShape.${shape}`
}

/** The title of that command: "Sheet shape: Circle". */
export function sheetShapeTitle(shape: SheetShape): string {
  return `${SHEET_SHAPE}: ${WORDS[shape].name}`
}

/** The outline that the sheets of all these layers of the open diagram have; null where they differ or there is none. */
export function shapeOfAll(ids: readonly ID[]): SheetShape | null {
  const sheets = useDoc.getState().doc.layers.filter((layer) => ids.includes(layer.id))
  return SHEET_SHAPES.find((shape) => sheets.length > 0 && sheets.every((layer) => sheetShapeOf(layer) === shape)) ?? null
}

/**
 * Gives the sheets of these layers that outline, in one change of the document: one undo step. A sheet that is
 * drawn in it already is left as it is, so a word that this build does not draw is not taken from a square sheet.
 */
export function shapeSheets(ids: readonly ID[], shape: SheetShape): void {
  const wanted = new Set(ids)
  useDoc.getState().apply((d) => {
    for (const layer of d.layers) {
      if (wanted.has(layer.id) && sheetShapeOf(layer) !== shape) keepSheetShape(layer, shape)
    }
  })
}
