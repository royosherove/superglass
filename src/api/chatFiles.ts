import { withoutTagMarks } from '../model/line'
import { UNSEEN } from './factoryText'

/**
 * The files a message of the app's own chat is about (docs/agent.md): how many one message names, and what a
 * chat's record says of each, which is its name and never where it lies. The page and the server read the bound
 * and the name here: neither writes one of its own.
 */

/** How many files one message names. */
export const FILES_A_MESSAGE = 8
/** The most of a name that is kept: what a file system takes for one. */
const MOST_FILE_NAME = 255
/** A break of the line that is no control character. */
const LINE_BREAK = /[\u2028\u2029]/g

/**
 * The name of a file as a record says it: the last part of its path, by either mark that parts a path on any
 * system, with no unseen mark and no break of the line, cut to a length. Its blanks are its own.
 */
export function fileName(written: string): string {
  return cleaned(written.split(/[/\\]/).at(-1) ?? '')
}

/** A name with no unseen mark, no mark of the tag block and no break of the line, cut to a length. */
function cleaned(name: string): string {
  return Array.from(withoutTagMarks(name.replace(UNSEEN, '').replace(LINE_BREAK, ''))).slice(0, MOST_FILE_NAME).join('')
}

/**
 * The name of a file as the page shows and says it, from its whole path. A path that begins with a slash or with
 * "~" lies on a Mac or on Linux, where a backslash is a letter of a name: the name is what stands after the last
 * slash. Any other path (a drive's letter, a share) is a Windows one, parted by either mark.
 */
export function fileNameOfPath(path: string): string {
  return /^[/~]/.test(path) ? cleaned(path.slice(path.lastIndexOf('/') + 1)) : fileName(path)
}

/**
 * The names a record holds of a message's files, read as a stranger's text: texts alone, each made a name anew,
 * so that what was planted as a path gives its last part, and at most as many as a message takes: no entry is
 * read after the last name that is kept.
 */
export function fileNamesRead(value: unknown): string[] {
  const names: string[] = []
  for (const entry of Array.isArray(value) ? value : []) {
    const name = typeof entry === 'string' ? fileName(entry) : ''
    if (name !== '') names.push(name)
    if (names.length === FILES_A_MESSAGE) break
  }
  return names
}
