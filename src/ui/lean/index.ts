/*
 * The simple UI's (UI-v2's) two lines of words, and the one way into this folder: the app reaches it through
 * its door alone (src/app/leanFolder.ts), which fetches it when it is first wanted. The sheet rides with it.
 */
import './lean.css'
import { folderHasCome } from '../chrome/leanStands'
import { startAwsDoorWatch } from './awsDoorWatch'
import { startHearer } from './hearer'
import { startLeanCommands } from './leanCommands'
import { startLetsGo } from './letsGo'
import { startPlacesKeep } from './placesKeep'
import { startSimpleWords } from './simpleWords'
import { startToolLineFault } from './toolLineFault'

// The hearer of the place line's voice starts as this file loads, and lives to the page's end; then the first
// download is told that the folder has come: from that instant the place line can speak.
startHearer()
folderHasCome()
// The simple UI's own commands follow the choice of interface from here on.
startLeanCommands()
// Who keeps the places looks at once, and from here on as every turn ends.
startPlacesKeep()
// Escape's door is laid: from here on a press says what it let go, and closes the panel and the page last.
startLetsGo()
// A sentence that is read outside the two lines (a command's second line, a part's own note) is said in the simple UI's words from here on.
startSimpleWords()
// A tool line that fails is taken out of the window: from here on that is said, once for each fault.
startToolLineFault()
// No door of AWS stands where none can: none through a switch of the interface, and none while the interface is hidden.
startAwsDoorWatch()

export { FootLine } from './FootLine'
export { PlaceLine } from './PlaceLine'
export { SheetHead } from './SheetHead'
export { ToolLine } from './ToolLine'
export { TopLine } from './TopLine'
