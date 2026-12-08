import { isTextInput, runCommand } from '../commands/registry'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { shapesNamed } from './facts'
import type { Act, PlainKey } from './types'

/**
 * How the engine carries out a task's `keys` itself: for "Do it for me", and for the tasks before the one a
 * tutorial is opened at. Each act goes through the app's own doors, so the app ends where a person's keys would
 * have left it: a command is run by the registry, shapes are selected through the interface's store, text is
 * handed to the field that has the keyboard (the name being edited is one), and a key that is no command is sent
 * to whatever has the keyboard. Nothing here is carried out on a person's own drawing: the engine asks first.
 */

/** How a plain key is named in a key event. */
const KEY_OF: Readonly<Record<PlainKey, string>> = {
  Enter: 'Enter',
  Escape: 'Escape',
  Tab: 'Tab',
  Space: ' ',
  Backspace: 'Backspace',
  Delete: 'Delete',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
}

/** What has the keyboard: the field or control in hand, else the page itself. Null where there is no page. */
function holder(): HTMLElement | null {
  if (typeof document === 'undefined') return null
  const active = document.activeElement
  return active instanceof HTMLElement ? active : document.body
}

/** The field that has the keyboard, when a field has it. */
export function fieldInHand(): HTMLInputElement | HTMLTextAreaElement | null {
  const active = holder()
  if (!active || !isTextInput(active)) return null
  return active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement ? active : null
}

/** Selects the shapes with these names written on them and no other, in this order. False when one is not there. */
function select(names: string | string[]): boolean {
  const { doc } = useDoc.getState()
  const ids: string[] = []
  for (const name of Array.isArray(names) ? names : [names]) {
    const shape = shapesNamed({ doc }, name)[0]
    if (!shape) return false
    ids.push(shape.id)
  }
  useUI.getState().select({ nodeIds: ids, edgeIds: [] })
  return true
}

/** Hands text to the field that has the keyboard, as typing would: its value, then the event a field hears. */
function type(text: string): boolean {
  const field = fieldInHand()
  if (!field) return false
  // Through the element's own setter: a field React draws keeps its own account of the value otherwise.
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  if (setter) setter.call(field, text)
  else field.value = text
  field.dispatchEvent(new Event('input', { bubbles: true }))
  return true
}

/** Sends a key that is no command to whatever has the keyboard: pressed, then released. */
function press(key: PlainKey): boolean {
  const target = holder()
  if (!target) return false
  const init: KeyboardEventInit = { key: KEY_OF[key], code: key, bubbles: true, cancelable: true }
  target.dispatchEvent(new KeyboardEvent('keydown', init))
  // The key may have closed what had the keyboard: its release is heard where the keyboard is now.
  ;(target.isConnected ? target : (holder() ?? target)).dispatchEvent(new KeyboardEvent('keyup', init))
  return true
}

/** Whether an act can be carried out now. Text waits for a field to have the keyboard (a name opens a frame after its command). */
function ready(act: Act): boolean {
  return !('type' in act) || fieldInHand() !== null
}

/** Carries one act out. False when it could not be: no such command or it cannot run, no such shape, no field. */
export function carryOutOne(act: Act): boolean {
  if ('run' in act) return runCommand(act.run)
  if ('select' in act) return select(act.select)
  if ('type' in act) return type(act.type)
  return press(act.press)
}

/**
 * Carries a task's `keys` out, in order. `wait` waits, frame by frame and with the engine's limit, until
 * something holds; `mine` says whether the turn is still the caller's (the tutorial was not left meanwhile, and
 * the tab is still a practice session). `carried` is told of each act the moment it is carried out, before a
 * frame has passed: what stands open then is that act's doing, whatever a person opens next. Answers whether
 * every act was carried out.
 */
export async function carryOut(keys: readonly Act[], wait: (holds: () => boolean) => Promise<boolean>, mine: () => boolean, carried?: () => void): Promise<boolean> {
  for (const act of keys) {
    if (!mine()) return false
    if (!ready(act) && !(await wait(() => !mine() || ready(act)))) return false
    if (!mine() || !carryOutOne(act)) return false
    carried?.()
    // A frame between two acts: what a command opens (an editor, a dialog) is on the page for the next.
    await new Promise<void>((resolve) => {
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve())
      else setTimeout(resolve, 0)
    })
  }
  return mine()
}
