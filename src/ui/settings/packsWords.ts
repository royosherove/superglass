import { counted } from '../../extend/packs/leftSays'
import { NAME } from '../../name.mjs'

/** The words of the tab "Icon packs" of the dialog "Settings" (./PacksTab.tsx). */

/** The heading over what the app brings by itself. */
export const COMES_WITH = `Comes with ${NAME.display}`

/** The group under it: the sets that the chooser of icon sets offers. */
export const ICON_SETS = 'Icon sets'

/** A folder as a row names it: its name, and the slash that tells it from a file. */
export const folderSays = (name: string): string => `${name}/`

/** What a row says a pack of shapes holds: "9 shapes". */
export const shapesSay = (count: number): string => counted(count, 'shape')

/** The line that folds the packs of shapes: "217 shapes in 21 packs". */
export const shapesInPacks = (shapes: number, packs: number): string => `${shapesSay(shapes)} in ${counted(packs, 'pack')}`
