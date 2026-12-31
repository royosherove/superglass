import { toast, untoast } from '../../../commands/context'
import { onceStepUndone } from '../../../store/stepUndone'
import type { Toast } from '../../../store/uiStore'

/** One sentence of a step: its words, how it is said, and the command that it offers. An empty one is not said. */
type Sentence = readonly [message: string, tone?: Toast['tone'], action?: string]

/**
 * Says what the step that was just made did, and what is so since. Both are true for as long as the step stands:
 * when Undo takes it back every sentence of it goes, and no other message does. Call it once the step is made.
 */
export function sayOfStep(...sentences: readonly Sentence[]): void {
  const said = sentences.filter(([message]) => message !== '')
  for (const sentence of said) toast(...sentence)
  onceStepUndone(() => {
    for (const [message] of said) untoast(message)
  })
}
