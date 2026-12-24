import { onlyIn } from '../../commands/interface'
import { splitDefs } from '../../commands/meta'
import type { CommandDef } from '../../commands/meta'
import { chordFromEvent, getCommand, registerCommands } from '../../commands/registry'
import type { FactoryView } from '../../store/uiStore'
import { isBuiltInView, useUI } from '../../store/uiStore'
import { goToTutorial } from '../../tutorials/address'
import { doors, lengthOf, listedDoors, whyNotListed } from '../../tutorials/doors'
import type { Door } from '../../tutorials/doors'
import { readProgress } from '../../tutorials/progress'
import { onRunningChanged, opening, running, starting, toCard, told } from '../../tutorials/running'
import { askAboutTutorial } from '../agent/asking'
import { onFactoryViewsChanged } from '../factory/slots'

/**
 * The doors to the tutorials that are commands: "Tutorials" opens the list, "Learn this view" starts the first
 * tutorial about the open view that is not finished, "Ask the agent about this tutorial" does what the card's
 * button does, and each tutorial has a row of its own in the palette. All are in the Help group; the list, the
 * card and the lessons load at the first press.
 */

/** The row the list is asked to open at, once: a tutorial, or the rows about a view. */
let listAt: { id?: string; view?: FactoryView } | null = null

/**
 * What the list was asked to open at; null with nothing asked. Asking forgets nothing: the list reads it as it
 * is drawn, and a list may be drawn more than once as it opens (React draws twice in development).
 */
export function listAskedAt(): { id?: string; view?: FactoryView } | null {
  return listAt
}

/** What the list was asked to open at, taken: it is forgotten (the list does so as it closes). */
export function takeListAt(): { id?: string; view?: FactoryView } | null {
  const at = listAt
  listAt = null
  return at
}

function openList(at: { id?: string; view?: FactoryView } | null = null): void {
  listAt = at
  useUI.getState().openDialog('tutorials')
}

/** The keys of "Tutorials": the chord a Mac reaches without fn (with Cmd: it types nothing in a field), then the function key. */
/**
 * Opens the list for a program that asks for the window, at the row of one tutorial where `id` names it. It
 * never closes the list and starts no tutorial. False while a tutorial is being started: the list does not
 * open for the person then either.
 */
export function openListFor(id?: string): boolean {
  if (starting() || (running() && opening())) return false
  openList(id === undefined ? null : { id })
  return true
}

const TUTORIALS_KEYS = ['Alt+Mod+/', 'F1']

/**
 * Whether the command is being run by its own key, pressed now. A button, a menu's row and the palette's row
 * run it too, and each hands the keyboard back to the stage once the command has run: the keyboard moved into
 * the card by them would be gone again before anything showed.
 */
function byItsKey(): boolean {
  if (typeof window === 'undefined') return false
  const press = window.event as KeyboardEvent | undefined
  try {
    return press?.type === 'keydown' && TUTORIALS_KEYS.includes(chordFromEvent(press))
  } catch {
    return false
  }
}

/**
 * Opens the list, or closes it when it is the one that is open; nothing while another dialog is in the way. While
 * a task of a tutorial is in hand, and at the card of one that has ended (it names the key), the KEY moves the
 * keyboard into the card, and back; by every other door (the top bar's button, Help's row, the palette's row),
 * and once the tutorial was left, the list opens. So it does by the key where the keyboard cannot come to the
 * card: the list of commands is open and holds it (`toCard` answers so), and the list of tutorials takes its place.
 *
 * While the practice drawing is being put back the list stays shut, by the key as by every other door: putting
 * the drawing back sets the stage as a page starts it, with no dialog, and never under a dialog a person opened
 * meanwhile (`handsFree` of src/tutorials/waiting.ts): the tutorial that is opening would wait behind its own
 * list. So it is from the moment a page begins to start the tutorial its address asks for, before the engine has
 * loaded. The KEY still moves the keyboard into the card and back all the while:
 * "Leave" waits for nothing, and a tutorial is never a trap.
 */
function tutorials(): void {
  const ui = useUI.getState()
  if (ui.dialog === 'tutorials') {
    ui.openDialog(null)
    return
  }
  if (ui.dialog !== null && ui.dialog !== 'palette') return
  if (starting() || (running() && opening())) {
    if (byItsKey() && running()) toCard()
    return
  }
  if (byItsKey() && running() && toCard()) return
  openList()
}

/** The first tutorial about the open view that is not finished; with all of them finished, or none, the list at that view's rows. */
function learnView(): void {
  const view = useUI.getState().factoryView
  const { done } = readProgress()
  const next = listedDoors().find((door) => door.view === view && !done.includes(door.id))
  // Where no tab can be opened (nobody pressed anything: a script ran the command) the list opens at that row.
  if (next && goToTutorial(next.id) !== null) return
  // A view that was added is no tutorial's view: the list opens as it is.
  openList(next ? { id: next.id } : isBuiltInView(view) ? { view } : null)
}

