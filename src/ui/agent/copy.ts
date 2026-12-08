import { useUI } from '../../store/uiStore'
import { agent } from './agent'
import { conversationText } from './chat'
import type { Chat } from './chat'

/**
 * Copying out of the chat, so that what an agent answered can be used elsewhere: an answer by its Copy
 * button, a message by Mod+C while the keyboard is on it, the whole conversation
 * from the header's menu. Text a person selected with the mouse is the browser's own to copy.
 */

/** Said when the browser will not let the page write to the clipboard. */
export const COPY_REFUSED = 'The browser did not let this page copy that. Select the text and copy it by hand.'

/**
 * Puts text on the system clipboard. Resolves to whether it got there: a browser may refuse (a page that is not
 * served securely, a permission that was taken away), and then the app says so: in `refused`'s words where the
 * text is not on the screen to be selected by hand.
 */
export async function copyText(text: string, refused: string = COPY_REFUSED): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    useUI.getState().toast(refused, 'error')
    return false
  }
}

/** True when text is selected on the page: copying it is then the browser's, and no message's. */
export function textIsSelected(): boolean {
  const selection = typeof window.getSelection === 'function' ? window.getSelection() : null
  return !!selection && !selection.isCollapsed && selection.toString().trim().length > 0
}

/** True for the key press that copies: C with the platform's command key (Cmd or Ctrl) and nothing else held. */
export function isCopyKey(e: { key: string; code?: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }): boolean {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return false
  // By its place as well as by its letter: with a Cyrillic or Greek layout the key says another character.
  return e.key.toLowerCase() === 'c' || e.code === 'KeyC'
}

/**
 * Puts a whole conversation on the clipboard: every message in order, "You:" and "Agent:" before each. The chat
 * on the stage, unless another is named (a kept chat that is read in the chat history). `say`: where the app
 * says how it went: a toast, unless a dialog in front says it in a place of its own.
 */
export function copyConversation(chat: Chat | null = agent.currentChat(), say: (text: string) => void = (text) => useUI.getState().toast(text)): void {
  const text = chat ? conversationText(chat) : ''
  if (!text) return say('There is no conversation to copy yet.')
  void copyText(text).then((ok) => {
    if (ok) say('Copied the conversation.')
  })
}
