import { chordsFromEvent, commandsForChord, isTextInput } from '../../commands/registry'
import { useUI } from '../../store/uiStore'

/**
 * The stage's menu, asked for by a key. The menu that is on the page says how that is done
 * (StageContextMenu.tsx), and whoever has a key for it asks here: the command "Open the right-click menu" and the
 * browser's own event for its menu key. So there is one opening, whoever asks.
 *
 * The key is first of all the key of whatever has the keyboard. A row of a list, a tool with more behind it and a
 * menu that is open answer the browser's event themselves, and keep it: the stage's menu opens only where
 * nothing else answered. The command's own key goes the same way. What has the keyboard is asked first, in the
 * browser's words (`holderAnswers`), so the two keys are one on every thing, also in a browser that sends no
 * event of its own for Shift+F10.
 */

/** The command "Open the right-click menu" (commands/defs/canvas.ts). */
export const MENU_COMMAND = 'stage.menu'

let opening: (() => void) | null = null

/** The menu on the page hands over how it opens by a key, and takes that back (null) when it leaves the page. */
export function setMenuByKey(open: (() => void) | null): void {
  opening = open
}

/** Opens the stage's menu for what is selected, or for the canvas when nothing is; nothing without a stage on the page. */
export function openMenuByKey(): void {
  opening?.()
}

/**
 * Where the command's key works, with the keyboard on `target`: everywhere but in a field and while a dialog is
 * open, as for every command that asks for neither (the key handler of commands/registry.ts). The browser's own
 * event for its menu key is taken in the same places and in no other, so that the two keys are one way in.
 */
export function menuKeyWorksOn(target: EventTarget | null): boolean {
  return !isTextInput(target) && useUI.getState().dialog === null
}

/** Whether this press is the command's own key, by the registry's reading of keys. */
export function isMenuCommandsKey(e: KeyboardEvent): boolean {
  return chordsFromEvent(e).some((chord) => commandsForChord(chord).some((command) => command.id === MENU_COMMAND))
}

/** The question that is being asked now: the one event of this module's own making. */
let question: Event | null = null

/** Whether `e` is this module's question to what has the keyboard: the stage does not answer that one itself. */
export function isOurQuestion(e: Event): boolean {
  return e === question
}

/**
 * Asks `holder`, which has the keyboard, the way a browser asks for its menu key: with a `contextmenu` event that
 * no press stands behind, at the holder's middle. Says whether something answered it: a thing with a menu of
 * its own has then opened that one. The page itself is not asked: nothing on it has the keyboard.
 */
export function holderAnswers(holder: EventTarget | null): boolean {
  if (!(holder instanceof HTMLElement) || holder === document.body) return false
  const box = holder.getBoundingClientRect()
  const asked = new MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    clientX: box.left + box.width / 2,
    clientY: box.top + box.height / 2,
  })
  question = asked
  try {
    return !holder.dispatchEvent(asked)
  } finally {
    question = null
  }
}
