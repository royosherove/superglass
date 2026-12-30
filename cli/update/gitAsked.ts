import { accessSync, constants, statSync } from 'node:fs'
import { devNull } from 'node:os'
import path from 'node:path'
import { onDisk } from '../host/installed'
import { KEPT_MOST } from './programRun'
import type { Ended, RunProgram } from './programRun'

/**
 * Asks git whether files of a folder have changes that are not committed. git is the one program of the PATH
 * that an update starts: never one of a project's own packages. A repository can name programs that git starts
 * while it looks. A program that watches its files, hooks, a fetch and a look into another repository inside it
 * can each be switched off, and are. A filter cannot: the settings are asked for one first, which starts nothing,
 * and where the repository's own name one, nobody says whether something changed.
 */

/** How long git has, in milliseconds. */
const GIT_WITHIN_MS = 10_000

/** The variables that git is handed: where the person's own settings of git are. */
const HANDED = ['HOME', 'USERPROFILE', 'XDG_CONFIG_HOME', 'SYSTEMROOT']

/** What git is told by its environment: to fetch nothing that is missing. An older git does not know the first of the two, and may speak no protocol by the second. */
const FETCHES_NOTHING = { GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '' }

/** The question for the filters that a file goes through when git looks at it: a line for each, with where it was set and its name. */
const FILTERS = ['config', '--show-scope', '--includes', '--name-only', '--get-regexp', '^filter\\..*\\.(clean|process)$']

/** Whether git answered that no filter is set but in the person's settings and the computer's. */
const noneOfTheRepository = ({ by, code, out }: Ended): boolean => by === 'itself' && (code === 1 || (code === 0 && out.length < KEPT_MOST && !/^(?:local|worktree)\t/m.test(out)))

const isProgram = (file: string): boolean => {
  try {
    accessSync(file, constants.X_OK)
    return statSync(file).isFile()
  } catch {
    return false
  }
}

const isUnder = (folder: string, top: string): boolean => {
  const from = path.relative(top, folder)
  return from === '' || (!path.isAbsolute(from) && from !== '..' && !from.startsWith(`..${path.sep}`))
}

/**
 * The git of the PATH, by its whole path. A folder that is not named whole, one in a `node_modules` and one in
 * the project itself are passed over: what lies there is a project's and may bear any name.
 */
export function gitOnPath(searched: string, project: string, windows: boolean): string | null {
  for (const named of searched.split(path.delimiter)) {
    if (!path.isAbsolute(named)) continue
    const folder = onDisk(named)
    if (folder.split(path.sep).includes('node_modules') || isUnder(folder, onDisk(project))) continue
    const git = path.join(folder, windows ? 'git.exe' : 'git')
    if (isProgram(git)) return git
  }
  return null
}

/** Whether one of these files of a folder has changes that are not committed, or null where git does not say. */
export type Uncommitted = (folder: string, files: readonly string[]) => Promise<boolean | null>

export function askGit(run: RunProgram, env: NodeJS.ProcessEnv, windows: boolean = process.platform === 'win32'): Uncommitted {
  return async (folder, files) => {
    const git = gitOnPath(env.PATH ?? env.Path ?? '', folder, windows)
    if (git === null) return null
    const handed = { ...Object.fromEntries(Object.entries(env).filter(([name]) => HANDED.includes(name.toUpperCase()))), ...FETCHES_NOTHING }
    const asked = (args: readonly string[]): Promise<Ended> => run({ file: git, args, cwd: folder, env: handed, ms: GIT_WITHIN_MS })
    if (!noneOfTheRepository(await asked(FILTERS))) return null
    const args = ['--no-optional-locks', '-c', 'core.fsmonitor=false', '-c', `core.hooksPath=${devNull}`, 'status', '--porcelain', '--untracked-files=normal', '--ignore-submodules=all', '--', ...files]
    const { by, code, out } = await asked(args)
    return by === 'itself' && code === 0 ? out.trim() !== '' : null
  }
}
