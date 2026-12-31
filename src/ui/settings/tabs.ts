import { SAVED_WITH_THE_DRAWING, TAB_AGENT, TAB_GENERAL, TAB_LOOK, TAB_PACKS, THE_3D_VIEW, THIS_DRAWING } from './words.ts'

/** A heading of a tab with the parts that stand behind it: its line opens and closes them, and they are closed as Settings opens. */
export interface PartsBehindHeading {
  /** What Settings is asked for to open at this heading (./openAt.ts), where a command leads to it: no part and no tab has the same id. */
  id?: string
  heading: string
  /** The one sentence that stands first behind the heading, where its parts share something that a person must know before they change one. */
  says?: string
  /** Whether the reset of the tab leaves the parts behind the heading as they are: its line says so, closed and open. */
  notReset?: boolean
  parts: readonly string[]
}

/** The id of the heading of what is saved with the drawing. */
export const THIS_DRAWING_HEADING = 'thisDrawing'

/** One line of a tab as Settings opens, top to bottom: a part by its id, or a heading that holds parts. */
export type TabLine = string | PartsBehindHeading

/**
 * THE DIALOG'S TABS, AS A TABLE OVER THE LIST OF ITS PARTS (./parts.ts). A row says only which parts stand
 * together, by their ids, in the order they are drawn on the tab, and which of them stand behind a heading of
 * the tab; a part's heading, its rows and its reset are the list's, and no part knows what it stands behind. A
 * part of the list that is in no row here is drawn by nobody: tabs.test.ts holds every part of the list in
 * exactly one row. The last tab holds no part: it shows what the app has, and sets nothing.
 */
const TABS = [
  // The tab that Settings opens on begins with the two things that a person changes more than once. The text size
  // stands first: no part is over its row of sizes, and the dialog's head and its strip of tabs keep their height
  // (./settings.css), so the size that a person pressed stays under the pointer.
  { id: 'general', title: TAB_GENERAL, lines: ['textSize', 'typedLetters', 'pointer', 'cardStay'] },
  // What marks the drawing while a person works stands first. The choices that are set once stand behind two
  // headings: those of the 3D view, which this browser keeps, and those that are saved with the drawing.
  {
    id: 'look',
    title: TAB_LOOK,
    lines: [
      'marker',
      'zoneWalls',
      'startEnd',
      { heading: THE_3D_VIEW, parts: ['layerNames', 'sheetFit', 'loopArch'] },
      { id: THIS_DRAWING_HEADING, heading: THIS_DRAWING, says: SAVED_WITH_THE_DRAWING, notReset: true, parts: ['drawingLook', 'shapeTextSize', 'lineTextSize', 'layerTextSize'] },
    ],
  },
  { id: 'agent', title: TAB_AGENT, lines: ['connections', 'appHears', 'agentVoice', 'agentStyle'] },
  { id: 'packs', title: TAB_PACKS, lines: [] },
] as const satisfies readonly { id: string; title: string; lines: readonly TabLine[] }[]

export type SettingsTabId = (typeof TABS)[number]['id']

/** A tab as the dialog draws it: its word on the strip, its lines, and the ids of all its parts, top to bottom. */
export interface SettingsTab {
  id: SettingsTabId
  title: string
  lines: readonly TabLine[]
  /** Every part of the tab, behind a heading or not, in the order it is drawn. */
  parts: readonly string[]
}

/** The parts that the lines of a tab hold: a part that is a line of its own, and those behind a heading. */
const partsOn = (lines: readonly TabLine[]): readonly string[] => lines.flatMap((line) => (typeof line === 'string' ? [line] : line.parts))

/** The tabs, in the order they stand on the strip. */
export const SETTINGS_TABS: readonly SettingsTab[] = TABS.map(({ id, title, lines }) => ({ id, title, lines, parts: partsOn(lines) }))

/** The tab of the packs, which the dialog draws as one section of its own (./PacksTab.tsx). */
export const PACKS_TAB: SettingsTabId = 'packs'

/**
 * The tabs whose foot has "Reset this tab to defaults": those whose parts are choices, each one press to make again. The
 * tab of the agent has none: a reset does not change which agent answers, and it never takes a person's text
 * away. The tab of the packs sets nothing.
 */
const WITH_RESET: readonly SettingsTabId[] = ['general', 'look']

/** What the reset reaches where a foot has none: one list, the same each time it is asked for. */
const NO_PARTS: readonly string[] = []

/** The parts that the reset in a tab's foot brings back: the parts of that tab and no other, and none where its foot has no reset. */
export function resetReaches(tab: SettingsTabId): readonly string[] {
  if (!WITH_RESET.includes(tab)) return NO_PARTS
  return SETTINGS_TABS.find(({ id }) => id === tab)?.parts ?? NO_PARTS
}

/** The parts of a tab that its reset leaves as they are: those behind a heading whose line says so. */
export function resetLeaves(tab: SettingsTabId): readonly string[] {
  const lines: readonly TabLine[] = SETTINGS_TABS.find(({ id }) => id === tab)?.lines ?? []
  return lines.flatMap((line) => (typeof line !== 'string' && line.notReset ? line.parts : []))
}

/** The tab that holds a part of the list, or a heading that has this id; none for an id that is neither's. */
export function tabOf(id: string): SettingsTabId | undefined {
  return SETTINGS_TABS.find((tab) => tab.parts.includes(id) || tab.lines.some((line) => typeof line !== 'string' && line.id === id))?.id
}
