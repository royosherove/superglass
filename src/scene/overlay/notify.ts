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
