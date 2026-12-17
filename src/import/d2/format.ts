import type { ImportFormat } from '../format'
import { D2_LIMITS } from './limits'

/** D2's row of the list: facts alone. No first bytes tell a D2 file: its name's ending does. */
export const d2 = {
  word: 'd2',
  name: 'D2',
  article: 'a',
  thing: 'diagram',
  counted: 'shapes and zones together',
  endings: ['.d2'],
  nameTells: true,
  type: 'text/plain',
  fileBytes: D2_LIMITS.fileBytes,
  part: ['board', 'boards'],
  plainText: true,
  fences: ['d2'],
  keywords: 'd2',
  load: () => import('./index'),
} as const satisfies ImportFormat
