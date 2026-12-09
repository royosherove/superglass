import { TECH } from '../name.mjs'

/**
 * The endings of the files whose names follow the technical word of the declaration. A file is read under the
 * ending of today's word and of every earlier one, and keeps the ending that it has; a new file gets the ending
 * that the declaration writes. No other module asks which endings are read.
 */

/** The kinds of file whose ending follows the technical word. */
export type FileKind = 'drawing' | 'run' | 'extension'

/** How a name is held against an ending: letter for letter, or whatever its capitals. */
export type Capitals = 'to the letter' | 'in any capitals'

/** The two parts of a file's name: what stands before its ending, and the ending as the name has it. */
export interface FileNameParts {
  stem: string
  end: string
}

/** The two parts of the name of a file of a kind, or nothing where the name has none of the endings that are read. */
export function fileNameParts(kind: FileKind, name: string, capitals: Capitals = 'to the letter'): FileNameParts | undefined {
  const endOf = (length: number): string => (capitals === 'in any capitals' ? name.slice(-length).toLowerCase() : name.slice(-length))
  const ending = TECH[kind].read.find((one) => endOf(one.length) === one)
  return ending === undefined ? undefined : { stem: name.slice(0, -ending.length), end: name.slice(-ending.length) }
}

/** The name of a new file of a kind: the stem with the ending that is written. */
export function fileNameWritten(kind: FileKind, stem: string): string {
  return `${stem}${TECH[kind].written}`
}

/** The names under which a file of a kind is looked for: the stem with every ending that is read, today's first. */
export function fileNamesRead(kind: FileKind, stem: string): string[] {
  return TECH[kind].read.map((end) => `${stem}${end}`)
}

/** The ending that a new file of a kind gets, with its dot. */
export function fileEndWritten(kind: FileKind): string {
  return TECH[kind].written
}

/** Every ending under which a file of a kind is read, today's first, each with its dot. */
export function fileEndsRead(kind: FileKind): readonly string[] {
  return TECH[kind].read
}
