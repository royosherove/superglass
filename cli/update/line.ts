import path from 'node:path'
import { NPM_PACKAGE } from '../../src/name.mjs'
import type { Installed } from '../host/installed'
import { pathInMarks } from '../pathSaid'

/**
 * How a copy of the app is brought to a newer version: the one command to copy, by how the copy came here.
 * Every sentence that gives that command asks here, so that it is written once.
 */

/** What a person is told. */
export interface UpdateWay {
  /** The sentence that stands over the command, or the one sentence where no one command updates the copy. */
  says: string
  /** The command, whole, on one line; null where there is none. */
  line: string | null
  /** The folder that the command is typed in, where it works in that folder alone. */
  folder?: string
}

/**
 * The command that brings a copy to a version, by how the copy came here and where it lies (`root`). The package
 * is named by the whole name under which it is published and the version is the exact one: never a tag, never a
 * range. A copy that npm laid into a project, and a clone, are updated in one folder alone, which is named.
 */
export function updateWay({ installed, version, root }: { installed: Installed; version: string; root: string }): UpdateWay {
  if (installed === 'global') return { says: 'To update, run:', line: `npm install -g ${NPM_PACKAGE}@${version}` }
  if (installed === 'npx') return { says: 'To use it, run:', line: `npx ${NPM_PACKAGE}@${version} start` }
  if (installed === 'release') return { says: `To update this copy, unpack the release archive of ${version} in its place.`, line: null }
  if (installed === 'other') return { says: 'To update this copy, use the tool that installed it.', line: null }
  // npm lays a copy in <project>/node_modules/<scope>/<name>: the project is the folder that holds node_modules.
  const folder = installed === 'source' ? root : path.resolve(root, '..', '..', '..')
  const line = installed === 'source' ? 'git pull && npm install && npm run build' : `npm install ${NPM_PACKAGE}@${version}`
  return { says: `To update, run this in ${pathInMarks(folder)}:`, line, folder }
}
