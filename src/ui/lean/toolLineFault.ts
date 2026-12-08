import { toast } from '../../commands/context'
import { PRESSED_WORDS_STOPPED, TOOL_LINE_STOPPED } from '../../factory/words/leanLines'
import { onVoiceChange, pressedWordsHaveFailed, toolLineHasFailed } from '../chrome/leanStands'

/*
 * A TOOL LINE THAT FAILED IS SAID, ONCE. The line is taken out of the window with its boundary (src/App.tsx),
 * so no fallback stands in its place to say what happened. This hearer says it, by the commands' own `toast`,
 * the moment the veto is laid (../chrome/leanStands.ts), and again only for a fault after that veto has ended.
 * The words of what is pressed, which are taken out of the line with a boundary of their own (./ToolLine.tsx),
 * are said the same way, in their own sentence.
 */

/** Each fault that takes something out with no fallback: whether it stands now, its sentence, and whether that was said for the veto that stands. */
const FAULTS = [
  { stands: toolLineHasFailed, says: TOOL_LINE_STOPPED, said: false },
  { stands: pressedWordsHaveFailed, says: PRESSED_WORDS_STOPPED, said: false },
]

function hear(): void {
  for (const fault of FAULTS) {
    const failed = fault.stands()
    if (failed && !fault.said) toast(fault.says, 'error')
    fault.said = failed
  }
}

/** Starts the hearer as the folder loads: it lives to the page's end. */
export function startToolLineFault(): void {
  onVoiceChange(hear)
}
