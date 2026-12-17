import type { ImportFormat } from '../format'
import { head } from './head'
import { DOT_LIMITS } from './limits'

/** DOT's row of the list: a graph of Graphviz, told by how its text begins, and by the ending of its name where the text tells nothing. */
export const dot = {
  word: 'dot',
  name: 'DOT',
  article: 'a',
  thing: 'graph',
  counted: 'shapes and zones together',
  endings: ['.gv', '.dot'],
  nameTells: true,
  type: 'text/plain',
  heldAs: (type) => type === 'text/vnd.graphviz',
  head,
  fileBytes: DOT_LIMITS.fileBytes,
  part: ['graph', 'graphs'],
  plainText: true,
  fences: ['dot', 'graphviz'],
  keywords: 'dot graphviz gv',
  load: () => import('./index'),
} as const satisfies ImportFormat
