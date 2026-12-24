import { quoted } from '../api/labelSaid'
import { DID, OPEN_NAMES_NO_OTHER_DIAGRAM, OPEN_STANDS_ALONE, refusedBecause, SETTINGS_PLACES, WINDOW_WORDS } from '../api/view'
import type { UiSettingsPlace, UiWindow } from '../api/view'
import { commandUnavailable } from '../commands/meta'
import { getCommand, isEnabled, isTextInput, runCommand } from '../commands/registry'
import { phasesOf } from '../model/phases'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { listedDoors } from '../tutorials/doors'
import { MESSAGE_BOX } from '../ui/agent/keyboardStays'
import { useShownLarge } from '../ui/explain/shownLarge'
import { WINDOW_TITLE } from '../ui/openFactory/factoryFolderWords'
import { showRoadmap } from '../ui/roadmap/show'
import { NO_PHASES_SAID, SHEET_TITLE } from '../ui/roadmap/words'
import { openSettingsAt } from '../ui/settings/openAt'
import { SETTINGS } from '../ui/settings/words'
import { openListFor } from '../ui/tutorials/commands'
import type { HandSaid } from '../api/view'
import { handBusySaid } from './hand'

/**
 * A window of the app as a program asks for it (the action `open` of ../api/view.ts): each word of the list
 * opens its window by the door that the command of the person uses, and does nothing else. A command that is a
 * switch closes its window at the second press: its door here opens only. Where the command is greyed the
 * answer is a refusal with the reason that the command gives. Nothing is opened over a window that stands.
 *
 * The ids of the commands and the places of Settings are plain words here, so that this file reads no window:
 * ./windowDoors.test.ts holds each id to the registry and each place to the table of Settings.
 */

/** One window: the command of the person that it belongs to, the title that the person reads on it, and the door. */
interface WindowDoor {
  command: string
  /** The title on the window; left out where the window bears the title of its command. */
  title?: string
  /** Opens the window, at the place asked where it takes one. Why not, where it does not open; false for a place that is none. */
  open: (at: string | undefined) => void | string | false
}

/** The command that opens Settings. */
const OPEN_SETTINGS = 'file.settings'

/** The command that opens the window of the factory folders: it is greyed with no reason of its own. */
const OPEN_FACTORY_FOLDERS = 'file.openFactoryFolder'

/** Where Settings opens for each place that the action names: the tab or the part of the window, and the command of the person that leads there. */
export const SETTINGS_AT: Record<UiSettingsPlace, { place: string; command: string }> = {
  general: { place: 'general', command: OPEN_SETTINGS },
  look: { place: 'look', command: OPEN_SETTINGS },
  agent: { place: 'agent', command: OPEN_SETTINGS },
  packs: { place: 'packs', command: 'settings.iconPacks' },
  zoneWalls: { place: 'zoneWalls', command: 'settings.zoneWalls' },
  cardStay: { place: 'cardStay', command: 'settings.cardStay' },
  connections: { place: 'connections', command: 'settings.connections' },
  textSize: { place: 'textSize', command: 'settings.textSize' },
  hearing: { place: 'appHears', command: 'voice.hearing' },
  voice: { place: 'agentVoice', command: 'voice.choose' },
}

/** What an `open` action is refused with where the command gives no reason of its own. */
export const WINDOW_REFUSED = {
  noServer: 'No server of the app stands behind that page, so it has no factory folders to list.',
  tutorialStarts: 'A tutorial is being started on that page. Send the action again when it runs.',
  noTutorial: (id: string, listed: readonly string[]): string => `The list of that page has no tutorial with the id ${quoted(id)}. Its tutorials: ${listed.join(', ')}.`,
  notNow: 'That window cannot be opened on that page right now.',
} as const

/** Runs the command of a window that only opens it, and looks: a command that left no window standing (a picture that the page does not show large) did not open it. */
const press = (command: string) => (): string | undefined => {
  runCommand(command)
  return windowStands() ? undefined : WINDOW_REFUSED.notNow
}

