import { MAX_TABS } from '../../docTabs/tabs'
import { inMarks } from '../../extend/format'
import { formatCount } from '../../factory/words'

/**
 * Every sentence of "Open a factory folder": the command's title, the window's own words and what is said once
 * a folder is drawn. What the server says of a folder (why one was not counted or listed, why one is refused)
 * is shown cleaned and bounded by the asking and is not written here.
 */

export const OPEN_FOLDER_TITLE = 'Open a factory folder (Open Factory Spec)…'

export const WINDOW_TITLE = 'Open a factory folder'
/** What a factory folder is and where its drawing lands: as a file that a person opens does (src/docTabs/landing.ts). */
export const WHAT_A_FOLDER_IS = `A factory folder is a folder with a factory.yaml at its top. Opening one changes nothing in the folder. Its drawing opens in a new tab, unless the tab in front is empty and unchanged or ${MAX_TABS} tabs are open: then it takes the tab in front.`
export const LOOKING = 'Looking for factory folders…'
export const NO_LIST = 'The list of factory folders did not come. Close this window and open it again.'
export const NOT_DRAWN = 'No answer came, so nothing was drawn. Try again.'

/** Where a folder goes, under the rows of those that are there. `path`: the folder `open-factory` of the workspace, as the server says it. */
export const whereSaid = (path: string): string => `These folders are in ${path}. Copy another one there and open this window again to see it.`

/** How many files of a folder are read; the server says in a sentence of its own why a folder has no count. */
export const filesSaid = (files: number | null): string => (files === null ? 'files not counted' : files === 1 ? '1 file' : `${formatCount(files)} files`)

export const drawingSaid = (name: string): string => `Drawing ${inMarks(name)}…`

/** Why what the server answered is on no tab: the reader of a diagram's file refused it, in its own words. */
export const notOpenedSaid = (name: string, why: string): string => `The drawing of ${inMarks(name)} could not be opened: ${why}`

/** Which folder the drawing was made from, and what it holds: the reader of a file has said by then that it is open. */
export function drawnFromSaid(folder: string, { shapes, lines }: { shapes: number; lines: number }): string {
  return `Drawn from the factory folder ${inMarks(folder)}: ${shapes === 1 ? '1 shape' : `${formatCount(shapes)} shapes`} and ${lines === 1 ? '1 line' : `${formatCount(lines)} lines`}.`
}
