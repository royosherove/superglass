import { existsSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { NAME, NPM_PACKAGE } from '../../src/name.mjs'
import { RELEASE_FACTS } from '../release/plan'
import { cliScript, manifestOf, packageRoot } from '../paths'
import { PLACE, quoted } from './shellWord'

/**
 * How this installation of Superglass came to this machine: unpacked from a release (it then holds the release's
 * own facts file), as the repository, or as a copy that npm installed. They are typed differently and are put
 * right differently, so a sentence that gives a line to copy asks here which line that is.
 */

/**
 * The ways a copy came here: a `release` that was unpacked; the `source`, which is the repository; a copy that
 * npm installed for every folder (`global`) or into one project (`local`); a copy that npx fetched for one run
 * (`npx`); and `other` for every copy that is not plainly one of those.
 */
export type Installed = 'release' | 'source' | 'global' | 'local' | 'npx' | 'other'

export function isRelease(root: string = packageRoot()): boolean {
  return existsSync(path.join(root, RELEASE_FACTS))
}

/** A folder as the disk has it, whichever way it was named: through a link, or with `..` in it. */
export function onDisk(folder: string): string {
  try {
    return realpathSync(folder)
  } catch {
    return path.resolve(folder)
  }
}

/** The scope and the package's own word, as npm names the two folders of a scoped package. */
const [SCOPE, WORD] = NPM_PACKAGE.split('/')

/** The folder `node_modules` that holds a copy as npm lays the package: in it the scope, and in that the copy. Nothing where the copy lies otherwise. */
function modulesOf(root: string): string | undefined {
  const copy = onDisk(root)
  const modules = path.dirname(path.dirname(copy))
  return path.basename(copy) === WORD && path.basename(path.dirname(copy)) === SCOPE && path.basename(modules) === 'node_modules' ? modules : undefined
}

/** Whether a project's package.json names the package among what the project depends on. */
function dependsOnIt(project: string): boolean {
  const manifest = manifestOf(project)
  return [manifest?.dependencies, manifest?.devDependencies].some((listed) => typeof listed === 'object' && listed !== null && Object.hasOwn(listed, NPM_PACKAGE))
}

/**
 * Whether the folder that holds `node_modules` is where npm lays a global install, and holds the command of
 * this copy: on Unix the folder `lib` of a prefix whose `bin` has the command as a link to this copy's command
 * line; on Windows the prefix itself, with the command's file beside `node_modules`.
 */
function isGlobalPlace(holder: string, root: string, windows: boolean): boolean {
  const inLib = path.basename(holder) === 'lib'
  if (windows) return !inLib && existsSync(path.join(holder, `${NAME.command}.cmd`))
  return inLib && onDisk(path.join(path.dirname(holder), 'bin', NAME.command)) === onDisk(cliScript(root))
}

/** The folder that npx keeps the packages in that it fetched for a run. */
const NPX_FOLDER = '_npx'

/**
 * How the copy at a root came here, told by what lies on the disk and by nothing else. It says `global` and
 * `local` only for a copy that lies as npm lays one and whose place says so too; what is not plainly one kind
 * is `other`. It never throws.
 */
export function installedAs(root: string = packageRoot(), windows: boolean = process.platform === 'win32'): Installed {
  if (isRelease(root)) return 'release'
  const name = manifestOf(root)?.name
  if (name === NAME.command) return 'source'
  const modules = name === NPM_PACKAGE ? modulesOf(root) : undefined
  if (modules === undefined) return 'other'
  if (modules.split(path.sep).includes(NPX_FOLDER)) return 'npx'
  const holder = path.dirname(modules)
  if (existsSync(path.join(holder, 'package.json'))) return dependsOnIt(holder) ? 'local' : 'other'
  return isGlobalPlace(holder, root, windows) ? 'global' : 'other'
}

/**
 * The prefix of npm that a global copy stands in: the folder that holds `lib` on Unix, the folder that holds
 * `node_modules` on Windows. Nothing for every copy that is not a global one.
 */
export function globalPrefix(root: string = packageRoot(), windows: boolean = process.platform === 'win32'): string | undefined {
  const modules = installedAs(root, windows) === 'global' ? modulesOf(root) : undefined
  if (modules === undefined) return undefined
  return windows ? path.dirname(modules) : path.dirname(path.dirname(modules))
}

/** Whether npm takes a folder for a project: npx looks for a command in the nearest such folder above where it is typed. */
const isProject = (folder: string): boolean => existsSync(path.join(folder, 'package.json')) || existsSync(path.join(folder, 'node_modules'))

/**
 * Whether npx finds the command of a project in a folder: the project's own folder (the repository, or the
 * folder where a copy is installed), or one under it with no project of its own on the way up. In such a
 * project npx finds no such command and asks its registry.
 */
function within(folder: string, root: string): boolean {
  const top = onDisk(root)
  for (let at = onDisk(folder); ; at = path.dirname(at)) {
    if (at === top) return true
    if (isProject(at) || path.dirname(at) === at) return false
  }
}

/** Whether `superglass` typed in any folder runs this installation: `npm link`, or a global install, put a link to its command line on the PATH. */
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
 * next line for that folder). A copy that npm installed into a project is run through npx in that project's
 * folder and under it, and a global one by the command alone where the PATH leads to it; a copy that npx fetched is
 * run through npx by the name of the package; and each of them, as every other copy, by Node and the whole
 * path wherever those do not hold.
 *
 * `kind` is how the copy came here, asked of the disk where it is not handed in; `true` and `false` are a
 * release and the repository.
 */
