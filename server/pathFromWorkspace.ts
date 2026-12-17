import path from 'node:path'
import { showWhole } from '../src/api/fields'

/** What a message says where the system names the workspace folder itself. */
const THE_FOLDER = 'the workspace folder'

/**
 * A message as it leaves the server: a file inside the workspace is named by its path from the workspace folder
 * on ("a.superglass.json", ".history/a/3.json"), and the folder itself by what it is. The system names a file
 * that it could not use from the root of the disk, which tells whoever asked where the workspace lies on the
 * machine: the person at the server knows the folder.
 */
export function fromWorkspaceOn(said: string, dir: string): string {
  // The folder is taken where a path begins with it, never inside a longer path or a longer name, and with it the separator before what lies inside.
  const folder = new RegExp(`(?<![\\w./\\\\-])${dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\${path.sep}|(?![\\w.-]))`, 'g')
  return said.replace(folder, (_, separator: string) => (separator === '' ? THE_FOLDER : ''))
}

/** A path from the root of the disk as a text names one: its folders may hold spaces, its last name holds none. An address of the web is no such path. */
const FROM_THE_ROOT = path.sep === '/' ? /(?<![\w.:/-])\/(?:[^/'"\n]+\/)+([^\s/'"()]+)/g : /(?<![\w.])[A-Za-z]:\\(?:[^\\'"\n]+\\)+([^\s\\'"()]+)/g

/** The most letters of a failure's text that are read and said: what is longer is cut there, so that no text holds the server by its length. */
export const SAID_MOST = 4000

/** A text cut to `SAID_MOST` letters, with no half of a pair at its end and the mark of the cut after it. */
function within(said: string): string {
  if (said.length <= SAID_MOST) return said
  const last = said.charCodeAt(SAID_MOST - 1)
  return `${said.slice(0, last >= 0xd800 && last <= 0xdbff ? SAID_MOST - 1 : SAID_MOST)}…`
}

/** A file's address as a program may write a path ("file:///opt/…"), read as the path that it holds. */
const asPath = (said: string): string => said.replace(/\bfile:\/\/(?=\/)/g, '')

/**
 * A text that names a file of the machine in words of its own, with no field that says which (a browser that
 * is not installed, the module that asked for a package), as it leaves the server: each path from the root of
 * the disk is said by its last name.
 */
export function byLastName(said: string): string {
  return asPath(within(said)).replace(FROM_THE_ROOT, '$1')
}

/**
 * A failure for a line of the server's own log, which the person at the server reads on its terminal: its text
 * whole, with every path from the root of the disk, cut at `SAID_MOST` letters; on one line between quotes, with
 * each line break and each mark that a terminal obeys written out.
 */
export function wholeForLog(failure: unknown): string {
  return showWhole(within(failure instanceof Error ? failure.message : String(failure)))
}

/**
 * What a failure says as it leaves the server: a file inside the workspace from the workspace folder on, and a
 * file outside it (the server's own folder, a scratch folder) by its name alone, since where it lies is the
 * machine's too: first the files that the system names in the failure's fields, then whatever path the text still holds.
 */
export function failureFromWorkspaceOn(error: unknown, dir: string): string {
  if (!(error instanceof Error)) return byLastName(fromWorkspaceOn(asPath(within(String(error))), dir))
  const named = [(error as NodeJS.ErrnoException).path, (error as { dest?: unknown }).dest].filter((file): file is string => typeof file === 'string' && path.isAbsolute(file))
  return byLastName(named.reduce((said, file) => said.replaceAll(file, () => path.basename(file)), fromWorkspaceOn(asPath(within(error.message)), dir)))
}
