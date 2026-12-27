import { keepSheetGlow, sheetGlowOf } from '../../model/layerSheet'
import type { ID, Layer } from '../../model/types'
import { useDoc } from '../../store/docStore'

/**
 * The glowing edge of a layer's sheet as a person gives it and takes it off: a soft light along the border of the
 * sheet in the 3D view, in the layer's colour. A layer keeps one number for it (`Layer.sheetGlow`,
 * model/layerSheet.ts); it is the document's, like how solid the sheet is: saved, undone, sent with the file. This
 * file has the words and the actions of the two commands; the edge itself is drawn in scene/stage/sheets.
 */

export const COMMAND_GLOWING_EDGE = 'Give this layer’s sheet a glowing edge'
export const COMMAND_NO_GLOWING_EDGES = 'Take the glowing edge off every sheet'

/** The second line of the first command: for the layer in hand, and where layers are ticked. */
export const GLOWING_EDGE_HINT = 'A soft light along its border. Again takes it off'
export const GLOWING_EDGE_HINT_TICKED = 'Works on the ticked layers. Again takes it off'

/** The second line of the second command, and why it is greyed. */
export const NO_GLOWING_EDGES_HINT = 'Every sheet has its plain border again'
export const NO_GLOWING_EDGES_REASON = 'No sheet has a glowing edge'

/** What a sheet is said to have once the command gave it the edge or took it off. */
export const HAS_GLOWING_EDGE = 'a glowing edge'
export const HAS_NO_GLOWING_EDGE = 'no glowing edge'

/** Where the glowing edge of the sheet of the layer in hand shows: that sheet keeps its own look on the stage. */
export const SHOWS_OUT_OF_HAND = 'It shows when you work on another layer, and in a saved picture'

/** How strongly the edge glows that the command gives a sheet that has none. */
export const GLOWING_EDGE = 0.6

const glows = (layer: Pick<Layer, 'sheetGlow'>): boolean => sheetGlowOf(layer) > 0

function sheetsOf(ids: readonly ID[]): Layer[] {
  return useDoc.getState().doc.layers.filter((layer) => ids.includes(layer.id))
}

/** True when there are such layers in the open diagram and the sheet of each has a glowing edge. */
export function allGlow(ids: readonly ID[]): boolean {
  const sheets = sheetsOf(ids)
  return sheets.length > 0 && sheets.every(glows)
}

/**
 * Gives the sheets of these layers a glowing edge, or takes it off where each has one already, in one change of
 * the document: one undo step. A sheet that glows already keeps its number.
 */
export function turnGlows(ids: readonly ID[]): void {
  const off = allGlow(ids)
  const wanted = new Set(ids)
  useDoc.getState().apply((d) => {
    for (const layer of d.layers) {
      if (!wanted.has(layer.id)) continue
      if (off) keepSheetGlow(layer, undefined)
      else if (!glows(layer)) keepSheetGlow(layer, GLOWING_EDGE)
    }
  })
}

/** True when the sheet of a layer of the open diagram has a glowing edge. */
export function anySheetGlows(): boolean {
  return useDoc.getState().doc.layers.some(glows)
}

/** Takes the glowing edge off every sheet of the open diagram, in one change of the document: one undo step. */
export function noSheetGlows(): void {
  useDoc.getState().apply((d) => {
    for (const layer of d.layers) keepSheetGlow(layer, undefined)
  })
}
