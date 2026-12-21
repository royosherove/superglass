import type { ID } from '../../model/types'
import { openPlaceOf } from './placeTabs'
import { useDocTabs } from './store'

/**
 * The door by which an agent's view action gives the diagram inside a shape a tab of its own on the strip of
 * open diagrams. The start of the app hands it to the page's view actions (src/app/boot.ts), which cannot read
 * the tabs themselves. The tab is the one that a person's command gives, by the same rule (./placeTabs.ts).
 */

/** What asking came to: a tab was laid, the tab of that diagram stood already, or why there is none (a sentence). */
export type InnerTabLanding = 'opened' | 'there' | { why: string }

/** Gives the diagram inside a shape of the open diagram its tab, and says whether it stood before. The stage does not move. */
export function tabForAgent(shape: ID): InnerTabLanding {
  const before = useDocTabs.getState().places
  const opening = openPlaceOf(shape)
  if (opening.key === undefined) return { why: `${opening.why}.` }
  return before.some((place) => place.key === opening.key) ? 'there' : 'opened'
}
