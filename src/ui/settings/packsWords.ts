import type { Pack } from '../../extend/packs/client'
import { counted } from '../../extend/packs/leftSays'
import { NAME } from '../../name.mjs'

/** The words of the tab "Packs" of the dialog "Settings" (./PacksTab.tsx). */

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

/** The heading over the packs of the workspace. */
export { YOUR_PACKS } from '../../extend/packs/yourPacks'

/** The name of the button that copies their folder's whole path. */
export const COPY_FOLDER = 'Copy this folder’s path'

/** Said in place of the rows while the workspace has no pack. */
export const NONE_YET = 'None yet.'

/** Said in place of the folder and the rows on a page that no server which reads packs handed out. */
export const NO_SERVER = 'Packs are read by the app’s server, and this page has none behind it.'

/** Said in their place where that server gave no list. */
export const NOT_ANSWERED = 'The packs of this workspace could not be read: the server did not answer.'

/** What the server says of a pack, whole, under the pack's row: why nothing of it is read, else what of it was left. */
export const serverSays = (pack: Pick<Pack, 'faults' | 'left'>): string[] => (pack.faults.length > 0 ? pack.faults.slice(0, 1) : pack.left)

/** The line that ends in the button "My shapes…", while a pack is listed. */
export const PLACE_FROM = 'Place their pictures from'

/** The heading over the icon sets that a person added, and what the row of one that is switched off says. */
export const YOUR_SETS = 'Your icon sets'
export const SWITCHED_OFF = 'switched off'

/** The heading over the ways to add, and each way's line: it ends in the button that does its last step. */
export const ADD_MORE = 'Add more'
export const INSTALL_FROM = 'Packs from a folder on GitHub:'
export const INSTALL_FROM_ADDRESS = 'Install from an address…'
export const ADD_A_PACK = 'A folder of pictures: copy it into the folder of your packs, then'
export const ADD_A_SET = 'An icon set: ask the agent “make me a set of icons like ...”, or'
export const ADD_FROM_FILE = 'Add from a file…'

/** The button at the end of the row of a pack that came from an address: it opens the dialog that installs, with that address in its field. */
export const UPDATE = 'Update…'

/** The last line: it ends in the button that opens the dialog which says how a pack or an icon set is made. The words of File, Extensions. */
export { MAKE_YOUR_OWN } from '../extend/words'

/** The button that asks the server for the packs again, and what it reads while the server is asked. */
export const LOOK_AGAIN = 'Look again'
export const LOOKING = 'Looking'
