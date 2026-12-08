import { isTextInput } from '../../commands/registry'
import { tabbables } from '../kit/focus'

/**
 * LEAVING THE DIALOG KEEPS WHAT WAS TYPED, as leaving a field does in the right bar. Every way out comes here
 * first: the field in hand is blurred, so it keeps its text by its own rule, before the dialog closes.
 *
 * Esc is the one way out that a field may take for itself: a field that gives its text back on Esc (the address
 * of "Stands for", the name of a new way to end) has then answered the key, and the dialog stands until the next
 * Esc. Which fields do so is theirs to say and is not listed here: the dialog sees it by what the field shows
 * once it was left (other words than were typed, or the field gone).
 */

/** A field that is typed into. */
export type TextBox = HTMLInputElement | HTMLTextAreaElement

/** The kit's mark of a field that does not take what it holds. */
const REFUSES = '[aria-invalid="true"]'

/** A text field with the keyboard in it when Esc was pressed, and what it held then. */
export interface TypedAtEsc {
  field: TextBox
  held: string
}

/**
 * A field of the dialog that REFUSES the words it holds, if one does (an address "Stands for" does not know, a
 * name that is taken): the words are in no document and go with the dialog. Which fields refuse is theirs to
 * say, by the kit's mark of a field that is not right.
 */
export function refusedField(surface: HTMLElement): TextBox | null {
  return surface.querySelector<TextBox>(`:is(input, textarea)${REFUSES}`)
}

/** The field with the keyboard refuses its words while they are typed: left, it would drop them. */
export function refusedInHand(surface: HTMLElement): boolean {
  return fieldInHand(surface)?.matches(REFUSES) ?? false
}

/** What a field is called to a person: the label of its row (the kit names a row's control by it), else its own. */
export function fieldName(field: TextBox): string | null {
  const row = field.getAttribute('aria-labelledby')?.split(' ')[0]
  return (row && document.getElementById(row)?.textContent?.trim()) || field.getAttribute('aria-label')
}

/** The text field of the dialog that has the keyboard, if one has. */
export function fieldInHand(surface: HTMLElement): TextBox | null {
  const el = document.activeElement
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return null
  return surface.contains(el) && isTextInput(el) ? el : null
}

/**
 * Leaves the field in hand, which keeps its text by its own rule. Not a field that refuses its words while they are
 * typed: left, it would drop them before anyone could ask.
 */
export function keepFieldInHand(surface: HTMLElement): void {
  if (!refusedInHand(surface)) fieldInHand(surface)?.blur()
}

/** The field no longer shows what was typed into it: it gave the text back, or went with it. */
function gaveBack({ field, held }: TypedAtEsc): boolean {
  return !field.isConnected || field.value.trim() !== held.trim()
}

/**
 * Esc in a text field: the field is left, and then `close` is called unless the field gave its text back. The
 * keyboard stays where it was then: in the field, or on the control that took its place.
 */
export function leaveByEsc(surface: HTMLElement, typed: TypedAtEsc, close: () => void): void {
  const stop = tabbables(surface).indexOf(typed.field)
  typed.field.blur()
  // After the field has drawn what its blur decided.
  queueMicrotask(() => {
    if (!gaveBack(typed)) return close()
    const back = typed.field.isConnected ? typed.field : (tabbables(surface)[stop] ?? surface)
    back.focus({ preventScroll: true })
  })
}
