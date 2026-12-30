import { liesApart } from '../../../model/layersApart'
import type { ArchDocument } from '../../../model/types'

/**
 * Whether the names of the layers are drawn. It is a person's own choice (src/ui/settings/layerNameChoices.ts writes
 * it here; in a page of somebody's own the block does, src/embed/viewer/viewerFrame.tsx), and it is held as a plain value so that what reckons a fit without a window can ask: where
 * nobody says (Node, a picture that the server makes with no word on the names) they stay.
 */
let namesStay = true

/** The person's choice from now on. */
export function keepLayerNames(stay: boolean): void {
  namesStay = stay
}

/**
 * Whether the layers have their name tabs on the stage in the 3D view, with the sheets shown or hidden. The stage,
 * the fit, a picture's frame and the 3D model all ask here.
 */
export function nameTabsOnStage(): boolean {
  return namesStay
}

/**
 * Whether the stack of layers is part of what the 3D view shows of a drawing: its sheets are drawn, or the names of
 * the layers stand where the sheets would be. A fit, a picture's frame and a story's stage hold the whole stack then,
 * and close in on the shapes where neither is there.
 */
export function stackOnStage(doc: ArchDocument): boolean {
  return doc.settings.showLayerPlanes || nameTabsOnStage()
}

/**
 * Whether the page names the layers of a drawing that it lays apart in the flat view (./rowNames.ts): the setting of
 * the drawing, or the copy that is laid already. The person's choice is the choice here too. For the stage in the flat view, its fit and pictures, and for the flat files.
 */
export function rowNamesOnPage(doc: ArchDocument): boolean {
  return namesStay && liesApart(doc)
}