/** The door of each window of the list. */
export const WINDOW_DOORS: Record<UiWindow, WindowDoor> = {
  shortcuts: { command: 'help.shortcuts', open: () => useUI.getState().openDialog('shortcuts') },
  tutorials: {
    command: 'help.tutorials',
    open: (at) => {
      const listed = listedDoors().map((door) => door.id)
      if (at !== undefined && !listed.includes(at)) return WINDOW_REFUSED.noTutorial(at, listed)
      return openListFor(at) ? undefined : WINDOW_REFUSED.tutorialStarts
    },
  },
  settings: {
    command: OPEN_SETTINGS,
    title: SETTINGS,
    open: (at) => {
      const asked = SETTINGS_PLACES.find((place) => place === at)
      if (at !== undefined && asked === undefined) return false
      if (asked === undefined) return useUI.getState().openDialog('settings')
      return canRun(SETTINGS_AT[asked].command) ? openSettingsAt(SETTINGS_AT[asked].place) : whyNot(SETTINGS_AT[asked].command)
    },
  },
  roadmap: {
    command: 'roadmap.show',
    title: SHEET_TITLE,
    // With no phases the command of the person says this sentence and opens nothing.
    open: () => (phasesOf(useDoc.getState().doc).length === 0 ? NO_PHASES_SAID : showRoadmap()),
  },
  factoryFolders: { command: OPEN_FACTORY_FOLDERS, title: WINDOW_TITLE, open: press(OPEN_FACTORY_FOLDERS) },
  // The picture stands with no title over it: it is named by what it is.
  explanationPicture: { command: 'explain.showPicture', title: 'Picture of the explanation', open: press('explain.showPicture') },
}

/** Whether the command of the person can run now. */
function canRun(command: string): boolean {
  const known = getCommand(command)
  return known !== undefined && isEnabled(known)
}

/** Why a greyed command does not run: the reason that the command gives, else a sentence of this file. */
function whyNot(command: string): string {
  return commandUnavailable(command) ?? (command === OPEN_FACTORY_FOLDERS ? WINDOW_REFUSED.noServer : WINDOW_REFUSED.notNow)
}

/** The title that the person reads on a window: its own, else the title of its command. */
export function windowTitle(what: UiWindow): string {
  const door = WINDOW_DOORS[what]
  return door.title ?? getCommand(door.command)?.title ?? what
}

/** What an `open` action that was done says: the window by its title. */
export const windowOpened = (what: UiWindow): string => `${DID.done}; the window “${windowTitle(what)}” is open on the page of the person.`

/** What an `open` action says where a window stands already: the words of a list that the busy hand of a person dropped (./uiActions.ts). */
export const WINDOW_STANDS_SAID = `${DID.busy}. ${handBusySaid('in a dialog')}`

/** What an `open` action says while the person types: a window would take their keyboard, and the next Enter would be the window's. */
export const WHILE_TYPING_SAID = `${DID.busy}. ${handBusySaid('typing')}`

/** True for a list that holds an `open`: such a list is judged as it arrives at the page, and never applied after a wait (./sync.ts). */
export const asksWindow = (actions: readonly unknown[]): boolean => actions.some((action) => typeof action === 'object' && action !== null && (action as { type?: unknown }).type === 'open')

/** What a list with an `open` says where it arrives while an earlier list is still in work: it begins as the sentence of a busy hand does. */
export const EARLIER_IN_WORK_SAID = `${DID.busy}. An earlier request is still in work on that page, and a window is opened at once or not at all: nothing was changed. Try again.`

/** What each action of a list says where an `open` does not stand alone in it: the sentence of the reader of a list. */
export const NOT_ALONE_SAID = refusedBecause(OPEN_STANDS_ALONE)

/** What each action of a list says where its `open` names another diagram than the stage shows: the sentence of the server. */
export const OTHER_DIAGRAM_SAID = refusedBecause(OPEN_NAMES_NO_OTHER_DIAGRAM)

/** True where the event of a list names a diagram, the main one by null, that the stage does not show. An event that names none is about the diagram of the stage. */
export const namesAnotherDiagram = (diagram: unknown): boolean => (typeof diagram === 'string' || diagram === null) && (useDoc.getState().doc.openDiagramId ?? null) !== diagram

