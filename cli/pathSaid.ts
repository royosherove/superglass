import { show, showLines } from '../src/api/fields'

/**
 * A file or a folder named in what the command line says. A path is said whole, so that a person reads which
 * file it is: but only where it can be a path at all. Where a path belongs a megabyte can be typed, with line
 * breaks and a terminal's escapes in it: that is named as a refusal names any text.
 */

/** The longest path that a system takes (Linux; the others take less). */
export const LONGEST_PATH = 4096

/** Whether a text can be a path: no longer than a system takes, on one line, with no mark that a message writes out. */
export function isPath(written: string): boolean {
  return written.length <= LONGEST_PATH && !/[\n\t]/.test(written) && showLines(written) === written
}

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
