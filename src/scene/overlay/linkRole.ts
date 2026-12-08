import { roleChanges, ROLE_ORDER } from '../../factory/build/connect'
import { roleWords } from '../../factory/build/words'
import { resolveEdgeFactory } from '../../model/factory'
import type { DiagramContent, ID, LinkRole } from '../../model/types'
import { useDoc } from '../../store/docStore'

/**
 * What a connector is in a run, for the stage's context menu in the AI factory interface: the four things it
 * can be, in the order "This is" lists them; which of them is in force; and the write that makes connectors
 * what was chosen, for the views in which the Build view's own command cannot run (Story, Simulate, Observe).
 *
 * Nothing here decides what choosing a role changes. One function in the product says that, `roleChanges` in
 * src/factory/build/connect.ts (pure; docs/design/ai-factory-spec.md, 8.10): the patch of each connector, and
 * the look of the others that read otherwise for it. They are the patches the Build
 * view's commands write too: a choice made from the menu in any view leaves the drawing exactly as
 * `build.role.*` leaves it. The words are the Design tab's own (`roleWords`), so the menu and "This is" in
 * the panel cannot differ.
 */

/** The four things a connector can be, as "This is" words them (8.4), in the order Build has them. */
export const LINK_ROLES: ReadonlyArray<{ role: LinkRole; label: string }> = ROLE_ORDER.map((role) => ({ role, label: roleWords(role) }))

/** The connectors among `ids` that are in the diagram on the stage. */
export function connectorsOf(content: DiagramContent, ids: readonly ID[]): ID[] {
  return ids.filter((id) => Object.hasOwn(content.edges, id))
}

/**
 * What the connectors are in a run: what was chosen for them, else what the drawing says. Null when they are
 * not all the same thing, and when there are none.
 */
export function roleInForce(content: DiagramContent, edgeIds: readonly ID[]): LinkRole | null {
  let role: LinkRole | null = null
  for (const id of connectorsOf(content, edgeIds)) {
    const own = resolveEdgeFactory(content, content.edges[id]).role
    if (role !== null && own !== role) return null
    role = own
  }
  return role
}

/**
 * Says what connectors are, straight in the document: the patches `roleChanges` gives, each through
 * `updateEdge`, all in one undo step. Each connector is read as it was before any of them changed; a connector
 * that reads otherwise once they are laid, and still looks as it was made, gets the look of what it is now, as
 * in Build. A connector that has that role stored already is left alone, as the Build view's command leaves
 * it: choosing the role it has again is no undo step. One that only reads as that role from the drawing has it
 * stored.
 */
export function writeRole(edgeIds: readonly ID[], role: LinkRole): void {
  const { doc } = useDoc.getState()
  const ids = connectorsOf(doc, edgeIds).filter((id) => doc.edges[id].factory?.role !== role)
  if (ids.length === 0) return
  const store = useDoc.getState()
  const alone = !store.inGesture()
  if (alone) store.begin()
  try {
    for (const [id, patch] of Object.entries(roleChanges(doc, ids, role))) useDoc.getState().updateEdge(id, patch)
  } finally {
    if (alone) useDoc.getState().commit()
  }
}
