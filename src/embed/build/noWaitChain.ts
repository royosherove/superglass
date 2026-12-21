/**
 * Stands in the viewer for the waits of a run (src/factory/waits/chain.ts). The app asks it who waits for
 * whom in the record of a run, for the signs on the stage and the words of a view. A still drawing has no
 * run and shows no view of one: every function here says so where it is called.
 */
import type * as App from '../../factory/waits/chain'
import { stillCannot } from './stillCannot.ts'

const cannot = stillCannot('say what waits in a run')

export const indexesMade: typeof App.indexesMade = cannot
export const waitingAt: typeof App.waitingAt = cannot
export const worthTelling: typeof App.worthTelling = cannot
export const heldLongest: typeof App.heldLongest = cannot
