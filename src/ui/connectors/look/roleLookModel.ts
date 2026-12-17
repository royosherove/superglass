import type { ArchDocument, ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { followsRole, lookOfRole } from './follows'

/**
 * What the toolbar and the panel say, in AI factory, about a look that follows a role, and the way back to it.
 * One sentence for each case, so that the bar's two popovers and the panel's "Look" section say the same.
 */

/** The selected connectors, by whether each still follows its role. Ids that are gone are left out. */
export function roleLookOf(doc: ArchDocument, ids: readonly ID[]): { count: number; kept: ID[] } {
  const here = ids.filter((id) => Object.hasOwn(doc.edges, id))
  return { count: here.length, kept: here.filter((id) => !followsRole(doc, doc.edges[id])) }
}

/** The sentence for that many connectors of which that many keep a look of their own. */
export function roleLookSentence(count: number, kept: number): string {
  if (kept === 0) {
    return count === 1
      ? 'Dashes, width and ends follow what this connector is in a run until you change one here: after that it keeps your look.'
      : 'Dashes, width and ends follow what these connectors are in a run until you change one here: after that they keep your look.'
  }
  if (count === 1) return 'This connector keeps the look you gave it.'
  if (kept === count) return 'These connectors keep the look you gave them.'
  return kept === 1
    ? `1 of these ${count} connectors keeps the look you gave it.`
    : `${kept} of these ${count} connectors keep the look you gave them.`
}

/** What the button that gives the role's look back is called, for that many connectors. */
export function roleLookButton(count: number): string {
  return count === 1 ? 'Look of its role' : 'Look of their roles'
}

/**
 * Gives each connector that keeps a look of its own the look of its role again, in one undo step: after it the
 * connector follows its role. Connectors that follow already are left alone, so nothing is filed for them.
 */
export function takeLookOfRole(ids: readonly ID[]): void {
  const { doc } = useDoc.getState()
  const looks = roleLookOf(doc, ids).kept.map((id) => ({ id, look: lookOfRole(doc, doc.edges[id]) }))
  if (looks.length === 0) return
  useDoc.getState().apply((draft) => {
    for (const { id, look } of looks) {
      const edge = draft.edges[id]
      if (!edge) continue
      edge.style = look.style
      // The heads are the role's again: none of them counts as said any more.
      delete edge.headsSaid
      if (look.flow !== undefined) edge.flow = look.flow
    }
  })
}
