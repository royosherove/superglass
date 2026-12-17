import { FORMAT } from '../../drawio/firstElement'
import { FILE_LIMITS } from '../../files/limits'
import type { ImportFormat } from '../format'

/** draw.io's row of the list: facts alone. It names no head and no reader: such a file is told by its first element and read by its own reader. */
export const drawio = {
  word: 'drawio',
  name: FORMAT,
  article: 'a',
  thing: 'diagram',
  counted: 'shapes, groups and extra layers together',
  endings: ['.drawio', '.dio'],
  nameTells: false,
  alsoOffered: ['.xml'],
  type: 'application/xml',
  fileBytes: FILE_LIMITS.file,
  part: ['page', 'pages'],
  plainText: false,
  keywords: 'drawio draw.io',
} as const satisfies ImportFormat
