import path from 'node:path'
import { MOST_FILES, stemOf } from '../src/api/namesOfMany'
import type { Inside } from '../src/api/namesOfMany'
import { CliError, EXIT } from './errors'
import { pathInMarks } from './pathSaid'
import { isReadAsInstructions } from './readAsInstructions'

/**
 * The files of one command over several diagrams: their names are those of every export of several
 * (`stemOf` of src/api/namesOfMany.ts), and none is one that agent programs read as their instructions.
 */

export { isReadWhole, MOST_FILES, namesTaken } from '../src/api/namesOfMany'
export type { Inside } from '../src/api/namesOfMany'

/** The name of the file of a drawing, or of a diagram inside it. `extension` has no dot. */
export function fileNameOf(drawing: string, inside: Inside | null, extension: string): string {
  const stem = stemOf(drawing, inside)
  return `${stem}${isReadAsInstructions(`${stem}.${extension}`) ? '-diagram' : ''}.${extension}`
}

/** Refuses a run of more files, or of more of what else it is asked for, than one command makes. @throws CliError (exit 4) */
export function refuseTooMany(count: number, what = 'files'): void {
  if (count > MOST_FILES) throw new CliError(`That is ${count} ${what}, and one run makes ${MOST_FILES} at the most. Name fewer diagrams.`, EXIT.refused)
}

/** Where a file of the run lies: under its name in the folder, and nowhere else. */
export function inFolderOf(folder: string, name: string): string {
  const where = path.join(folder, name)
  if (path.dirname(where) !== path.resolve(folder)) throw new CliError(`${pathInMarks(name)} is not the name of a file, so nothing was written.`, EXIT.refused)
  return where
}
