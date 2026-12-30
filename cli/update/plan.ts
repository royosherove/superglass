import { existsSync } from 'node:fs'
import path from 'node:path'
import { SKILL_AGENTS } from '../../src/api/connect'
import { NPM_PACKAGE } from '../../src/name.mjs'
import type { Health } from '../client'
import { onThisComputer } from '../host/found'
import { globalPrefix, installedAs, onDisk } from '../host/installed'
import type { Installed } from '../host/installed'
import { canWrite } from '../host/look'
import { isHome } from '../io'
import { isPath } from '../pathSaid'
import { SKILL_TARGETS, skillDestination } from '../skill'
import type { SkillTarget } from '../skill'
import { holdsPrints, skillThere } from '../skillFiles'
import type { SkillThere } from '../skillFiles'
import { keptFolder, notedSkill } from '../skillNote'
import type { Uncommitted } from './gitAsked'
import { npmCliBeside } from './npmBeside'
import { entryIn, NPM_LOCKS, otherTool, workspaceAbove } from './projectAround'
import type { WorkspaceAbove } from './projectAround'
import { newerThan } from './version'

/**
 * The plan of an update: what would bring this copy to the newest version, said as one object. It is made
 * from what it is handed and from looks at the disk that only read. Making it writes no file and makes no folder,
 * and starts no program but one: for a copy in a project that is a git repository, git is asked for the state of
 * two files. Of an app that runs on this computer it asks the health and nothing else.
 */

/**
 * Why an update is not installed by the app: there is no newer version; the copy is neither a global one nor one
 * that a project names; the project is kept by another tool than npm; a folder above the project may keep its
 * packages; a path of the npm command holds a mark that cannot be typed; the process is root's; no npm stands beside Node; a folder or a file cannot be written; the
 * files of the project that npm writes have changes that are not committed, or git did not say.
 */
export type Because = 'no-version' | 'not-global' | 'other-tool' | 'workspace' | 'unsayable' | 'root' | 'no-npm' | 'not-writable' | 'uncommitted' | 'git-silent'

/** A folder in which agents keep their skills, and what stands there of this copy's skill. */
export interface SkillRow {
  /** Every kind of agent that reads its skills from this folder. */
  agents: SkillTarget[]
  /** The folder of the skill there. */
  dir: string
  there: SkillThere['is']
  /** An update writes the skill again here: only where the app wrote the copy there, this version or an earlier one, and nobody changed it. */
  writes: boolean
}

export interface Plan {
  /** The name under which the app is published. */
  package: string
  /** The version of this copy. */
  from: string
  /** The exact version that an update installs: strictly newer than `from`. Null where none is known or none is newer. */
  to: string | null
  /** How this copy came here. */
  installed: Installed
  /** The folder of this copy, as the disk has it. */
  root: string
  /** What an update does: `install` it, give the `line` to type, or `nothing`: where no version is newer, and where the npm command cannot be typed. */
  does: 'install' | 'line' | 'nothing'
  /** Why it does not install. Null where it does. */
  because: Because | null
  npm: {
    /** The Node that runs the command, with its links followed. */
    node: string
    /** The command line of the npm beside that Node, or null where none stands there. */
    cli: string | null
    /** The prefix that a global copy stands in, or null for every other copy. */
    prefix: string | null
    /** The address of the registry that npm is handed, or null where nobody was to be asked. */
    registry: string | null
    /** What npm is told after its command line, word by word: a list, which no shell reads. Null where a version, a place, an npm or a registry is missing, and for a member of a workspace. */
    args: string[] | null
    /** The project that a copy is installed in: npm runs there, and changes its package.json and its lock file. Null for every other copy. */
    folder: string | null
  }
  /** Whether this user may write everything that the update writes. Null for a copy that the app does not update: nothing is asked. */
  mayWrite: boolean | null
  /** The first of those folders and files that may not be written, or null. */
  cannotWrite: string | null
  /** The folder above the project that may keep its packages, with the line that updates the copy when it is typed in the project. Null for every other copy. */
  workspace: WorkspaceAbove | null
  /** The folder in the home where a newer version is tried first. It is named here, and neither made nor looked into. Null where no home is known. */
  stage: string | null
  skills: SkillRow[]
  /** The app of this copy that runs on this computer, or null. `startedBy` is null where a person started it. */
  app: { url: string; pid: number | null; startedBy: string | null } | null
}