/**
 * Starts one tutorial from its own row of the palette: here in a practice session, in this tab where it holds
 * nothing of a person's, else in a tab beside (the press that chose the row opens it). Where no tab can be
 * opened (nobody pressed anything: a script ran the command) the list opens at that tutorial's row instead.
 */
function startTutorial(id: string): void {
  if (typeof window !== 'undefined' && goToTutorial(id) !== null) return
  openList({ id })
}

/** Whether each tutorial was offered when its command was last made: a view that comes onto the strip brings its tutorials. */
const wasOffered = new Map<string, boolean>()

/**
 * The palette's row for one tutorial: no key, found by its title and by the row's own search words. A tutorial
 * that nothing offers (its view is not on the strip, or its file is not in this build) has its command in the
 * registry all the same, hidden, and it cannot run: as the command that opens such a view.
 */
function doorCommand(door: Door): CommandDef {
  const offered = whyNotListed(door) === null
  wasOffered.set(door.id, offered)
  return {
    id: `help.tutorial.${door.id}`,
    title: `Tutorial “${door.title}”`,
    group: 'Help',
    keywords: door.words,
    run: () => startTutorial(door.id),
    ...(offered ? {} : { enabled: () => false, hidden: true }),
    meta: { hint: lengthOf(door) },
  }
}

/*
 * A tutorial about a view is offered from the moment that view is on the strip, and no longer once it is taken
 * back: its command is made again. Registering a command again keeps its place in the registry.
 */
onFactoryViewsChanged(() => {
  // Before the app's own commands are registered there is nothing to make again: `tutorialCommands` reads the strip then.
  if (!getCommand('help.tutorials')) return
  const changed = doors().filter((door) => wasOffered.has(door.id) && wasOffered.get(door.id) !== (whyNotListed(door) === null))
  if (changed.length > 0) registerCommands(splitDefs(changed.map(doorCommand)))
})

const ASK = 'help.askAboutTutorial'
/** Whether a tutorial was in hand when the command that asks about it was last made: it is listed only then. */
let askListed = false

/**
 * The card's button "Ask the agent", for the keyboard: the list of commands finds it by what a person types. It
 * is listed while a tutorial is in hand, and greyed with its sentence while no task of it is, as the engine says
 * it (the tutorial was left, has ended, its drawing is being put back, or the card is carrying the task's keys
 * out: the card's button waits then too). On a drawing of the person's own it is not listed: a row that can
 * never run there would stand before "Chat with an agent" for whoever types "ask agent".
 */
function askCommand(): CommandDef {
  askListed = running()
  return {
    id: ASK,
    title: 'Ask the agent about this tutorial',
    group: 'Help',
    keywords: 'question stuck what do i do now walk me through chat copy',
    run: () => void askAboutTutorial(),
    enabled: () => told()?.task != null,
    ...(askListed ? {} : { hidden: true }),
    meta: {
      hint: 'Puts “What do I do now?” in the chat, or copies it',
      unavailable: 'Start a tutorial first',
    },
  }
}

// A tutorial comes into hand, or goes: the command is made again. Registering it again keeps its place.
onRunningChanged(() => {
  if (getCommand(ASK) && askListed !== running()) registerCommands(splitDefs([askCommand()]))
})

export function tutorialCommands(): CommandDef[] {
  return [
    {
      id: 'help.tutorials',
      title: 'Tutorials',
      group: 'Help',
      keys: TUTORIALS_KEYS,
      keywords: 'onboarding introduction lesson practice walkthrough how to',
      // Allowed in dialogs so the same key closes the list again; and while typing in a field, where a function
      // key and a chord with Cmd type nothing: the key people press for help never falls through to the browser's own help.
      allowInDialogs: true,
      allowInInputs: true,
      run: tutorials,
      meta: {
        hint: 'Learn the app by doing, on a practice drawing',
        names: ['tutorial', 'tutorials', 'learn', 'guide', 'getting started'],
      },
    },
    ...onlyIn('factory', [
      {
        id: 'help.learnView',
        title: 'Learn this view',
        group: 'Help',
        keys: ['Alt+Shift+Mod+/', 'Shift+F1'],
        keywords: 'tutorial lesson practice how to',
        run: learnView,
        meta: { hint: 'The tutorial about the view that is open' },
      },
    ]),
    askCommand(),
    // One a tutorial, in the list's order, in both interfaces.
    ...doors().map(doorCommand),
  ]
}
