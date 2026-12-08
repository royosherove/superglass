import { saidAlone } from '../../drop/words'
import { isPicture } from '../../files/kinds'
import { entryOf } from '../../files/table'
import type { DocFile } from '../../files/table'
import { kindOf, sizeWords } from '../../files/words'
import type { ArchDocument, NodeItem } from '../../model/types'

/**
 * A file shape: an image shape that names a file of the drawing which is no picture (a PDF, a text, a 3D model).
 * It shows a page with the word of its kind and gives the file back. A stored picture is a picture, not one. Pure.
 */
export function isFileShape(doc: Pick<ArchDocument, 'files'>, node: NodeItem): boolean {
  const file = entryOf(doc, node.file)
  return node.kind === 'image' && file !== undefined && !isPicture(file.type)
}

/**
 * What the panel says of a shape's file: its name as a sentence says the one file that it names, with what the
 * file is where it is no picture, and its size. Between its marks a name that says a kind and a size of its own
 * does not read as the panel's.
 */
export const factsSaid = (file: DocFile): string => `${saidAlone(file.name, 'file')}${isPicture(file.type) ? '' : ` (${kindOf(file.type)})`}, ${sizeWords(file.bytes)}`
