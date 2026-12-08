import { useUI } from '../../store/uiStore'

/** The part Settings was asked to open at; null when it opens where it always does. */
let asked: string | null = null

/** Opens Settings at one of its parts (an id of ./parts.ts): that part at the top and the keyboard on its first row. */
export function openSettingsAt(part: string): void {
  asked = part
  useUI.getState().openDialog('settings')
}

/** The part the dialog was asked to open at, until it closes. */
export function askedPart(): string | null {
  return asked
}

/** Settings has closed: the next time it opens where it always does. */
export function forgetAskedPart(): void {
  asked = null
}
