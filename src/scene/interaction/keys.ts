import { isTextInput } from '../../commands/registry'

/** Keyboard rules of the stage that are not commands: Space as a temporary Hand tool. */

/** Controls that use the Space key themselves when they hold keyboard focus. */
const USES_SPACE =
  'button, a[href], input, select, textarea, summary, [role], [contenteditable=""], [contenteditable="true"]'

/**
 * True when the focused element would act on Space and was reached with the keyboard (it shows a focus ring).
 * A button that merely kept focus after being clicked with the mouse must not swallow Space-to-pan,
 * and must not be "clicked" again by it either.
 */
export function focusWantsSpace(focused: Element | null): boolean {
  if (!focused || focused === document.body) return false
  return focused.matches(USES_SPACE) && focused.matches(':focus-visible')
}

/** Whether pressing Space right now should hold the view for panning rather than go to whatever has focus. */
export function spaceMeansPan(e: KeyboardEvent, dialogOpen: boolean): boolean {
  if (e.code !== 'Space' || e.ctrlKey || e.metaKey || e.altKey) return false
  if (dialogOpen || isTextInput(e.target)) return false
  return !focusWantsSpace(document.activeElement)
}

const MODIFIER_KEYS = new Set(['Shift', 'Alt', 'Meta', 'Control'])

export function isModifierKey(e: KeyboardEvent): boolean {
  return MODIFIER_KEYS.has(e.key)
}