/** What a plan is made from. */
export interface PlanFacts {
  /** This copy: its version, its folder and the folder of its skill. */
  copy: { version: string; root: string; skill: string }
  /** The version that the registry named, as the asker read it. Null where none came. */
  latest: string | null
  /** The address of the registry that was asked. Null where nobody was handed to ask. */
  registry: string | null
  /** The real path of the Node that runs the command. */
  node: string
  windows: boolean
  /** Asks whether files of a folder have changes that are not committed (`askGit`). Undefined where nothing can ask: every caller says so itself, as a project in a git repository is then not updated. */
  uncommitted: Uncommitted | undefined
  /** The process is root's. */
  asRoot: boolean
  home: string
  /** The app that a command looks at: its address, the question for its health, and whether a health is of a server that runs this copy's code. */
  app: { url: string; health: () => Promise<Health | null>; mine: (health: Health) => boolean }
}

/** Where npm installs: a prefix of its own for every folder, or one project, with the words by which its entry for the app stays of the same kind. */
export type NpmPlace = { prefix: string } | { folder: string; keeps: readonly string[] }

/** What npm is told after its command line. Each word is one argument of a list: no shell reads it, and none of it comes from an answer but the version. */
export function npmArguments(to: string, place: NpmPlace, registry: string): string[] {
  const where = 'prefix' in place ? ['--global', '--prefix', place.prefix] : ['--prefix', place.folder, ...WHATEVER_NPMRC_SAYS, ...place.keeps]
  return ['install', `${NPM_PACKAGE}@${to}`, ...where, '--registry', registry, '--ignore-scripts', '--no-audit', '--no-fund', '--no-update-notifier']
}

/** The files of a project that npm writes when it installs there. */
export const NPM_WRITES = ['package.json', ...NPM_LOCKS] as const

/**
 * What npm is told in a project besides, since it reads the .npmrc of that project: which git it starts, that it
 * installs in this project and nowhere else, as it lays packages by itself, and that it writes what it did.
 * Each is what npm does where no setting turns it.
 */
const WHATEVER_NPMRC_SAYS = ['--git=git', '--no-global', '--location=project', '--install-strategy=hoisted', '--no-package-lock-only', '--no-dry-run', '--workspaces=false', '--save']

/**
 * What npm is told so that a project's entry for the app stays of its kind: an exact version is written exactly
 * again, and a package of development is installed where a setting of the project leaves those out.
 */
function keepsEntry(project: string): string[] {
  const { exact, dev } = entryIn(project)
  return [...(exact ? ['--save-exact'] : []), ...(dev ? ['--include=dev'] : [])]
}

/** The project that holds a copy as npm lays one there: <project>/node_modules/<scope>/<name>. */
const projectOf = (root: string): string => path.resolve(root, '..', '..', '..')

/** Whether a folder lies in a git repository, by the folder or the file `.git` in it or above it. */
function inRepository(folder: string): boolean {
  for (let at = folder; ; at = path.dirname(at)) {
    if (existsSync(path.join(at, '.git'))) return true
    if (path.dirname(at) === at) return false
  }
}

/** Why the project's own files hold an update back, or null where they do not. */
async function heldByGit(project: string, uncommitted: Uncommitted | undefined): Promise<Because | null> {
  if (!inRepository(project)) return null
  const changed = (await uncommitted?.(project, NPM_WRITES)) ?? null
  return changed === null ? 'git-silent' : changed ? 'uncommitted' : null
}

