import { changeShapes } from '../../commands/changeShape'
import type { LibraryEntry } from '../rail/library'
import { choiceOf, chosenName } from '../wrap/chooser'

/**
 * What choosing a row of "Change shape…" does: the selected shapes that may be changed and are not that already
 * become the row's shape, a ready-made one or a basic outline, by the one place every door of a change of shape
 * has (commands/changeShape.ts). One undo step; the selection and the view stay as they are. Where nothing
 * changed, nothing is said.
 */
export function changeShapeTo(to: LibraryEntry): void {
  changeShapes(choiceOf(to), chosenName(to), 'list')
}
