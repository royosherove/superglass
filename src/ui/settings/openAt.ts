import { useUI } from '../../store/uiStore'
import { SETTINGS_TABS, tabOf } from './tabs'
import type { SettingsTabId } from './tabs'

/**
 * What Settings was asked to open at: a part (an id of ./parts.ts) or a tab (an id of ./tabs.ts); null when it
 * opens where it always does.
 */
let asked: string | null = null

/**
 * Opens Settings at one of its parts (that part at the top of its tab and the keyboard on its first row) or at
 * one of its tabs (that tab shows, with the keyboard on its first stop).
 */
export function openSettingsAt(partOrTab: string): void {
  asked = partOrTab
  useUI.getState().openDialog('settings')
}

/** The tab that was asked for by its own id; none where a part was asked for, or nothing. */
const tabAsked = (): SettingsTabId | undefined => SETTINGS_TABS.find(({ id }) => id === asked)?.id

/** The tab that shows as the dialog opens: the one that was asked for, or the one of the part that was. */
export function askedTab(): SettingsTabId | undefined {
  return tabAsked() ?? tabOf(asked ?? '')
}

/** The part the dialog was asked to open at, until it closes; null where a whole tab was asked for. */
export function askedPart(): string | null {
  return tabAsked() ? null : asked
}

/** Settings has closed: the next time it opens where it always does. */
export function forgetAskedPart(): void {
  asked = null
}
