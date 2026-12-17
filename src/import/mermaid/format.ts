import type { ImportFormat } from '../format'
import { tellsMermaid } from './header'
import { MERMAID_LIMITS } from './limits'

/** Mermaid's row of the list of import formats: facts, and the walk to the header that tells such a file. The reader is loaded when the first such file comes. */
export const mermaid = {
  word: 'mermaid',
  name: 'Mermaid',
  article: 'a',
  thing: 'diagram',
  counted: 'shapes and zones together',
  endings: ['.mmd', '.mermaid'],
  nameTells: true,
  type: 'text/plain',
  head: tellsMermaid,
  fileBytes: MERMAID_LIMITS.fileBytes,
  part: ['diagram', 'diagrams'],
  plainText: true,
  fences: ['mermaid'],
  keywords: 'mermaid mmd flowchart',
  load: () => import('./index'),
} as const satisfies ImportFormat
