import { TAB_AGENT, TAB_LOOK, TAB_MOUSE, TAB_PACKS } from './words'

/**
 * THE DIALOG'S TABS, AS A TABLE OVER THE LIST OF ITS PARTS (./parts.ts). A row says only which parts stand
 * together, by their ids, in the order they are drawn on the tab; a part's heading, its rows and its reset are
 * the list's. A part of the list that is in no row here is drawn by nobody: tabs.test.ts holds every part of
 * the list in exactly one row. The last tab holds no part: it shows what the app has, and sets nothing.
 */
const TABS = [
  { id: 'mouse', title: TAB_MOUSE, parts: ['pointer', 'cardStay'] },
  // The text size stands first: no part is over its row of sizes, and the dialog's head and its strip of tabs keep
  // their height (./settings.css), so the size that a person pressed stays under the pointer.
  { id: 'look', title: TAB_LOOK, parts: ['textSize', 'lineTextSize', 'shapeTextSize', 'marker', 'zoneWalls', 'startEnd', 'layerNames', 'sheetFit', 'loopArch'] },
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

/**
 * The tabs whose foot has "Reset to defaults": those whose parts are choices, each one press to make again. The
 * tab of the agent has none: a reset does not change which agent answers, and it never takes a person's text
 * away. The tab of the icon packs sets nothing.
 */
const WITH_RESET: readonly SettingsTabId[] = ['mouse', 'look']

/** What the reset reaches where a foot has none: one list, the same each time it is asked for. */
const NO_PARTS: readonly string[] = []

/** The parts that the reset in a tab's foot brings back: the parts of that tab and no other, and none where its foot has no reset. */
export function resetReaches(tab: SettingsTabId): readonly string[] {
  if (!WITH_RESET.includes(tab)) return NO_PARTS
  return SETTINGS_TABS.find(({ id }) => id === tab)?.parts ?? NO_PARTS
}

/** The tab that holds a part of the list; none for an id that is no part's. */
export function tabOf(part: string): SettingsTabId | undefined {
  return SETTINGS_TABS.find((tab) => tab.parts.includes(part))?.id
}
