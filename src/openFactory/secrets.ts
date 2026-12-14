import { HANDED_MOST } from '../fromFile/bounds'
import { seemsSecret } from '../fromFile/secrets'
import type { OpenedFile } from './model'

/**
 * Whether a file of a factory folder looks like it holds a secret. A drawing keeps the files of its folder and
 * a drawing is sent to other people, so a folder with such a file is not read. A help and no promise, as the
 * screen itself says (src/fromFile/secrets.ts): it knows some forms of a secret, not all.
 */

/** The file, the line where its text shows it (none where the file's name alone says it) and what it looks like. NEVER the value. */
export interface LooksSecret {
  file: string
  line: number | null
  looks: string
}

/** Bytes that are no text are read as letters all the same: a key in them is a key. */
const decoder = new TextDecoder()

/**
 * How many letters of a line that is longer than a part are read again at the start of its next part, so that
 * what lies across the end of a part stands whole in the next where it has no more letters than this: more
 * than twice the longest form with a bound, an address with a password.
 */
export const PART_OVERLAP = 512

/**
 * A text in parts of as much as the screen reads at a time, each cut after the last line that ends in it. A
 * part in which no line ends is cut where it is full, and the next part begins `PART_OVERLAP` letters before
 * that cut: no line ends in those letters, so the count of lines stays as it is.
 */
function* partsOf(text: string): Generator<string> {
  for (let from = 0; from < text.length; ) {
    const most = text.slice(from, from + HANDED_MOST)
    const more = from + most.length < text.length
    const lineEnd = more ? most.lastIndexOf('\n') : -1
    const part = lineEnd < 0 ? most : most.slice(0, lineEnd + 1)
    yield part
    from += part.length - (more && lineEnd < 0 ? PART_OVERLAP : 0)
  }
}

/**
 * The first file that looks like it holds a secret, or null. Every file is asked whole, and by its last name
 * alone: a skill may be called "aws-credentials". A plain value under a secret's name on a line above does not
 * count here: a scorer lists the names of its secrets above its labels.
 */
export function looksSecret(files: readonly OpenedFile[]): LooksSecret | null {
  for (const { path, bytes } of files) {
    let linesBefore = 0
    for (const part of partsOf(decoder.decode(bytes))) {
      const seems = seemsSecret('', part, false)
      if (seems !== null) return { file: path, line: seems.line === null ? null : linesBefore + seems.line, looks: seems.looks }
      linesBefore += part.split('\n').length - 1
    }
    const named = seemsSecret(path.slice(path.lastIndexOf('/') + 1), '', false)
    if (named !== null) return { file: path, line: null, looks: named.looks }
  }
  return null
}
