import { keepSheetTint, sheetTintOf } from '../../model/layerSheet'
import type { ID, Layer } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { rowTargets, solidOf, tickedTogether, toPercent } from './sheetSolid'

/**
 * How much more of its colour a solid sheet wears, as the pane says and sets it: one number of the layer
 * (`Layer.sheetTint`), from the quiet wash to the strongest colour on which names stay easy to read. The stage
 * works that colour out for each canvas (scene/stage/sheets/palette.ts); this file has the words and the action.
 */

/** What the slider is called. */
export const SHEET_COLOUR = 'Colour on the sheet'

/** The sheet of the layer shows the number: it is solid, wholly or in part. */
export function showsSheetTint(layer: Pick<Layer, 'solid' | 'outlineOnly'>): boolean {
  return !layer.outlineOnly && toPercent(solidOf(layer)) > 0
}

/** The layers that the slider of this layer sets: those that a control of its row acts on (`rowTargets`) whose sheet shows the number. */
export function sheetTintTargets(id: ID, layers: readonly Layer[], ticks: readonly ID[]): ID[] {
  const ids = rowTargets(id, layers, ticks)
  return layers.filter((layer) => ids.includes(layer.id) && showsSheetTint(layer)).map((layer) => layer.id)
}

/** The number of a layer as the slider holds it: hundredths, whole. */
export function tintPercent(layer: Pick<Layer, 'sheetTint'>): number {
  return toPercent(sheetTintOf(layer))
}

/** Lets the sheets of these layers wear that much more of their colour, in hundredths, in one change of the document; a layer at 0 keeps no number. */
export function wearColour(ids: readonly ID[], percent: number): void {
  const wanted = new Set(ids)
  useDoc.getState().apply((d) => {
    for (const layer of d.layers) if (wanted.has(layer.id) && tintPercent(layer) !== percent) keepSheetTint(layer, percent / 100)
  })
}

/** What the slider is for, as its tooltip says it; `count` is how many layers it sets. */
export function sheetTintTooltip(count: number): string {
  const own = 'How much of the layer’s colour its solid sheet wears in the 3D view. Names stay easy to read all the way to 100%'
  return count > 1 ? `Sets the sheets of ${tickedTogether(count)} together. ${own}` : own
}

/** What the slider is called when it is read out: the layer, and how many layers it sets where they are several. */
export function sheetTintLabel(name: string, count: number): string {
  const own = `${SHEET_COLOUR} of ${name}`
  return count > 1 ? `${own}. Sets ${tickedTogether(count)} together` : own
}
