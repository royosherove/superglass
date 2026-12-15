/** The words of the command that saves a drawing as a definition file. One place for each sentence. */

export const SAVE_TITLE = 'Save the definition as a file'
export const SAVE_HINT = 'What each slot needs, as YAML, with no product in it'
/** The words that find the command beside its title. */
export const SAVE_KEYWORDS = 'yaml slots export'

/** The sort of file, as the dialog that asks where it goes names it. */
export const FILE_SORT = 'Factory definition'

/** Where the map did not come, nothing is written. */
export const MAP_DID_NOT_COME = 'The definition was not saved: the list of what a slot can be did not load. Check the connection, then save it again.'

/** Where the drawing holds something that the writer cannot read (a fact that is no text), nothing is written. */
export const NOT_READ = 'The definition was not saved: something in this drawing could not be read.'

/** `file` is the file as a sentence names it; `holds` says its slots and forms, and its standing checks where it has one. */
export const savedAs = (file: string, holds: string): string => `Saved the definition as ${file}: ${holds}.`
/** A download is said as saving a run says it: the browser chose where the file went. */
export const downloadedAs = (file: string, holds: string): string => `Downloaded ${file}: ${holds}.`
export const notChanged = (file: string): string => `${file} was not changed. Save the definition again to choose where it goes.`
export const downloadedInstead = (file: string, download: string, holds: string): string => `${file} could not be written, so the definition was downloaded as ${download} instead: ${holds}.`
