import type { ArchDocument, Color, DocSettings } from './types'

/** The words that a canvas says: its colour, its picture with the width of a tile, and its run with the two ends. */
type CanvasWords = Pick<DocSettings, 'background' | 'backgroundPicture' | 'backgroundPictureTile' | 'backgroundDirection' | 'backgroundFrom' | 'backgroundTo'>

/** Where the diagram on the stage says the words of its canvas: the settings of its document, the object itself. */
function canvasOf(doc: Pick<ArchDocument, 'settings'>): CanvasWords {
  return doc.settings
}

/**
 * THE QUESTION OF THE BACKGROUND: the background that the diagram on the stage is drawn on. The answer is the
 * value as the document says it, letter for letter, so a selector of the store that asks here hands on a text
 * and draws again only when that text is another.
 */
export function backgroundOf(doc: Pick<ArchDocument, 'settings'>): Color {
  return canvasOf(doc).background
}

/**
 * The background that the document says in its settings, whichever of its diagrams is on the stage. What is SEEN
 * asks `backgroundOf`; who writes, keeps, compares or lists the word of the document asks here.
 */
export function documentBackground(doc: Pick<ArchDocument, 'settings'>): Color {
  return doc.settings.background
}
