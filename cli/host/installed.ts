import { existsSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { NAME } from '../../src/name.mjs'
import { RELEASE_FACTS } from '../release/plan'
import { cliScript, packageRoot } from '../paths'
import { quoted } from './shellWord'

/**
 * How this installation of Superglass came to this machine: unpacked from a release (it then holds the release's
 * own facts file), or as the repository. The two are typed differently and are put right differently, so
 * a sentence that gives a line to copy asks here which line that is.
 */

export function isRelease(root: string = packageRoot()): boolean {
  return existsSync(path.join(root, RELEASE_FACTS))
}

/** A folder as the disk has it, whichever way it was named: through a link, or with `..` in it. */
function onDisk(folder: string): string {
  try {
    return realpathSync(folder)
  } catch {
    return path.resolve(folder)
  }
}

/** Whether npm takes a folder for a project: npx looks for a command in the nearest such folder above where it is typed. */
const isProject = (folder: string): boolean => existsSync(path.join(folder, 'package.json')) || existsSync(path.join(folder, 'node_modules'))

/**
 * Whether npx finds the repository's command in a folder: the installation's own folder, or one under it with
 * no project of its own on the way up. In such a project npx finds no such command and asks its registry.
 */
function within(folder: string, root: string): boolean {
  const top = onDisk(root)
  for (let at = onDisk(folder); ; at = path.dirname(at)) {
    if (at === top) return true
    if (isProject(at) || path.dirname(at) === at) return false
  }
}

/** Whether `superglass` typed in any folder runs this installation: `npm link` put a link to its command line on the PATH. */
function linked(root: string, searched: string, windows: boolean): boolean {
  const script = onDisk(cliScript(root))
  return searched.split(windows ? ';' : ':').some((folder) => folder !== '' && onDisk(path.join(folder, NAME.command)) === script)
}

/**
 * How this installation's command is typed in the folder a person stands in (`cwd`), so that a line to copy
 * works where it is read. The repository is run through npx in its own folder and under it, the one place
 * npx finds it (elsewhere npx asks the npm registry for a package of the command's name, which is not this
 * app: the release workflow, .github/workflows/release.yml, publishes the app under `NPM_PACKAGE`); in every other
 * folder by `superglass` where `npm link` put it on the PATH (`searched`), else by Node and the whole path of
 * its command line. A release is run by its launcher: `./superglass` in the release's own folder and by its
 * whole path in every other (a command typed as `<folder>/superglass start` in a project's folder is told its
 * next line for that folder).
 */
export function commandLine(
  release: boolean = isRelease(),
  windows: boolean = process.platform === 'win32',
  cwd: string = process.cwd(),
  root: string = packageRoot(),
  searched: string = process.env.PATH ?? '',
): string {
  if (release) {
    // The launcher is the file that is named as the command is: Windows finds its `.cmd` file by that name.
    if (onDisk(cwd) === onDisk(root)) return windows ? `.\\${NAME.command}` : NAME.launcher
    return quoted((windows ? path.win32 : path.posix).join(root, NAME.command), windows, '<the launcher of this installation>')
  }
  if (within(cwd, root)) return NAME.npx
  return linked(root, searched, windows) ? NAME.command : `node ${quoted(cliScript(root), windows, '<the cli/bin.js of this installation>')}`
}

/**
 * The command's name where a sentence the command prints gives a line to copy that begins with it: the
 * command as it is typed in the folder a person stands in (`commandLine`, the one rule of that), from the
 * repository as in a release, so that the line runs where it is read. A bare `superglass` is on the PATH only
 * where `npm link` put it: the pages and the help texts say it as the command's name, a line to copy never.
 */
export function commandName(release: boolean = isRelease()): string {
  return commandLine(release)
}

/**
 * The line that adds Chromium where the package that starts it is there: playwright-core's own command (its
 * `install [browser...]`), by the name of its bin in the repository, by its file in a release, which has no
 * folder of bins.
 */
export function addChromiumLine(release: boolean): string {
  return release ? 'node node_modules/playwright-core/cli.js install chromium' : 'npx playwright-core install chromium'
}

/** Where a person reads how pictures are had in a release, which does not carry what draws them. */
export const PICTURES_IN_A_RELEASE = 'docs/running.md says under "Pictures" how to get them.'
