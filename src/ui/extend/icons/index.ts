import type { Preview } from '../../../extend/taking'

/**
 * The tab's part of the kind "icons", loaded with the first set that is taken in or looked at (`lazyTaker` in
 * src/extend/start.ts): the taker, which is the pure one a server runs too, and the look.
 */
export { take } from '../../../extend/icons/take'

/** "Look first": the set tried on every concept (./Sheet.tsx, which loads when it is asked for). Answers what ends the look. */
export const preview: Preview = (extension) => import('./sheetHost').then((module) => module.openSheet(extension))
