import type { ImportFormat } from '../format'
import { toldByHead } from './head'
import { GLIFFY_LIMITS } from './limits'

/** Gliffy's row of the list of formats: facts alone. The reader is loaded when the first such file comes. */
export const gliffy = {
  word: 'gliffy',
  name: 'Gliffy',
  article: 'a',
  thing: 'diagram',
  counted: 'shapes and zones together',
  endings: ['.gliffy'],
  nameTells: true,
  type: 'application/json',
  head: toldByHead,
  fileBytes: GLIFFY_LIMITS.fileBytes,
  part: ['page', 'pages'],
  plainText: true,
  keywords: 'gliffy',
  load: () => import('./index'),
} as const satisfies ImportFormat
