import * as documents from './documents'
import {
  downloadRepairs as downloadRepairList,
  downloadSetAside as downloadSetAsideCopy,
  hasRepairs,
  hasSetAside,
  openDocumentFromFile,
  saveDocumentToFile,
  setAsideKind,
} from './files'
import type { Color } from '../model/types'
import type { Theme } from '../store/uiStore'
import { notify, reason } from './notify'
import type { RecentDiagram } from './status'

/**
 * Loading, saving and autosaving the diagram: what the rest of the app calls.
 *
 * - The open diagram is copied to browser storage as it changes and restored at startup (`autosave.ts`,
 *   `startup.ts`). Two tabs never lose each other's work (`autosave.ts`).
 * - Whenever a diagram is replaced, the one that was open goes on a short list of recent diagrams and can be
 *   reopened (`replace.ts`, `recent.ts`), so nothing here ever asks "are you sure?".
 * - Everything that comes in from outside goes through `parseDocument` (`model/validate.ts`).
 * - What is stored, saved and kept is always the whole document, the diagrams inside its shapes included, with
 *   the main diagram on top. Opening or closing the diagram inside a shape is not a change (`wholeDocument.ts`).
 * - What the interface may want to show all the time (where the diagram is kept, the recent diagrams, what was
 *   repaired) is published in `useKeeping` (`status.ts`), and so is how this page load started: on the person's
 *   own diagram as the browser kept it (`restored`), or on the first-run example (`firstRunSample`, its id), which
 *   the app then opens the way that example asks to be opened. Persistence sets no view mode.
 * - A run of the AI factory is not part of the diagram. It can be written to a file of its own and read back,
 *   whole or not at all (`runs.ts`, `parseRun`).
 */

export { initPersistence, pausePersistence, resumePersistence, shutdownPersistence } from './startup'
export { inPractice, practiceAsked, putPractice } from './practice'
export { repairList } from './notify'
export { useKeeping } from './status'
export type { BrowserCopy, KeepingStatus, RecentDiagram, RepairReport } from './status'
export { AUTOSAVE_KEY, PREVIOUS_KEY, RECENT_KEY } from './storage'
// A run of the AI factory as a file of its own (`.superglass-run.json`): `saveRunToFile(run)` and
// `openRunFromFile(file?)`, which answers with the run or null. Neither touches the diagram.
export { openRunFromFile, saveRunToFile } from './runs'
export { RUN_FILE_EXTENSION } from './fileName'
export { hasRepairs, hasSetAside, setAsideKind }

function save(as: boolean): void {
  saveDocumentToFile({ as }).catch((error: unknown) => {
    console.error('Saving the diagram failed', error)
    notify(`The diagram could not be saved. ${reason(error)}`, 'error')
  })
}

/**
 * Saves the diagram as a file named after it, with the ending of the file that it is known to live in: straight
 * back to its file where the browser allows that, otherwise as a download. Reports the outcome in a toast.
 */
export function saveToFile(): void {
  save(false)
}

/**
 * Save as: asks where the file goes even when the diagram has a file already (a download where the browser has
 * no such dialog), and makes that the diagram's file from then on.
 */
export function saveAs(): void {
  save(true)
}

/**
 * Opens a diagram from a file: the given one, or one the person picks.
 * Never rejects: a file that cannot be opened is reported in a toast and the open diagram stays as it is.
 */
export async function openFromFile(file?: File): Promise<void> {
  await openDocumentFromFile(file)
}

/** Opens a diagram from JSON text. Throws a readable Error when it is not a Superglass document. */
export function openFromText(json: string): void {
  documents.openDocumentFromText(json)
}

/** Replaces the current diagram with a blank one. The one that was open is kept: see `reopenPrevious`. */
export function startNewDocument(): void {
  documents.startNewDocument()
}

/**
 * The background `startNewDocument` gives a blank diagram under the given interface theme (`useUI.theme`):
 * Paper under the light one, Blueprint under the dark one. For whoever pictures a blank diagram before it exists.
 */
export function blankDiagramBackground(theme: Theme): Color {
  return documents.blankDiagramBackground(theme)
}

/** The diagrams that can be reopened, most recent first (at most five). Never the one on the stage. */
export function recentDiagrams(): readonly RecentDiagram[] {
  return documents.recentDiagrams()
}

/**
 * Brings back one of the recent diagrams. The diagram that was open takes its place on the list, so nothing is
 * lost and doing it again goes back.
 */
export function openRecent(id: string): void {
  documents.openRecent(id)
}

/** Takes a diagram off the list of recent diagrams for good. */
export function forgetRecent(id: string): void {
  documents.forgetRecent(id)
}

/** Brings back the diagram that was open before the last New, Open or example (the two swap places). */
export function reopenPrevious(): void {
  documents.reopenPrevious()
}

/** Whether there is a previous diagram to reopen: for the enabled state of the menu item. */
export function canReopenPrevious(): boolean {
  return documents.canReopenPrevious()
}

/**
 * Downloads, exactly as it was found, the copy of a diagram that this browser kept and could not open, or the
 * copy of the restored diagram on the stage as it was before it was repaired (`setAsideKind` says which).
 */
export function downloadSetAside(): void {
  downloadSetAsideCopy()
}

/** Downloads the list of what was repaired in the diagram on the stage when it was opened. */
export function downloadRepairs(): void {
  downloadRepairList()
}
