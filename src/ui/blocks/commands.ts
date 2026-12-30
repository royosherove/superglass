import { currentDoc, goToLayer, keepShown, revealNodes, toast } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import { shortcutLabel } from '../../commands/registry'
import { isRefusal, planInsert } from '../../model/block'
import type { Block, InsertAt, InsertHints } from '../../model/block'
import type { ArchDocument, ID, Selection } from '../../model/types'
import { historyStep, useDoc } from '../../store/docStore'
import { placeInFile } from '../../store/partOfPage'
import { useUI } from '../../store/uiStore'
import { insertHints, namedAsDrawn, pointedAt, toFix } from './hints'
import { placeAsked } from './offered'
import { didSay, INSERT_A_BLOCK } from './words'

/**
 * "Insert a block…": the command, what an insert leaves of the editor afterwards, and the selection and the
 * layer in hand that come back with Undo. The document's part is the store's `insertBlock` (model/block.ts).
 */

/** Where the selection asks for a block, with the place in free room for a block that is wired to nothing; or the sentence that says what to select. */
export function placeInHand(): InsertAt | string {
  const place = placeAsked(currentDoc(), useUI.getState().selection)
  if (typeof place === 'string' || place.on !== undefined || place.after !== undefined) return place
  const { layer, at } = placeInFile(pointedAt(useUI.getState().activeLayerId))
  return { around: at, layer }
}

/** Opens the dialog, or says in a toast what to select first. */
function askBlock(): void {
  const place = placeInHand()
  if (typeof place === 'string') toast(place)
  else useUI.getState().openDialog('block')
}

/** The last insert of this session: what it landed, and what was selected and which layer was in hand before it. */
let last: { landed: ID[]; selection: Selection; layer: ID } | null = null
let following: (() => void) | null = null

/** After the Undo that takes the last insert out, what was selected before it is selected again and the layer that was in hand is in hand: the next thing put down goes where it would have gone. Subscribed once. */
function followUndo(): void {
  if (following) return
  following = useDoc.subscribe((state, before) => {
    if (!last || historyStep() !== 'undo' || !last.landed.some((id) => before.doc.nodes[id]) || last.landed.some((id) => state.doc.nodes[id])) return
    const { nodes, edges } = state.doc
    useUI.getState().select({ nodeIds: last.selection.nodeIds.filter((id) => !!nodes[id]), edgeIds: last.selection.edgeIds.filter((id) => !!edges[id]) })
    useUI.getState().setActiveLayer(last.layer)
  })
}

/** That refusal said of the diagram handed, which has the shapes under other names: the same plan is asked of it, and refused for the same reason. */
export function refusalNamed(refusal: string, named: ArchDocument, block: Block, at: InsertAt, hints: InsertHints): string {
  const again = planInsert(named, named, block, at, hints)
  return isRefusal(again) ? again : refusal
}

/**
 * Inserts the block where asked, in one undo step. What landed is the selection and its layer the active one;
 * the view moves only as far as brings it onto the stage. Says in a toast what was done; where the block cannot
 * land as asked, says why, and nothing changes. The ids of the shapes that landed, or null.
 */
export function insertBlock(block: Block, at: InsertAt): ID[] | null {
  const before = currentDoc()
  const hints = insertHints(before)
  // Planned here for what the toast says; the store plans the same insert and carries it out.
  const plan = planInsert(before, before, block, at, hints)
  const named = namedAsDrawn(before)
  if (isRefusal(plan)) {
    toast(named === before ? plan : refusalNamed(plan, named, block, at, hints))
    return null
  }
  const { selection, activeLayerId: layer } = useUI.getState()
  const basic = useUI.getState().appMode === 'basic'
  const fixBefore = basic ? [] : toFix(before)
  const landed = useDoc.getState().insertBlock(block, at, hints)
  if (!landed) return null
  const after = currentDoc()
  followUndo()
  last = { landed, selection, layer }
  goToLayer(after.nodes[landed[0]].layerId, 'add')
  keepShown(landed)
  useUI.getState().select({ nodeIds: landed, edgeIds: [] })
  revealNodes(landed)
  const newToFix = basic ? [] : toFix(after).filter((line) => !fixBefore.includes(line))
  toast(didSay(plan, named, newToFix, shortcutLabel('edit.undo')), 'success')
  return landed
}

export function blockCommands(): CommandDef[] {
  return [
    {
      id: 'insert.block',
      title: INSERT_A_BLOCK,
      group: 'Insert',
      keywords: 'part piece review gate release approval deploy checks',
      run: askBlock,
      meta: { hint: 'A part of a factory lands at the selection, wired, with its steps in the story' },
    },
  ]
}
