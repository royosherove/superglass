/**
 * WHERE THE KEYBOARD LANDS IN A THING THAT FLOATS ON THE STAGE when "Move the keyboard to the next part of the
 * window" comes to the stage's bars (src/commands/defs/focus.ts): on the first control inside the element that
 * carries this mark, before any other bar's. A floating window's body carries it (a person begins with what the
 * window holds, not with its x); what stays of a window that is put away carries it too, so that the key that
 * reached the x reaches the way back. Where a run is watched in the simple UI the key lands on Play first and comes
 * to this mark at its next press (src/commands/defs/focus.ts).
 */
const MARK = 'data-keyboard-entry'

/** Spread on the element whose first control takes the keyboard. */
export const keyboardEntry = { [MARK]: '' } as const

/** Finds the elements that carry the mark. */
export const KEYBOARD_ENTRY = `[${MARK}]`
