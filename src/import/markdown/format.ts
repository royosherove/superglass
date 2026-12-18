import type { ImportFormat } from '../format'
import { MARKDOWN_LIMITS } from './limits'

/** The endings of a Markdown file. Any folder holds such files, so they open no path: they tell the format and Open offers them. */
const ENDINGS = ['.md', '.markdown'] as const

/**
 * Markdown's row of the list of import formats: a file whose fenced blocks may hold a diagram of another format
 * of the list. It has no ending of its own. A drop opens it only where it came alone, and keeps it as the file
 * it is, with no word of the import, where no block opens.
 */
export const markdown = {
  word: 'markdown',
  name: 'Markdown',
  article: 'a',
  thing: 'diagram',
  counted: 'shapes and zones together',
  endings: [] as readonly string[],
  nameTells: true,
  toldAlso: ENDINGS,
  alsoOffered: ENDINGS,
  type: 'text/plain',
  heldAs: (type) => type === 'text/markdown',
  fileBytes: MARKDOWN_LIMITS.fileBytes,
  part: ['diagram', 'diagrams'],
  plainText: true,
  aloneInADrop: true,
  quietWhenKept: true,
  // Not the format's name: in the command list that word leads to the commands that write Markdown.
  keywords: 'fenced',
  load: () => import('./index'),
} as const satisfies ImportFormat
