import { browserKey, savedChoice, saveText } from '../../store/browserMemory'
import { MODES } from './noteDocWords'
import type { Mode } from './noteDocWords'

/**
 * The way a sticky note was last typed in this browser, "As it looks" or "Markdown": a person's own habit and not
 * the drawing's, kept under one key as the word of the way. A press on the switch of two keeps it; the editor asks
 * for it anew at every opening, so a press in another tab counts at the next opening here. A browser that keeps
 * nothing there, or a word that is neither way, answers Markdown.
 */

/** The key as it is declared: the door stores it under the word that the browser is on. */
export const LAST_MODE_KEY = browserKey('noteDocMode')
const WAYS = MODES.map((one) => one.value)

export const modeLastUsed = (): Mode => savedChoice(LAST_MODE_KEY, WAYS, 'markdown')

export function keepModeUsed(mode: Mode): void {
  saveText(LAST_MODE_KEY, mode)
}
