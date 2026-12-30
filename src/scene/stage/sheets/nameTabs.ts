import { liesApart } from '../../../model/layersApart'
import type { ArchDocument } from '../../../model/types'

/**
 * Whether a person keeps the names of the layers on the stage while the sheets are hidden. It is their own choice
 * (src/ui/settings/layerNameChoices.ts, its one writer here), and it is held as a plain value so that what
 * reckons a fit without a window can ask: where nobody says (Node, a picture that the server makes with no word
 * on the names) they stay.
 */
let namesStay = true

/** The person's choice from now on. */
export function keepLayerNames(stay: boolean): void {
  namesStay = stay
}

/**
 * Whether the name tabs of a drawing's layers are on the stage in the 3D view: its sheets are shown, or the
 * names stay without them. The stage, the fit, a picture's frame and a story's stage all ask here.
 */
export function nameTabsOnStage(doc: ArchDocument): boolean {
  return doc.settings.showLayerPlanes || namesStay
}

/**
 * Whether the page names the layers of a drawing that it lays apart in the flat view (./rowNames.ts): the setting of
 * the drawing, or the copy that is laid already. The flat view draws no sheet, so the person's choice for hidden
 * sheets is the choice here. For the stage in the flat view, its fit and pictures, and for the flat files.
 */
export function rowNamesOnPage(doc: ArchDocument): boolean {
  return namesStay && liesApart(doc)
}
