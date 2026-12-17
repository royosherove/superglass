import type { ImportFormat } from '../format'
import { isExcalidraw, LIBRARY_ENDINGS } from './head'
import { EXCALIDRAW_LIMITS } from './limits'

/** Excalidraw's row of the list. A library of shapes is told by its ending too, so that its reader can say what it is. */
export const excalidraw = {
  word: 'excalidraw',
  name: 'Excalidraw',
  article: 'an',
  thing: 'drawing',
  counted: 'shapes and zones together',
  endings: ['.excalidraw'],
  nameTells: true,
  toldAlso: LIBRARY_ENDINGS,
  type: 'application/json',
  head: isExcalidraw,
  fileBytes: EXCALIDRAW_LIMITS.fileBytes,
  part: ['drawing', 'drawings'],
  plainText: true,
  keywords: 'excalidraw',
  load: () => import('./index'),
} as const satisfies ImportFormat
