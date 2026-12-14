import { layerById } from '../../../model/layers'
import type { ArchDocument, Color, ID } from '../../../model/types'
import type { UIState } from '../../../store/uiStore'
import { pageIsFilm } from '../cubeShown'
import { sheetColors } from './palette'

/** What a sheet's surface reads of the interface: flat or 3D, the layer in hand, the layers in focus, and whether a person edits. */
export type SheetsUI = Pick<UIState, 'viewMode' | 'activeLayerId' | 'focusLayerIds' | 'exporting' | 'presenting' | 'showUI'>

/**
 * The sheet in hand, a field's light and the grid are the editor's: a picture, a clip, a presented stage and a
 * movie that plays draw every sheet alike.
 */
export function sheetsEdited(ui: Pick<SheetsUI, 'exporting' | 'presenting' | 'showUI'>): boolean {
  return !ui.exporting && !ui.presenting && !pageIsFilm(ui)
}

/** Other layers are in focus and this one is not: its sheet and what stands on it are drawn fainter. */
export function layerOutOfFocus(ui: Pick<SheetsUI, 'focusLayerIds'>, layerId: ID): boolean {
  return ui.focusLayerIds.length > 0 && !ui.focusLayerIds.includes(layerId)
}

/**
 * The surface of a layer's sheet while it rests: its colour and how much of it shows, as `sheetColors` says them.
 * Null where the sheet has no surface: in the flat view, with the sheets hidden, for a layer that is hidden and
 * for one that is outline only.
 */
export function sheetSurface(doc: ArchDocument, layerId: ID, ui: SheetsUI): { fill: Color; fillOpacity: number } | null {
  const layer = layerById(doc, layerId)
  if (ui.viewMode !== '3d' || !doc.settings.showLayerPlanes || !layer?.visible) return null
  const inHand = sheetsEdited(ui) && ui.activeLayerId === layerId
  const { fill, fillOpacity } = sheetColors(doc.settings.background, layer.color, inHand, layerOutOfFocus(ui, layerId), layer.solid ?? 0, layer.outlineOnly === true)
  return fillOpacity > 0 ? { fill, fillOpacity } : null
}

/** Every fact of the interface that `sheetSurface` reads, as one word: while it is the same, so is every surface of a drawing. */
export function surfacesKey(ui: SheetsUI): string {
  return `${ui.viewMode} ${ui.activeLayerId} ${sheetsEdited(ui)} ${ui.focusLayerIds.join(' ')}`
}
