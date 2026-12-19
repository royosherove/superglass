import { useSyncExternalStore } from 'react'
import { fitSheetsToOwnShapes, sheetsFitOwnShapes } from '../../scene/stage/sheets/sheetFit'
import { browserKey, declaredKey, removeItem, savedFields, saveJson } from '../../store/browserMemory'

/**
 * A person's own choice of what a layer sheet fits in the 3D view, as this browser keeps it: one object under one
 * key. It is theirs and not the drawing's: nothing of it is saved in a drawing, so a picture that the server
 * makes has each sheet around the shapes of its own layer.
 */

const KEY = browserKey('sheetFit')

/** What a layer sheet fits: the shapes of its own layer, or all the shapes of the drawing. */
export type SheetFit = 'own' | 'whole'

/** The two ways as Settings offers them, side by side, and each as a closed line says it, where the part's heading does not stand before it. */
export const SHEET_FITS: Array<{ value: SheetFit; label: string; onLine: string }> = [
  { value: 'own', label: 'Its own shapes', onLine: 'Sheets fit their shapes' },
  { value: 'whole', label: 'The whole drawing', onLine: 'Sheets fit the drawing' },
]

/** As the app opens: each sheet around its own shapes. */
const USUAL: SheetFit = 'own'

/** Who draws by the choice: told whenever Settings, its one writer, changes it. */
const readers = new Set<() => void>()

/** What this browser keeps: one of the two ways, or what the app opens with. */
function kept(): SheetFit {
  const fit = savedFields(KEY)?.fit
  return SHEET_FITS.find((choice) => choice.value === fit)?.value ?? USUAL
}

/** A way as it comes into use: handed to the stage's own value (src/scene/stage/sheets/sheetFit.ts), which no window need load. */
function toStage(fit: SheetFit): void {
  fitSheetsToOwnShapes(fit === 'own')
}

// The browser's memory is read once, as the page loads: the stage has this person's answer before its first frame.
toStage(kept())

/** The way in use: the ONE reader for Settings and for whoever draws by the choice. */
export function sheetFit(): SheetFit {
  return sheetsFitOwnShapes() ? 'own' : 'whole'
}

/** Tells a reader of the choice whenever it changes; the answer ends the telling. */
export function onSheetFitChange(reader: () => void): () => void {
  readers.add(reader)
  return () => readers.delete(reader)
}

/** The way in use, for a component that draws by it: drawn again when the choice changes. */
export function useSheetFit(): SheetFit {
  return useSyncExternalStore(onSheetFitChange, sheetFit)
}

/** Whoever draws by the choice hears that it changed. */
function tell(): void {
  for (const reader of [...readers]) reader()
}

// A second window of this browser follows a choice made in the first: the browser tells every other window which
// key changed (none when all it kept was cleared), never the window that wrote. What is kept is read anew.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', ({ key }) => {
    if (declaredKey(key) !== KEY && key !== null) return
    toStage(kept())
    tell()
  })
}

/** The choice from now on, at once: kept while every sheet fits the whole drawing, nothing kept once each fits its own shapes, and whoever draws by it is told. */
export function chooseSheetFit(fit: SheetFit): void {
  if (fit === sheetFit()) return
  toStage(fit)
  if (fit === USUAL) removeItem(KEY)
  else saveJson(KEY, { fit })
  tell()
}

/** Whether the choice is the one the app opens with. */
export function sheetFitAtDefault(): boolean {
  return sheetFit() === USUAL
}

/** Back to each sheet around its own shapes: nothing is kept in this browser any more. */
export function resetSheetFit(): void {
  chooseSheetFit(USUAL)
}
