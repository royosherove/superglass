import { named } from '../../commands/layerSend'
import { oneLine } from '../../model/line'
import type { Layer } from '../../model/types'

/**
 * Why the sheet of a layer is not sized, in the sentences of the drag of a side (./sideDrag.ts) and of the item
 * "Automatic size" of a layer's menu (ui/layers/layerMenu.ts). A layer is said as the messages of a layer say
 * one, on one line and with no mark that turns the text after it.
 */
function called(layer: Pick<Layer, 'name'>): string {
  return named({ name: oneLine(layer.name) })
}

/** The sheet of a locked layer is sized by no way: what its side and its menu say. */
export function lockedSheetSays(layer: Pick<Layer, 'name'>): string {
  return `${called(layer)} is locked: unlock it to size its sheet`
}

/** Every layer that the item would size is locked, and they are several. */
export function lockedSheetsSay(count: number): string {
  return `These ${count} layers are locked: unlock them to size their sheets`
}

/** How many locked layers kept the size of their sheets while the others were sized. */
export function sizeKeptSays(stayed: number): string {
  return stayed === 1 ? '1 locked layer kept the size of its sheet' : `${stayed} locked layers kept the size of their sheets`
}

/** The sheet is one that no drag of a side could write. */
export function sheetBeyondSays(layer: Pick<Layer, 'name'>): string {
  return `The sheet of ${called(layer)} is larger or further out than a drawing can keep: bring its shapes closer together first`
}
