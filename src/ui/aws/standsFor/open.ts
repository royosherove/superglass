import type { ID } from '../../../model/types'
import { leanInUse } from '../../../store/shellChoice'
import { useUI } from '../../../store/uiStore'
import { unfold } from '../../factory/build/panel/fieldParts'
import { askForRow } from './ask'

/** The part of the Design tab the row stands in: `AboutSection` names its fold by this. */
export const ABOUT_FOLD = 'shape-about'

/**
 * Goes to the row "Stands for" of a shape: the shape is selected, and in AI factory the Design tab comes forward
 * with "About it" unfolded and the keyboard in the row. Basic's inspector has no row: there the shape is selected.
 */
export function openStandsFor(shape: ID): void {
  const ui = useUI.getState()
  ui.select({ nodeIds: [shape], edgeIds: [] })
  if (ui.appMode !== 'factory') return
  ui.setSidePanel('design')
  // In the simple UI the properties are closed until asked for, and the row stands in them.
  if (leanInUse() && !ui.panels.inspector) ui.togglePanel('inspector')
  unfold(ABOUT_FOLD)
  askForRow(shape)
}
