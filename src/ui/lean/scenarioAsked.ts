import { create } from 'zustand'
import { onCommandRan } from '../../commands/registry'
import { WINDOW_BACK } from '../../commands/windowBack'
import { leanInUse } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { placeNow, placeOf } from '../chrome/leanPlace'
import { useShell } from '../factory/shell'

/*
 * THE SCENARIO's PICKER, ASKED FOR IN BUILD. In the simple UI (UI-v2) Build's place line draws no picker: the
 * scenario is the first of Build's own rows of "More" (./moreRows.ts). Once a person asks for it there, by that
 * row, by the command that chooses a scenario or by its key, the picker stands in the line of tools
 * (./ToolLine.tsx) until Build is left, or the window is put back as it opens. A rename asks for it too: the
 * name is typed in the picker's place. This file keeps that one fact, and whether the picker that comes owes
 * its list. It hears from the moment it loads, with the folder, to the page's end.
 */

/** The command that opens the picker's list (src/commands/defs/factory.ts). */
const CHOOSE = 'scenario.pick'

/** True from the moment the picker was asked for in the simple UI's Build until Build is left. */
export const useScenarioAsked = create<{ asked: boolean }>()(() => ({ asked: false }))

/**
 * The command that chooses a scenario asked for the picker and found none in the page, so its list did not
 * open: the list is owed, once, to the picker that comes.
 */
let listOwed = false

function note(asked: boolean): void {
  if (!asked) listOwed = false
  if (useScenarioAsked.getState().asked !== asked) useScenarioAsked.setState({ asked })
}

/** Whether the picker that comes owes its list. Asked once: from then on the answer is no, so a line that is drawn again opens nothing. */
export function takeListOwed(): boolean {
  const owed = listOwed
  listOwed = false
  return owed
}

/** The simple UI is in use and the open place is Build: where the picker stands only once it was asked for. */
const inSimpleBuild = (): boolean => leanInUse() && placeNow() === 'build'

onCommandRan((id) => {
  if (id === WINDOW_BACK) note(false)
  else if (id === CHOOSE && inSimpleBuild()) {
    listOwed = !useScenarioAsked.getState().asked
    note(true)
  }
})
useShell.subscribe((shell) => {
  if (shell.renamingScenario !== null && inSimpleBuild()) note(true)
})
useUI.subscribe((ui) => {
  if (placeOf(ui) !== 'build') note(false)
})
