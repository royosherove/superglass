import { withCanvasRun } from '../../model/fillRun'
import type { ArchDocument, Color, DocSettings } from '../../model/types'

/** The two ends of a canvas that runs: from pine into chalk. */
export const PINE: Color = '#1d4a3c'
export const CHALK: Color = '#f3efe2'

/** Settings with a canvas that runs from pine into chalk, upward: their background becomes the middle. */
export function canvasRuns(settings: DocSettings): DocSettings {
  return withCanvasRun(settings, { from: PINE, to: CHALK, direction: 'up' })
}

/** The same drawing on a canvas that runs from pine into chalk. */
export function onACanvasThatRuns(doc: ArchDocument): ArchDocument {
  return { ...doc, settings: canvasRuns(doc.settings) }
}

/** The same drawing on a canvas in the one colour that stands for pine into chalk, with no word of a run. */
export function onTheMiddle(doc: ArchDocument): ArchDocument {
  return { ...doc, settings: { ...doc.settings, background: canvasRuns(doc.settings).background } }
}

/** The same drawing with these words laid on its settings as they are, whatever they are: a drawing built in memory. */
export function withSettings(doc: ArchDocument, words: object): ArchDocument {
  return { ...doc, settings: { ...doc.settings, ...words } as DocSettings }
}
