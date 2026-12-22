import { shortcutLabel } from '../../commands/registry'
import { useUI } from '../../store/uiStore'
import type { Toast } from '../../store/uiStore'

/**
 * Shows a toast, unless the very same sentence is already on screen:
 * dropping the wrong file twice should not stack two copies of the same advice.
 */
export function notify(message: string, tone: Toast['tone'] = 'info'): void {
  const ui = useUI.getState()
  if (ui.toasts.some((t) => t.message === message)) return
  ui.toast(message, tone)
}

/**
 * Keeps the one sentence of a sayer that speaks of a thing as it stands: `before` leaves where it is still up,
 * and `now` is said in its stead (null: nothing is). Where `before` has left already, `now` is said only when
 * it says `more` than `before` did: what a person has read is not said again with less in it.
 */
export function saysNow(before: string | null, now: string | null, more: boolean): void {
  const ui = useUI.getState()
  const up = before === null ? undefined : ui.toasts.find((toast) => toast.message === before)
  if (up !== undefined) ui.dismissToast(up.id)
  if (now !== null && (more || up !== undefined)) notify(now)
}

/** A command's shortcut for use inside a sentence: " (⇧H)", or nothing when it has none. */
export function keyHint(commandId: string): string {
  const label = shortcutLabel(commandId)
  return label ? ` (${label})` : ''
}

/** Why something failed, as the end of a sentence in a toast. */
export function reason(error: unknown): string {
  const message = error instanceof Error ? error.message.trim() : ''
  if (message === '') return 'Something unexpected went wrong.'
  return /[.!?)]$/.test(message) ? message : `${message}.`
}
