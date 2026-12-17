import type { ImportFormat } from '../format'
import { head } from './head'
import { PLANTUML_LIMITS } from './limits'

/** PlantUML's row of the list: a text of diagrams, told by the line that begins its first block, and by the ending of its name where the text tells nothing. */
export const plantuml = {
  word: 'plantuml',
  name: 'PlantUML',
  article: 'a',
  thing: 'diagram',
  counted: 'shapes and zones together',
  endings: ['.puml', '.plantuml', '.pu', '.iuml'],
  nameTells: true,
  type: 'text/plain',
  head,
  fileBytes: PLANTUML_LIMITS.fileBytes,
  part: ['diagram', 'diagrams'],
  plainText: true,
  fences: ['plantuml', 'puml'],
  keywords: 'plantuml puml',
  load: () => import('./index'),
} as const satisfies ImportFormat
