import { toast } from '../../commands/context'
import { showEverything } from '../../commands/defs/view'
import type { StateRow } from '../../cornerMark/key'
import { shownCount } from '../../scene/overlay/showOnly'
import { useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { shapesOfRow } from './rows'
import { showingOnlySaid } from './words'

/**
 * A press on a row of the card "States": only the shapes of that state stay in sight, by the step of the
 * store that "Show only the selection" and an agent's `showOnly` take, so the bar "Show only", Escape and
 * "Show everything" end it as they end those. A press on the row that is on is "Show everything", in that
 * command's words. The shapes of a state are those that wear it on the stage now, as the card counts them.
 * Nothing of the drawing changes.
 */
export function pressRow(row: StateRow, on: boolean): void {
  if (on) {
    showEverything()
    return
  }
  const ui = useUI.getState()
  const doc = withShapesOnStage(useDoc.getState().doc)
  const there = ui.phaseHolds?.shapes ?? null
  ui.showOnly(shapesOfRow(doc, row, there))
  const count = shownCount(doc.nodes, useUI.getState().shownNodeIds, there)
  if (count) toast(showingOnlySaid(row.word, count))
}