/** True for a list with an `open` that is not taken: another action stands beside the open, its event names another diagram (`elsewhere`), the hand is busy, or an earlier list is still in work. */
export const droppedAsItArrives = (list: readonly unknown[], hand: HandSaid, earlierInWork: boolean, elsewhere: boolean): boolean => asksWindow(list) && (list.length > 1 || elsewhere || hand !== 'free' || earlierInWork)

/** What a list with an `open` says where it is dropped as it arrives: that the open stands alone, else that it names another diagram, else what the hand does, else that an earlier list is in work. */
export const notAtOnceSaid = (list: readonly unknown[], hand: HandSaid, elsewhere: boolean): string =>
  list.length > 1 ? NOT_ALONE_SAID : elsewhere ? OTHER_DIAGRAM_SAID : hand === 'free' ? EARLIER_IN_WORK_SAID : `${DID.busy}. ${handBusySaid(hand)}`

/**
 * True for the box of the chat with no letter in it. The person who asked the agent of the chat wrote there last,
 * and the keyboard rests in it while the agent works: that is not typing. With a letter in it they write their
 * next message.
 */
const restsInChatBox = (at: Element | null): boolean => at instanceof HTMLTextAreaElement && at.matches(MESSAGE_BOX) && at.value === ''

/** True while the person types: the keyboard is in a text field, the box of the chat with a letter in it too, which the hand lets other actions pass. */
const typing = (): boolean => typeof document !== 'undefined' && isTextInput(document.activeElement) && !restsInChatBox(document.activeElement)

/** True while a window stands on the page: a dialog, or a picture of an explanation shown large. */
export const windowStands = (): boolean => useUI.getState().dialog !== null || useShownLarge.getState().shown !== null

/**
 * Opens the window that an `open` action names. A sentence says what became of it: opened, refused with the
 * reason of the greyed command, or left because a window stands already or the person types, in the words of a
 * busy hand. False for a form that is none.
 */
export function applyOpen(a: Record<string, unknown>): string | false {
  const what = WINDOW_WORDS.find((word) => word === a.what)
  if (what === undefined || (a.at !== undefined && typeof a.at !== 'string')) return false
  if (windowStands()) return WINDOW_STANDS_SAID
  if (typing()) return WHILE_TYPING_SAID
  const door = WINDOW_DOORS[what]
  if (!canRun(door.command)) return refusedBecause(whyNot(door.command))
  const why = door.open(a.at)
  if (why === false) return false
  if (typeof why === 'string') return refusedBecause(why)
  keyboardOnWindow()
  return windowOpened(what)
}

/**
 * A window that a program opened takes the keyboard on itself and never on a control of it, so that a key that
 * was on its way does nothing there. From the open until the person presses Tab or the pointer, or the window
 * changes or goes: wherever the keyboard lands inside a dialog (as the window comes up, or later, when a list of
 * it arrives), it is laid on the dialog. The first Tab of the person goes where the window had laid the keyboard
 * (the row that was asked, the place of Settings), else to the first stop. A window that the person opens
 * themselves is not watched.
 */
function keyboardOnWindow(): void {
  if (typeof document === 'undefined' || !windowStands()) return
  let meant: HTMLElement | null = null
  const lay = (event: FocusEvent): void => {
    const landed = event.target
    const surface = landed instanceof HTMLElement ? landed.closest<HTMLElement>('[role="dialog"]') : null
    if (!(landed instanceof HTMLElement) || surface === null || surface === landed) return
    meant = landed
    surface.focus({ preventScroll: true })
  }
  const byPerson = (event: Event): void => {
    if (event instanceof KeyboardEvent && event.key !== 'Tab') return
    end()
    if (!(event instanceof KeyboardEvent) || meant === null || !meant.isConnected) return
    event.preventDefault()
    event.stopPropagation()
    meant.focus()
  }
  const watched = [useUI.subscribe((now, was) => void (now.dialog !== was.dialog && end())), useShownLarge.subscribe(() => end())]
  function end(): void {
    document.removeEventListener('focusin', lay, true)
    window.removeEventListener('keydown', byPerson, true)
    window.removeEventListener('pointerdown', byPerson, true)
    watched.forEach((stop) => stop())
  }
  document.addEventListener('focusin', lay, true)
  window.addEventListener('keydown', byPerson, true)
  window.addEventListener('pointerdown', byPerson, true)
}
