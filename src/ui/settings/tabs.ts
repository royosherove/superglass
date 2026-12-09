import { TAB_AGENT, TAB_LOOK, TAB_MOUSE, TAB_PACKS } from './words'

/**
 * THE DIALOG'S TABS, AS A TABLE OVER THE LIST OF ITS PARTS (./parts.ts). A row says only which parts stand
 * together, by their ids, in the order they are drawn on the tab; a part's heading, its rows and its reset are
 * the list's. A part of the list that is in no row here is drawn by nobody: tabs.test.ts holds every part of
 * the list in exactly one row. The last tab holds no part: it shows what the app has, and sets nothing.
 */
const TABS = [
  { id: 'mouse', title: TAB_MOUSE, parts: ['pointer', 'cardStay'] },
  // The text size stands last: every part over it grows with the words, and what is over the row of sizes is its
  // room to stay under the pointer that chose (./TextSizePart.tsx scrolls the tab's rows by as much as it moved).
  { id: 'look', title: TAB_LOOK, parts: ['marker', 'zoneWalls', 'startEnd', 'textSize'] },
  { id: 'agent', title: TAB_AGENT, parts: ['connections', 'agentStyle'] },
  { id: 'packs', title: TAB_PACKS, parts: [] },
] as const

export type SettingsTabId = (typeof TABS)[number]['id']

/** A tab as the dialog draws it: its word on the strip and the ids of its parts, top to bottom. */
export interface SettingsTab {
  id: SettingsTabId
  title: string
  parts: readonly string[]
}

/** The tabs, in the order they stand on the strip. */
export const SETTINGS_TABS: readonly SettingsTab[] = TABS

/** The tab of the icon packs, which the dialog draws as one section of its own (./PacksTab.tsx). */
export const PACKS_TAB: SettingsTabId = 'packs'

/** Whether a tab holds a part of the list: where it holds none, the dialog's foot has nothing to reset. */
export function holdsParts(tab: SettingsTabId): boolean {
  return SETTINGS_TABS.some(({ id, parts }) => id === tab && parts.length > 0)
}

/** The tab that holds a part of the list; none for an id that is no part's. */
export function tabOf(part: string): SettingsTabId | undefined {
  return SETTINGS_TABS.find((tab) => tab.parts.includes(part))?.id
}
