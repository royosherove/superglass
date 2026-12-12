import { fileNamesRead } from '../../model/fileEnds'
import { isMark, markWritten } from '../../model/formatMarks'
import { TECH } from '../../name.mjs'
import { textSum } from './sum'
import type { ScaffoldFile } from './types'

/**
 * THE MARK FILE of a starter (docs/scaffold.md, "The mark"): it names every other file with the sum of the text
 * the maker gave it, so that a second writing knows its own earlier copy and keeps what a person changed.
 */

/** The two files of a starter whose names are spelled with the technical word, each by its path from the starter's folder. */
export interface StarterNames {
  markFile: string
  drawingFile: string
}

/** The names under which a starter is known: one pair for each word of the declaration, today's first. */
export const NAMES_READ: readonly StarterNames[] = fileNamesRead('drawing', 'docs/drawing').map((drawingFile, at) => ({ markFile: TECH.starterMark.read[at], drawingFile }))

/** The names of a new starter: the pair of the word that the mark file's name is written with. */
export const NAMES_WRITTEN: StarterNames = NAMES_READ[TECH.starterMark.read.indexOf(TECH.starterMark.written)]

const MADE_BY = markWritten('starter')
const FORM = 1

export interface StarterMark {
  /** The drawing's name. */
  drawing: string
  /** Every other file of the starter by its path, with the sum of the maker's text. */
  files: Record<string, string>
}

/**
 * The names of a starter that lies in a folder: its mark file as the folder has it, and its drawing's file as the
 * mark file names it. Where the mark file names no drawing, it is the drawing of the mark file's own word, and a
 * new starter's where no word spells the mark file's name.
 */
export function namesKept(markFile: string, mark: StarterMark): StarterNames {
  const named = NAMES_READ.find((names) => Object.hasOwn(mark.files, names.drawingFile))
  const ofItsWord = NAMES_READ.find((names) => names.markFile === markFile)
  return { markFile, drawingFile: (named ?? ofItsWord ?? NAMES_WRITTEN).drawingFile }
}

/** Whether two starters have the same two names. */
export const sameNames = (one: StarterNames, other: StarterNames): boolean => one.markFile === other.markFile && one.drawingFile === other.drawingFile

/** The mark of a list of files as the maker gives them. */
export function markOf(drawing: string, files: ReadonlyArray<Pick<ScaffoldFile, 'path' | 'text'>>): StarterMark {
  return { drawing, files: Object.fromEntries(files.map((file) => [file.path, textSum(file.text)])) }
}

export function markText(mark: StarterMark): string {
  return `${JSON.stringify({ madeBy: MADE_BY, form: FORM, drawing: mark.drawing, files: mark.files }, null, 2)}\n`
}

/** A mark file's text read back; null for anything that is not a starter's mark. */
export function readMark(text: string): StarterMark | null {
  let read: unknown
  try {
    read = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof read !== 'object' || read === null) return null
  const { madeBy, drawing, files } = read as Record<string, unknown>
  if (!isMark('starter', madeBy) || typeof files !== 'object' || files === null || Array.isArray(files)) return null
  const sums = Object.entries(files).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
  return { drawing: typeof drawing === 'string' ? drawing : '', files: Object.fromEntries(sums) }
}
