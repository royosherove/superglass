import { subscribeShapeThemes } from '../../../art/registry'
import { onKnownChanged } from '../../../extend/known'
import { useDoc } from '../../../store/docStore'

/**
 * Calls `look` at every change of the drawing, of the sets and of the shelf, and once now: what is said of the
 * open drawing's set (./awayTelling.ts) and what is offered for it (./paperOffer.ts) may differ after each.
 */
export function lookAtEveryChange(look: () => void): void {
  useDoc.subscribe(look)
  subscribeShapeThemes(look)
  onKnownChanged(look)
  look()
}
