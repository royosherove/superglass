import { restShapeTheme } from '../../art/registry'
import { known, onKnownChanged } from '../known'
import { isToBeTaken } from '../taking'
import { handOver } from './handOver'

/**
 * The sets of the shelf that nobody draws stay known: a set that is switched off, or offered and not added, is
 * laid AT REST in the registry (src/art/registry.ts) with the papers it had. So a shape made meanwhile in a
 * drawing of the set is the set's in size and colour, and a step to another shape theme is to the letter what
 * it is with the set on, also after a reload and in the server's process, where no
 * set was ever given back.
 *
 * Pure: it runs in the tab and in the server's process. It brings the grammar, so a tab loads it with the first
 * such set (src/ui/extend/icons/start.ts).
 */

function restWhatNobodyDraws(): void {
  for (const { extension } of known()) {
    // A set that is to be taken in is its taker's (./take.ts); one that is there is passed over by the registry.
    if (extension?.kind !== 'icons' || isToBeTaken(extension)) continue
    handOver(extension, (pictures, maker) => restShapeTheme(extension.id, pictures, maker))
  }
}

/** Lays the shelf's sets that nobody draws at rest, now and after every change of the shelf. */
export function keepShelfSetsAtRest(): void {
  onKnownChanged(restWhatNobodyDraws)
  restWhatNobodyDraws()
}
