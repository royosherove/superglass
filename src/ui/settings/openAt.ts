import { useUI } from '../../store/uiStore'
import { SETTINGS_TABS, tabOf } from './tabs'
import type { SettingsTabId } from './tabs'

/**
 * What Settings was asked to open at: a part (an id of ./parts.ts), a tab or a heading of a tab that holds parts
 * (ids of ./tabs.ts); null when it opens where it always does.
 */
let asked: string | null = null

/**
 * Opens Settings at one of its parts (that part at the top of its tab and the keyboard on its first row), at
 * one of its tabs (that tab shows, with the keyboard on its first stop) or at a heading of a tab (its tab shows
 * with the heading open, and the keyboard is on the heading's line).
 */
export function openSettingsAt(place: string): void {
  asked = place
  useUI.getState().openDialog('settings')
}

/** The tab that was asked for by its own id; none where a part or a heading was asked for, or nothing. */
const tabAsked = (): SettingsTabId | undefined => SETTINGS_TABS.find(({ id }) => id === asked)?.id

/** The tab that shows as the dialog opens: the one that was asked for, or the one of the part or the heading that was. */
export function askedTab(): SettingsTabId | undefined {
  return tabAsked() ?? tabOf(asked ?? '')
}

/** The part or the heading the dialog was asked to open at, until it closes; null where a whole tab was asked for. */
export function askedPart(): string | null {
  return tabAsked() ? null : asked
}

/** Settings has closed: the next time it opens where it always does. */
export function forgetAskedPart(): void {
  asked = null
}
