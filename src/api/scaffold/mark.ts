import { isMark } from '../../model/formatMarks'
import { textSum } from './sum'
import type { ScaffoldFile } from './types'

/**
 * THE MARK FILE of a starter (docs/scaffold.md, "The mark"): it names every other file with the sum of the text
 * the maker gave it, so that a second writing knows its own earlier copy and keeps what a person changed.
 */

export const MARK_PATH = '.arch3d-starter.json'

const MADE_BY = 'arch3d scaffold'
const FORM = 1

export interface StarterMark {
  /** The drawing's name. */
  drawing: string
  /** Every other file of the starter by its path, with the sum of the maker's text. */
  files: Record<string, string>
}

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
