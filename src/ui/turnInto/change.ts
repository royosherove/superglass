import { currentDoc, editableSelection, toast } from '../../commands/context'
import { runCommand, shortcutLabel } from '../../commands/registry'
import { useDoc } from '../../store/docStore'
import type { LibraryEntry } from '../rail/library'
import { choiceOf, chosenName } from '../wrap/chooser'
import { shapeName } from '../wrap/words'
import { isAlready } from './own'
import { changedToast } from './words'

/**
 * What choosing a row of "Change shape…" does, to the selected shapes that may be changed and are not that
 * already. To a ready-made shape: the rule every door has (the store's `becomeConcept` over model/become.ts). To
 * a basic outline: the window's own command "Change shape to …", run as it is. One undo step either way; the
 * selection and the view stay as they are. Where nothing changed, nothing is said.
 */
export function changeShapeTo(to: LibraryEntry): void {
  const choice = choiceOf(to)
  const nodes = editableSelection().filter((node) => !isAlready(node, choice))
  if (nodes.length === 0) return
  if ('concept' in choice) {
    useDoc.getState().becomeConcept(
      nodes.map((node) => node.id),
      choice.concept,
    )
  } else void runCommand(`style.shape.${choice.kind}`)
  // By their names as they were: a name that was the old sort's own has become the new sort's.
  const after = currentDoc().nodes
  const changed = nodes.filter((node) => after[node.id] !== node)
  if (changed.length > 0) toast(changedToast(changed.map(shapeName), chosenName(to), shortcutLabel('edit.undo')), 'success')
}
