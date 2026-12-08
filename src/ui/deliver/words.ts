import { countOf } from '../../factory/findings/sentences'
import type { DesignDocument } from '../../api/document'
import type { SavedFormat } from './save'

/** The words of the design document's two commands and its dialog (docs/design-document.md). One place for each sentence. */

export const SAVE_TITLE = 'Save the design document'
/** What the one press will save, as its row says it: the format last saved from the dialog (src/ui/deliver/save.ts). */
const SAVE_HINT: Readonly<Record<SavedFormat, string>> = {
  html: 'One file a client opens in a browser, with the pictures inside',
  md: 'Its text alone (Markdown), with no picture: the format last saved from "Design document…"',
}
export const saveHint = (format: SavedFormat): string => SAVE_HINT[format]
export const OPEN_TITLE = 'Design document…'
export const OPEN_HINT = 'Who it is for and its sections; then one file, a PDF by print, or its text'
export const KEYWORDS = 'design document client report handout hand-out deliverable write-up word pdf html markdown print export mail'

export const DIALOG_TITLE = 'Design document'
export const DIALOG_ABOUT = 'Made from the drawing: when the drawing changes, save it again. These three are the only words typed here; they are kept in the file.'
export const SECTIONS_LABEL = 'Sections'
export const PREVIEW_LABEL = 'How it begins'
export const SAVE_HTML = 'Save as one file (HTML)'
export const PRINT = 'Print…'
export const SAVE_TEXT = 'Save as text (Markdown)'
export const COPY_TEXT = 'Copy as text'
export const PRINT_LINE = 'For a PDF: Print…, then in the print window choose Save as PDF.'
/** The foot's line of keys: as the dialog opens, and once it has asked about typed words. */
export const KEYS_LINE = { close: 'Enter saves the file · Esc closes and changes nothing', leave: 'Enter saves the file · Esc again closes without what you typed' } as const
/** The one question of a dialog that is left with typed words; its button says the decisions' own "Discard them". */
export const NOT_KEPT = 'What you typed is not kept yet. Each of the four buttons below keeps it in the drawing.'
export const WORKING_OUT = 'Reading the drawing…'

/** What the button says while the scenarios run. */
export const running = (scenarios: number): string => (scenarios === 0 ? 'Making the document…' : `Running ${countOf(scenarios, 'scenario', 'scenarios')}…`)

const SAVED_AS: Readonly<Record<SavedFormat, string>> = { html: 'as one file (HTML)', md: 'as text (Markdown), with no picture' }

/** What was saved, as the message says it: "Saved the design document as one file (HTML): 8 sections, 2 scenarios run." */
export function savedSays(document: DesignDocument, format: SavedFormat): string {
  const ran = document.scenariosRun === 0 ? 'no scenario run' : `${countOf(document.scenariosRun, 'scenario', 'scenarios')} run`
  return `Saved the design document ${SAVED_AS[format]}: ${countOf(document.sections.length, 'section', 'sections')}, ${ran}.`
}

export const COPIED = 'Copied the design document as text.'
export const PRINTING = 'The print window is open: choose Save as PDF there.'

/**
 * One line of what the document will hold AND WHAT IT LACKS: "42 shapes on 4 layers and 38 in 3 diagrams
 * inside, 2 scenarios, 2 decisions, nothing to fix. 60 shapes have nothing written on them."
 */
export function holdsLine({ holds, scenariosRun }: DesignDocument): string {
  const shapes = `${countOf(holds.shapes, 'shape', 'shapes')} on ${countOf(holds.layers, 'layer', 'layers')}`
  const inside = holds.diagramsInside === 0 ? '' : ` and ${holds.shapesInside} in ${countOf(holds.diagramsInside, 'diagram', 'diagrams')} inside`
  const parts = [
    `${shapes}${inside}`,
    scenariosRun === 0 ? 'no scenario' : countOf(scenariosRun, 'scenario', 'scenarios'),
    holds.decisions === 0 ? 'no decision' : countOf(holds.decisions, 'decision', 'decisions'),
    ...(holds.toFix === null ? [] : [holds.toFix === 0 ? 'nothing to fix' : `${holds.toFix} to fix`]),
  ]
  const lacks = holds.quiet === 0 ? '' : ` ${countOf(holds.quiet, 'shape has', 'shapes have')} nothing written on ${holds.quiet === 1 ? 'it' : 'them'}.`
  return `${parts.join(', ')}.${lacks}`
}

/** Why the decisions' dialog does not go to the document while a decision is being written. */
export const OPEN_AFTER_DECISION = 'Save or discard the decision in hand first.'
