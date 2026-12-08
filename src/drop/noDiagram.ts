/**
 * Whether the whole text of a file is no diagram at all. Asked before a file is opened that only its type or its
 * name call a diagram, since its first bytes did not tell (`tell.ts`): one that is none is kept as a file, like
 * any other file of no known kind. THE READER OF DIAGRAMS ANSWERS (src/model/validate.ts): what a diagram is, is
 * tested there and nowhere here. Pure.
 */
import { DocumentError, parseDocument } from '../model/validate'
import type { DocumentErrorKind } from '../model/validate'

/**
 * The reader's refusals that say a text is no diagram at all: white space alone, text that is not JSON and does
 * not begin as a saved diagram does, JSON of another kind. Every other refusal is of a diagram (one that is
 * damaged, too new, too old or too large), and the opener says which.
 */
const NO_DIAGRAM: readonly DocumentErrorKind[] = ['empty', 'not-json', 'not-a-diagram']

/** Only the kind of the reader's refusal is read: nothing of the text is kept, shown or passed on. */
export function isNoDiagram(text: string): boolean {
  try {
    parseDocument(text)
    return false
  } catch (error) {
    return error instanceof DocumentError && NO_DIAGRAM.includes(error.kind)
  }
}
