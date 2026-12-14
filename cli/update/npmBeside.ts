import { existsSync } from 'node:fs'
import path from 'node:path'
import { withoutKeys } from '../../server/agent/harnesses'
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

/** A variable that npm reads as a setting of its own, in any case of its letters. */
const OF_NPM = /^npm_/i

/**
 * The environment that npm is handed: the one that it is given, without the settings of npm and without the
 * keys (`withoutKeys`). What is held back is said nowhere.
 */
export function npmEnvironment(env: NodeJS.ProcessEnv): Record<string, string> {
  return withoutKeys(Object.fromEntries(Object.entries(env).filter(([name]) => !OF_NPM.test(name))))
}
