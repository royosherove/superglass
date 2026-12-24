import type { ImportFormat } from '../format'
import { DEFINITION_BOUNDS, ENDING, FIRST_LINE, YAML_TYPES } from './definitionBounds'

/** Whether a text begins with the first line of a definition file, whole: the line, then a line break or the end of the text. */
function beginsAsSaved(text: string): boolean {
  if (!text.startsWith(FIRST_LINE)) return false
  return text.length === FIRST_LINE.length || text.startsWith('\n', FIRST_LINE.length) || text.startsWith('\r\n', FIRST_LINE.length)
}

/**
 * The row of a definition file, the app's own file of a factory's definition: facts alone. Its first line tells
 * it under any name, and its ending where a comment stands above that line. Any folder holds YAML files, so Open
 * offers them and their ending tells nothing. A drop opens such a file only where it came alone.
 */
export const definition = {
  word: 'definition',
  name: 'factory definition',
  article: 'a',
  thing: 'file',
  counted: 'shapes',
  endings: [ENDING],
  nameTells: true,
  alsoOffered: ['.yaml'],
  type: YAML_TYPES[0],
  heldAs: (type) => YAML_TYPES.includes(type),
  head: beginsAsSaved,
  fileBytes: DEFINITION_BOUNDS.fileBytes,
  part: ['definition', 'definitions'],
  plainText: true,
  aloneInADrop: true,
  keywords: 'definition',
  load: () => import('./index'),
} as const satisfies ImportFormat
