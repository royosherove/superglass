/**
 * The words of the commands about a copy of a diagram inside a shape that come with the app: their titles, and why
 * one cannot run. What their windows say comes with the windows (./putCopySaid.ts).
 */

export const PUT_COPY = 'diagram.putCopy'
export const UPDATE_COPY = 'diagram.updateCopy'

export const PUT_TITLE = 'Put a copy of a diagram here…'
export const PUT_HINT = 'A diagram of your workspace goes inside the selected shape'
export const PUT_KEYWORDS = 'insert import existing workspace reuse nest embed sub-diagram subdiagram'
export const UPDATE_TITLE = 'Bring the copy up to date…'
export const UPDATE_HINT = 'Shows what is new in the original before anything is changed'
export const UPDATE_KEYWORDS = 'update refresh sync original newer behind workspace inside'
export const SELECT_ONE_SHAPE = 'Select one shape first'
export const NO_COPY_HERE = 'Select a shape with a copy inside, or open the copy'
/** Why neither command runs on a page that no server of the app gave out: the diagrams are in the server's folder. */
export const NEEDS_WORKSPACE = 'Needs a workspace: this page has no local server behind it'
