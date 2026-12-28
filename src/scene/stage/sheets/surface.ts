import { backgroundOf } from '../../../model/backgroundOf'
import { layerById } from '../../../model/layers'
import { sheetTintOf } from '../../../model/layerSheet'
import type { ArchDocument, Color, ID, Layer } from '../../../model/types'
import { canvasToolsFilmed } from '../../../store/canvasToolsHidden'
import { layerOutOfFocus } from '../../../store/selectors'
import type { UIState } from '../../../store/uiStore'
import { pageIsFilm } from '../cubeShown'
import { sheetColors } from './palette'

/** What says which layer is drawn in hand: the one of the person and whether a person edits, and the one that the film of a recording laid, where one is made. */
type InHandUI = Pick<UIState, 'activeLayerId' | 'exporting' | 'presenting' | 'showUI'> & Partial<Pick<UIState, 'filmShowsTools' | 'filmLayerId'>>
/** What a sheet's surface reads of the interface: flat or 3D, the layer drawn in hand and the layers in focus. */
export type SheetsUI = InHandUI & Pick<UIState, 'viewMode' | 'focusLayerIds'>

/**
 * The sheet in hand, a field's light and the grid are the editor's: a picture, a clip, a presented stage and a
 * movie that plays draw every sheet alike. The film of a recording that shows the tools of the canvas draws the
 * sheet that was in hand (`layerDrawnInHand`) and nothing else of the editor's sheets.
 */
export function sheetsEdited(ui: Pick<SheetsUI, 'exporting' | 'presenting' | 'showUI'>): boolean {
  return !ui.exporting && !ui.presenting && !pageIsFilm(ui)
}

/**
 * The layer whose sheet the stage draws in hand now, or none: at work the one that the person has in hand; in the
 * film of a recording that asked to show the tools of the canvas the one that the film laid for the picture it
 * draws, never the person's; and none in every other picture, clip, presented stage and movie.
 */
export function layerDrawnInHand(ui: InHandUI): ID | null {
  if (canvasToolsFilmed({ exporting: ui.exporting, filmShowsTools: ui.filmShowsTools ?? false })) return ui.filmLayerId ?? null
  return sheetsEdited(ui) ? ui.activeLayerId : null
}

/** The layer whose sheet stands in the 3D view of this drawing; null with the sheets hidden, for a layer that is hidden and for one that is not there. */
export function sheetStanding(doc: ArchDocument, layerId: ID): Layer | null {
  const layer = layerById(doc, layerId)
  return doc.settings.showLayerPlanes && layer?.visible ? layer : null
}

/**
 * The surface of a layer's sheet while it rests: its colour and how much of it shows, as `sheetColors` says them.
 * Null where the sheet has no surface: in the flat view, with the sheets hidden, for a layer that is hidden and
 * for one that is outline only.
 */
export function sheetSurface(doc: ArchDocument, layerId: ID, ui: SheetsUI): { fill: Color; fillOpacity: number } | null {
  const layer = sheetStanding(doc, layerId)
  if (ui.viewMode !== '3d' || !layer) return null
  const inHand = layerDrawnInHand(ui) === layerId
  const { fill, fillOpacity } = sheetColors(backgroundOf(doc), layer.color, inHand, layerOutOfFocus(ui, layerId), layer.solid ?? 0, layer.outlineOnly === true, 0, sheetTintOf(layer))
  return fillOpacity > 0 ? { fill, fillOpacity } : null
}

/** Every fact of the interface that `sheetSurface` reads, as one word: while it is the same, so is every surface of a drawing. */
export function surfacesKey(ui: SheetsUI): string {
  return `${ui.viewMode} ${layerDrawnInHand(ui) ?? ''} ${ui.focusLayerIds.join(' ')}`
}
