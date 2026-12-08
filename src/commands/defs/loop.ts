import { isLoop, LOOP_LOGIC_KINDS, LOOP_LOGICS, LOOP_WORD, NOTHING_SAID } from '../../model/loopLogic'
import type { LoopLogic } from '../../model/loopLogic'
import type { EdgeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { sayLoop } from '../../ui/factory/build/loopRuns'
import type { CommandDef } from '../meta'

/**
 * "Loop: while … is true", "Loop: calls itself" and "Loop: nothing said": what a selected loop says of itself
 * (src/model/loopLogic.ts), from the list of commands. A loop is a connector from a shape back to itself; the
 * kind it says is drawn as an icon on its line, and what is true is typed as the loop's text. The three have no
 * key of their own. Each lays on every selected loop in one undo step, and the one in force is ticked. In the AI
 * factory "While … is true" also makes the loop go round in a run: what the choice lays is said in one place,
 * src/ui/factory/build/loopRuns.ts.
 *
 * The same choice is the button "Loop" on the bar of a selected loop.
 *
 * With a loop selected the list leads "loop" with "While … is true", the kind that a run goes round, and "Calls
 * itself" stands right under it: their pair of ../palette/stepsAside.ts.
 */

/** Why the three rest, said on their greyed rows. */
export const SELECT_A_LOOP = 'Select a loop first: a connector from a shape back to itself'

/**
 * What the row of each kind says under its title: what the choice does. The list finds a command by these words
 * too, so they keep to the words the rows had: a new everyday word here can put a row into the list of a typing
 * that is about something else.
 */
const HINTS: Record<LoopLogic, string> = {
  while: 'Its icon stands on the loop. In AI factory a run can go round the loop',
  recursive: 'Its icon stands on the loop. A run does not go round the loop for it',
}

/** The selected connectors that are loops. */
function selectedLoops(): EdgeItem[] {
  const { edges } = useDoc.getState().doc
  return useUI
    .getState()
    .selection.edgeIds.map((id) => edges[id])
    .filter((edge) => edge !== undefined && isLoop(edge))
}

/** One of the three: `logic` is the kind it lays, or nothing for the one that takes a loop's logic off. */
function loopCommand(id: string, words: string, hint: string, logic: LoopLogic | undefined): CommandDef {
  return {
    id,
    title: `${LOOP_WORD}: ${words[0].toLowerCase()}${words.slice(1)}`,
    group: 'Style',
    keywords: 'self connector logic kind icon sign ring repeat again condition recursive recursion call until',
    run: () => sayLoop(selectedLoops().map((loop) => loop.id), logic),
    enabled: () => selectedLoops().length > 0,
    checked: () => selectedLoops().length > 0 && selectedLoops().every((loop) => loop.logic === logic),
    meta: { hint, unavailable: SELECT_A_LOOP },
  }
}

export function loopCommands(): CommandDef[] {
  return [
    ...LOOP_LOGIC_KINDS.map((kind) => loopCommand(`loop.${kind}`, LOOP_LOGICS[kind].words, HINTS[kind], kind)),
    loopCommand('loop.none', NOTHING_SAID, 'The loop wears no icon. In AI factory While no longer goes round', undefined),
  ]
}