export function commandLine(
  kind: Installed | boolean = installedAs(),
  windows: boolean = process.platform === 'win32',
  cwd: string = process.cwd(),
  root: string = packageRoot(),
  searched: string = process.env.PATH ?? '',
): string {
  const as: Installed = kind === true ? 'release' : kind === false ? 'source' : kind
  if (as === 'release') {
    // The launcher is the file that is named as the command is: Windows finds its `.cmd` file by that name.
    if (onDisk(cwd) === onDisk(root)) return windows ? `.\\${NAME.command}` : NAME.launcher
    return quoted((windows ? path.win32 : path.posix).join(root, NAME.command), windows, PLACE.launcher)
  }
  if (as === 'npx') return `npx ${NPM_PACKAGE}`
  const modules = as === 'local' ? modulesOf(root) : undefined
  const project = as === 'source' ? root : modules && path.dirname(modules)
  if (project !== undefined && within(cwd, project)) return NAME.npx
  const onThePath = (as === 'source' || as === 'global') && linked(root, searched, windows)
  return onThePath ? NAME.command : `node ${quoted(cliScript(root), windows, PLACE.script)}`
}

/**
 * The command's name where a sentence the command prints gives a line to copy that begins with it: the
 * command as it is typed in the folder a person stands in (`commandLine`, the one rule of that), from the
 * repository as in a release, so that the line runs where it is read. A bare `superglass` is on the PATH only
 * where `npm link` or a global install put it: the pages and the help texts say it as the command's name, a
 * line to copy only where the PATH leads to this copy.
 */
export function commandName(kind: Installed | boolean = installedAs()): string {
  return commandLine(kind)
}

/**
 * The line that adds Chromium where the package that starts it is there: playwright-core's own command (its
 * `install [browser...]`), by the name of its bin in the repository, by its file in a release, which has no
 * folder of bins.
 */
export function addChromiumLine(release: boolean): string {
  return release ? 'node node_modules/playwright-core/cli.js install chromium' : 'npx playwright-core install chromium'
}

/**
 * The line that adds Chromium in a copy of a kind. The repository and a release have their lines. In every
 * other copy a person laid the package that starts Chromium beside the copy, and npx finds its command only in
 * the project that it was installed into: so the line is that package's own command by Node and its whole
 * path, found where this copy's code finds the package, and it runs in every folder.
 */
export function chromiumLine(kind: Installed, root: string = packageRoot(), windows: boolean = process.platform === 'win32'): string {
  if (kind === 'release' || kind === 'source') return addChromiumLine(kind === 'release')
  try {
    const starter = path.dirname(createRequire(path.join(root, 'package.json')).resolve('playwright-core/package.json'))
    return `node ${quoted(path.join(starter, 'cli.js'), windows, PLACE.chromium)} install chromium`
  } catch {
    return addChromiumLine(false)
  }
}

/** Where a person reads how pictures are had in a release, which does not carry what draws them. */
export const PICTURES_IN_A_RELEASE = 'docs/running.md says under "Pictures" how to get them.'

/** What puts a copy right that an installer laid: it came built, so no line of a build runs there. No line that installs is printed here. */
const INSTALL_AGAIN = `Install ${NAME.display} again`

/** What makes a part be there again that such a copy lost. */
export const A_FILE_IS_MISSING = `${INSTALL_AGAIN}: a file of this copy is missing.`

/** What makes a part that should be built be there in a copy of a kind: the repository builds it, a release and a copy that npm installed only ever lost it. */
export function makeWhole(kind: Installed = installedAs()): string {
  return kind === 'release' ? 'Unpack the release again: a file of it is missing.' : kind === 'source' ? 'Build it with: npm run build' : A_FILE_IS_MISSING
}

/**
 * What `serve` and `status` say of a web app that is not there, and what `status` says of one that is older
 * than its server. The repository builds the app, and a release says the same words; every other copy came
 * built, and is installed again.
 */
export function webAppWords(kind: Installed = installedAs()): { served: string; status: string; old: string } {
  return kind === 'source' || kind === 'release'
    ? { served: 'The web app has not been built: run "npm run build" for the app and for picture exports.', status: 'not built: run "npm run build" for the app and for picture exports', old: 'Run "npm run build".' }
    : { served: `The web app is not there. ${A_FILE_IS_MISSING}`, status: `not there. ${A_FILE_IS_MISSING}`, old: `${INSTALL_AGAIN}.` }
}
