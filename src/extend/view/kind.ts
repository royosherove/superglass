import type { KindRow, KindWork } from '../kinds'
import type { ViewContent } from './types'

/**
 * The kind "view": a view of the AI factory that is described as data and stands on the strip beside the built-in ones
 * (the plan of "extend", sections 3 and 5). Laid as a stand-in by the seat of the mechanism; since then the
 * seat's that reads a described view. `src/extend/builtInKinds.ts` registers the kind from two names of this
 * file and nothing else of it:
 *
 *   `viewKind`: the row. Small, and in the first download: this file imports nothing that reads a view, and
 *               loads its examples (./examples) and its contract's text (./contract) only when one is asked for.
 *   `viewWork`: what loads the work (./work.ts: the check, the sentence for the card, what a view would show).
 *               The tab calls it with the first use of the kind; the server waits for it once when it starts.
 *
 * The views the app ships are listed here as the strip names them. They are written as code (a row and
 * parts) and have no content for the check to read: they are held to the contract of a row and its parts by the
 * test kit, with the host of added views as one more member.
 */

/** The views the app ships, as the strip names them. Pure: the server has no React to ask. A test holds it to `FACTORY_VIEW_INFO`. */
export const BUILT_IN_VIEWS: readonly { id: string; name: string }[] = [
  { id: 'build', name: 'Build' },
  { id: 'story', name: 'Story' },
  { id: 'simulate', name: 'Simulate' },
  { id: 'observe', name: 'Observe' },
  { id: 'bottleneck', name: 'Bottleneck' },
  { id: 'movie', name: 'Movie' },
  { id: 'phases', name: 'Phases' },
]

const NAMES = BUILT_IN_VIEWS.map((view) => view.name)

/** The tabs a view stands beside, as a sentence lists them: every name of the list, so that none is left out. */
export const BESIDE_THE_BUILT_IN = `${NAMES.slice(0, -1).join(', ')} and ${NAMES[NAMES.length - 1]}`

export const viewKind: KindRow = {
  id: 'view',
  name: 'View',
  plural: 'Views',
  contract: 1,
  about: 'A tab of your own that shows the numbers of a run your way.',
  ask: 'make me a view that ...',
  keeps: 10,
  builtIn: () => BUILT_IN_VIEWS,
  examples: () => import('./examples').then((module) => module.viewExamples()),
  contractText: () => import('./contract').then((module) => module.viewContractText()),
}

/** Loads the work of the kind: its check, its sentence and what it would show. */
export function viewWork(): Promise<KindWork<ViewContent>> {
  return import('./work').then((module) => module.viewWork)
}
