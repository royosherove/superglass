import { OBEYED } from '../../../src/api/fields'
import { cleanName } from '../../../src/files/table'
import { guide } from '../../../src/fromFile/draft/guide'
import { tailOps } from '../../../src/fromFile/draft/tail'
import { chatQuestion } from '../../../src/fromFile/question'

/**
 * WHAT AN AGENT OF THE CHAT IS TOLD UNDER THE ONE TEXT FILE OF A MESSAGE: how to draw that file as a new diagram
 * with its note, if the message asks for a drawing. The agent reads the file itself and tells what was asked:
 * nothing here opens a file or reads a word of the message.
 */

/** A file of a message as these lines need it: the name that the chat keeps, and whether the check of the message found that it can be handed as plain text. Both are left out of a file that comes with its place alone. */
export interface FileToDraw {
  name?: string
  plainText?: boolean
}

/** The two braces, and the four marks that look like one: the wide pair (U+FF5B, U+FF5D) and the small pair (U+FE5B, U+FE5C). */
const BRACES = [0x7b, 0x7d, 0xff5b, 0xff5d, 0xfe5b, 0xfe5c].map((point) => String.fromCodePoint(point))

/**
 * Whether the block can say this name: it holds no brace, no mark that looks like one, and no mark that the
 * list of the files writes out by its number (`OBEYED`, src/api/fields.ts). The operations of the block are
 * handed over to the letter with the name in them, and what stands in braces there is the agent's to fill in:
 * so the only braces of a block are the app's own, and the name in it holds no mark that the list writes out.
 */
export function theBlockCanSay(name: string): boolean {
  return !BRACES.some((brace) => name.includes(brace)) && name.search(OBEYED) === -1
}

/**
 * The name that the lines on drawing a file say for the files of a message, or null where they are not told:
 * the message has exactly one file, that file is plain text and the block can say its name (`theBlockCanSay`).
 * The name is the one a stored file gets (`cleanName`), the same in the name of the drawing and on the note:
 * the name of a drawing has a bound. The one place that decides whether a turn is told to draw a file.
 */
export function drawnName(files: readonly FileToDraw[]): string | null {
  const [file] = files
  if (files.length !== 1 || file.plainText !== true || file.name === undefined) return null
  const name = cleanName(file.name)
  return theBlockCanSay(name) ? name : null
}

/**
 * The lines under the list of the files of a message, or none: an empty line and the head of the chat
 * (src/fromFile/question.ts), where the files have a name to draw (`drawnName`). The drawing keeps no shape of
 * the file, so its note says that the file is not kept.
 */
export function drawLines(files: readonly FileToDraw[]): string[] {
  const name = drawnName(files)
  return name === null ? [] : ['', ...chatQuestion(name, tailOps({ name, card: null, cut: null, sentAnyway: false }), guide())]
}
