import { existsSync } from 'node:fs'
import path from 'node:path'
import { manifestOf } from '../paths'

/**
 * The npm that came with the Node that runs the app, and what npm is handed of the environment.
 *
 * npm is taken only where it stands beside that Node: never by the PATH, never by a variable, never by a file
 * that is named npm. Nothing here starts it.
 */

/** Where npm lies from the folder of Node: one folder up and under `lib/node_modules` on Unix, under `node_modules` in that folder on Windows. */
const npmFolder = (node: string, windows: boolean): string => path.join(path.dirname(node), ...(windows ? [] : ['..', 'lib']), 'node_modules', 'npm')

/**
 * The whole path of npm's command line beside a Node, or null where none stands there. `node` is the real path
 * of that Node, with its links followed. A folder counts only where its package.json is named npm.
 */
export function npmCliBeside(node: string, windows: boolean): string | null {
  const folder = npmFolder(node, windows)
  const cli = path.join(folder, 'bin', 'npm-cli.js')
  return manifestOf(folder)?.name === 'npm' && existsSync(cli) ? cli : null
}

/**
 * The variables that npm is handed, and no other: the home and the folder for temporary files, by the names that
 * each system gives them; what Windows needs before a program can open a connection; and the file of further
 * certificates that the check for a newer version trusts as well.
 */
const HANDED = ['HOME', 'TMPDIR', 'USERPROFILE', 'TEMP', 'TMP', 'APPDATA', 'LOCALAPPDATA', 'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'NODE_EXTRA_CA_CERTS']

/**
 * The environment that npm is handed, out of the one that is given: the variables of the list alone. No setting
 * of npm, no key, no PATH and no option of Node is among them, and what is held back is said nowhere.
 */
export function npmEnvironment(env: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(Object.entries(env).flatMap(([name, value]) => (value !== undefined && HANDED.includes(name.toUpperCase()) ? [[name, value]] : [])))
}
