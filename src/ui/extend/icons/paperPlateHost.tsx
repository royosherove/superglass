import { formerFillsOf } from '../../../art/registry'
import { repaint, wearingFormerPaper } from '../../../extend/icons/repaint'
import { shapeThemeOf } from '../../../model/themes'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { ownRoot } from './ownRoot'
import { PaperPlate } from './PaperPlate'

/**
 * Whether the plate that offers "Repaint this drawing" stands for the open drawing (./paperOffer.ts asks at
 * every change), and what its two answers do.
 */

const host = ownRoot('icons-paper-plate')
/**
 * The offers a person answered "Not now", not made again while the page lives. An answer covers the change it
 * was given for: the drawing, its set and the papers the set had by then. After the set's paper changed again
 * it has had one more, and the repaint is offered anew.
 */
const notNow = new Set<string>()

function offerOf(doc: ArchDocument): string {
  const set = shapeThemeOf(doc)
  return `${doc.id} ${set} ${formerFillsOf(set).join(' ')}`
}

function decline(): void {
  notNow.add(offerOf(useDoc.getState().doc))
  showRepaintOffer()
}

/** Shows the offer where the open drawing wears a former paper of its set and that offer was not answered "Not now"; else takes the plate down. */
export function showRepaintOffer(): void {
  const doc = useDoc.getState().doc
  const shapes = notNow.has(offerOf(doc)) ? 0 : wearingFormerPaper(doc)
  host().render(shapes === 0 ? null : <PaperPlate set={shapeThemeOf(doc)} shapes={shapes} onNotNow={decline} onRepaint={() => useDoc.getState().apply(repaint)} />)
}
