import { runOr } from '../useShellCommand'
import { addNote, goToStep } from './actions'
import { runBeats } from './store'

/**
 * A tour's next caption, by the button that ends the list of steps and by the storyboard's last cell: after the
 * last step, as every step those two add. The command puts a caption after the step on the stage, so the stage
 * goes to the last step first.
 */
export function addCaptionLast(): void {
  goToStep(runBeats().length - 1)
  runOr('story.note', addNote)
}
