import { useUI } from '../../store/uiStore'
import type { DialogId } from '../../store/uiStore'
import { runCommand } from '../registry'

/**
 * A NAME TYPED IN THE LIST OF COMMANDS after the words of a command that asks for one: “arrow to the reviewer”,
 * “go to the reviewer”. The row carries it (`aNameAfter` of ./order.ts), and the dialog its command opens begins
 * with it, as with what is typed while the dialog's body is on its way (the kit's `TypingAhead`): the shape that
 * is marked there is the one that was named, and a second Enter chooses that one. Kept for the one opening the
 * command made, and no longer.
 */
let typed: { name: string; dialog: DialogId } | undefined

// That opening is over when the dialog closes or another takes its place: the next one begins empty.
useUI.subscribe((now) => {
  if (typed && now.dialog !== typed.dialog) typed = undefined
})

/** Runs a command of the list with the name that was typed after its words. A command that opens no dialog leaves nothing behind. */
export function runWithName(id: string, name: string): void {
  runCommand(id)
  const { dialog } = useUI.getState()
  typed = dialog ? { name, dialog } : undefined
}

/** The name the open dialog was asked for with, where the list of commands carried one: what its field begins with. */
export function nameTypedFor(dialog: DialogId): string {
  return typed?.dialog === dialog ? typed.name : ''
}
