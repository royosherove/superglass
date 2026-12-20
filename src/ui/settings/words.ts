/**
 * The words of the dialog "Settings" that are no part's own: each stands here once, for the dialog, its command
 * and whatever leads to it.
 */

/** The dialog's name. */
export const SETTINGS = 'Settings'

/** The command that opens it: a row that opens a dialog ends in an ellipsis. */
export const SETTINGS_TITLE = `${SETTINGS}…`

/** The last line of the tab “Look”: what the Design tab holds for a drawing, beside what this tab sets. */
export const DRAWINGS_OWN_LOOK = 'A drawing’s canvas, grid and icon set are in the Design tab, with nothing selected.'

/** The tabs across its top: the first holds what a person changes more than once, with the mouse and the card of a shape under it, and no narrower word names the four; the others are one bare word each, a word the app has for the same thing elsewhere (a tab of “Options…”, a menu, the row “Pack” of “Extend Superglass”). */
export const TAB_GENERAL = 'General'
export const TAB_LOOK = 'Look'
export const TAB_AGENT = 'Agent'
export const TAB_PACKS = 'Packs'

/**
 * The two headings of the tab “Look” that hold parts behind them: the choices that are set once and then left
 * (./tabs.ts). Each says once what its parts share, so that no heading behind it says it again: where they show,
 * and whose they are.
 */
export const THE_3D_VIEW = '3D view'
export const THIS_DRAWING = 'This drawing'

/** The title of the command that opens Settings at the two text sizes behind “This drawing”: it says which of the parts behind that heading the row leads to (./commands.ts). */
export const TEXT_SIZES_IN_DRAWING = 'Text sizes in this drawing'

/** The title of the command that opens Settings at “This drawing”: beside “Settings…” in the File menu it says which of the two it is (./commands.ts). */
export const SETTINGS_FOR_THIS_DRAWING = `${SETTINGS} for this drawing`

/** The first line behind “This drawing”: its parts alone are kept in the drawing’s file and not in this browser, so Undo takes a change back and the reset of the foot does not. */
export const SAVED_WITH_THE_DRAWING = 'Saved with the drawing. Undo takes a change back.'

/** On the line of “This drawing”, closed and open: the reset of the foot leaves the choices behind that heading, which are saved with the drawing. */
export const NOT_RESET = 'Not reset'

/** The reset of the foot: its words say what it reaches, the tab that shows and no other. */
export const RESET = 'Reset this tab to defaults'
export const DONE = 'Done'

/** Said in the foot while Settings waits to close: the parts are keeping what was typed, for longer than a blink. */
export const KEEPING = 'Keeping what you typed…'

/** The blink: a keep that is answered within it shows nothing new before Settings closes. */
export const SAYS_KEEPING_AFTER_MS = 400

/** Said beside the reset, once and politely, after it was pressed. */
export const DEFAULTS_ARE_BACK = 'The defaults are back.'

/** Said there instead while a choice that the reset leaves is not the usual one: the sentence above would read as if that choice went back too. */
export const BACK_EXCEPT_DRAWING = 'Back, except this drawing.'

/** The button beside the heading "Mouse" of the shortcuts sheet. */
export const CHANGE_IN_SETTINGS = `Change these in ${SETTINGS}`
