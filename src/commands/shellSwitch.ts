import {
  IS_CLASSIC,
  IS_SIMPLE,
  NOW_CLASSIC,
  nowSimple,
  NOW_SIMPLE_AGAIN,
  SIMPLE_DID_NOT_LOAD,
  TUTORIAL_IS_CLASSIC,
  USE_CLASSIC,
  USE_CLASSIC_HINT,
  USE_CLASSIC_KEYWORDS,
  USE_CLASSIC_NAMES,
  USE_SIMPLE,
  USE_SIMPLE_HINT,
  USE_SIMPLE_KEYWORDS,
  USE_SIMPLE_NAMES,
} from '../factory/words/shellSwitch'
import { inPractice } from '../persistence/practice'
import { leanCameBySwitch, leanIsLeftBySwitch } from '../store/leanOpensIn'
import { chooseShell, leanInUse, startShell } from '../store/shellChoice'
import type { Shell } from '../store/shellChoice'
import { useUI } from '../store/uiStore'
import { agentIsWorking } from '../ui/agent/actions'
import { leanGivesDocksBack, leanTakesDocks } from '../ui/factory/leanDocks'
import { leanGivesSidePanelBack, leanStartsSidePanel, leanTakesSidePanel } from '../ui/sidePanel/away'
import { toast, untoast } from './context'
import { FIND_A_COMMAND } from './defs/help'
import type { CommandDef } from './meta'
import { shortcutLabel } from './registry'

/**
 * The switch between the window's two interfaces: the classic UI and the simple one, UI-v2 (the choice itself:
 * ../store/shellChoice.ts). It is the same page in another dress: the switch keeps the choice, takes the simple
 * UI's room or gives the classic UI's back, and says where the person is. It writes nothing but the panels (in
 * the simple UI the side panel and every view's panel under the drawing are closed until they are asked for, by
 * their own keepers: ../ui/sidePanel/away.ts, ../ui/factory/leanDocks.ts), so the drawing, its undo steps, the
 * selection, the scenario, a run and its place are what they were, nothing pauses and presenting does not end.
 *
 * The simple UI's two lines come from a folder that is fetched when first wanted (../app/leanFolder.ts). The
 * switch never waits for it: the choice is laid at once, and until the folder has come the classic UI's own
 * parts stand in its cells. Where it does not come, the same road goes back for this page (`leanDidNotCome`).
 */

export const SHELL_LEAN = 'view.shell.lean'
export const SHELL_FULL = 'view.shell.full'

/** Why the command that goes to an interface cannot run while that interface is in use. */
const IN_USE: Record<Shell, string> = { lean: IS_SIMPLE, full: IS_CLASSIC }

const inUse = (): Shell => (leanInUse() ? 'lean' : 'full')

/**
 * The whole of what is said as the simple UI comes into use. Everything of the classic UI is still in the list
 * of commands: its key is named as the registry prints it now.
 */
function nowSimpleWhole(): string {
  return nowSimple(shortcutLabel(FIND_A_COMMAND))
}

/** The sentence the last switch said: taken back by its very words when the interface it was said of is left. */
let said: string | null = null

/** The simple UI takes its room, the side panel and every panel under the drawing closed until they are asked for; the classic UI gets back exactly what it had. */
function takeOrGiveRoom(shell: Shell): void {
  if (shell === 'lean') {
    leanTakesSidePanel(agentIsWorking())
    leanTakesDocks()
  } else {
    leanGivesSidePanelBack()
    leanGivesDocksBack()
  }
}

/** The one road to an interface. `lay` puts it in use: kept in this browser, or for this page alone; `says` is asked for what is said of it once it is in use. */
function goTo(shell: Shell, lay: (shell: Shell) => void, says: () => string): void {
  if (shell === 'full') leanIsLeftBySwitch()
  // The choice first: the keepers take and give back by the rules of the interface that is in use by then.
  lay(shell)
  // The simple UI comes to its own interface of the app first: the room is taken by the place a person is in then.
  if (shell === 'lean') leanCameBySwitch()
  takeOrGiveRoom(shell)
  // What was said of the interface that is left goes with it: the two sentences never stand side by side.
  if (said !== null) untoast(said)
  said = says()
  // Not before a room: the stage is shown alone there, and nothing on it changed.
  if (!useUI.getState().presenting) toast(said)
}

/**
 * What is said as an interface comes into use, for one page: at the page's first switch to the simple UI the
 * whole sentence, at every later one its first and last sentences alone (the whole of it is a help once and a
 * wall of words from the second time). A switch made while someone presents says nothing, and is not the first.
 */
function sayerOfAPage(): (shell: Shell) => string {
  let saidWhole = false
  return (shell) => {
    if (shell === 'full') return NOW_CLASSIC
    if (saidWhole) return NOW_SIMPLE_AGAIN
    saidWhole = !useUI.getState().presenting
    return nowSimpleWhole()
  }
}

/**
 * The simple UI's two lines could not be fetched: the classic UI is put in use for this page, and says so. What
 * this browser keeps stays, so the next load tries again. Nothing where the classic UI is in use already: a
 * second answer "no" to one request, or a page that went back meanwhile.
 */
export function leanDidNotCome(): void {
  if (leanInUse()) goTo('full', startShell, () => SIMPLE_DID_NOT_LOAD)
}

/**
 * A page that starts in the simple UI: its room is laid as it rests, before the first drawing, and nothing is
 * said. Asked once by the page's start, after the choice is read (../app/boot.ts).
 */
export function layLeanRoom(): void {
  if (!leanInUse()) return
  leanStartsSidePanel()
  leanTakesDocks()
}

/** Why the command that goes to an interface cannot run, where it cannot: a tutorial is laid out for the classic UI. */
function whyNot(shell: Shell): string | undefined {
  if (inPractice()) return TUTORIAL_IS_CLASSIC
  return inUse() === shell ? IN_USE[shell] : undefined
}

/** The two commands, in both of the app's interfaces, with no key: the list of commands finds each by the word of where it goes. */
export function shellSwitchCommands(): CommandDef[] {
  // One sayer for the two commands, made as the page's commands are made: a load of the page starts it anew.
  const nowIn = sayerOfAPage()
  const command = (id: string, shell: Shell, title: string, hint: string, names: readonly string[], keywords: string): CommandDef => ({
    id,
    title,
    group: 'View',
    keywords,
    // A person's switch: the choice is kept, and what is said is where they are.
    run: () => goTo(shell, chooseShell, () => nowIn(shell)),
    enabled: () => whyNot(shell) === undefined,
    meta: { hint, names, unavailable: () => whyNot(shell) },
  })
  return [
    command(SHELL_LEAN, 'lean', USE_SIMPLE, USE_SIMPLE_HINT, USE_SIMPLE_NAMES, USE_SIMPLE_KEYWORDS),
    command(SHELL_FULL, 'full', USE_CLASSIC, USE_CLASSIC_HINT, USE_CLASSIC_NAMES, USE_CLASSIC_KEYWORDS),
  ]
}
