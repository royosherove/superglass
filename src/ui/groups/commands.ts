import { toast } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import { group, matesOf, ungroup, whyNoGroup } from '../../model/group'
import { newId } from '../../model/ids'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { groupedSays, GROUP_HINT, GROUP_TITLE, NO_GROUP_SELECTED, UNGROUP_HINT, UNGROUP_TITLE, ungroupedSays, whyNoGroupSays } from './words'

/*
 * Group and Ungroup: the selected shapes of one layer become a group, and a group becomes separate shapes
 * again. What a group is, and every reading and writing of it, is the model's (model/group.ts): this file asks
 * it about the selected shapes of the open diagram and writes each run as one step of the store.
 */

export const GROUP = 'arrange.group'
export const UNGROUP = 'arrange.ungroup'

/** The selected shapes; selected connectors do not count. */
const selectedShapes = (): ID[] => useUI.getState().selection.nodeIds
const openDiagram = (): ArchDocument => useDoc.getState().doc

/** Why "Group" rests, in its sentence; undefined while it can run. */
function whyGroupRests(): string | undefined {
  const content = openDiagram()
  const ids = selectedShapes()
  const why = whyNoGroup(content, ids)
  if (why === null) return undefined
  return whyNoGroupSays(why, new Set(ids.map((id) => content.nodes[id]?.layerId)).size)
}

function inAGroup(): boolean {
  const content = openDiagram()
  return selectedShapes().some((id) => matesOf(content, id).length > 0)
}

/** One step of the store that `change` writes; the selection stays as it is. Returns what `change` hands back. */
function inOneStep(change: (content: ArchDocument, ids: readonly ID[]) => ID[]): ID[] {
  const ids = selectedShapes()
  let changed: ID[] = []
  useDoc.getState().apply((draft) => {
    changed = change(draft, ids)
  })
  return changed
}

export function groupCommands(): CommandDef[] {
  return [
    {
      id: GROUP,
      title: GROUP_TITLE,
      group: 'Arrange',
      keys: ['Mod+G'],
      keywords: 'combine join',
      run: () => toast(groupedSays(inOneStep((content, ids) => group(content, ids, newId('u'))).length)),
      enabled: () => whyGroupRests() === undefined,
      meta: { hint: GROUP_HINT, unavailable: whyGroupRests },
    },
    {
      id: UNGROUP,
      title: UNGROUP_TITLE,
      group: 'Arrange',
      keys: ['Shift+Mod+G'],
      keywords: 'apart',
      run: () => toast(ungroupedSays(inOneStep(ungroup).length)),
      enabled: inAGroup,
      meta: { hint: UNGROUP_HINT, unavailable: NO_GROUP_SELECTED },
    },
  ]
}
