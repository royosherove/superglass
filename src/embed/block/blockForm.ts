import { TECH } from '../../name.mjs'

/**
 * The form of the block that shows a diagram in a page of a person's own: an element of one class whose one
 * attribute holds a JSON object, and after it a script line that names the viewer. The object holds the
 * diagram, exactly as a diagram's file holds it, and beside it the options that are set (blockOptions.ts) and the
 * letters of the font of its brand, where it has one (blockFonts.ts).
 */

/** The class of the element: `written` in a new block, and `read` with every word that the app's files were ever spelled with. */
export const BLOCK_CLASS = TECH.embedClass

/** The attribute that holds the object, written and read like the class. */
export const BLOCK_ATTRIBUTE = TECH.embedAttribute

/** The key of the diagram in the object. */
export const DIAGRAM_KEY = 'diagram'

/**
 * The longest text of the attribute that is a block, in characters as the browser hands the attribute over:
 * 2 MB. A block made by `makeBlock` is plain ASCII, so there a character is a byte. A longer text is refused
 * before any of it is read. This number only ever goes up: a page that shows today must show after every release.
 */
export const BLOCK_BOUND = 2 * 1024 * 1024
