import type { ImportFormat } from '../format'
import { head } from './head'
import { PLANTUML_LIMITS } from './limits'
import { SAID } from './said'

/**
 * PlantUML's row of the list: a text of diagrams, told by the line that begins its first block, and by the ending
 * of its name where the text tells nothing. `.pu` and `.iuml` are offered by Open and tell nothing: such a file
 * is read where its first block begins with its line, and no path that an agent names may end in them.
 */
export const plantuml = {
  word: 'plantuml',
  ...SAID,
  thing: 'diagram',
  counted: 'shapes and zones together',
  endings: ['.puml', '.plantuml'],
  nameTells: true,
  alsoOffered: ['.pu', '.iuml'],
  type: 'text/plain',
  head,
  fileBytes: PLANTUML_LIMITS.fileBytes,
  part: ['diagram', 'diagrams'],
  plainText: true,
  fences: ['plantuml', 'puml'],
  keywords: 'plantuml puml',
  load: () => import('./index'),
} as const satisfies ImportFormat
