import { holdOutsideSets } from '../../../art/registry'
import { known, onKnownChanged } from '../../../extend/known'
import { isToBeTaken } from '../../../extend/taking'
import { packsFirstLooked } from '../../myShapes/start'
import { holdAwayNotice, startAwayTelling } from './awayTelling'
import { startPaperOffer } from './paperOffer'
import { startStepTelling } from './stepTelling'

/**
 * The page's start for icon sets, one call of the tab's start (src/extend/start.ts): what a person is told and
 * offered of them, and what is kept known of the shelf's sets that nobody draws. In the first download, so it
 * only looks: the plate, the grammar and what keeps a set at rest come with the first drawing or set that
 * needs them.
 */

/**
 * The longest a set is taken to be on its way. A shelf that neither answers nor fails never ends the first
 * taking, nor a list of packs the first look; past this an export is made with what stands in, and the person is
 * told what stands in.
 */
export const LONGEST_ON_ITS_WAY_MS = 10_000

/** Settles when `firstTaken` does, however it ends, and no later than the longest a set is on its way. */
function whileOnItsWay(firstTaken: Promise<void>): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, LONGEST_ON_ITS_WAY_MS)
    const over = (): void => {
      clearTimeout(timer)
      resolve()
    }
    firstTaken.then(over, over)
  })
}

/** The shelf's sets that nobody draws are kept at rest (src/extend/icons/rest.ts), from the first one on. */
function keepShelfSetsAtRestFromTheFirst(): void {
  let asked = false
  const look = (): void => {
    if (asked || !known().some(({ extension }) => extension?.kind === 'icons' && !isToBeTaken(extension))) return
    asked = true
    void import('../../../extend/icons/rest').then((module) => module.keepShelfSetsAtRest())
  }
  onKnownChanged(look)
  look()
}

/**
 * `firstTaken` settles when the first taking is over. Until then, and until the page's first look at the packs
 * is over, a set may be on its way: an added one, or the set of a pack. So long nothing is said of it and no
 * export is made with what stands in for it.
 */
export function startIconSets(firstTaken: Promise<void>): void {
  const onItsWay = whileOnItsWay(Promise.allSettled([firstTaken, packsFirstLooked()]).then(() => undefined))
  holdOutsideSets(onItsWay)
  holdAwayNotice(onItsWay)
  startAwayTelling()
  startStepTelling()
  startPaperOffer()
  keepShelfSetsAtRestFromTheFirst()
}
