import type { ID } from '../../model/types'
import type { useUI } from '../../store/uiStore'

type Window = ReturnType<typeof useUI.getState>

/**
 * The one shape that offers may stand beside, by what the window is doing; null where none may. Offers stand
 * only in AI factory's Build, beside the one shape selected, while nothing else has the stage: no shape armed,
 * no drag, no dialog and no list of commands, no picture being made, nobody presenting, the interface shown.
 * NO STEP OF ESCAPE AND NO TIMER: they go with the selection.
 */
export function shapeOffersMayStandBy(ui: Window): ID | null {
  const { nodeIds, edgeIds } = ui.selection
  if (ui.appMode !== 'factory' || ui.factoryView !== 'build') return null
  if (nodeIds.length !== 1 || edgeIds.length !== 0) return null
  if (ui.tool !== 'select' || ui.gesture !== null || ui.dialog !== null) return null
  return ui.exporting || ui.presenting || !ui.showUI ? null : nodeIds[0]
}
