import path from 'node:path'
import { SKILL_AGENTS } from '../../src/api/connect'
import { NPM_PACKAGE } from '../../src/name.mjs'
import type { Health } from '../client'
import { onThisComputer } from '../host/found'
import { globalPrefix, installedAs, onDisk } from '../host/installed'
import type { Installed } from '../host/installed'
import { canWrite } from '../host/look'
import { settingsFile } from '../host/saidNo'
import { isHome } from '../io'
import { isPath } from '../pathSaid'
import { SKILL_TARGETS, skillDestination } from '../skill'
import type { SkillTarget } from '../skill'
import { skillThere } from '../skillFiles'
import type { SkillThere } from '../skillFiles'
import { npmCliBeside } from './npmBeside'
import { newerThan } from './version'

/**
 * The plan of an update: what would bring this copy to the newest version, said as one object. It is made
 * from what it is handed and from looks at the disk that only read. Making it starts no program, writes no
 * file and makes no folder; of an app that runs on this computer it asks the health and nothing else.
 */

/**
 * Why an update is not installed by the app: there is no newer version; the copy is not a global one; a path of
 * the npm command holds a mark that cannot be typed; the process is root's; no npm stands beside Node; a folder
 * cannot be written.
 */
export type Because = 'no-version' | 'not-global' | 'unsayable' | 'root' | 'no-npm' | 'not-writable'

/** A folder in which agents keep their skills, and what stands there of this copy's skill. */
export interface SkillRow {
  /** Every kind of agent that reads its skills from this folder. */
  agents: SkillTarget[]
  /** The folder of the skill there. */
  dir: string
  there: SkillThere['is']
  /** An update writes the skill again here: only where the copy there is this version's own, unchanged. */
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
    /** What npm is told after its command line, word by word: a list, which no shell reads. Null where a version, a prefix, an npm or a registry is missing. */
    args: string[] | null
  }
  /** Whether this user may write every folder that the update of a global copy writes. Null for every other copy: nothing is asked. */
  mayWrite: boolean | null
  /** The first of those folders that may not be written, or null. */
  cannotWrite: string | null
  /** The folder in the home where a newer version is tried first. It is named here, and neither made nor looked into. Null where no home is known. */
  stage: string | null
  skills: SkillRow[]
  /** The app of this copy that runs on this computer, or null. `startedBy` is null where a person started it. */
  app: { url: string; pid: number | null; startedBy: string | null } | null
}

/** What installs a plan: handed in by who runs an update, so that a test hands a stand-in. It answers how npm ended and the last of what npm said. */
export type Installer = (plan: Plan) => Promise<{ code: number; tail: string }>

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
  /** The process is root's. */
  asRoot: boolean
  home: string
  /** The app that a command looks at: its address, the question for its health, and whether a health is of a server that runs this copy's code. */
  app: { url: string; health: () => Promise<Health | null>; mine: (health: Health) => boolean }
}

/** What npm is told after its command line. Each word is one argument of a list: no shell reads it, and none of it comes from an answer but the version. */
function npmArguments(to: string, prefix: string, registry: string): string[] {
  return ['install', `${NPM_PACKAGE}@${to}`, '--global', '--prefix', prefix, '--registry', registry, '--ignore-scripts', '--no-audit', '--no-fund', '--no-update-notifier']
}

/** One row for each folder in which an agent keeps skills, in the order in which the skill is offered. */
function skillRows(skill: string, home: string): Promise<SkillRow[]> {
  const kinds = Object.keys(SKILL_TARGETS) as SkillTarget[]
  return Promise.all(
    SKILL_AGENTS.map(async (agent) => {
      const { dir } = skillDestination(agent, home, home)
      const there = (await skillThere(skill, dir)).is
      return { agents: kinds.filter((kind) => SKILL_TARGETS[kind].folder === SKILL_TARGETS[agent].folder), dir, there, writes: there === 'current' }
    }),
  )
}

/** The app of this copy that runs on this computer. An address of another computer is not asked. */
async function appThatRuns({ url, health, mine }: PlanFacts['app']): Promise<Plan['app']> {
  const said = onThisComputer(url) ? await health() : null
  if (said === null || !mine(said)) return null
  return { url, pid: typeof said.pid === 'number' && Number.isInteger(said.pid) ? said.pid : null, startedBy: typeof said.startedBy === 'string' ? said.startedBy : null }
}

export async function planOf({ copy, latest, registry, node, windows, asRoot, home, app }: PlanFacts): Promise<Plan> {
  const root = onDisk(copy.root)
  const to = latest !== null && newerThan({ installed: copy.version, latest }) === 'newer' ? latest : null
  const prefix = globalPrefix(copy.root, windows) ?? null
  const cli = npmCliBeside(node, windows)
  // What npm writes for a global copy: the copy, the folder that holds it, and the folder of the command.
  const written = prefix === null ? [] : [root, path.dirname(root), windows ? prefix : path.join(prefix, 'bin')]
  const cannotWrite = written.find((folder) => !canWrite(folder)) ?? null
  const args = to === null || prefix === null || cli === null || registry === null ? null : npmArguments(to, prefix, registry)
  // The command is said to a person as a line to copy: a path in it that cannot be typed leaves nothing to say, and nothing is installed.
  const typed = cli === null || args === null || [node, cli, ...args].every(isPath)
  const because: Because | null = to === null ? 'no-version' : prefix === null ? 'not-global' : !typed ? 'unsayable' : asRoot ? 'root' : cli === null ? 'no-npm' : cannotWrite === null ? null : 'not-writable'
  return {
    package: NPM_PACKAGE,
    from: copy.version,
    to,
    installed: installedAs(copy.root, windows),
    root,
    does: because === null ? 'install' : because === 'no-version' || because === 'unsayable' ? 'nothing' : 'line',
    because,
    npm: { node, cli, prefix, registry, args },
    mayWrite: prefix === null ? null : cannotWrite === null,
    cannotWrite,
    stage: isHome(home) ? path.join(path.dirname(settingsFile(home)), 'update') : null,
    skills: isHome(home) ? await skillRows(copy.skill, home) : [],
    app: await appThatRuns(app),
  }
}
