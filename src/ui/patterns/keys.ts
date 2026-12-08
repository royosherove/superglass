import type { KeyboardEvent } from 'react'
import { isImeKey } from '../kit/chord'
import { makeAsked } from './make'
import { useGallery } from './store'

/**
 * The two keys of the questions, wherever the keyboard is while they are open (a row, the foot, the tabs):
 * Mod+Enter makes the drawing, Esc goes back to the cards. Laid on each of those places, so that a control's
 * own Esc (an open list, a number half typed) is its own first.
 */
export const questionKeys = {
  // Before the field under the keyboard reads it: a number's field keeps every Enter to itself.
  onKeyDownCapture: (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey) || isImeKey(event.nativeEvent)) return
    event.preventDefault()
    event.stopPropagation()
    // A number that is still being typed is handed over as its field leaves the keyboard.
    const typing = document.activeElement instanceof HTMLElement ? document.activeElement : null
    typing?.blur()
    if (!makeAsked()) typing?.focus()
  },
  onKeyDown: (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key !== 'Escape' || event.defaultPrevented || isImeKey(event.nativeEvent)) return
    // Taken here, so that the dialog does not close on it: the next Esc, from the cards, does.
    event.preventDefault()
    useGallery.getState().back()
  },
} as const
