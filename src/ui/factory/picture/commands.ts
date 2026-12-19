import { FACTORY_ONLY, inFactory } from '../../../commands/interface'
import type { CommandDef } from '../../../commands/meta'
import { notMeantToRun } from '../../../model/notMeantToRun'
import { useDoc } from '../../../store/docStore'
import { setRunsAsFactory } from './actions'
import { SWITCH, SWITCH_OFF, SWITCH_ON } from './words'

/** The command of the mark "not meant to run as a factory", in the list of commands. */
export const RUNS_AS_FACTORY = 'factory.runsAsFactory'

const rests = (): boolean => notMeantToRun(useDoc.getState().doc)

/**
 * One command, ticked while the drawing runs as a factory: a press turns the mark (one Undo
 * step, said in a toast). Found under the words of what it does: "not meant to run", "findings rest".
 */
export function pictureCommands(): CommandDef[] {
  return [
    {
      id: RUNS_AS_FACTORY,
      title: SWITCH,
      group: 'Factory',
      keywords: 'not meant to run rest findings mark drawing stop running load',
      run: () => setRunsAsFactory(rests()),
      checked: () => !rests(),
      enabled: inFactory,
      meta: { hint: () => (rests() ? SWITCH_OFF : SWITCH_ON), unavailable: FACTORY_ONLY },
    },
  ]
}
