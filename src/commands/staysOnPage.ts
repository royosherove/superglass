import { IS_MAC, isTextInput } from './registry'

/**
 * True off a Mac for Alt with the left or right arrow, and nothing else held, in a text field. A browser on Windows
 * or Linux goes back or forward a page on it, from a field too, and the drawing would be gone. On the drawing the
 * two keys are commands' and the hotkeys cancel them; in a field no command takes them. On a Mac Option with an
 * arrow moves the caret by a word.
 */
function leavesThePage(e: KeyboardEvent): boolean {
  if (IS_MAC || !e.altKey || e.ctrlKey || e.shiftKey || e.metaKey) return false
  return (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && isTextInput(e.target)
}

/**
 * Cancels the keys that would make the browser leave the page from a text field, and does nothing else: the field
 * still hears them. Returns an uninstall function.
 */
export function installStaysOnPage(target: Window = window): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (leavesThePage(e)) e.preventDefault()
  }
  // Ahead of the field: a shape's name on the stage stops the travel of its keys.
  target.addEventListener('keydown', onKeyDown, true)
  return () => target.removeEventListener('keydown', onKeyDown, true)
}
