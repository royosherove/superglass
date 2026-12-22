import { phaseForNew } from '../../commands/context'
import { landedOn } from '../../commands/layerSend'
import { groupsOf } from '../../model/group'
import { floorSheets, layerTaking } from '../../model/layerAcross'
import type { FloorSheet } from '../../model/layerAcross'
import type { ArchDocument, ID, Vec2 } from '../../model/types'
import { getDoc, useDoc } from '../../store/docStore'
import { layerInert } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { sheetsFitOwnShapes } from '../stage/sheets/sheetFit'
import { acrossSentence, lockedBeside, sayAcross } from './acrossSays'

/**
 * A thing that a hand moves over the floor of its layer joins the layer beside whose sheet its middle comes onto,
 * while it is held (model/layerAcross.ts says which layer takes it). Whoever moves shapes by hand asks here: the
 * facts as the move begins, one step for every step of the move, and the landing when it is let go.
 *
 * The layer is written by a write of its own inside the step that the move holds open, so it is one step of Undo
 * with the move and goes with it when the move is called off. A layer that the move leaves empty stands until the
 * move is let go: the store removes it then, as after every edit.
 *
 * What the move is doing to the layer is said in the status bar while it is held (./acrossSays.ts): told here
 * after every step, and no more once the move has landed.
 */

/** What a move over a floor knows from its start. */
export interface Across {
  /** The shape in hand: its middle is the place that is asked. */
  lead: ID
  /** The layer that the shape in hand was on as the move began. */
  from: ID
  /** The shapes that go with it as one block: those of the move that were on that layer. */
  block: readonly ID[]
  /** The sheets that count: those of the floor as they lay without the shapes of the move. */
  sheets: readonly FloorSheet[]
  /** The sheets of the layers beside that are locked: they take nothing, and a thing held over one is told so. */
  locked: readonly FloorSheet[]
  /** Where the shape in hand stood as the move began. */
  pressed: Vec2
}

/**
 * The facts of a move of `moving` by the shape `lead`, or null where it never crosses and has nothing to say: in
 * the flat view and with the sheets switched off no sheet is seen to cross onto, and a floor may have no other
 * layer that shows.
 * Nor does a move cross that counts from a later phase in hand on (`fromPhaseOn`, the word of the move): a shape
 * is on one layer in every phase. A layer that does not answer the pointer (out of focus, a ghost of the dive)
 * takes nothing. And a move that holds some shapes of a group and not all of them stays on its layer: a group is
 * of one layer, and it crosses whole or not at all.
 */
export function acrossFrom(doc: ArchDocument, moving: readonly ID[], lead: ID, fromPhaseOn: boolean): Across | null {
  const ui = useUI.getState()
  if (ui.viewMode !== '3d' || !doc.settings.showLayerPlanes || (fromPhaseOn && phaseForNew() !== undefined)) return null
  const from = doc.nodes[lead].layerId
  if (holdsPartOfAGroup(doc, moving, from)) return null
  const sheets = floorSheets(doc, from, new Set(moving), sheetsFitOwnShapes()).filter((sheet) => sheet.id === from || !layerInert(ui, sheet.id))
  const locked = lockedBeside(doc, from, new Set(moving), sheetsFitOwnShapes()).filter((sheet) => !layerInert(ui, sheet.id))
  if (!sheets.some((sheet) => sheet.id !== from) && locked.length === 0) return null
  const { x, z } = doc.nodes[lead].position
  return { lead, from, block: moving.filter((id) => doc.nodes[id].layerId === from), sheets, locked, pressed: { x, z } }
}

/** Whether some group of the layer `from` has shapes in the move and shapes out of it. */
function holdsPartOfAGroup(doc: ArchDocument, moving: readonly ID[], from: ID): boolean {
  const inHand = new Set(moving)
  return groupsOf(doc).some((group) => {
    const held = group.filter((id) => inHand.has(id)).length
    return doc.nodes[group[0]].layerId === from && held > 0 && held < group.length
  })
}

/**
 * One step of the move: the block is put on the layer that takes the shape in hand where it stands now, or with
 * `keep` on the layer it began on, and the status bar is told what the move does now. Answers the layer that the
 * block joined, or null where it stays.
 */
export function stepAcross(across: Across, keep: boolean): ID | null {
  const joined = joinAcross(across, keep)
  sayAcross(acrossSentence(getDoc(), across, keep))
  return joined
}

/** The write of that step: the layer that the block was put on, or null where it stays on the layer it is on. */
function joinAcross({ lead, from, block, sheets }: Across, keep: boolean): ID | null {
  const shape = getDoc().nodes[lead]
  if (!shape) return null
  const to = keep ? from : layerTaking(sheets, shape.layerId, shape.position)
  if (to === shape.layerId) return null
  useDoc.getState().moveNodesToLayer(block, to)
  return to
}

/**
 * The move is let go: the bar says no more of it, and where its block is on another layer than it began on, that
 * layer is the one in hand and the landing is said. `copies` says that the block is copies that the move made:
 * those are not said.
 */
export function landAcross({ lead, from, block }: Across, copies = false): void {
  sayAcross(null)
  const on = getDoc().nodes[lead]?.layerId
  if (on && on !== from) landedOn(on, block.length, copies)
}
