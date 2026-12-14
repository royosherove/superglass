import { show } from '../src/api/fields'
import { isPath, LONGEST_PATH } from '../src/api/shellWord'

/**
 * A file or a folder named in what the command line says. A path is said whole, so that a person reads which
 * file it is: but only where it can be a path at all. Where a path belongs a megabyte can be typed, with line
 * breaks and a terminal's escapes in it: that is named as a refusal names any text.
 */

/** Whether a text can be a path, and the longest one: said in src/api/shellWord.ts, which the page reads too, and handed on here. */
export { isPath, LONGEST_PATH }

/** A path as a sentence names it. */
export function pathSaid(file: string): string {
  return isPath(file) ? file : show(file)
}

/** A path as a sentence names it between marks. */
export function pathInMarks(file: string): string {
  return isPath(file) ? `"${file}"` : show(file)
}

/**
 * What a failure says. Node names the file that it could not use whole, between marks of its own ("ENOENT: no
 * such file or directory, open '<the file>'"): here the file is named as `pathSaid` names it.
 */
export function failureSaid(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  const files = [(error as NodeJS.ErrnoException).path, (error as { dest?: unknown }).dest]
  return files.reduce<string>((said, file) => (typeof file === 'string' && !isPath(file) ? said.replace(`'${file}'`, () => show(file)) : said), error.message)
}
