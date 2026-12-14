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
  const last = written.split(/[/\\]/).at(-1) ?? ''
  return Array.from(last.replace(UNSEEN, '').replace(LINE_BREAK, '')).slice(0, MOST_FILE_NAME).join('')
}

/**
 * The names a record holds of a message's files, read as a stranger's text: texts alone, each made a name anew,
 * so that what was planted as a path gives its last part, and at most as many as a message takes.
 */
export function fileNamesRead(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((entry): entry is string => typeof entry === 'string')
    .map(fileName)
    .filter((name) => name !== '')
    .slice(0, FILES_A_MESSAGE)
}
