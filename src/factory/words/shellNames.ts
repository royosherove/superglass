/**
 * What two parts of AI factory's window, and the two parts of a scenario, are called in every sentence that names
 * them. They stand here, below the interface, because a sample's card says one of them and a sample reads no file
 * of the window: src/ui/factory/shellWords.ts puts the window's titles and button names
 * together from them, and a view's second lines, F6, the announcement of a switch and that card do the same. Each
 * is spelled here and nowhere else (src/commands/oldTitles.test.ts counts it). No import: the file is words.
 */

/** The panel under the drawing (earlier "the dock"). */
export const PANEL_UNDER_DRAWING = 'panel under the drawing'

/** The signs of what work waits for (earlier "What work waits for"). */
export const SIGNS_FOR_WAITING = 'signs for waiting work'

/**
 * What the two parts of a scenario are called where a person chooses or reads one (earlier
 * "The lead" and "The load"). Below the interface because the head of a copied story and of its
 * slides names the first, and neither is written by a file of the window (src/factory/story/script.ts,
 * src/export/story/slides.ts).
 */
export const ONE_PIECE = 'One piece of work'
export const ALL_THE_WORK = 'All the work'