/** One row for each folder in which an agent keeps skills, in the order in which the skill is offered. */
function skillRows(skill: string, home: string): Promise<SkillRow[]> {
  const kinds = Object.keys(SKILL_TARGETS) as SkillTarget[]
  return Promise.all(
    SKILL_AGENTS.map(async (agent) => {
      const { dir } = skillDestination(agent, home, home)
      const there = (await skillThere(skill, dir)).is
      const noted = there === 'changed' ? await notedSkill(keptFolder(home), dir) : null
      return { agents: kinds.filter((kind) => SKILL_TARGETS[kind].folder === SKILL_TARGETS[agent].folder), dir, there, writes: there === 'current' || (noted !== null && (await holdsPrints(dir, noted))) }
    }),
  )
}

/** The app of this copy that runs on this computer. An address of another computer is not asked. */
async function appThatRuns({ url, health, mine }: PlanFacts['app']): Promise<Plan['app']> {
  const said = onThisComputer(url) ? await health() : null
  if (said === null || !mine(said)) return null
  return { url, pid: typeof said.pid === 'number' && Number.isInteger(said.pid) ? said.pid : null, startedBy: typeof said.startedBy === 'string' ? said.startedBy : null }
}

export async function planOf({ copy, latest, registry, node, windows, uncommitted, asRoot, home, app }: PlanFacts): Promise<Plan> {
  const root = onDisk(copy.root)
  const installed = installedAs(copy.root, windows)
  const to = latest !== null && newerThan({ installed: copy.version, latest }) === 'newer' ? latest : null
  const prefix = globalPrefix(copy.root, windows) ?? null
  const folder = installed === 'local' ? projectOf(root) : null
  const place: NpmPlace | null = prefix !== null ? { prefix } : folder !== null ? { folder, keeps: keepsEntry(folder) } : null
  const cli = npmCliBeside(node, windows)
  // What npm writes: the copy, the folder that holds it, and for a global copy the folder of the command, for one in a project its folders and files.
  const around = prefix !== null ? [windows ? prefix : path.join(prefix, 'bin')] : folder !== null ? [path.dirname(path.dirname(root)), folder, ...NPM_WRITES.map((file) => path.join(folder, file)).filter((file) => existsSync(file))] : []
  const written = place === null ? [] : [root, path.dirname(root), ...around]
  const cannotWrite = written.find((at) => !canWrite(at)) ?? null
  const kept = folder !== null && otherTool(folder) !== undefined
  // The --prefix of the npm command would keep npm from seeing the workspace: a member of one gets no such command.
  const workspace = folder === null || to === null || kept ? null : workspaceAbove(folder, to)
  const args = to === null || place === null || cli === null || registry === null || workspace !== null ? null : npmArguments(to, place, registry)
  // The command is said to a person as a line to copy: a path in it that cannot be typed leaves nothing to say, and nothing is installed.
  const typed = cli === null || args === null || [node, cli, ...args].every(isPath)
  const byDisk: Because | null = to === null ? 'no-version' : place === null ? 'not-global' : kept ? 'other-tool' : workspace !== null ? 'workspace' : !typed ? 'unsayable' : asRoot ? 'root' : cli === null ? 'no-npm' : cannotWrite === null ? null : 'not-writable'
  // git is asked last, where nothing else holds the update back.
  const because = byDisk ?? (folder === null ? null : await heldByGit(folder, uncommitted))
  return {
    package: NPM_PACKAGE,
    from: copy.version,
    to,
    installed,
    root,
    does: because === null ? 'install' : because === 'no-version' || because === 'unsayable' ? 'nothing' : 'line',
    because,
    npm: { node, cli, prefix, registry, args, folder },
    mayWrite: place === null ? null : cannotWrite === null,
    cannotWrite,
    workspace,
    stage: isHome(home) ? path.join(keptFolder(home), 'update') : null,
    skills: isHome(home) ? await skillRows(copy.skill, home) : [],
    app: await appThatRuns(app),
  }
}
