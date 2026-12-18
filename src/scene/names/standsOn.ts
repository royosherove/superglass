import { mix } from '../../model/colors'
import type { ArchDocument, Color, NodeItem } from '../../model/types'
import { layerOutOfFocus } from '../../store/selectors'
import { zonesRound } from '../handles/underPointer'
import { DIMMED_OPACITY } from '../nodes/constants'
import { sheetSurface } from '../stage/sheets/surface'
import type { SheetsUI } from '../stage/sheets/surface'

/**
 * What the stage draws under a shape while it rests, as one colour, laid in the order the stage lays it: the
 * ground of the drawing; over it, in the 3D view, the surface of the sheet of the shape's layer where that sheet
 * has one; over that the floor of every zone the shape stands in, the outermost first. The floor of a zone is
 * laid over it for the title that stands in the zone (`titleAgainst`).
 *
 * It reads what rests and the shape's own layer alone. Not in it: the sheet of another layer seen through this
 * one, a shadow or the light on a floor, a shape or a line under the words, and what moves for a moment (a sheet
 * that pulses, forms or fades).
 */
export function standsOn(doc: ArchDocument, node: NodeItem, ui: SheetsUI): Color {
  const sheet = sheetSurface(doc, node.layerId, ui)
  const ground = doc.settings.background
  return zonesRound(doc, node).reduceRight((under, zone) => floorOver(under, zone, ui), sheet ? mix(ground, sheet.fill, sheet.fillOpacity) : ground)
}

/** The floor of a zone over what lies under it: its fill at the opacity its body is drawn with, fainter while its layer is out of focus. */
export function floorOver(under: Color, zone: NodeItem, ui: Pick<SheetsUI, 'focusLayerIds'>): Color {
  return mix(under, zone.style.fill, zone.style.opacity * (layerOutOfFocus(ui, zone.layerId) ? DIMMED_OPACITY : 1))
}

/**
 * What the title of a zone is read against (`readAgainst`). Outside its zone: the ground of the drawing, in
 * every view and whatever the zone stands on (a sheet or the floor of another zone ends where the title may
 * lie past it, and the ground's colour is the one that holds on both sides of that edge). At its places in the
 * zone: the floor of the zone over what the zone stands on.
 */
export function titleAgainst(doc: ArchDocument, zone: NodeItem, ui: SheetsUI): { rim: Color; floor: Color } {
  return { rim: doc.settings.background, floor: floorOver(standsOn(doc, zone, ui), zone, ui) }
}
