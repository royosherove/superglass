/**
 * Whether the keyboard in front of the person keeps its digits behind Shift (a French or a Czech one).
 *
 * There a digit is typed with Shift held, so "Alt+5" pressed as the cheat sheet writes it arrives as Alt+Shift
 * with the fifth key of the digit row, and that chord goes to the fifth view of the AI factory interface
 * (docs/design/ai-factory-toc.md, T7.3: Alt+Shift+5, read by the key's place on every keyboard). Saved view
 * 5 is still reached on such a keyboard, by Alt and the key alone: the registry reads the key's place second
 * (`chordsFromEvent`). The cheat sheet says so on its line for the saved views, for those keyboards
 * (./cheatsheet/model.ts).
 *
 * Which keyboard it is cannot be asked; it shows the first time a digit is typed with Shift held on the row of
 * digits, which no keyboard that has its digits without Shift ever does (there Shift+5 types a percent sign).
 * Known for the session from then on.
 */

/** True for a key press that types a digit on the row of digits with Shift held. */
export function typesDigitWithShift(event: Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey'>): boolean {
  return event.shiftKey && /^Digit\d$/.test(event.code) && /^\d$/.test(event.key)
}

let seen = false
const listeners = new Set<() => void>()

function onKeyDown(event: KeyboardEvent): void {
  if (seen || !typesDigitWithShift(event)) return
  seen = true
  for (const listener of [...listeners]) listener()
}

/** True once a key press has shown that this keyboard types its digits with Shift held. */
export function digitsBehindShift(): boolean {
  return seen
}

/** Calls `listener` when a key press first shows it. Returns a function that stops listening. */
export function onDigitRowFound(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

let installedOn: Window | null = null

/**
 * Listens for that key press from startup, ahead of whatever handles the key, so that the sheet knows by the
 * time it is opened. Calling it again for the same window adds nothing.
 */
export function installDigitRow(target: Window = window): void {
  if (installedOn === target) return
  installedOn?.removeEventListener('keydown', onKeyDown, true)
  installedOn = target
  target.addEventListener('keydown', onKeyDown, true)
}

/** For tests: as if no key had been pressed yet. */
export function forgetDigitRow(): void {
  seen = false
}
