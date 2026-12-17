import type { ArchDocument, ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { followingOf, lookOfRole } from './follows'
import type { Following } from './follows'

/**
 * What the toolbar and the panel say, in AI factory, about a look that follows a role, and the way back to it.
 * One sentence for each case, so that the bar's two popovers and the panel's "Look" section say the same.
 */

/**
 * The selected connectors: how much of the look of each follows its role, and those of them that "Look of its
 * role" takes (every one of which some part does not follow). Ids that are gone are left out.
 */
export function roleLookOf(doc: ArchDocument, ids: readonly ID[]): { following: Following[]; own: ID[] } {
  const here = ids.filter((id) => Object.hasOwn(doc.edges, id))
  const following = here.map((id) => followingOf(doc, doc.edges[id]))
  return { following, own: here.filter((_id, at) => following[at] !== 'all') }
}

const plural = (count: number, one: string, several: string): string => (count === 1 ? one : several)

/**
 * The sentence for connectors of which each follows its role that much. It says what happens when a later
 * connector changes what one is in a run: what is laid anew and what stays.
 */
export function roleLookSentence(following: readonly Following[]): string {
  const count = following.length
  const kept = following.filter((one) => one === 'none').length
  const ends = following.filter((one) => one === 'butEnd' || one === 'butEnds').length
  const are = plural(count, 'this connector is', 'these connectors are')
  if (kept === 0 && ends === 0) return `Dashes, width and ends follow what ${are} in a run until you change one here.`
  if (ends === count) {
    const back = `${roleLookButton(count)} makes ${following[0] === 'butEnd' && count === 1 ? 'that end' : 'the ends'} follow again.`
    if (count > 1) return `The ends you chose stay. The rest of the look follows what ${are} in a run. ${back}`
    return following[0] === 'butEnd'
      ? `The end you chose stays. Dashes, width and the other end follow what ${are} in a run. ${back}`
      : `The ends you chose stay. Dashes and width follow what ${are} in a run. ${back}`
  }
  if (count === 1) return 'This connector keeps the look you gave it.'
  if (kept === count) return 'These connectors keep the look you gave them.'
  const keepEnd = plural(ends, 'keeps an end you chose.', 'keep an end you chose.')
  if (kept === 0) return `${ends} of these ${count} connectors ${keepEnd}`
  const keepLook = `${kept} of these ${count} connectors ${plural(kept, 'keeps the look you gave it.', 'keep the look you gave them.')}`
  return ends === 0 ? keepLook : `${keepLook} ${ends} ${keepEnd}`
}

/** What the button that gives the role's look back is called, for that many connectors. */
export function roleLookButton(count: number): string {
  return count === 1 ? 'Look of its role' : 'Look of their roles'
}

/**
 * Gives each connector that keeps a look of its own, or an end somebody chose, the look of its role again, in one
 * undo step: after it the whole look follows the role. Connectors that follow whole are left alone, so nothing is
 * filed for them.
 */
export function takeLookOfRole(ids: readonly ID[]): void {
  const { doc } = useDoc.getState()
  const looks = roleLookOf(doc, ids).own.map((id) => ({ id, look: lookOfRole(doc, doc.edges[id]) }))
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
