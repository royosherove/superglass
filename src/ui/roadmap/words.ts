import { nameInMarks } from '../../api/labelSaid'
import { NO_PHASES_YET } from '../../api/roadmapText'

/**
 * The window's own words of the roadmap: the command, the sheet's buttons and its line of keys. What the
 * roadmap SAYS (its heads, numbers and sentences) is src/api/roadmapText.ts and is never written here.
 */

export const SHOW_TITLE = 'Show the roadmap'
export const SHOW_HINT = 'A row for each phase: what it adds, changes and takes away, and its numbers'
export const SHOW_KEYWORDS = 'roadmap timeline phases what changes as-is to-be plan throughput lead time cost table'
/** With no phases there is nothing to show: said in a message, with the way to the first two. */
export const NO_PHASES_SAID = `${NO_PHASES_YET}. Open the tab “Phases” to add them.`
export const NOT_WHILE_PRESENTING = 'Not while presenting: the roadmap is the last slide there.'

export const ROADMAP_BUTTON = 'Roadmap'
export const ROADMAP_BUTTON_TIP = 'Show the roadmap: every phase in one table, with its numbers'
export const SHEET_TITLE = 'Roadmap'
export const SCENARIO_LABEL = 'Scenario'
export const COPY_BUTTON = 'Copy as text'
export const COPIED = 'The roadmap is on the clipboard: paste it into a mail or a document as a table.'
export const CLOSE = 'Close'
export const KEYS_LINE = { walk: 'choose a phase', show: 'shows it on the stage', close: 'closes' } as const

/** The button that shows the phase in hand: "Show “Pilot” on the stage". */
export function showOnStage(phase: string): string {
  return `Show ${nameInMarks(phase)} on the stage`
}

/** The head of the table that closes a walk through the phases before a room. */
export const PLATE_TITLE = 'The roadmap'
/** What the press on the bar's number is for, said to whoever cannot see it. */
export const NUMBER_LABEL = 'The number shown beside the phase'
